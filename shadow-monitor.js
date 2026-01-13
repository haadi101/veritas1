/**
 * shadow-monitor.js - Godlike 4-Lane Traffic Router
 * 
 * Implements passive-aggressive bot behavior:
 * - Ultra-Fast: @mentions = instant response
 * - Fast: High confidence + support channel = 3s delay
 * - Medium: High confidence + general = 20s Redis trap
 * - Slow: Medium confidence = 300s Redis trap
 * 
 * Requires: Redis with Keyspace Notifications enabled
 */

import Redis from 'ioredis';
import { OpenAIEmbeddings } from '@langchain/openai';

// --- Configuration ---
const TRIGGER_INTENTS = [
    "How do I buy?",
    "Contract address?",
    "When is airdrop?",
    "Where can I stake?",
    "What is the tokenomics?",
    "Is it safe?",
    "How to connect wallet?",
    "Where's the roadmap?",
    "What are the fees?",
    "How to claim rewards?"
];

const THRESHOLDS = {
    ULTRA_HIGH: 0.92,  // Fast/Medium lanes
    HIGH: 0.82         // Slow lane minimum
};

const TTL = {
    FAST: 3,       // 3 seconds (support channels)
    MEDIUM: 20,    // 20 seconds (general, high confidence)
    SLOW: 300      // 5 minutes (shadow mode)
};

// --- State ---
let redis = null;
let redisSubscriber = null;
let cachedIntentVectors = null;
let embeddings = null;
let shadowChannels = new Map(); // Map<guildId, Set<channelId>>
let ragCallback = null; // Function to trigger RAG response

/**
 * Initialize the Shadow Monitor
 * @param {Object} options
 * @param {string} options.redisUrl - Redis connection URL
 * @param {Function} options.onTriggerRAG - Callback to trigger RAG response
 * @param {Map} options.workspaces - Reference to workspaces config
 */
