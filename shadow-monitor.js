/**
 * shadow-monitor.js - Godlike 4-Lane Traffic Router v2
 * 
 * Architecture:
 * 1. Intent Check: Compare to UNIVERSAL_INTENTS (help-seeking patterns)
 * 2. Topic Check: Compare to project's vectorStore (KB relevance)
 * 3. Route to appropriate lane based on confidence
 * 
 * This prevents "Topic vs Intent Confusion" - bot only responds to
 * help-seeking messages, not casual mentions of topics.
 * 
 * Redis is OPTIONAL - falls back to setTimeout if not available.
 */

import { OpenAIEmbeddings } from '@langchain/openai';
import OpenAI from 'openai';

// Dynamic import for ioredis (optional dependency)
let Redis = null;
try {
    Redis = (await import('ioredis')).default;
} catch (e) {
    console.log('[SHADOW] ioredis not installed - using setTimeout fallback');
}

// Instantiate OpenAI client for Judge Lane
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

// --- UNIVERSAL INTENTS (Help-Seeking Patterns) ---
// These are INTENT patterns, not topics. They detect "I need help" signals.
const UNIVERSAL_INTENTS = [
    // Direct help requests
    "I need help",
    "Can someone help",
    "Help please",
    "Need assistance",

    // Questions patterns (without specific topics)
    "How do I",
    "How can I",
    "Where do I",
    "Where can I",
    "What is the",
    "What are the",
    "When is",
    "When does",
    "Why is",
    "Why does",
    "Is there a way to",
    "Can I",
    "Do I need to",

    // Problem signals
    "Not working",
    "Doesn't work",
    "Can't find",
    "Unable to",
    "Error",
    "Failed",
    "Stuck",
    "Issue with",
    "Problem with",

    // Confusion signals
    "I don't understand",
    "Confused about",
    "What does this mean",
    "Is this correct",
    "Am I doing this right",

    // Request patterns
    "Can you explain",
    "Could you help",
    "Please tell me",
    "Looking for",
    "Trying to find",

    // --- CAVEMAN TIER (Short slang, no context) ---
    // These catch ultra-short help requests that lack grammar
    "wen",
    "contract?",
    "link?",
    "cant buy",
    "can't buy",
    "plz fix",
    "pls help",
    "is this safe",
    "is it safe",
    "how buy",
    "where buy",
    "wen airdrop",
    "wen launch",
    "need help",
    "doesnt work",
    "not work",

    // Location/Restriction patterns
    "which country",
    "is allowed",
    "is restricted",
    "is available",
    "can i use",
    "supported countries",

    // Sentence Anchors (Better match for long queries)
    "is the service restricted in my country",
    "list of restricted countries",
    "where can i use this service",
    "is this available in my region"
];

// --- Configuration ---
const THRESHOLDS = {
    INTENT: 0.82,      // Minimum intent similarity to proceed
    JUDGE: 0.72,       // [HYBRID] Judge Lane threshold (ambiguous)
    TOPIC_HIGH: 0.85,  // High KB confidence (Fast/Medium lanes)
    TOPIC_LOW: 0.70    // Minimum KB confidence (Slow lane)
};

const TTL = {
    FAST: 3,       // 3 seconds (support channels)
    MEDIUM: 20,    // 20 seconds (general, high confidence)
    SLOW: 300      // 5 minutes (shadow mode)
};

/**
 * [HYBRID] The Judge Lane Check
 * Uses cheap LLM (gpt-4o-mini) to classify ambiguous messages.
 * Cost: ~$0.0001 per call.
 */
async function askJudgeLLM(content) {
    try {
        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
                { role: "system", content: "Is the following user message a request for help, support, or information? Answer ONLY with 'YES' or 'NO'." },
                { role: "user", content: content }
            ],
            max_tokens: 1, // Forces "YES" or "NO"
            temperature: 0
        });

        const answer = completion.choices[0].message.content.trim().toUpperCase();
        const isSupport = answer.includes("YES");

        if (isSupport) {
            console.log(`[Judge Lane] ⚖️ Verdict: SUPPORT (${answer})`);
        } else {
            console.log(`[Judge Lane] ⚖️ Verdict: IGNORE (${answer})`);
        }

        return isSupport;
    } catch (err) {
        console.error('[Judge Lane] LLM Failed:', err.message);
        return false; // Fail safe (don't spam if API down)
    }
}

