import path from "path";
import fs from "fs";

const DATA_DIR = "./data";
export const USAGE_FILE = path.join(DATA_DIR, "usage.json");
export const WORKSPACES_FILE = path.join(DATA_DIR, "workspaces.json");
export const RULES_FILE = path.join(DATA_DIR, "rules.json");

// Load Project Config
function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }

export const PROJECT_CONFIG = readJSON("./config.json", {});

// Override with Environment Variables
if (process.env.DISCORD_TOKEN) PROJECT_CONFIG.discord.token = process.env.DISCORD_TOKEN;
if (process.env.DISCORD_CLIENT_ID) PROJECT_CONFIG.discord.clientId = process.env.DISCORD_CLIENT_ID;
if (process.env.GUILD_ID) PROJECT_CONFIG.discord.guildId = process.env.GUILD_ID;
if (process.env.SUPPORT_CHANNEL_ID) PROJECT_CONFIG.discord.supportChannelId = process.env.SUPPORT_CHANNEL_ID;
if (process.env.MOD_ROLE_ID) PROJECT_CONFIG.discord.modRoleId = process.env.MOD_ROLE_ID;
if (process.env.ADMIN_ROLE_ID) PROJECT_CONFIG.discord.adminRoleId = process.env.ADMIN_ROLE_ID;

// Default Branding Overrides
if (process.env.DEFAULT_BOT_NAME) PROJECT_CONFIG.ai.botName = process.env.DEFAULT_BOT_NAME;
if (process.env.DEFAULT_PROJECT_NAME) PROJECT_CONFIG.projectName = process.env.DEFAULT_PROJECT_NAME;
if (process.env.DEFAULT_BOT_DESCRIPTION) PROJECT_CONFIG.ai.description = process.env.DEFAULT_BOT_DESCRIPTION;

if (!PROJECT_CONFIG.discord) {
    console.error("🔴 Fatal: config.json missing or invalid.");
    process.exit(1);
}