export async function initShadowMonitor({ redisUrl, onTriggerRAG, workspaces }) {
    if (!redisUrl) {
        console.log('[SHADOW] No REDIS_URL - Shadow Monitor disabled');
        return false;
    }

    try {
        // Connect to Redis
        redis = new Redis(redisUrl, {
            maxRetriesPerRequest: 3,
            retryDelayOnFailover: 100
        });

        // Subscriber for key expiry events
        redisSubscriber = new Redis(redisUrl);

        // Enable keyspace notifications and subscribe
        await redis.config('SET', 'notify-keyspace-events', 'Ex');
        await redisSubscriber.subscribe('__keyevent@0__:expired');

        redisSubscriber.on('message', async (channel, key) => {
            if (key.startsWith('shadow:')) {
                await handleExpiredTrap(key);
            }
        });

        // Pre-embed trigger intents (CRITICAL for performance)
        embeddings = new OpenAIEmbeddings({
            model: 'text-embedding-3-small'
        });
        cachedIntentVectors = await embeddings.embedDocuments(TRIGGER_INTENTS);
        console.log(`[SHADOW] ✅ Pre-embedded ${TRIGGER_INTENTS.length} trigger intents`);

        // Load shadow channels from workspaces
        for (const [guildId, config] of Object.entries(workspaces || {})) {
            if (config.shadowChannels?.length > 0) {
                shadowChannels.set(guildId, new Set(config.shadowChannels));
            }
        }

        ragCallback = onTriggerRAG;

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
 * Calculate similarity score against cached trigger intents
 */
async function calculateSimilarity(content) {
    if (!cachedIntentVectors) return 0;

    try {
        const queryVector = await embeddings.embedQuery(content);

        // Find max similarity across all trigger intents
        let maxSim = 0;
        for (const intentVector of cachedIntentVectors) {
            const sim = cosineSimilarity(queryVector, intentVector);
            if (sim > maxSim) maxSim = sim;
        }

        return maxSim;
    } catch (err) {
        console.error('[SHADOW] Similarity calculation failed:', err.message);
        return 0;
    }
}

/**
 * Store message data for later retrieval
 */
const pendingMessages = new Map();

/**
 * The Godlike Router - Main entry point
 * Returns true if message was handled by Shadow Monitor
 */
export async function handleShadowMessage(msg, client, triggerRAG) {
    // Skip if not a shadow channel
    if (!isShadowChannel(msg.guild?.id, msg.channel.id)) {
        return false; // Let normal handler process it
    }

    // 1. ULTRA-FAST: @mention bypasses ALL filters
    const isDirectMention = msg.mentions.has(client.user.id);
    if (isDirectMention) {
        console.log(`[SHADOW] Ultra-Fast: @mention detected`);
        await triggerRAG(msg);
        return true;
    }

    // 2. DUMB FILTER (after mention check)
    if (msg.author.bot) return true;
    if (msg.content.length < 10 && !msg.content.includes('?')) {
        return true; // Handled (ignored)
    }

    // 3. VECTOR ROUTER
    const confidenceScore = await calculateSimilarity(msg.content);
    console.log(`[SHADOW] Confidence: ${(confidenceScore * 100).toFixed(1)}%`);

    const isSupportChannel = ['help', 'support', 'ticket', 'ask'].some(
        c => msg.channel.name.toLowerCase().includes(c)
    );

    // Store message data for later
    const msgData = {
        guildId: msg.guild.id,
        channelId: msg.channel.id,
        messageId: msg.id,
        authorId: msg.author.id,
        content: msg.content
    };

    // LANE A: FAST (High Confidence + Support)
    if (confidenceScore > THRESHOLDS.ULTRA_HIGH && isSupportChannel) {
        console.log(`[SHADOW] Fast Lane: 3s delay`);
        setTimeout(() => triggerRAG(msg), TTL.FAST * 1000);
        return true;
    }

    // LANE B: MEDIUM (High Confidence + General)
    if (confidenceScore > THRESHOLDS.ULTRA_HIGH && !isSupportChannel) {
        console.log(`[SHADOW] Medium Lane: 20s Redis trap`);
        const key = `shadow:${msg.guild.id}:${msg.channel.id}:${msg.id}`;
        pendingMessages.set(key, msgData);
        await redis?.set(key, JSON.stringify(msgData), 'EX', TTL.MEDIUM);
        return true;
    }

    // LANE C: SLOW (Medium Confidence)
    if (confidenceScore > THRESHOLDS.HIGH) {
        console.log(`[SHADOW] Slow Lane: 300s Redis trap`);
        const key = `shadow:${msg.guild.id}:${msg.channel.id}:${msg.id}`;
        pendingMessages.set(key, msgData);
        await redis?.set(key, JSON.stringify(msgData), 'EX', TTL.SLOW);
        return true;
    }

    // LANE D: TRASH (Low Confidence)
    console.log(`[SHADOW] Trash Lane: Ignoring noise`);
    return true; // Handled (ignored)
}

/**
 * Handle expired Redis key (Janitor phase)
 */
async function handleExpiredTrap(key) {
    console.log(`[SHADOW] Janitor: Key expired - ${key}`);

    try {
        // Parse key: shadow:guildId:channelId:messageId
        const parts = key.split(':');
        if (parts.length !== 4) return;

        const [, guildId, channelId, messageId] = parts;

        // Get stored message data
        const msgData = pendingMessages.get(key);
        pendingMessages.delete(key);

        if (!msgData || !ragCallback) {
            console.log('[SHADOW] No message data or callback');
            return;
        }

        // SAFETY CHECK: Fetch recent messages
        // If chat is active (last message within 10s), abort
        const { client } = ragCallback;
        if (!client) return;

        const channel = await client.channels.fetch(channelId).catch(() => null);
        if (!channel) return;

        const recentMessages = await channel.messages.fetch({ limit: 3 });
        const lastMsg = recentMessages.first();

        // Check if chat is still active
        if (lastMsg && Date.now() - lastMsg.createdTimestamp < 10000) {
            console.log('[SHADOW] Chat active - aborting response');
            return;
        }

        // Check if user said "nevermind" or similar
        const resolved = recentMessages.some(m =>
            m.author.id === msgData.authorId &&
            /nevermind|nvm|fixed|solved|got it|figured/i.test(m.content)
        );
        if (resolved) {
            console.log('[SHADOW] User resolved issue - aborting response');
            return;
        }

        // Trigger RAG response
        console.log('[SHADOW] Triggering delayed RAG response');
        await ragCallback.trigger(msgData);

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
