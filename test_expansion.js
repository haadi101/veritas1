import { expandQuery } from "./knowledge.js";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config();

const config = JSON.parse(fs.readFileSync("./config.json", "utf8"));

async function runTest() {
    console.log("🧪 Starting Query Expansion Tests...\n");

    // Test Case 1: Finance Query
    const financeQuery = "How much to trade Oil?";
    console.log(`1️⃣  Testing Finance Query: "${financeQuery}"`);
    const financeResult = await expandQuery(financeQuery, config);
    console.log("   Output:", financeResult);
    if (financeResult.some(t => t.includes("CL") || t.includes("WTI") || t.includes("Crude"))) {
        console.log("   ✅ PASS: Found relevant finance terms.\n");
    } else {
        console.log("   ⚠️  WARNING: Did not find expected finance terms.\n");
    }

    // Test Case 2: Non-Finance Query
    const nonFinanceQuery = "How do I reset my password?";
    console.log(`2️⃣  Testing Non-Finance Query: "${nonFinanceQuery}"`);
    const nonFinanceResult = await expandQuery(nonFinanceQuery, config);
    console.log("   Output:", nonFinanceResult);
    if (nonFinanceResult.some(t => t.includes("CL") || t.includes("USD"))) {
        console.log("   ❌ FAIL: Hallucinated finance terms.\n");
    } else {
        console.log("   ✅ PASS: No finance hallucinations.\n");
    }
}

runTest();
