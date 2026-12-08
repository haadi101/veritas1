import * as langchain from "langchain";
console.log("Root exports:", Object.keys(langchain));

try {
    const agents = await import("langchain/agents");
    console.log("Agents exports:", Object.keys(agents));
} catch (e) {
    console.error("Failed to import langchain/agents:", e.message);
}
