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

async function verifyRetrievalCollapse() {
    let output = "";
    const log = (msg) => { console.log(msg); output += msg + "\n"; };

    log("🔍 STARTING RETRIEVAL COLLAPSE VERIFICATION...\n");

    // TEST 1: VAULT (Previously Failed)
    log("### TEST 1: Vault Retrieval");
    log("Query: 'How much is the fee to withdraw from the Vault?'");
    log("Expected Section: Overview > Vault");

    const a1 = await getAnswerFromKnowledgeBase("How much is the fee to withdraw from the Vault?", [], cfg, "123456");
    log("\nFINAL ANSWER:\n" + a1 + "\n");

    // TEST 2: DAY TRADING (Previously Failed)
    log("### TEST 2: Day Trading Rules");
    log("Query: 'What happens to TSLA trade at 3:45 PM?'");
    log("Expected Section: Stocks: Day Trading");

    const a2 = await getAnswerFromKnowledgeBase("What happens to TSLA trade at 3:45 PM?", [], cfg, "123456");
    log("\nFINAL ANSWER:\n" + a2 + "\n");

    // TEST 3: MAKER/TAKER (Previously Failed Logic)
    log("### TEST 3: Maker/Taker Logic");
    log("Query: 'I am opening a BTC long with 5x leverage. Am I a Maker or Taker?'");
    log("Expected Logic: 5x <= 20x AND reduces skew -> Maker");

    const a3 = await getAnswerFromKnowledgeBase("I am opening a BTC long with 5x leverage. Am I a Maker or Taker?", [], cfg, "123456");
    log("\nFINAL ANSWER:\n" + a3 + "\n");

    fs.writeFileSync('retrieval_verification.txt', output);
    console.log("✅ Verification complete. Report saved to retrieval_verification.txt");
}

verifyRetrievalCollapse();
