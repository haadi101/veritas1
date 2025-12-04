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

function getModel() {
    if (!model) {
        model = new ChatOpenAI({
            modelName: "gpt-4o-mini",
            temperature: 0.2,
            apiKey: process.env.OPENAI_API_KEY,
            maxRetries: 10, // ✅ Retry up to 10 times on 429 errors
        });
    }
    return model;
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
                    maxRetries: 10 // ✅ Retry embeddings too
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




export async function expandQuery(query, cfg) {
    const prompt = cfg.expansionPrompt || (cfg.ai && cfg.ai.expansionPrompt);
    if (!prompt) return [];

    try {
        const messages = [
            { role: prompt.role, content: prompt.content },
            { role: "user", content: query }
        ];

        const response = await getModel().invoke(messages);
        const content = response.content.trim();

        // Extract JSON array from response (handle potential markdown formatting)
        const jsonMatch = content.match(/\[.*\]/s);
        if (jsonMatch) {
            return JSON.parse(jsonMatch[0]);
        }
        return [];
    } catch (e) {
        console.error("⚠️ Query Expansion Failed (Fail-Safe Triggered):", e.message);
        return [];
    }
}

export async function classifyIntent(query) {
    try {
        const prompt = `
You are a Query Classifier for a Trading Bot.
Query: "${query}"

1. Classify the user's intent into ONE of these categories:
- TRADING: Opening/Closing positions, Leverage, Orders, Collateral.
- PRICING: Fees, Funding Rates, Rollover, Spreads, Costs.
- TECHNICAL: Oracle, Vault, Smart Contracts, Security, Liquidation logic.
- GENERAL: What is Ostium, Onboarding, FAQs.

2. Extract Key Entities and their Domain Category.
- Map specific assets to their System Category (e.g., "TSLA" -> "Stock", "BTC" -> "Crypto", "Oil" -> "Commodities").
- Ignore generic words.

Output JSON ONLY:
{
  "intent": "CATEGORY",
  "entities": ["entity1", "entity2"],
  "domain_categories": ["Category1", "Category2"]
}
`;
        const response = await getModel().invoke([{ role: "user", content: prompt }]);
        const content = response.content.trim();
        const jsonMatch = content.match(/\{.*\}/s);
        if (jsonMatch) return JSON.parse(jsonMatch[0]);
        return { intent: "GENERAL", entities: [], domain_categories: [] };
    } catch (e) {
        console.error("⚠️ Intent Classification Failed:", e.message);
        return { intent: "GENERAL", entities: [], domain_categories: [] };
    }
}

export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId) {
    return limitConcurrency(async () => {
        try {
            if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
            const vectorStore = vectorStores.get(guildId);

            if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

            // 1. Semantic Analysis (Router)
            const analysis = await classifyIntent(question);
            console.log(`🧠 Intent: ${analysis.intent} | Entities: ${analysis.entities.join(", ")}`);

            // 2. Expand Query (incorporating entities)
            const synonyms = await expandQuery(question, cfg);

            // 2. Dynamic Query Expansion (Entity Injection)
            // We inject the extracted entities AND their domain categories to find the right rules
            const expansionTerms = [...(analysis.entities || []), ...(analysis.domain_categories || [])].join(" ");
            const searchQuery = `${question} ${synonyms.join(" ")} ${expansionTerms} ${analysis.intent}`;
            console.log(`🔍 Search Query: "${searchQuery}"`);

            // 3. Retrieve Candidates
            // We fetch more candidates to allow for filtering/reranking
            const candidates = await vectorStore.similaritySearch(searchQuery, 20);

            // 4. Re-rank & Filter
            const rankingPrompt = `
You are an expert search relevance evaluator.
User Query: "${question}"
Intent: ${analysis.intent}

Rank the following chunks. Prioritize chunks that match the INTENT.
- If Intent is PRICING, boost "Fees", "Rates", "Costs".
- If Intent is TRADING, boost "Leverage", "Orders", "Collateral".

Return ONLY the indices of the top 5 most relevant chunks, separated by commas.

Chunks:
${candidates.map((doc, i) => `[${i}] (Section: ${doc.metadata.Section || "General"}) ${doc.pageContent.slice(0, 200)}...`).join("\n")}
`;

            let topIndices = [0, 1, 2, 3, 4]; // Default fallback
            try {
                const rankResponse = await getModel().invoke([{ role: "user", content: rankingPrompt }]);
                const rankText = rankResponse.content.trim();
                const parsed = rankText.match(/\d+/g);
                if (parsed && parsed.length > 0) {
                    topIndices = parsed.slice(0, 5).map(Number).filter(n => n >= 0 && n < candidates.length);
                }
            } catch (e) {
                console.error("Re-ranking failed, using top results:", e);
            }

            const topDocs = topIndices.map(i => candidates[i]).filter(d => d);

            // LOGGING FOR VERIFICATION
            console.log("\n--- 📚 SEMANTIC RETRIEVAL VERIFICATION ---");
            topDocs.forEach((d, i) => {
                console.log(`[Chunk ${i}] Section: "${d.metadata.Section || 'General'}"`);
            });
            console.log("------------------------------------------\n");

            // 5. Construct Context
            const context = topDocs.map((r, i) => `
--- CHUNK ${i + 1} ---
Source: ${r.metadata.Section || "General"} / ${r.metadata.Subsection || ""}
Content:
${r.pageContent}
`).join("\n\n");

            const history = (memory || []).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");

            let policy = cfg.systemPrompt || PROJECT_CONFIG.ai.systemPrompt || "You are a helpful assistant.";

            // Variable Injection
            policy = policy.replace(/{modRoleId}/g, cfg.modRoleId);
            policy = policy.replace(/{projectName}/g, cfg.projectName);
            policy = policy.replace(/{botDescription}/g, cfg.botDescription);
            policy = policy.replace(/{botName}/g, cfg.botName || PROJECT_CONFIG.ai.botName || "Veritas");

            let prompt;
            if (policy.includes("{INSERT_RETRIEVED_CHUNKS_HERE}")) {
                prompt = policy.replace("{INSERT_RETRIEVED_CHUNKS_HERE}", context);
                if (!policy.includes("{HISTORY}")) {
                    prompt += `\n\n### CONVERSATION HISTORY\n${history}\n\nUser: ${question}\nFinal Answer:`;
                } else {
                    prompt = prompt.replace("{HISTORY}", history).replace("{QUESTION}", question);
                }
            } else {
                prompt = `${policy}\n\n--- CONTEXT ---\n${context}\n--- END CONTEXT ---\n\n--- HISTORY ---\n${history}\n--- END HISTORY ---\n\nUser: ${question}\nFinal Answer:`;
            }

            const response = await getModel().invoke([{ role: "user", content: prompt }]);
            return (response.content || "").trim();
        } catch (err) {
            console.error("RAG Error:", err);
            try { fs.writeFileSync('rag_error.log', err.stack || err.toString()); } catch (e) { }
            return `I encountered an error. Please contact a moderator.`;
        }
    });
}
