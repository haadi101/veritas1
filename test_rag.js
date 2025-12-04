import "dotenv/config";
import { getAnswerFromKnowledgeBase } from './knowledge.js';
import { readJSON } from './file.js';

const cfg = readJSON('./config.json');
// Mock config values that might be missing or dynamic
cfg.modRoleId = "123";
cfg.projectName = "Ostium";
cfg.botDescription = "Support Bot";
cfg.botName = "Veritas";

import fs from 'fs';

async function test() {
    let output = "";
    const log = (msg) => { console.log(msg); output += msg + "\n"; };

    log("--- TEST 1: Holding Costs (Retrieval Check) ---");
    const q1 = "What are the fees for holding Oil overnight?";
    const a1 = await getAnswerFromKnowledgeBase(q1, [], cfg, "123456");
    log("\nANSWER 1:\n" + a1);

    log("\n\n--- TEST 2: Logic Check (Math) ---");
    const q2 = "Can I trade Oil with 50x leverage?";
    const a2 = await getAnswerFromKnowledgeBase(q2, [], cfg, "123456");
    log("\nANSWER 2:\n" + a2);

    fs.writeFileSync('test_output.txt', output);
}

test();
