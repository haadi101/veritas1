// cleanup-commands.js
// Run this once to clear all duplicate commands, then restart the bot

import "dotenv/config";
import { REST, Routes, Client, GatewayIntentBits } from "discord.js";

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = "1420405309515497555";

async function clearAllCommands() {
    const rest = new REST({ version: "10" }).setToken(TOKEN);

    console.log("========================================");
    console.log("COMMAND CLEANUP UTILITY");
    console.log("========================================\n");
    console.log(`CLIENT_ID: ${CLIENT_ID}`);
    console.log(`GUILD_ID: ${GUILD_ID}`);

    // 1. Clear GLOBAL commands first
    console.log("\n--- GLOBAL COMMANDS ---");
    try {
        const globalCommands = await rest.get(Routes.applicationCommands(CLIENT_ID));
        console.log(`Found ${globalCommands.length} global commands`);

        if (globalCommands.length > 0) {
            await rest.put(Routes.applicationCommands(CLIENT_ID), { body: [] });
            console.log("✅ Cleared all GLOBAL commands");
        } else {
            console.log("No global commands to clear");
        }
    } catch (err) {
        console.error("Error clearing global commands:", err.message);
    }

    // 2. Clear GUILD commands
    console.log("\n--- GUILD COMMANDS ---");
    try {
        const guildCommands = await rest.get(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID));
        console.log(`Found ${guildCommands.length} guild commands`);

        if (guildCommands.length > 0) {
            await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: [] });
            console.log("✅ Cleared all GUILD commands");
        } else {
            console.log("No guild commands to clear");
        }
    } catch (err) {
        console.error("Error clearing guild commands:", err.message);
    }

    console.log("\n========================================");
    console.log("CLEANUP COMPLETE!");
    console.log("========================================");
    console.log("\nNext steps:");
    console.log("1. Restart your bot on Render");
    console.log("2. Wait 1-2 minutes for Discord to update");
    console.log("3. Commands will appear once (not duplicated)");
}

clearAllCommands();
