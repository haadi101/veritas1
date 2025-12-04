import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { Document } from "@langchain/core/documents";

dotenv.config();

const defaultKnowledgeDir = "./knowledge_base";

// Custom Simple Markdown Splitter with Hierarchy Support
class SimpleMarkdownSplitter {
  async splitText(text) {
    const docs = [];
    const lines = text.split("\n");

    let h1 = "General";
    let h2 = "";
    let h3 = "";

    let currentBuffer = [];

    const flush = () => {
      if (currentBuffer.length === 0) return;

      const content = currentBuffer.join("\n").trim();
      if (content.length > 0) {
        // Construct hierarchical section name
        let sectionName = h1;
        if (h2) sectionName += ` > ${h2}`;
        if (h3) sectionName += ` > ${h3}`;

        docs.push(new Document({
          pageContent: content,
          metadata: { Section: sectionName }
        }));
      }
      currentBuffer = [];
    };

    for (const line of lines) {
      if (line.startsWith("# ")) {
        flush();
        h1 = line.replace("# ", "").trim();
        h2 = ""; // Reset sub-headers
        h3 = "";
      } else if (line.startsWith("## ")) {
        flush();
        h2 = line.replace("## ", "").trim();
        h3 = ""; // Reset sub-header
      } else if (line.startsWith("### ")) {
        flush();
        h3 = line.replace("### ", "").trim();
      } else {
        currentBuffer.push(line);
      }
    }

    flush(); // Final flush
    return docs;
  }
}

async function buildKnowledgeBase() {
  let guildId = process.argv[2];
  let filePath = process.argv[3]; // Accept file path as 3rd argument

  // 🛡️ SECURITY: Sanitize guildId
  if (guildId) guildId = guildId.replace(/[^0-9]/g, "");

  if (!guildId || !filePath) {
    console.error("❌ Usage: node buildKnowledgeBase.js <guildId> <filePath>");
    return;
  }

  // Auto-switch to .md if available and .txt was requested
  if (filePath.endsWith(".txt")) {
    const mdPath = filePath.replace(".txt", ".md");
    if (fs.existsSync(mdPath)) {
      console.log(`🔄 Switching to Markdown source: ${mdPath}`);
      filePath = mdPath;
    }
  }

  const knowledgeDir = `./data/knowledge_bases/${guildId}`;

  console.log(`🧠 Building knowledge base for Guild ${guildId} using ${filePath}...`);

  if (!fs.existsSync(filePath)) {
    console.error(`❌ Missing file: ${filePath}`);
    return;
  }

  const text = fs.readFileSync(filePath, "utf-8");

  // 1. Semantic Splitting by Headers (Custom)
  const markdownSplitter = new SimpleMarkdownSplitter();
  const headerDocs = await markdownSplitter.splitText(text);
  console.log(`📑 Found ${headerDocs.length} semantic sections.`);

  // 2. Recursive Splitting for large sections (Child Chunks)
  const childSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
  });

  const finalDocs = await childSplitter.splitDocuments(headerDocs);
  console.log(`📄 Split into ${finalDocs.length} total chunks.`);

  // 3. Embed and Save
  const embeddings = new OpenAIEmbeddings({
    apiKey: process.env.OPENAI_API_KEY,
    model: "text-embedding-3-small",
  });

  const vectorStore = await FaissStore.fromDocuments(finalDocs, embeddings);

  if (!fs.existsSync(knowledgeDir)) fs.mkdirSync(knowledgeDir, { recursive: true });
  await vectorStore.save(knowledgeDir);

  console.log(`✅ Knowledge base saved successfully in ${knowledgeDir}!`);
}

buildKnowledgeBase().catch(console.error);
