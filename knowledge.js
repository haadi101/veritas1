import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { PROJECT_CONFIG } from "./config.js";
import fs from "fs";
import path from "path";

const vectorStores = new Map(); // Map<GuildID, VectorStore>
let model;

function getModel() {
    if (!model) {
        model = new ChatOpenAI({
            modelName: "gpt-4o-mini",
            temperature: 0.2,
            apiKey: process.env.OPENAI_API_KEY,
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
                new OpenAIEmbeddings({ apiKey: process.env.OPENAI_API_KEY, model: "text-embedding-3-small" })
            );
            vectorStores.set(guildId, store);
            console.log(`✅ Knowledge base loaded for Guild ${guildId}.`);
        } else {
            console.log(`⚠️ No knowledge base found for Guild ${guildId}. Creating empty one.`);
            const docs = [new Document({ pageContent: "Initial knowledge base." })];
            const store = await FaissStore.fromDocuments(docs, new OpenAIEmbeddings({ apiKey: process.env.OPENAI_API_KEY, model: "text-embedding-3-small" }));
            vectorStores.set(guildId, store);
        }
    } catch (e) {
        console.error(`🔴 Failed to load KB for ${guildId}:`, e);
    }
}

export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId) {
    try {
        if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
        const vectorStore = vectorStores.get(guildId);

        // Fallback if still missing (shouldn't happen due to init logic but safe to check)
        if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

        const results = await vectorStore.similaritySearch(question, 4);
        const context = results.map(r => r.pageContent).join("\n\n");
        const history = (memory || []).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");

        let policy = cfg.systemPrompt || PROJECT_CONFIG.ai.systemPrompt || "You are a helpful assistant.";

        // Variable Injection
        policy = policy.replace(/{modRoleId}/g, cfg.modRoleId);
        policy = policy.replace(/{projectName}/g, cfg.projectName);
        policy = policy.replace(/{botDescription}/g, cfg.botDescription);
        policy = policy.replace(/{botName}/g, "Veritas");

        const prompt = `
${policy}

--- CONTEXT ---
${context}
--- END CONTEXT ---

--- HISTORY ---
${history}
--- END HISTORY ---

User: ${question}
Final Answer:`;

        const response = await getModel().invoke([{ role: "user", content: prompt }]);
        return (response.content || "").trim();
    } catch (err) {
        console.error("RAG Error:", err);
        return `I encountered an error. Please contact a moderator.`;
    }
}