// --- State ---
let redis = null;
let redisSubscriber = null;
let cachedIntentVectors = null;
let embeddings = null;
let shadowChannels = new Map(); // Map<guildId, Set<channelId>>
let ragCallback = null;
let botClient = null;

/**
 * Initialize the Shadow Monitor
 */
export async function initShadowMonitor({ redisUrl, onTriggerRAG, workspaces, vectorStores }) {
    if (!redisUrl) {
        console.log('[SHADOW] No REDIS_URL - Shadow Monitor disabled (will use setTimeout fallback)');
    }

    try {
        // Connect to Redis (optional - requires ioredis to be installed)
        if (redisUrl && Redis) {
            redis = new Redis(redisUrl, {
                maxRetriesPerRequest: 3,
                retryDelayOnFailover: 100,
                lazyConnect: true
            });

            await redis.connect();

            // Subscriber for key expiry events
            redisSubscriber = new Redis(redisUrl);
            await redisSubscriber.connect();

            // Enable keyspace notifications
            try {
                await redis.config('SET', 'notify-keyspace-events', 'Ex');
            } catch (e) {
                console.log('[SHADOW] Could not set keyspace notifications (might need Redis admin)');
            }

            await redisSubscriber.subscribe('__keyevent@0__:expired');

            redisSubscriber.on('message', async (channel, key) => {
                if (key.startsWith('shadow:')) {
                    await handleExpiredTrap(key);
                }
            });

            console.log('[SHADOW] ✅ Redis connected');
        }

        // Pre-embed UNIVERSAL INTENTS (CRITICAL for performance)
        embeddings = new OpenAIEmbeddings({
            model: 'text-embedding-3-small'
        });
        cachedIntentVectors = await embeddings.embedDocuments(UNIVERSAL_INTENTS);
        console.log(`[SHADOW] ✅ Pre-embedded ${UNIVERSAL_INTENTS.length} universal intents`);

        // Load shadow channels from workspaces
        for (const [guildId, config] of Object.entries(workspaces || {})) {
            if (config.shadowChannels?.length > 0) {
                shadowChannels.set(guildId, new Set(config.shadowChannels));
            }
        }

        ragCallback = onTriggerRAG;

        // Store reference to vectorStores for topic check
        global._shadowVectorStores = vectorStores;

        console.log('[SHADOW] ✅ Shadow Monitor initialized');
        return true;
    } catch (err) {
        console.error('[SHADOW] ❌ Failed to initialize:', err.message);
        return false;
    }
}

/**
 * Check if Shadow Monitor is active for a channel
 */
export function isShadowChannel(guildId, channelId) {
    return shadowChannels.get(guildId)?.has(channelId) || false;
}

/**
 * Add a channel to Shadow Monitor
 */
export function addShadowChannel(guildId, channelId) {
    if (!shadowChannels.has(guildId)) {
        shadowChannels.set(guildId, new Set());
    }
    shadowChannels.get(guildId).add(channelId);
}

/**
 * Remove a channel from Shadow Monitor
 */
export function removeShadowChannel(guildId, channelId) {
    shadowChannels.get(guildId)?.delete(channelId);
}

/**
 * Get all shadow channels for a guild
 */
export function getShadowChannels(guildId) {
    return Array.from(shadowChannels.get(guildId) || []);
}

/**
 * Calculate cosine similarity between two vectors
 */
