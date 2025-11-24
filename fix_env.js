import fs from 'fs';
const envPath = './.env';
const ownerId = '1072128967898824725';

try {
    let content = fs.readFileSync(envPath, 'utf8');
    if (!content.includes('OWNER_ID=')) {
        fs.appendFileSync(envPath, `\nOWNER_ID=${ownerId}`);
        console.log("✅ Appended OWNER_ID to .env");
    } else {
        console.log("⚠️ OWNER_ID already exists in .env");
    }
} catch (err) {
    console.error("❌ Error:", err);
}
