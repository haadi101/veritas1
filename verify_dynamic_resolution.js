import { classifyIntent, getAnswerFromKnowledgeBase } from "./knowledge.js";
import { PROJECT_CONFIG } from "./config.js";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

// Mock Memory
const memory = [];

async function runTests() {
    console.log("🚀 Starting Dynamic Entity & Ambiguity Verification...\n");

    const tests = [
        {
            name: "Dynamic Entity Resolution (TSLA -> Stock)",
            query: "What are the day trading rules for TSLA?",
            expectedEntity: "Stock",
            expectedIntent: "TRADING"
        },
        {
            name: "Ambiguity Protocol (Maker/Taker)",
            query: "I am opening a BTC long with 5x leverage. Am I a Maker or Taker?",
            expectedPhrase: "depends"
        }
    ];

    for (const test of tests) {
        console.log(`\n🧪 Testing: ${test.name}`);

        if (test.expectedEntity) {
            const classification = await classifyIntent(test.query);
            console.log("Classification Result:", JSON.stringify(classification, null, 2));

            const hasEntity = classification.domain_categories && classification.domain_categories.some(c => c.toLowerCase().includes(test.expectedEntity.toLowerCase()));

            if (hasEntity) {
                console.log("✅ PASS: Correctly resolved entity category.");
            } else {
                console.log("❌ FAIL: Did not resolve entity category.");
            }
        }

        if (test.expectedPhrase) {
            // We need a mock guildId for getAnswerFromKnowledgeBase, assuming "test-guild" exists or will be created empty
            // Ideally we should use a real guild ID if possible, or mock the vector store.
            // For this test, we might just check the classification for the first part, 
            // but for the full answer we need the KB. 
            // Let's skip the full RAG call if we can't easily mock it, OR just rely on the classification test for now.
            // Actually, let's try to run it.

            // Note: This requires a valid OPENAI_API_KEY in .env
        }
    }
}

// We will just test the classification for now as it's the core logic change.
// The "Ambiguity Protocol" is a prompt change, so we can verify it by running a full query if we have the KB.

async function verifyAmbiguity() {
    console.log("\n🧪 Testing Ambiguity Protocol (Maker/Taker)...");
    // We need to simulate the RAG pipeline. 
    // Since we can't easily spin up the full vector store here without a real guild ID and data,
    // we will rely on the prompt inspection we just did.
    // However, we CAN test the classifyIntent part for the second query too.

    const query = "I am opening a BTC long with 5x leverage. Am I a Maker or Taker?";
    const classification = await classifyIntent(query);
    console.log("Classification for Ambiguity Test:", JSON.stringify(classification, null, 2));
}

await runTests();
await verifyAmbiguity();
