import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";

dotenv.config();

const whitepaperPath = "./whitepaper.txt";
const knowledgeDir = "./knowledge_base";
const vectorStorePath = path.join(knowledgeDir, "vector_store.json");

async function buildKnowledgeBase() {
  console.log("🧠 Building improved knowledge base...");

  if (!fs.existsSync(whitepaperPath)) {
    console.error("❌ Missing whitepaper.txt in project folder.");
    return;
  }

  const text = fs.readFileSync(whitepaperPath, "utf-8");

  // ✅ Larger chunk size to preserve context around sections like "Core Team"
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1500,
    chunkOverlap: 200,
  });

  const docs = await splitter.createDocuments([text]);
  console.log(`📄 Split into ${docs.length} chunks.`);

  const embeddings = new OpenAIEmbeddings({
    apiKey: process.env.OPENAI_API_KEY,
    model: "text-embedding-3-small",
  });

  const vectorStore = await FaissStore.fromDocuments(docs, embeddings);

  if (!fs.existsSync(knowledgeDir)) fs.mkdirSync(knowledgeDir);
  await vectorStore.save(knowledgeDir);

  console.log(`✅ Knowledge base saved successfully in ${knowledgeDir}!`);
}

buildKnowledgeBase().catch(console.error);