function cosineSimilarity(a, b) {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Step B.2: Intent Check - Is this a help-seeking message?
 */
async function checkIntent(content) {
    if (!cachedIntentVectors || !embeddings) return 0;

    try {
        const queryVector = await embeddings.embedQuery(content);

        // Find max similarity across all universal intents
        let maxSim = 0;
        for (const intentVector of cachedIntentVectors) {
            const sim = cosineSimilarity(queryVector, intentVector);
            if (sim > maxSim) maxSim = sim;
        }

        return maxSim;
    } catch (err) {
        console.error('[SHADOW] Intent check failed:', err.message);
        return 0;
    }
}

/**
 * Step B.3: Topic Check - Can we answer this from KB?
 */
async function checkTopic(content, guildId) {
    const vectorStores = global._shadowVectorStores;
    if (!vectorStores) return 0;

    const store = vectorStores.get(guildId);
    if (!store) return 0;

    try {
        // Get similarity score from vectorStore
        const results = await store.similaritySearchWithScore(content, 1);
        if (results.length === 0) return 0;

        const [doc, distance] = results[0];

        // FAISS returns distance (lower = better), convert to similarity
        // For cosine distance: similarity = 1 - distance
        // For L2 distance: similarity ≈ 1 / (1 + distance)
        const similarity = 1 / (1 + distance);

        return similarity;
    } catch (err) {
        console.error('[SHADOW] Topic check failed:', err.message);
        return 0;
    }
}

/**
 * Store pending messages for Janitor phase
 */
const pendingMessages = new Map();

/**
 * The Godlike Router - Main entry point
 * Returns true if message was handled by Shadow Monitor
 */
export async function handleShadowMessage(msg, client, triggerRAG) {
    const guildId = msg.guild?.id;

    // Store client reference for Janitor
    botClient = client;

    // Skip if not a shadow channel
    if (!isShadowChannel(guildId, msg.channel.id)) {
        return false; // Let normal handler process it
    }

    // =========================================
    // STEP 1: ULTRA-FAST LANE (The "Red Phone")
    // =========================================
    const isDirectMention = msg.mentions.has(client.user.id);
    if (isDirectMention) {
        console.log(`[SHADOW] Ultra-Fast Lane: @mention detected`);
        await triggerRAG(msg);
        return true;
    }

    // =========================================
    // STEP 2: THE PARANOID DUMB FILTER
    // =========================================

    // 2.1: Ignore bots
    if (msg.author.bot) return true;

    // 2.2: Ignore ultra-short messages (gm, ok)
    // Relaxed to < 3 to allow "wen", "fix", "buy" (3 chars)
    if (msg.content.length < 3) {
        console.log(`[SHADOW] Dumb Filter: Too short (${msg.content.length} chars)`);
        return true;
    }

    // =========================================
    // STEP 3: THE ROUTER (Intent vs Topic)
    // =========================================

    // B.2: INTENT CHECK - Is this help-seeking?
    const intentScore = await checkIntent(msg.content);
    console.log(`[SHADOW] Intent Score: ${(intentScore * 100).toFixed(1)}%`);

    // [HYBRID ROUTER]
    let proceedToTopic = false;

    // LANE A: Fast Lane (Vector Match)
    if (intentScore >= THRESHOLDS.INTENT) {
        proceedToTopic = true;
    }
    // LANE B: Judge Lane (Ambiguous Safety Net)
    else if (intentScore >= THRESHOLDS.JUDGE) {
        console.log(`[Judge Lane] Ambiguous (${intentScore.toFixed(2)}). Asking LLM...`);
        const isSupport = await askJudgeLLM(msg.content);
        if (isSupport) {
            proceedToTopic = true;
            // Bump score artificially to pass downstream checks if needed
        }
    }
    // LANE C: Trash
    else {
        console.log(`[SHADOW] Below Judge threshold (${THRESHOLDS.JUDGE}) - ignoring`);
    }

    if (!proceedToTopic) {
        return true; // Not help-seeking, ignore
    }

    // B.3: TOPIC CHECK - Can we answer from KB?
    const topicScore = await checkTopic(msg.content, guildId);
    console.log(`[SHADOW] Topic Score: ${(topicScore * 100).toFixed(1)}%`);

    if (topicScore < THRESHOLDS.TOPIC_LOW) {
        console.log(`[SHADOW] Below topic threshold (${THRESHOLDS.TOPIC_LOW}) - ignoring`);
        return true; // Can't help with this, ignore
    }

    // =========================================
    // STEP C: THE 4-LANE TRAFFIC SYSTEM
    // =========================================

    const isSupportChannel = ['help', 'support', 'ticket', 'ask', 'questions'].some(
        c => msg.channel.name.toLowerCase().includes(c)
    );

    // Store message data for later
    const msgData = {
        guildId: guildId,
        channelId: msg.channel.id,
        messageId: msg.id,
        authorId: msg.author.id,
        content: msg.content
    };

    // LANE 2: FAST (High Topic Score + Support Channel)
    if (topicScore > THRESHOLDS.TOPIC_HIGH && isSupportChannel) {
        console.log(`[SHADOW] Fast Lane: 3s delay (support channel)`);
        setTimeout(() => triggerRAG(msg), TTL.FAST * 1000);
        return true;
    }

    // LANE 3: MEDIUM (High Topic Score + General Channel)
    if (topicScore > THRESHOLDS.TOPIC_HIGH && !isSupportChannel) {
        console.log(`[SHADOW] Medium Lane: 20s delay (general channel)`);
        await trapMessage(msgData, TTL.MEDIUM, triggerRAG, msg);
        return true;
    }

    // LANE 4: SLOW (Lower Topic Score = Shadow Mode)
    console.log(`[SHADOW] Slow Lane: 300s delay (shadow mode)`);
    await trapMessage(msgData, TTL.SLOW, triggerRAG, msg);
    return true;
}

/**
 * Trap a message in Redis (or setTimeout fallback)
 */
async function trapMessage(msgData, ttl, triggerRAG, originalMsg) {
    const key = `shadow:${msgData.guildId}:${msgData.channelId}:${msgData.messageId}`;
    pendingMessages.set(key, { msgData, triggerRAG, originalMsg });

    if (redis) {
        // Use Redis for distributed timer
        await redis.set(key, JSON.stringify(msgData), 'EX', ttl);
    } else {
        // Fallback to setTimeout (single instance only)
        setTimeout(async () => {
            await handleExpiredTrap(key);
        }, ttl * 1000);
    }
}

/**
 * Handle expired Redis key (Janitor phase)
 */
async function handleExpiredTrap(key) {
    console.log(`[SHADOW] Janitor: Key expired - ${key}`);

    try {
        // Get stored data
        const pending = pendingMessages.get(key);
        pendingMessages.delete(key);

        if (!pending) {
            console.log('[SHADOW] Janitor: No pending data found');
            return;
        }

        const { msgData, triggerRAG, originalMsg } = pending;

        // SAFETY CHECK: Fetch last message
        const channel = botClient?.channels?.cache.get(msgData.channelId) ||
            await botClient?.channels?.fetch(msgData.channelId).catch(() => null);

        if (!channel) {
            console.log('[SHADOW] Janitor: Channel not found');
            return;
        }

        const recentMessages = await channel.messages.fetch({ limit: 1 });
        const lastMsg = recentMessages.first();

        // If chat is active (message within last 10s), abort
        if (lastMsg && Date.now() - lastMsg.createdTimestamp < 10000) {
            console.log('[SHADOW] Janitor: Chat active - aborting');
            return;
        }

        // Check if user said "nevermind" etc
        const userMessages = await channel.messages.fetch({ limit: 5 });
        const resolved = userMessages.some(m =>
            m.author.id === msgData.authorId &&
            m.createdTimestamp > originalMsg?.createdTimestamp &&
            /nevermind|nvm|fixed|solved|got it|figured|thanks|thank you/i.test(m.content)
        );

        if (resolved) {
            console.log('[SHADOW] Janitor: User resolved - aborting');
            return;
        }

        // Trigger RAG response
        console.log('[SHADOW] Janitor: Triggering delayed RAG response');

        if (triggerRAG && originalMsg) {
            await triggerRAG(originalMsg);
        } else if (ragCallback?.trigger) {
            await ragCallback.trigger(msgData);
        }

    } catch (err) {
        console.error('[SHADOW] Janitor error:', err.message);
    }
}

/**
 * Cleanup on shutdown
 */
export async function shutdownShadowMonitor() {
    await redis?.quit();
    await redisSubscriber?.quit();
    console.log('[SHADOW] Shutdown complete');
}
