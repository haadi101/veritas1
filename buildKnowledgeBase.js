import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";

dotenv.config();

const defaultKnowledgeDir = "./knowledge_base";

async function buildKnowledgeBase() {
  let guildId = process.argv[2];
  const filePath = process.argv[3]; // Accept file path as 3rd argument

  // 🛡️ SECURITY: Sanitize guildId
  if (guildId) guildId = guildId.replace(/[^0-9]/g, "");

  if (!guildId || !filePath) {
    console.error("❌ Usage: node buildKnowledgeBase.js <guildId> <filePath>");
    return;
  }

  const knowledgeDir = `./data/knowledge_bases/${guildId}`;

  console.log(`🧠 Building knowledge base for Guild ${guildId} using ${filePath}...`);

  if (!fs.existsSync(filePath)) {
    console.error(`❌ Missing file: ${filePath}`);
    return;
  }

  const text = fs.readFileSync(filePath, "utf-8");

  // ✅ Larger chunk size to preserve context around sections like "Core Team"
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 2000,
    chunkOverlap: 400,
  });

  const docs = await splitter.createDocuments([text]);
  console.log(`📄 Split into ${docs.length} chunks.`);

  const embeddings = new OpenAIEmbeddings({
    apiKey: process.env.OPENAI_API_KEY,
    model: "text-embedding-3-small",
  });

  const vectorStore = await FaissStore.fromDocuments(docs, embeddings);

  if (!fs.existsSync(knowledgeDir)) fs.mkdirSync(knowledgeDir, { recursive: true });
  await vectorStore.save(knowledgeDir);

  console.log(`✅ Knowledge base saved successfully in ${knowledgeDir}!`);
}

buildKnowledgeBase().catch(console.error);
