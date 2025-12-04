import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings } from "@langchain/openai";
import dotenv from "dotenv";
dotenv.config();

async function debug() {
    try {
        const dir = "./data/knowledge_bases/123456";
        console.log("Loading from", dir);
        const store = await FaissStore.load(
            dir,
            new OpenAIEmbeddings({
                apiKey: process.env.OPENAI_API_KEY,
                model: "text-embedding-3-small",
            })
        );
        console.log("✅ Loaded successfully");
    } catch (e) {
        console.error("🔴 Load failed:", e);
    }
}

debug();
