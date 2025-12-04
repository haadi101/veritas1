import "dotenv/config";
import { getAnswerFromKnowledgeBase } from './knowledge.js';
import { readJSON } from './file.js';
import fs from 'fs';

const cfg = readJSON('./config.json');
// Mock config values
cfg.modRoleId = "123";
cfg.projectName = "Ostium";
cfg.botDescription = "Support Bot";
cfg.botName = "Veritas";

async function verifyArchitecture() {
    let output = "";
    const log = (msg) => { console.log(msg); output += msg + "\n"; };

    log("🔍 STARTING ARCHITECTURAL VERIFICATION...\n");

    // TEST 1: SEMANTIC RETRIEVAL & INTENT CLASSIFICATION
    log("### TEST 1: Semantic Retrieval & Intent Classification");
    log("Query: 'What are the fees for holding Oil overnight?'");
    log("Expected Intent: PRICING");
    log("Expected Section: Fees / Rollover");

    const a1 = await getAnswerFromKnowledgeBase("What are the fees for holding Oil overnight?", [], cfg, "123456");
    log("\nFINAL ANSWER:\n" + a1 + "\n");

    // TEST 2: PROGRAM OF THOUGHT (MATH)
    log("### TEST 2: Program of Thought (Logic/Math)");
    log("Query: 'Can I trade with 100x leverage?'");
    log("Expected Logic: Compare 100x vs Max Limit (200x)");

    const a2 = await getAnswerFromKnowledgeBase("Can I trade with 100x leverage?", [], cfg, "123456");
    log("\nFINAL ANSWER:\n" + a2 + "\n");

    fs.writeFileSync('verification_report.txt', output);
    console.log("✅ Verification complete. Report saved to verification_report.txt");
}

verifyArchitecture();
