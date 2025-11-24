export function detectGreeting(text) {
    return /^(hi|hello|hey|gm|gmgm|good (morning|afternoon|evening))\b/i.test((text || "").trim());
}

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

    for (const chunk of chunks) {
        await channel.send({ content: chunk, allowedMentions: { parse: [] } });
        await new Promise(r => setTimeout(r, 500));
    }
}
