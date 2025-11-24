import path from "path";
import fs from "fs";

const DATA_DIR = "./data";
export const USAGE_FILE = path.join(DATA_DIR, "usage.json");
export const WORKSPACES_FILE = path.join(DATA_DIR, "workspaces.json");
export const RULES_FILE = path.join(DATA_DIR, "rules.json");

// Load Project Config
function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }

export const PROJECT_CONFIG = readJSON("./config.json", {});
if (!PROJECT_CONFIG.discord) {
    console.error("🔴 Fatal: config.json missing or invalid.");
    process.exit(1);
}
