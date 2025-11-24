import "dotenv/config";
try {
    await import("./knowledge.js");
    console.log("✅ Imported knowledge.js successfully");
} catch (e) {
    console.error("❌ Failed to import knowledge.js:", e);
}
