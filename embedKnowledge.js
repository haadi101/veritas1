const fs = require("fs");
const OpenAI = require("openai");
const dotenv = require("dotenv");

dotenv.config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

async function embedKnowledgeBase() {
  console.log("📘 Loading whitepaper...");
  const rawText = fs.readFileSync("whitepaper.txt", "utf8");

  // Clean and chunk text
  const paragraphs = rawText
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 50); // ignore very short lines

  console.log(`✂️ Split into ${paragraphs.length} chunks.`);

  const embeddings = [];

  for (let i = 0; i < paragraphs.length; i++) {
    const chunk = paragraphs[i];
    console.log(`🔹 Embedding chunk ${i + 1}/${paragraphs.length}`);

    try {
      const response = await openai.embeddings.create({
        model: "text-embedding-3-small",
        input: chunk,
      });

      embeddings.push({
        text: chunk,
        embedding: response.data[0].embedding,
      });

      // Save progress every 5 chunks
      if (i % 5 === 0) {
        fs.writeFileSync("embeddings.json", JSON.stringify(embeddings, null, 2));
      }
    } catch (err) {
      console.error(`⚠️ Error embedding chunk ${i + 1}:`, err);
    }

    await new Promise((res) => setTimeout(res, 300)); // small delay to avoid rate limits
  }

  fs.writeFileSync("embeddings.json", JSON.stringify(embeddings, null, 2));
  console.log(`✅ Saved ${embeddings.length} embeddings to embeddings.json`);
}

embedKnowledgeBase();
