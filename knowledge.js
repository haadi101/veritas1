import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { PROJECT_CONFIG } from "./config.js";
import fs from "fs";
import path from "path";

export const vectorStores = new Map(); // Map<GuildID, VectorStore>
let model;

// Simple Concurrency Limiter
const MAX_CONCURRENT_REQUESTS = 5;
let activeRequests = 0;
const requestQueue = [];

function processQueue() {
    if (activeRequests < MAX_CONCURRENT_REQUESTS && requestQueue.length > 0) {
        const { resolve, reject, fn } = requestQueue.shift();
        activeRequests++;
        fn().then(resolve).catch(reject).finally(() => {
            activeRequests--;
            processQueue();
        });
    }
}

function limitConcurrency(fn) {
    return new Promise((resolve, reject) => {
        requestQueue.push({ resolve, reject, fn });
        processQueue();
    });
}

function getModel(modelName = "gpt-4o-mini") {
    return new ChatOpenAI({
        modelName: modelName,
        temperature: 0.2,
        apiKey: process.env.OPENAI_API_KEY,
        maxRetries: 10,
    });
}

export async function initKnowledgeBase(guildId) {
    if (!guildId) return;
    const dir = `./data/knowledge_bases/${guildId}`;

    try {
        if (fs.existsSync(dir) && fs.existsSync(path.join(dir, "docstore.json"))) {
            const store = await FaissStore.load(
                dir,
                new OpenAIEmbeddings({
                    apiKey: process.env.OPENAI_API_KEY,
                    model: "text-embedding-3-small",
                    maxRetries: 10
                })
            );
            vectorStores.set(guildId, store);
            console.log(`✅ Knowledge base loaded for Guild ${guildId}. Path: ${dir}`);
        } else {
            console.log(`⚠️ No knowledge base found for Guild ${guildId} at ${dir}. Creating empty one.`);
            const docs = [new Document({ pageContent: "Initial knowledge base." })];
            const store = await FaissStore.fromDocuments(docs, new OpenAIEmbeddings({
                apiKey: process.env.OPENAI_API_KEY,
                model: "text-embedding-3-small",
                maxRetries: 10
            }));
            vectorStores.set(guildId, store);
        }
    } catch (e) {
        console.error(`🔴 Failed to load KB for ${guildId}:`, e);
    }
}

// --- 🧠 INTELLIGENT ROUTER ---
export async function analyzeQuery(query, cfg) {
    try {
        const intents = cfg.ai?.intents || {};
        const entities = cfg.ai?.entities || {};
        const domain = cfg.ai?.domain || "General";

        const prompt = `
You are a Semantic Router for a ${domain} AI Assistant.
User Query: "${query}"

### DEFINITIONS
${Object.entries(intents).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

### ENTITY CATEGORIES
${Object.entries(entities).map(([k, v]) => `- ${k}: ${v.join(", ")}`).join("\n")}

### INSTRUCTIONS
1. Analyze the User's Query.
2. Determine the INTENT from the list above.
3. Extract KEY ENTITIES and map them to a Category (e.g., "TSLA" -> "Stock").
4. Generate 3-5 SYNONYMS for the entities to aid search (e.g., "Oil" -> "CL/USD, Crude, WTI").

### OUTPUT JSON ONLY
{
  "intent": "ONE_OF_THE_INTENTS",
  "entities": ["ExtractedEntity1", "ExtractedEntity2"],
  "category": "EntityCategory",
  "synonyms": ["Synonym1", "Synonym2", "Synonym3"]
}
`;
        const response = await getModel("gpt-4o-mini").invoke([{ role: "user", content: prompt }]);
        const content = response.content.trim();
        const jsonMatch = content.match(/\{.*\}/s);
        if (jsonMatch) return JSON.parse(jsonMatch[0]);
        return { intent: "TECHNICAL", entities: [], category: "General", synonyms: [] };
    } catch (e) {
        console.error("⚠️ Router Failed:", e.message);
        return { intent: "TECHNICAL", entities: [], category: "General", synonyms: [] };
    }
}

export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId) {
    return limitConcurrency(async () => {
        try {
            if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
            const vectorStore = vectorStores.get(guildId);
            if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

            // ---------------------------------------------------------
            // STEP 1: ROUTER (Analyze Query)
            // ---------------------------------------------------------
            const analysis = await analyzeQuery(question, cfg);
            console.log(`🧠 ROUTER: Intent=[${analysis.intent}] Category=[${analysis.category}] Entities=[${analysis.entities.join(", ")}]`);

            // ---------------------------------------------------------
            // STEP 2: RETRIEVAL (Search Vector DB)
            // ---------------------------------------------------------
            // Construct a rich search query
            const searchQuery = `${question} ${analysis.synonyms.join(" ")} ${analysis.category} ${analysis.intent}`;
            console.log(`🔍 SEARCH: "${searchQuery}"`);

            const candidates = await vectorStore.similaritySearch(searchQuery, 15);

            // Construct Context String
            const context = candidates.map((r, i) => `
--- CHUNK ${i + 1} ---
Source: ${r.metadata.Section || "General"}
Content: ${r.pageContent}
`).join("\n");

            // ---------------------------------------------------------
            // STEP 3: REASONING (Generate Answer)
            // ---------------------------------------------------------
            let systemPrompt = cfg.ai?.systemPrompt || PROJECT_CONFIG.ai.systemPrompt || "You are a helpful assistant.";

            // 1. Inject Variables
            systemPrompt = systemPrompt.replace(/{botName}/g, cfg.ai?.botName || "Veritas");
            systemPrompt = systemPrompt.replace(/{projectName}/g, cfg.projectName || "Ostium");

            // 2. Inject Lifecycle Rule
            const lifecycleRule = cfg.ai?.lifecycle_rules?.[analysis.intent] || "No specific lifecycle constraints.";
            systemPrompt = systemPrompt.replace(/{LIFECYCLE_RULE}/g, lifecycleRule);

            // 3. Inject Context
            let finalPrompt = systemPrompt;
            if (finalPrompt.includes("{INSERT_RETRIEVED_CHUNKS_HERE}")) {
                finalPrompt = finalPrompt.replace("{INSERT_RETRIEVED_CHUNKS_HERE}", context);
            } else {
                finalPrompt += `\n\n### CONTEXT\n${context}`;
            }

            // 4. Append History & Question
            const historyText = (memory || []).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");
            finalPrompt += `\n\n### CONVERSATION HISTORY\n${historyText}\n\nUser: ${question}\nFinal Answer:`;

            // Call Smart Model (GPT-4o)
            const response = await getModel("gpt-4o").invoke([{ role: "user", content: finalPrompt }]);
            let answer = response.content.trim();

            // ---------------------------------------------------------
            // POST-PROCESSING (Extract Final Answer)
            // ---------------------------------------------------------
            // If the model followed instructions, it has a <THOUGHT> block.
            // We want to log the thought but only return the answer to the user.
            const thoughtMatch = answer.match(/<THOUGHT>([\s\S]*?)<\/THOUGHT>/);
            if (thoughtMatch) {
                console.log(`🤔 THOUGHT PROCESS:\n${thoughtMatch[1].trim()}\n-------------------`);
                // Remove the thought block from the final answer
                answer = answer.replace(/<THOUGHT>[\s\S]*?<\/THOUGHT>/, "").trim();
            }

            // Clean up "Final Answer:" prefix if present
            answer = answer.replace(/^Final Answer:\s*/i, "");

            return answer;

        } catch (err) {
            console.error("RAG Error:", err);
            return `I encountered an error while analyzing your request. Please try again.`;
        }
    });
}
