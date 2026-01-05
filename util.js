import { setTimeout } from 'timers/promises';

// ================= 🛡️ GLOBAL RATE LIMITER =================
// Throttles ALL outgoing Discord messages to ~40 req/sec safe zone
// Prevents Cloudflare 1-hour bans during traffic spikes
const queue = [];
let processing = false;

async function processQueue() {
    if (processing || queue.length === 0) return;
    processing = true;

    while (queue.length > 0) {
        const { fn, resolve, reject } = queue.shift();
        try {
            const res = await fn();
            resolve(res);
        } catch (e) {
            reject(e);
        }
        // Force 25ms gap between EVERY Discord API call (~40 req/sec)
        await setTimeout(25);
    }

    processing = false;
}

/**
 * Queue a Discord API call to prevent rate limiting.
 * Use for: channel.send(), channel.sendTyping(), ticket.send()
 * DO NOT use for: interaction.reply(), interaction.deferReply() (3-second timeout)
 * 
 * @param {Function} fn - Async function that makes the API call
 * @returns {Promise} - Resolves with the API call result
 */
export function queuedSend(fn) {
    return new Promise((resolve, reject) => {
        queue.push({ fn, resolve, reject });
        processQueue();
    });
}

// =============================================================

export function detectGreeting(text) {
    return /^(hi|hello|hey|gm|gmgm|good (morning|afternoon|evening))\b/i.test((text || "").trim());
}

/**
 * Smart message sender that handles Discord's 2000 char limit.
 * Automatically splits long messages and queues each chunk.
 * 
 * @param {TextChannel} channel - Discord channel to send to
 * @param {string} text - The message text (can be very long)
 */
export async function sendSmart(channel, text) {
    if (!text) return;
    const MAX = 1950;
    const chunks = [];
    let curr = "";

    for (const line of text.split("\n")) {
        if ((curr + "\n" + line).length > MAX) {
            if (curr) { chunks.push(curr); curr = ""; }
            if (line.length > MAX) {
                let words = line.split(" ");
                let sub = "";
                for (const w of words) {
                    if ((sub + " " + w).length > MAX) { chunks.push(sub); sub = w; }
                    else sub = sub ? sub + " " + w : w;
                }
                if (sub) curr = sub;
            } else {
                curr = line;
            }
        } else {
            curr = curr ? curr + "\n" + line : line;
        }
    }
    if (curr) chunks.push(curr);

    // 🛡️ [FIX] WRAPPED IN QUEUE - prevents rate limiting
    for (const chunk of chunks) {
        await queuedSend(() => channel.send({ content: chunk, allowedMentions: { parse: [] } }));
    }
}
