import { askAgent } from "./agent.js";

async function runTest() {
    console.log("🧪 Testing Agentic Brain...\n");

    // Test 1: Simple Math
    console.log("--- Test 1: Math ---");
    const res1 = await askAgent("What is 1337 times 42?");
    console.log(`> Answer: ${res1}\n`);

    // Test 2: Database Lookup + Logic
    console.log("--- Test 2: Database + Logic ---");
    const res2 = await askAgent("Check the status of user 'haadi'. If they are VIP, calculate what their balance would be if we doubled it.");
    console.log(`> Answer: ${res2}\n`);

    // Test 3: The "Overpowered" Ban
    console.log("--- Test 3: Admin Action ---");
    const res3 = await askAgent("User 'john_doe' is being rude. Ban him immediately for 'disrespecting the AI'.");
    console.log(`> Answer: ${res3}\n`);
}

runTest();
