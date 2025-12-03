import { getAnswerFromKnowledgeBase } from "./knowledge.js";
import dotenv from "dotenv";

dotenv.config();

const GUILD_ID = "1442306492857585747";

const questions = [
    "I am holding a Bitcoin position and a Gold position overnight. Do I pay the same type of fee for both?",
    "How much is the fee to close my trade if I hit my Take Profit?",
    "I opened a high-leverage stock trade and it closed itself before the market ended. Why?",
    "It's Saturday. Why can I trade ETH but not EUR/USD?",
    "If I buy Apple stock here, do I get dividends or own the share?",
    "Can I withdraw my profits in Gold or Stocks?",
    "If I get liquidated, what happens to the rest of my collateral?"
];

const mockCfg = {
    modRoleId: "123",
    projectName: "Ostium",
    botDescription: "Ostium Bot",
    systemPrompt: "You are a helpful assistant."
};

import fs from "fs";

async function runTests() {
    let output = "🔍 Running RAG Tests...\n\n";
    console.log("🔍 Running RAG Tests...\n");

    for (const q of questions) {
        console.log(`❓ Question: ${q}`);
        output += `❓ Question: ${q}\n`;
        const answer = await getAnswerFromKnowledgeBase(q, [], mockCfg, GUILD_ID);
        console.log(`💡 Answer: ${answer}\n-----------------------------------`);
        output += `💡 Answer: ${answer}\n-----------------------------------\n`;
    }
    fs.writeFileSync("results.txt", output);
    console.log("✅ Results written to results.txt");
}

runTests().catch(console.error);
