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

export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId) {
    return limitConcurrency(async () => {
        try {
            if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
            const vectorStore = vectorStores.get(guildId);

            // Fallback if still missing (shouldn't happen due to init logic but safe to check)
            if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

            // 1. Expand Query
            const synonyms = await expandQuery(question, cfg);
            const searchQuery = synonyms.length > 0 ? `${question} ${synonyms.join(" ")}` : question;
            if (synonyms.length > 0) console.log(`🔍 Expanded Query: "${searchQuery}"`);

            // 2. Retrieve broader set of candidates
            const candidates = await vectorStore.similaritySearch(searchQuery, 50);
            console.log(`🔍 Retrieved ${candidates.length} candidates.`);

            // 2. Re-rank using LLM
            const rankingPrompt = `
You are an expert search relevance evaluator.
Query: "${question}"

Rank the following document chunks based on how relevant they are to answering the query.
Return ONLY the indices of the top 5 most relevant chunks, separated by commas (e.g., "0, 3, 1, 4, 2").

Documents:
${candidates.map((doc, i) => `[${i}] ${doc.pageContent.slice(0, 300)}...`).join("\n")}
`;

            // Default fallback: use up to 5 available candidates
            let topIndices = Array.from({ length: Math.min(5, candidates.length) }, (_, i) => i);

            try {
                const rankResponse = await getModel().invoke([{ role: "user", content: rankingPrompt }]);
                const rankText = rankResponse.content.trim();
                const parsed = rankText.match(/\d+/g);
                if (parsed && parsed.length > 0) {
                    topIndices = parsed.slice(0, 5).map(Number).filter(n => n >= 0 && n < candidates.length);
                }
            } catch (e) {
                console.error("Re-ranking failed, using top similarity results:", e);
            }

            // 3. Select top docs (filter out any undefined just in case)
            const topDocs = topIndices.map(i => candidates[i]).filter(doc => doc !== undefined);
            const context = topDocs.map((r, i) => `--- CHUNK ${i + 1} ---\n${r.pageContent}`).join("\n\n");
            const history = (memory || []).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");

            let policy = cfg.systemPrompt || PROJECT_CONFIG.ai.systemPrompt || "You are a helpful assistant.";

            // Variable Injection
            policy = policy.replace(/{modRoleId}/g, cfg.modRoleId);
            policy = policy.replace(/{projectName}/g, cfg.projectName);
            policy = policy.replace(/{botDescription}/g, cfg.botDescription);
            policy = policy.replace(/{botName}/g, cfg.botName || PROJECT_CONFIG.ai.botName || "Veritas");

            let prompt;
            if (policy.includes("{INSERT_RETRIEVED_CHUNKS_HERE}")) {
                // New "Meta Reasoning" Prompt Style
                prompt = policy.replace("{INSERT_RETRIEVED_CHUNKS_HERE}", context);

                // Append history if not explicitly in template (optional, but good for chat)
                if (!policy.includes("{HISTORY}")) {
                    prompt += `\n\n### CONVERSATION HISTORY\n${history}\n\nUser: ${question}\nFinal Answer:`;
                } else {
                    prompt = prompt.replace("{HISTORY}", history).replace("{QUESTION}", question);
                }
            } else {
                // Legacy Style (Append Context)
                prompt = `
${policy}

--- CONTEXT ---
${context}
--- END CONTEXT ---

--- HISTORY ---
${history}
--- END HISTORY ---

User: ${question}
Final Answer:`;
            }

            const response = await getModel().invoke([{ role: "user", content: prompt }]);
            return (response.content || "").trim();
        } catch (err) {
            console.error("RAG Error:", err);
            return `I encountered an error. Please contact a moderator.`;
        }
    });
}
