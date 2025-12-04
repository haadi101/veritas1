import fs from 'fs';

const path = './data/workspaces.json';

if (!fs.existsSync(path)) {
    console.log("❌ workspaces.json not found");
    process.exit(0);
}

const workspaces = JSON.parse(fs.readFileSync(path, 'utf8'));
const guildId = "1442233822203613432"; // The OTHER guild ID seen in logs

console.log(`🔍 Checking Guild ${guildId}...`);
if (workspaces[guildId]) {
    console.log("✅ Found entry in workspaces.json");
    if (workspaces[guildId].systemPrompt) {
        console.log("⚠️  HAS SYSTEM PROMPT OVERRIDE:");
        console.log(workspaces[guildId].systemPrompt.slice(0, 200) + "...");
    } else {
        console.log("✅ No system prompt override (uses global).");
    }
} else {
    console.log("❌ No entry in workspaces.json (uses global defaults).");
}

console.log("\n--- All Guilds with Overrides ---");
for (const [gid, ws] of Object.entries(workspaces)) {
    if (ws.systemPrompt) {
        console.log(`- ${gid}: Has override`);
    }
}
