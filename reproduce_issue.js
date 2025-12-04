import { getAnswerFromKnowledgeBase } from "./knowledge.js";
import "dotenv/config";
import fs from "fs";
import path from "path";

// 1. Find a valid Guild ID
const kbDir = "./data/knowledge_bases";
let guildId;
if (fs.existsSync(kbDir)) {
    const dirs = fs.readdirSync(kbDir).filter(f => fs.statSync(path.join(kbDir, f)).isDirectory());
    if (dirs.length > 0) {
        guildId = dirs[0];
        console.log(`🔍 Found Guild ID: ${guildId}`);
    }
}

if (!guildId) {
    console.error("❌ No knowledge base found in ./data/knowledge_bases");
    process.exit(1);
}

// 2. Load Config
const config = JSON.parse(fs.readFileSync("./config.json", "utf8"));
// SIMULATE OLD STATE: Remove expansionPrompt to see if it fails
delete config.ai.expansionPrompt;

// 3. Run Test Queries
const queries = [
    "How much does it cost to ape into a Gold position?",
    "What is the trading fee for Oil?",
];

async function runTests() {
    const logStream = fs.createWriteStream("reproduce_log.txt", { flags: 'w' });
    const log = (msg) => {
        console.log(msg);
        logStream.write(msg + "\n");
    };

    log("🧪 Starting RAG Debugging...\n");

    for (const query of queries) {
        log(`\n❓ Question: "${query}"`);
        try {
            // Capture console.log from knowledge.js by overriding it temporarily? 
            // Too complex. I'll just rely on the return value for now.
            // But I need the retrieved chunks.
            // I'll modify knowledge.js to return chunks or log to a file too?
            // No, I'll just trust that I can read the console output if I run it without redirection and capture it via tool.

            const answer = await getAnswerFromKnowledgeBase(query, [], config, guildId);
            log(`🤖 Answer: ${answer}`);
        } catch (e) {
            log(`🔴 Error: ${e.message}`);
        }
    }
    logStream.end();
}

runTests();
