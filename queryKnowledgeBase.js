import dotenv from "dotenv";
import { OpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import readline from "readline";
import path from "path";

dotenv.config();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

async function queryKnowledgeBase(query) {
  const vectorStorePath = path.resolve("./knowledge_base");

  const vectorStore = await FaissStore.load(
    vectorStorePath,
    new OpenAIEmbeddings({ apiKey: process.env.OPENAI_API_KEY })
  );

  const results = await vectorStore.similaritySearch(query, 3);

  console.log("\n📘 Top 3 relevant sections:\n");
  results.forEach((res, i) => {
    console.log(`(${i + 1}) ${res.pageContent}\n`);
  });
}

rl.question("Ask something about the project: ", async (query) => {
  await queryKnowledgeBase(query);
  rl.close();
});
