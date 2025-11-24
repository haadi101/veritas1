import "dotenv/config";
import { google } from "googleapis";
import fs from "fs";

function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }

try {
    const auth = new google.auth.GoogleAuth({
        credentials: process.env.GOOGLE_CREDENTIALS_JSON
            ? JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON)
            : readJSON("./credentials.json", {}),
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    const sheets = google.sheets({ version: "v4", auth });
    console.log("✅ Google Sheets initialized.");
} catch (e) {
    console.error("❌ Google Sheets init failed:", e);
}
