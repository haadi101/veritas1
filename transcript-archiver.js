import fs from 'fs';
import path from 'path';
import { createGzip } from 'zlib';
import { pipeline } from 'stream/promises';

const TRANSCRIPT_DIR = './data/transcripts';
const ARCHIVE_DIR = './data/archives';
const DAYS_BEFORE_COMPRESSION = 7; // Compress transcripts older than 7 days
const DAYS_BEFORE_ARCHIVE = 90; // Move to cold storage after 90 days

/**
 * Compresses old transcript folders to .tar.gz
 * Reduces storage by ~90% (text compresses extremely well)
 */
export async function compressOldTranscripts() {
    if (!fs.existsSync(TRANSCRIPT_DIR)) return;

    const now = Date.now();
    const cutoffDate = new Date(now - DAYS_BEFORE_COMPRESSION * 24 * 60 * 60 * 1000);

    const folders = fs.readdirSync(TRANSCRIPT_DIR);

    for (const folder of folders) {
        const folderPath = path.join(TRANSCRIPT_DIR, folder);
        const stat = fs.statSync(folderPath);

        if (!stat.isDirectory()) continue;

        const folderDate = new Date(folder); // Assumes YYYY-MM-DD format

        if (folderDate < cutoffDate) {
            await compressFolder(folderPath, folder);
        }
    }
}

async function compressFolder(folderPath, folderName) {
    if (!fs.existsSync(ARCHIVE_DIR)) {
        fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    }

    const archivePath = path.join(ARCHIVE_DIR, `${folderName}.txt.gz`);

    // Skip if already compressed
    if (fs.existsSync(archivePath)) return;

    try {
        // Combine all transcripts into one file
        const files = fs.readdirSync(folderPath);
        let combined = `ARCHIVE: ${folderName}\n${'='.repeat(80)}\n\n`;

        for (const file of files) {
            if (!file.endsWith('.txt')) continue;
            const content = fs.readFileSync(path.join(folderPath, file), 'utf-8');
            combined += `\n${'='.repeat(80)}\nFILE: ${file}\n${'='.repeat(80)}\n${content}\n`;
        }

        // Compress using gzip
        const input = Buffer.from(combined);
        const gzip = createGzip({ level: 9 }); // Maximum compression
        const output = fs.createWriteStream(archivePath);

        await pipeline(
            async function* () { yield input; },
            gzip,
            output
        );

        // Delete original folder after successful compression
        fs.rmSync(folderPath, { recursive: true, force: true });

        console.log(`📦 Compressed ${folderName}: ${files.length} transcripts → ${archivePath}`);
    } catch (err) {
        console.error(`❌ Failed to compress ${folderName}:`, err.message);
    }
}

/**
 * Run this periodically (e.g., daily via cron or setInterval)
 */
export function startArchiver() {
    // Run immediately on startup
    compressOldTranscripts();

    // Run daily at 3 AM
    const runDaily = () => {
        const now = new Date();
        const next3AM = new Date(now);
        next3AM.setHours(3, 0, 0, 0);

        if (next3AM <= now) {
            next3AM.setDate(next3AM.getDate() + 1);
        }

        const msUntil3AM = next3AM - now;

        setTimeout(() => {
            compressOldTranscripts();
            setInterval(compressOldTranscripts, 24 * 60 * 60 * 1000); // Every 24 hours
        }, msUntil3AM);
    };

    runDaily();
    console.log('📦 Transcript archiver started (compresses folders older than 7 days)');
}
