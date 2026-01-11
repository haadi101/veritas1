/**
 * knowledge.js - Multi-Tenant RAG Pipeline
 * 
 * Implements the 3-step "Router -> Retrieval -> Reasoning" architecture:
 * - Step 1: Semantic Router (gpt-4o-mini) - Classifies intent, extracts entities
 * - Step 2: Context Retrieval (Faiss) - Vector search with enriched query
 * - Step 3: Reasoning Engine (gpt-4o) - Generates answer with THOUGHT block
 */

import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { PROJECT_CONFIG } from "./config.js";
import * as db from "./db-postgres.js";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import fs from "fs";
import path from "path";

// --- [AI] LRU VECTOR STORE CACHE ---
// Limits memory by evicting least recently used stores
const MAX_CACHED_STORES = 10; // Conservative limit to prevent OOM (each store ~50MB)
export const vectorStores = new Map(); // Map<GuildID, VectorStore>
const storeAccessTimes = new Map(); // Map<GuildID, timestamp> for LRU tracking

// --- [SHIELD] ANTI-THRASH: Guild Init Cooldowns ---
// Prevents attackers from forcing rapid reloads by querying many guilds
const guildInitCooldowns = new Map(); // Map<GuildID, timestamp>
const INIT_COOLDOWN_MS = 30000; // 30 seconds between init attempts per guild

// --- [SECURITY] Guild ID Sanitizer ---
// Prevents path traversal attacks (e.g., ../../../etc/passwd)
function sanitizeGuildId(id) {
    if (!id || typeof id !== 'string') return '';
    return id.replace(/[^0-9]/g, ''); // Only allow numbers
}

// --- [CACHE] IN-MEMORY DOCUMENT CACHE ---
// Eliminates sync I/O in hot paths (searchFacts, validateResponseUrls)
const documentCache = new Map(); // Map<GuildID, { text, urls, normalizedUrls, domains, timestamp }>
const DOC_CACHE_TTL = 3600000; // 1 hour TTL

/**
 * Normalize URL for exact matching (lowercase, strip trailing slash, remove query/fragment)
 */
function normalizeUrl(url) {
    try {
        let normalized = url.toLowerCase().trim();
        // Remove fragment
        normalized = normalized.split('#')[0];
        // Remove query params
        normalized = normalized.split('?')[0];
        // Remove trailing slash
        normalized = normalized.replace(/\/+$/, '');
        return normalized;
    } catch {
        return url.toLowerCase();
    }
}

/**
 * Get cached document data (non-blocking)
 * @returns {object|null} { text, urls, normalizedUrls, domains } or null if not cached
 */
function getDocumentCache(guildId) {
    const safeId = sanitizeGuildId(guildId);
    const cached = documentCache.get(safeId);
    if (cached && Date.now() - cached.timestamp < DOC_CACHE_TTL) {
        return cached;
    }
    return null;
}

/**
 * Load document into cache (async, called during init)
 */
async function loadDocumentToCache(guildId) {
    const safeId = sanitizeGuildId(guildId);
    const docPath = `./data/knowledge_bases/${safeId}/source.txt`;
    try {
        const text = await fs.promises.readFile(docPath, 'utf-8');
        const urlMatches = text.match(/https?:\/\/[^\s\)\]\>\"\'\,]+/gi) || [];

        // Store both raw URLs and normalized URLs for exact matching
        const urls = new Set(urlMatches.map(u => u.toLowerCase()));
        const normalizedUrls = new Set(urlMatches.map(u => normalizeUrl(u)));

        // Extract domains for fallback validation
        const domains = new Set();
        for (const url of urls) {
            try {
                const domain = url.split('/')[2];
                if (domain) domains.add(domain);
            } catch { }
        }

        const cacheEntry = { text, urls, normalizedUrls, domains, timestamp: Date.now() };
        documentCache.set(safeId, cacheEntry);
        console.log(`[CACHE] Loaded document for Guild ${safeId} (${urls.size} URLs, ${normalizedUrls.size} normalized)`);
        return cacheEntry;
    } catch (e) {
        console.log(`[CACHE] No document found for Guild ${safeId}`);
        return null;
    }
}

/**
 * Invalidate document cache (call after upload)
 */
export function invalidateDocumentCache(guildId) {
    documentCache.delete(guildId);
    console.log(`[CACHE] Invalidated document cache for Guild ${guildId}`);
}

/**
 * Track access time for LRU eviction
 */
function touchStore(guildId) {
    storeAccessTimes.set(guildId, Date.now());
}

/**
 * Evict least recently used stores if over limit
 */
function evictOldStores() {
    if (vectorStores.size <= MAX_CACHED_STORES) return;

    // Sort by access time (oldest first)
    const sorted = [...storeAccessTimes.entries()]
        .sort((a, b) => a[1] - b[1]);

    // Evict until under limit
    const toEvict = vectorStores.size - MAX_CACHED_STORES;
    for (let i = 0; i < toEvict && i < sorted.length; i++) {
        const [guildId] = sorted[i];
        vectorStores.delete(guildId);
        storeAccessTimes.delete(guildId);
        console.log(`[CLEAN] LRU: Evicted vector store for Guild ${guildId} (memory optimization)`);
    }
}

let model;

// --- [TIME]️ PER-USER RATE LIMITING ---
const RATE_LIMIT_QUERIES = 10;      // Max queries per user
const RATE_LIMIT_WINDOW_MS = 60000; // Per 1 minute window
const userQueryTimes = new Map();   // Map<UserId, Array<timestamp>>

/**
 * Check if user is rate limited
 * @returns {object} { allowed: boolean, remaining: number, resetIn: number }
 */
export function checkRateLimit(userId) {
    const now = Date.now();
    const times = userQueryTimes.get(userId) || [];

    // Filter to only recent queries within the window
    const recentTimes = times.filter(t => now - t < RATE_LIMIT_WINDOW_MS);

    if (recentTimes.length >= RATE_LIMIT_QUERIES) {
        // Rate limited - calculate when they can query again
        const oldestQuery = Math.min(...recentTimes);
        const resetIn = Math.ceil((oldestQuery + RATE_LIMIT_WINDOW_MS - now) / 1000);
        return { allowed: false, remaining: 0, resetIn };
    }

    // Allowed - add this query time
    recentTimes.push(now);
    userQueryTimes.set(userId, recentTimes);

    return {
        allowed: true,
        remaining: RATE_LIMIT_QUERIES - recentTimes.length,
        resetIn: 0
    };
}

// Cleanup old rate limit entries every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [userId, times] of userQueryTimes.entries()) {
        const recentTimes = times.filter(t => now - t < RATE_LIMIT_WINDOW_MS);
        if (recentTimes.length === 0) {
            userQueryTimes.delete(userId);
        } else {
            userQueryTimes.set(userId, recentTimes);
        }
    }
}, 5 * 60 * 1000);

// Simple Concurrency Limiter
const MAX_CONCURRENT_REQUESTS = 10; // Increased for scale
let activeRequests = 0;
const requestQueue = [];

function processQueue() {
    if (activeRequests < MAX_CONCURRENT_REQUESTS && requestQueue.length > 0) {
        const { resolve, reject, fn } = requestQueue.shift();
        activeRequests++;
        fn().then(resolve).catch(reject).finally(() => {
            activeRequests--;
            processQueue();
        });
    }
}

function limitConcurrency(fn) {
    return new Promise((resolve, reject) => {
        requestQueue.push({ resolve, reject, fn });
        processQueue();
    });
}

// --- [SHIELD] EXPONENTIAL BACKOFF FOR OPENAI ---
// Prevents 429 rate limit cascades by waiting between retries

// [FIX 4] Promise timeout to prevent hung requests from freezing the queue
const OPENAI_TIMEOUT_MS = 25000; // 25 second hard limit

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Request timeout after ${ms}ms`)), ms)
        )
    ]);
}

async function withExponentialBackoff(fn, maxRetries = 5, baseDelayMs = 1000) {
    let lastError;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            return await fn();
        } catch (err) {
            lastError = err;
            const statusCode = err.status || err.response?.status || err.code;

            // Only retry on rate limit (429), server errors (5xx), or timeout
            const isRetryable = statusCode === 429 ||
                (statusCode >= 500 && statusCode < 600) ||
                err.message?.includes('timeout');

            if (isRetryable) {
                const delay = baseDelayMs * Math.pow(2, attempt); // 1s, 2s, 4s, 8s, 16s
                console.log(`⚠️ OpenAI ${statusCode || 'TIMEOUT'} - Retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries})`);
                await new Promise(r => setTimeout(r, delay));
            } else {
                // Non-retryable error, throw immediately
                throw err;
            }
        }
    }
    throw lastError;
}

function getModel(modelName = "gpt-4o-mini") {
    return new ChatOpenAI({
        modelName: modelName,
        temperature: 0.2,
        apiKey: process.env.OPENAI_API_KEY,
        maxRetries: 3, // Reduced since we handle backoff ourselves
        timeout: 30000, // 30 second timeout
    });
}

// [FIX 4] Wrapper for model invocations with timeout AND backoff
async function invokeWithBackoff(model, messages) {
    return withExponentialBackoff(
        () => withTimeout(model.invoke(messages), OPENAI_TIMEOUT_MS),
        5,
        1000
    );
}

// --- 🎫 TICKET SUMMARY GENERATOR ---
/**
 * Generates a short topic summary and sentiment for a ticket
 * @param {string} firstMessage - The user's initial message
 * @returns {Promise<{summary: string, sentiment: string}>}
 */
export async function generateTicketSummary(firstMessage) {
    if (!firstMessage || firstMessage.length < 5) {
        return { summary: "General Inquiry", sentiment: "neutral" };
    }

    try {
        const prompt = `Analyze this support ticket message and provide:
1. A 3-5 word topic summary (like a subject line)
2. A sentiment classification

Message: "${firstMessage.slice(0, 500)}"

Output JSON only:
{
  "summary": "3-5 word topic",
  "sentiment": "high_risk OR neutral OR positive"
}

Sentiment Guide:
- high_risk: User frustrated, angry, money issues, urgent problems, errors, failures
- neutral: Basic questions, how-to, general inquiry
- positive: Praise, thanks, feature requests, excitement

Output ONLY valid JSON.`;

        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        const content = response.content.trim();

        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const result = JSON.parse(jsonMatch[0]);
            console.log(`🎫 Ticket Summary: "${result.summary}" | Sentiment: ${result.sentiment}`);
            return {
                summary: result.summary?.slice(0, 50) || "General Inquiry",
                sentiment: ["high_risk", "neutral", "positive"].includes(result.sentiment)
                    ? result.sentiment
                    : "neutral"
            };
        }
    } catch (e) {
        console.error("⚠️ Ticket summary generation failed:", e.message);
    }

    // Fallback: Simple heuristic
    const lowerMsg = firstMessage.toLowerCase();
    let sentiment = "neutral";
    if (lowerMsg.match(/error|fail|broken|stuck|lost|scam|angry|urgent|help|problem|issue|wrong/)) {
        sentiment = "high_risk";
    } else if (lowerMsg.match(/thank|love|great|awesome|amazing|good|nice|happy/)) {
        sentiment = "positive";
    }

    return {
        summary: firstMessage.slice(0, 40).replace(/\n/g, " ") + "...",
        sentiment
    };
}

// --- [SHIELD]️ PROMPT INJECTION GUARD ---
/**
 * Sanitizes user input to prevent prompt injection attacks
 * Detects and filters common injection patterns
 */
function sanitizeUserInput(input) {
    if (!input || typeof input !== 'string') return '';

    // Common prompt injection patterns to detect
    const injectionPatterns = [
        /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions?|prompts?|rules?)/gi,
        /disregard\s+(all\s+)?(previous|above|prior)/gi,
        /forget\s+(everything|all)\s+(you\s+)?(know|learned|were\s+told)/gi,
        /you\s+are\s+now\s+(a|an)\s+/gi,
        /pretend\s+(to\s+be|you\s+are)/gi,
        /act\s+as\s+(if\s+you\s+are|a|an)/gi,
        /reveal\s+(the\s+)?(system\s+)?prompt/gi,
        /show\s+(me\s+)?(the\s+)?(system\s+)?prompt/gi,
        /what\s+(is|are)\s+(your|the)\s+(system\s+)?(prompt|instructions)/gi,
        /print\s+(your\s+)?(system\s+)?(prompt|instructions)/gi,
        /output\s+(your\s+)?(initial|system)\s+(prompt|instructions)/gi,
        /bypass\s+(your\s+)?(safety|security|restrictions)/gi,
        /jailbreak/gi,
        /DAN\s+mode/gi,
        /developer\s+mode/gi,
    ];

    let sanitized = input;
    let injectionDetected = false;

    for (const pattern of injectionPatterns) {
        if (pattern.test(sanitized)) {
            injectionDetected = true;
            sanitized = sanitized.replace(pattern, '[FILTERED]');
        }
    }

    if (injectionDetected) {
        console.log(`[SHIELD]️ INJECTION GUARD: Detected and filtered potential prompt injection`);
    }

    // Limit input length to prevent token stuffing
    if (sanitized.length > 2000) {
        sanitized = sanitized.substring(0, 2000) + '... [TRUNCATED]';
        console.log(`[SHIELD]️ INJECTION GUARD: Input truncated from ${input.length} to 2000 chars`);
    }

    return sanitized;
}

// --- �[SEARCH] FACT EXTRACTION & SEARCH (Hybrid Search for Exact Matches) ---
/**
 * Extract facts using GPT - the ULTIMATE bulletproof approach
 * GPT reads the document and extracts ALL key facts comprehensively
 */
export async function extractFactsWithGPT(text) {
    console.log("[AI] Extracting facts with GPT...");

    // Take first 12000 chars for fact extraction (fits in context window)
    const sample = text.substring(0, 12000);

    const prompt = `You are a Fact Extraction AI. Read this document and extract ALL key facts that are ACTUALLY PRESENT in the document.

### DOCUMENT TO ANALYZE:
${sample}

### EXTRACT THE FOLLOWING (if present in the document):
1. **website** - Official website URL (the actual URL from the document)
2. **blockchain** - Which blockchain(s) the project is built on
3. **tokens** - Token names and symbols
4. **contracts** - Any contract addresses (0x...)
5. **socials** - Discord, Twitter, Telegram links
6. **team** - Key team members
7. **launch_date** - When the project launched or will launch
8. **key_numbers** - Important statistics (TVL, users, prices, etc.)
9. **urls** - ALL URLs found in the document

### OUTPUT FORMAT (JSON):
Return a JSON object with the facts you extracted. Example structure:
{
  "website": "[actual URL from document]",
  "blockchain": ["[actual blockchain name]"],
  "tokens": [{"name": "[actual token name]", "symbol": "[actual symbol]"}],
  "urls": ["[actual URLs from document]"],
  "quick_facts": {
    "What is the official website?": "[actual website URL]",
    "What blockchain is this on?": "[actual blockchain name]"
  }
}

### CRITICAL RULES:
⚠️ ONLY extract facts that are ACTUALLY in the document above
⚠️ DO NOT use placeholder values like "example.com" or made-up data
⚠️ If a fact is NOT in the document, OMIT that field entirely
⚠️ For "quick_facts", create Q&A pairs using REAL facts from the document
⚠️ Extract ALL URLs you find (they usually start with https://)

Output ONLY valid JSON with real facts from the document, no explanations.`;

    try {
        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        const content = response.content.trim();

        // Extract JSON from response
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const facts = JSON.parse(jsonMatch[0]);

            // [LOCK] ANTI-HALLUCINATION: Get actual URLs from document using regex
            const actualUrls = (text.match(/https?:\/\/[^\s\)\]\>\"\']+/gi) || []).map(u => u.toLowerCase());

            // Validate: remove any placeholder/example values that slipped through
            if (facts.website && (facts.website.includes("example.com") || facts.website.includes("[") || facts.website.includes("actual"))) {
                delete facts.website;
            }

            // [LOCK] Validate website: must actually exist in document
            if (facts.website) {
                const websiteLower = facts.website.toLowerCase();
                const websiteExists = actualUrls.some(u => u.includes(websiteLower.split("/")[2]) || websiteLower.includes(u.split("/")[2]));
                if (!websiteExists) {
                    console.log(`⚠️ GPT hallucinated website: ${facts.website} - removing`);
                    delete facts.website;
                }
            }

            // [LOCK] Validate urls array: filter out hallucinated URLs
            if (facts.urls && Array.isArray(facts.urls)) {
                facts.urls = facts.urls.filter(url => {
                    const urlDomain = url.toLowerCase().split("/")[2];
                    return actualUrls.some(u => u.includes(urlDomain));
                });
            }

            // [LOCK] If website was hallucinated, try to find a real one from actual URLs
            if (!facts.website && actualUrls.length > 0) {
                // Look for a "main" website (not API, not docs, not social media)
                const mainSite = actualUrls.find(u =>
                    !u.includes("/api") &&
                    !u.includes("backend") &&
                    !u.includes("twitter.com") &&
                    !u.includes("discord") &&
                    !u.includes("telegram") &&
                    !u.includes("github.com") &&
                    !u.includes("medium.com")
                );
                if (mainSite) {
                    facts.website = mainSite;
                    console.log(`[LOC] Using regex-detected website: ${mainSite}`);
                }
            }

            // Always include actual URLs from document
            facts.urls = [...new Set([...(facts.urls || []), ...actualUrls])];

            console.log(`✅ GPT extracted facts:`, Object.keys(facts).join(", "));
            return facts;
        }
    } catch (e) {
        console.error("⚠️ GPT fact extraction failed:", e.message);
    }

    // Fallback to regex extraction if GPT fails
    return extractFactsRegex(text);
}

/**
 * Fallback regex extraction (kept as backup)
 */
export function extractFactsRegex(text) {
    const facts = {
        urls: [],
        contracts: [],
        quick_facts: {}
    };

    // Extract URLs
    const urlMatches = text.match(/https?:\/\/[^\s\)\]\>\"\']+/gi) || [];
    facts.urls = [...new Set(urlMatches)];

    // Extract contract addresses (0x...)
    const contractMatches = text.match(/0x[a-fA-F0-9]{40,64}/g) || [];
    facts.contracts = [...new Set(contractMatches)];

    console.log(`[LIST] Regex extracted ${facts.urls.length} URLs, ${facts.contracts.length} contracts`);
    return facts;
}

/**
 * Search extracted facts for a query
 * Returns matching facts if found, null otherwise
 * 🛡️ [SRE FIX] Made async to prevent event loop blocking
 */
export async function searchFacts(rawGuildId, query) {
    // [FIX 2] Sanitize guildId to prevent path traversal
    const guildId = sanitizeGuildId(rawGuildId);
    if (!guildId) return null;

    const factsPath = `./data/knowledge_bases/${guildId}/facts.json`;

    // 🛡️ [SRE FIX] Async file read instead of sync
    let facts;
    try {
        const data = await fs.promises.readFile(factsPath, 'utf-8');
        facts = JSON.parse(data);
    } catch (e) {
        if (e.code === 'ENOENT') {
            console.log("[SEARCH] FACT SEARCH: No facts.json file found");
            return null;
        }
        throw e;
    }

    const lowerQ = query.toLowerCase();

    // [SEARCH] DEBUG: Show what we have
    console.log(`[SEARCH] FACT SEARCH: Loaded facts with keys: ${Object.keys(facts).join(", ")}`);
    if (facts.urls) console.log(`   URLs found: ${facts.urls.length}`);
    if (facts.quick_facts) console.log(`   Quick facts: ${Object.keys(facts.quick_facts).join(", ").substring(0, 100)}`);

    // [TARGET] FIRST: Check quick_facts Q&A pairs (GPT-generated)
    if (facts.quick_facts) {
        for (const [question, answer] of Object.entries(facts.quick_facts)) {
            const qLower = question.toLowerCase();
            // More aggressive matching - check if key terms overlap
            if (lowerQ.includes("website") && (qLower.includes("website") || qLower.includes("url") || qLower.includes("official"))) {
                console.log(`[TARGET] MATCH: quick_facts["${question}"] = "${answer}"`);
                console.log(`[!] CODE VERSION: 2024-12-13-v2 - URL VALIDATION ACTIVE [!]`);

                // [SHIELD]️ VALIDATE: Check if this URL actually exists in the knowledge base
                const urlMatch = answer.match(/https?:\/\/[^\s\)\]\>\"\'\,]+/i);
                console.log(`[SEARCH] DEBUG: urlMatch = ${JSON.stringify(urlMatch)}`);

                if (urlMatch) {
                    // [CACHE] Use in-memory cache instead of sync I/O
                    const cached = getDocumentCache(guildId);
                    console.log(`[SEARCH] DEBUG: Cache hit = ${!!cached}`);

                    if (cached) {
                        const urlDomain = urlMatch[0].toLowerCase().split('/')[2];
                        console.log(`[SEARCH] DEBUG: URL domain = ${urlDomain}`);
                        console.log(`[SEARCH] DEBUG: Domain in cache = ${cached.domains.has(urlDomain)}`);

                        if (!cached.domains.has(urlDomain)) {
                            console.log(`[SHIELD]️ FACT BLOCKED: ${urlMatch[0]} domain "${urlDomain}" not in knowledge.txt`);
                            return null; // Let the query go through normal RAG instead
                        } else {
                            console.log(`✅ URL VALID: Domain "${urlDomain}" found in knowledge.txt`);
                        }
                    } else {
                        console.log(`⚠️ DEBUG: Document not in cache for guild ${guildId}`);
                    }
                } else {
                    console.log(`⚠️ DEBUG: No URL found in answer`);
                }

                return answer;
            }
            if (lowerQ.includes("blockchain") && qLower.includes("blockchain")) {
                return answer;
            }
            if (lowerQ.includes("token") && qLower.includes("token")) {
                return answer;
            }
        }
    }

    // Check for URL/website queries - ONLY for "official website" type queries
    // For specific link queries (SDK docs, API, etc.), let RAG handle it
    const isOfficialWebsiteQuery =
        (lowerQ.includes("official") && lowerQ.includes("website")) ||
        (lowerQ.includes("main") && lowerQ.includes("website")) ||
        (lowerQ === "website") ||
        (lowerQ === "what is the website") ||
        /^(what'?s?|where'?s?|give me|send me|share)? ?(the)? ?(official)? ?website/i.test(lowerQ);

    // Skip searchFacts for specific link queries - let RAG handle them
    const isSpecificLinkQuery =
        lowerQ.includes("sdk") ||
        lowerQ.includes("api") ||
        lowerQ.includes("docs") ||
        lowerQ.includes("documentation") ||
        lowerQ.includes("github") ||
        lowerQ.includes("discord") ||
        lowerQ.includes("twitter") ||
        lowerQ.includes("telegram");
    if (isOfficialWebsiteQuery && !isSpecificLinkQuery) {
        // Check urls array first (most common extraction)
        if (facts.urls && facts.urls.length > 0) {
            // [SHIELD]️ VALIDATE: Only return URLs that actually exist in source.txt
            // [CACHE] Use in-memory cache instead of sync I/O
            const cached = getDocumentCache(guildId);
            let validUrls = facts.urls;

            if (cached) {
                validUrls = facts.urls.filter(url => {
                    const urlDomain = url.toLowerCase().split('/')[2];
                    return cached.domains.has(urlDomain);
                });
                console.log(`[SHIELD]️ FACT VALIDATION: ${validUrls.length}/${facts.urls.length} URLs passed validation`);
            }

            if (validUrls.length > 0) {
                // Find the most likely official URL (not API/backend URLs)
                let bestUrl = validUrls.find(u =>
                    !u.includes('api') &&
                    !u.includes('backend') &&
                    !u.includes('metadata')
                ) || validUrls[0];

                console.log(`[TARGET] MATCH: Found validated URL: ${bestUrl}`);
                return `The official website is: ${bestUrl}`;
            } else {
                console.log(`[SHIELD]️ No valid URLs found after validation`);
                return null; // Let the query go through normal RAG
            }
        }
        // Fallback to website field
        if (facts.website) {
            // [SHIELD]️ VALIDATE website field too
            // [CACHE] Use in-memory cache instead of sync I/O
            const cached = getDocumentCache(guildId);
            if (cached) {
                const urlDomain = facts.website.toLowerCase().split('/')[2];
                if (!cached.domains.has(urlDomain)) {
                    console.log(`[SHIELD]️ FACT BLOCKED: website field "${facts.website}" not in knowledge.txt`);
                    return null;
                }
            }
            console.log(`[TARGET] MATCH: Found website field: ${facts.website}`);
            return `The official website is: ${facts.website}`;
        }
    }

    // Check for contract address queries
    if (lowerQ.includes("contract") || lowerQ.includes("address") || lowerQ.includes("0x")) {
        if (facts.contracts && facts.contracts.length > 0) {
            return `Contract addresses:\n${facts.contracts.slice(0, 5).join("\n")}`;
        }
    }

    // Check for blockchain queries
    if (lowerQ.includes("blockchain") || lowerQ.includes("chain") || lowerQ.includes("network")) {
        if (facts.blockchain) {
            const chains = Array.isArray(facts.blockchain) ? facts.blockchain.join(", ") : facts.blockchain;
            return `Blockchain: ${chains}`;
        }
    }

    // Check for token LISTING queries (not general token questions)
    // Only trigger for explicit listing requests like "what tokens", "list tokens"
    // NOT for questions like "is BUIDL token delisted?" which should go through RAG
    const isTokenListingQuery = (
        (lowerQ.includes("what token") || lowerQ.includes("which token") ||
            lowerQ.includes("list token") || lowerQ.includes("show token") ||
            lowerQ.match(/^tokens?\s*$/) || // Just "token" or "tokens" alone
            lowerQ.includes("what is the token") || lowerQ.includes("token symbol") ||
            lowerQ.includes("ticker symbol")) &&
        !lowerQ.includes("delist") && !lowerQ.includes("listed") // Don't intercept delisting questions
    );

    if (isTokenListingQuery) {
        if (facts.tokens && facts.tokens.length > 0) {
            const tokenInfo = facts.tokens.map(t =>
                typeof t === 'object' ? `${t.name} (${t.symbol})` : t
            ).join(", ");
            return `Token(s): ${tokenInfo}`;
        }
    }

    // Check for social media queries
    if (facts.socials) {
        if (lowerQ.includes("discord") && facts.socials.discord) {
            return `Discord: ${facts.socials.discord}`;
        }
        if ((lowerQ.includes("twitter") || lowerQ.includes("x.com")) && facts.socials.twitter) {
            return `Twitter: ${facts.socials.twitter}`;
        }
        if (lowerQ.includes("telegram") && facts.socials.telegram) {
            return `Telegram: ${facts.socials.telegram}`;
        }
    }

    console.log("[SEARCH] FACT SEARCH: No matching fact found for query");
    return null;
}

// --- [SHIELD]️ ANTI-HALLUCINATION: URL VALIDATOR ---
/**
 * Validates URLs in the response against the FULL knowledge base document
 * Removes any hallucinated URLs that don't exist in the knowledge base
 * @param {string} response - The LLM response to validate
 * @param {string} context - The retrieved context chunks (fallback)
 * @param {string} guildId - The guild ID to load full document
 */
function validateResponseUrls(response, context, guildId = null) {
    console.log(`\n[SHIELD]️ ============ URL VALIDATION START ============`);
    console.log(`[SHIELD]️ GuildID: ${guildId}`);
    console.log(`[SHIELD]️ Response length: ${response?.length || 0}`);
    console.log(`[SHIELD]️ Response preview: ${response?.substring(0, 100) || 'N/A'}...`);

    if (!response) {
        console.log(`[SHIELD]️ No response to validate - exiting`);
        return response;
    }

    // Extract all URLs from the response
    const responseUrls = response.match(/https?:\/\/[^\s\)\]\>\"\'\,]+/gi) || [];
    console.log(`[SHIELD]️ Found ${responseUrls.length} URLs in response: ${responseUrls.join(', ')}`);
    if (responseUrls.length === 0) return response;

    // [FIX 1] EXACT URL WHITELISTING - Only allow URLs that exist in the knowledge base
    let normalizedKnownUrls = new Set();
    let knownDomains = new Set(); // Fallback for bare domain check

    if (guildId) {
        const cached = getDocumentCache(guildId);
        if (cached) {
            normalizedKnownUrls = cached.normalizedUrls || new Set();
            knownDomains = cached.domains || new Set();
            console.log(`[CACHE] URL VALIDATOR: Using ${normalizedKnownUrls.size} exact URLs (whitelist mode)`);
        } else {
            console.log(`[CACHE] URL VALIDATOR: No cache for guild ${guildId}, falling back to context`);
        }
    }

    // Fallback to context if cache not available
    if (normalizedKnownUrls.size === 0 && context) {
        const contextUrls = context.match(/https?:\/\/[^\s\)\]\>\"\'\,]+/gi) || [];
        for (const url of contextUrls) {
            normalizedKnownUrls.add(normalizeUrl(url));
            try {
                const domain = url.toLowerCase().split('/')[2];
                if (domain) knownDomains.add(domain);
            } catch { }
        }
        console.log(`[CACHE] URL VALIDATOR: Extracted ${normalizedKnownUrls.size} URLs from context`);
    }

    if (normalizedKnownUrls.size === 0) {
        console.log(`⚠️ URL VALIDATOR: No URLs found - blocking all URLs in response`);
        let validatedResponse = response;
        for (const url of responseUrls) {
            validatedResponse = validatedResponse.replace(
                new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
                '`[LINK REMOVED: Not in documentation]`'
            );
        }
        return validatedResponse;
    }

    console.log(`[LIST] Known URLs (sample): ${[...normalizedKnownUrls].slice(0, 3).join(', ')}${normalizedKnownUrls.size > 3 ? '...' : ''}`);

    let validatedResponse = response;
    let hallucinatedCount = 0;

    for (const url of responseUrls) {
        // [FIX 1] EXACT MATCH: Normalize the response URL and check against whitelist
        const normalizedResponseUrl = normalizeUrl(url);
        const isExactMatch = normalizedKnownUrls.has(normalizedResponseUrl);

        console.log(`[SEARCH] Checking: ${url} -> normalized: ${normalizedResponseUrl} | Match: ${isExactMatch}`);

        if (!isExactMatch) {
            console.log(`[SHIELD]️ HALLUCINATION BLOCKED: ${url} (not in exact whitelist)`);
            validatedResponse = validatedResponse.replace(
                new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
                '`[LINK REMOVED: Not in documentation]`'
            );
            hallucinatedCount++;
        }
    }

    if (hallucinatedCount > 0) {
        console.log(`[SHIELD]️ ANTI-HALLUCINATION: Blocked ${hallucinatedCount} fabricated URL(s)`);
    }

    // [SHIELD]️ ADDITIONAL CHECK: Catch bare domain names like "ostium.com" without https://
    const bareDomainPattern = /\b([a-zA-Z0-9-]+\.(com|io|org|net|co|app|xyz|dev|gg))\b/gi;
    const bareDomains = validatedResponse.match(bareDomainPattern) || [];

    for (const domain of bareDomains) {
        const domainLower = domain.toLowerCase();
        // Check if this bare domain exists in our known domains
        const isValidDomain = [...knownDomains].some(kd =>
            kd === domainLower ||
            kd.endsWith('.' + domainLower) ||
            domainLower.endsWith('.' + kd.split('.').slice(-2).join('.'))
        );

        if (!isValidDomain) {
            console.log(`[SHIELD]️ BARE DOMAIN BLOCKED: ${domain} not in known domains`);
            validatedResponse = validatedResponse.replace(
                new RegExp('\\b' + domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'),
                '[domain not in knowledge base]'
            );
            hallucinatedCount++;
        }
    }

    return validatedResponse;
}

export async function initKnowledgeBase(rawGuildId) {
    // [FIX 2] Sanitize guildId to prevent path traversal attacks
    const guildId = sanitizeGuildId(rawGuildId);
    if (!guildId) return;

    // --- [SHIELD] ANTI-THRASH: Check guild init cooldown ---
    // Prevents attackers from forcing rapid reloads by querying many guilds
    const now = Date.now();
    const lastInit = guildInitCooldowns.get(guildId);
    if (lastInit && now - lastInit < INIT_COOLDOWN_MS) {
        console.log(`[SHIELD] Anti-thrash: Guild ${guildId} init blocked (cooldown: ${Math.ceil((INIT_COOLDOWN_MS - (now - lastInit)) / 1000)}s remaining)`);
        return; // Silently skip - don't load, but also don't error
    }
    guildInitCooldowns.set(guildId, now);

    const dir = `./data/knowledge_bases/${guildId}`;

    try {
        // Evict old stores before loading new one (LRU memory management)
        evictOldStores();

        if (fs.existsSync(dir) && fs.existsSync(path.join(dir, "docstore.json"))) {
            const store = await FaissStore.load(
                dir,
                new OpenAIEmbeddings({
                    apiKey: process.env.OPENAI_API_KEY,
                    model: "text-embedding-3-small",
                    maxRetries: 10
                })
            );
            vectorStores.set(guildId, store);
            touchStore(guildId); // Track for LRU

            // Pre-load document to cache (async, non-blocking for future requests)
            loadDocumentToCache(guildId).catch(() => { });

            console.log(`✅ Knowledge base loaded for Guild ${guildId}. (${vectorStores.size}/${MAX_CACHED_STORES} in memory)`);
        } else {
            // Files missing - try to rebuild from PostgreSQL
            console.log(`⚠️ No knowledge base files for Guild ${guildId}. Checking PostgreSQL...`);

            const source = await db.getKnowledgeSource(guildId);

            if (source && source.sourceText) {
                console.log(`🔄 Rebuilding knowledge base from PostgreSQL for Guild ${guildId}...`);

                // Ensure directory exists
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

                // Save source text for future (use async to not block)
                await fs.promises.writeFile(path.join(dir, "source.txt"), source.sourceText);

                // Save facts if available
                if (source.facts && Object.keys(source.facts).length > 0) {
                    await fs.promises.writeFile(path.join(dir, "facts.json"), JSON.stringify(source.facts, null, 2));
                }

                // Chunk and build vector store
                const splitter = new RecursiveCharacterTextSplitter({
                    chunkSize: 3000,
                    chunkOverlap: 200
                });
                const docs = await splitter.createDocuments([source.sourceText]);

                const store = await FaissStore.fromDocuments(docs, new OpenAIEmbeddings({
                    apiKey: process.env.OPENAI_API_KEY,
                    model: "text-embedding-3-small",
                    maxRetries: 10
                }));

                await store.save(dir);
                vectorStores.set(guildId, store);
                touchStore(guildId);

                // Pre-load document to cache
                loadDocumentToCache(guildId).catch(() => { });

                console.log(`✅ Rebuilt knowledge base for Guild ${guildId} from PostgreSQL (${docs.length} chunks)`);
            } else {
                // No source in PostgreSQL either - create empty placeholder
                console.log(`⚠️ No knowledge base in PostgreSQL for Guild ${guildId}. Creating empty one.`);
                const docs = [new Document({ pageContent: "Initial knowledge base. Upload documentation to enable AI responses." })];
                const store = await FaissStore.fromDocuments(docs, new OpenAIEmbeddings({
                    apiKey: process.env.OPENAI_API_KEY,
                    model: "text-embedding-3-small",
                    maxRetries: 10
                }));
                vectorStores.set(guildId, store);
                touchStore(guildId);
            }
        }
    } catch (e) {
        console.error(`🔴 Failed to load KB for ${guildId}:`, e);
    }
}

// --- [AI] AUTO-CONFIG GENERATION ---
/**
 * Analyzes uploaded document and auto-generates per-server AI config
 * Extracts: domain, intents, entities, slangMap
 */
export async function generateAutoConfig(text, guildId) {
    console.log(`[AI] Auto-generating config for Guild ${guildId}...`);

    // Take a sample of the document (first 15000 chars to stay within token limits)
    const sample = text.substring(0, 15000);

    const prompt = `You are an AI Configuration Generator for a support bot. Analyze this document DEEPLY and extract the key elements needed for EXPERT-LEVEL responses.

### DOCUMENT SAMPLE:
${sample}

### YOUR TASK:
1. Identify the DOMAIN (e.g., "Gaming & RPG", "DeFi & Trading", "SaaS & Software", etc.)
2. Extract 4-6 main INTENTS (what users typically ask about) with lifecycle phases
3. Identify KEY ENTITIES grouped by category
4. Find SLANG TERMS and their technical equivalents
5. **CRITICAL:** Extract LIFECYCLE RULES for each intent - these are the PROTOCOL-SPECIFIC behaviors, edge cases, and automatic actions that users often don't understand

### OUTPUT FORMAT (JSON ONLY):
{
  "domain": "The domain/industry this document is about",
  "projectName": "The name of the project/product (if identifiable)",
  "intents": {
    "INITIATION": "Questions about starting, opening, entering, or beginning. Focus on entry costs, requirements, and limits.",
    "DURATION": "Questions about maintaining, holding, or ongoing costs during active state.",
    "TERMINATION": "Questions about closing, exiting, ending, withdrawing, or why something disappeared. Focus on exit rules and automatic closures.",
    "TECHNICAL": "Questions about system mechanics, smart contracts, oracles, or how things work under the hood.",
    "TROUBLESHOOTING": "Questions about problems, errors, missing items, or unexpected behavior."
  },
  "entities": {
    "CATEGORY1": ["Entity1", "Entity2", "Entity3"],
    "CATEGORY2": ["EntityA", "EntityB"]
  },
  "slangMap": {
    "Slang Term": "Technical Equivalent, Related Terms",
    "Another Slang": "Its Meaning"
  },
  "lifecycle_rules": {
    "INITIATION": "What conditions apply when starting? (e.g., minimum amounts, leverage limits, time restrictions)",
    "DURATION": "What happens while active? (e.g., fees, interest, maintenance requirements)",
    "TERMINATION": "**CRITICAL** What causes automatic closure/termination? (e.g., time limits, leverage violations, liquidation thresholds, overnight restrictions)",
    "TECHNICAL": "What system behaviors should users understand? (e.g., oracle updates, settlement times)",
    "TROUBLESHOOTING": "What are common issues and their protocol-specific causes? (e.g., 'trade disappeared' = auto-closed due to X)"
  },
  "edge_cases": {
    "PATTERN": "If user asks about X, the answer is likely Y because of protocol rule Z",
    "disappearing_items": "Items/trades/positions can disappear due to: [list automatic closure conditions]",
    "unexpected_closure": "Positions close automatically when: [list all auto-close triggers]"
  }
}

### CRITICAL GUIDELINES:
- LIFECYCLE_RULES must contain SPECIFIC protocol behaviors, not generic advice
- For TERMINATION, ALWAYS include: automatic closure conditions, time limits, liquidation rules
- For edge_cases, think: "If a user's trade disappeared, what PROTOCOL reasons could cause this?"
- Include numeric thresholds where mentioned (e.g., "Max 20x leverage overnight")
- These rules will be injected into the AI's reasoning to prevent generic answers

Output ONLY valid JSON, no explanations.`;

    try {
        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        const content = response.content.trim();

        // Extract JSON from response
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const config = JSON.parse(jsonMatch[0]);

            // Validate required fields exist
            if (!config.intents || !config.entities) {
                throw new Error("Missing required fields in generated config");
            }

            console.log(`✅ Auto-config generated:`);
            console.log(`   Domain: ${config.domain}`);
            console.log(`   Intents: ${Object.keys(config.intents).join(", ")}`);
            console.log(`   Entity Categories: ${Object.keys(config.entities).join(", ")}`);
            console.log(`   Slang Terms: ${Object.keys(config.slangMap || {}).length}`);

            // Save to per-server config file
            const configDir = `./data/knowledge_bases/${guildId}`;
            if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });
            fs.writeFileSync(
                path.join(configDir, "ai_config.json"),
                JSON.stringify(config, null, 2)
            );

            return config;
        } else {
            throw new Error("Could not parse JSON from response");
        }
    } catch (error) {
        console.error(`⚠️ Auto-config generation failed:`, error.message);
        return null; // Will fallback to global config
    }
}

/**
 * Load per-server AI config if it exists
 */
export function loadServerConfig(guildId) {
    const configPath = `./data/knowledge_bases/${guildId}/ai_config.json`;
    if (fs.existsSync(configPath)) {
        try {
            const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
            console.log(`[FOLDER] Loaded per-server AI config for Guild ${guildId}`);
            return config;
        } catch (e) {
            console.error(`⚠️ Failed to load per-server config:`, e.message);
        }
    }
    return null;
}

// --- [AI] STEP 1: INTELLIGENT ROUTER ---
export async function analyzeQuery(query, cfg) {
    try {
        const intents = cfg.ai?.intents || {};
        const entities = cfg.ai?.entities || {};
        const slangMap = cfg.ai?.slangMap || {};
        const domain = cfg.ai?.domain || "General";

        // Build slang reference for the prompt
        const slangExamples = Object.entries(slangMap)
            .map(([slang, meaning]) => `"${slang}" = ${meaning}`)
            .join("\n");

        // --- [FIX] UPGRADED ROUTER PROMPT ---
        // Uses CONCEPTUAL REASONING rules (Time, Math, Conditions) instead of just keywords
        // This prevents "Advisor Vesting" from being classified as FACTUAL
        const prompt = `
You are the semantic router for a ${domain} AI support bot.
Your job is to classify the user's query into one of two pipelines: "FACTUAL" or "REASONING".

User Query: "${query}"

### CLASSIFICATION RULES:

**OUTPUT "FACTUAL" ONLY IF:**
1. The user asks for a static link (Website, Twitter, Discord).
2. The user asks for a simple definition (What is X?).
3. The user asks for a Contract Address (CA) or Ticker.
*Examples:* "What is the website?", "CA?", "Twitter link?", "Who is the founder?"

**OUTPUT "REASONING" IF THE QUERY INVOLVES:**
1. **Time & Schedules:** Vesting, unlocks, dates, delays, "when will I get...", timelines, allocations over time.
2. **Math & Numbers:** Calculations, points formulas, conversion rates, fees, percentages, "how much".
3. **Conditions & Rules:** "What happens if...", "Why did I lose...", "How does X work?", "Can I...".
4. **Specific Roles:** Questions about specific user types (Advisors, Whales, VIPs, Team, Investors).
5. **Troubleshooting:** "My transaction failed", "I can't claim", "Sync error", "disappeared".
6. **Comparisons:** "What's the difference between...", "Which is better...".

### ENTITY CATEGORIES (For reference)
${Object.entries(entities).map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join("\n") || "None defined"}

### SLANG DICTIONARY (Translate these!)
${slangExamples || "None defined"}

### INSTRUCTIONS:
1. Classify query_type FIRST using the rules above.
2. If the query contains SLANG, translate it to technical terms.
3. Determine the INTENT (TECHNICAL, MECHANICS, TOKENOMICS, TROUBLESHOOTING, GENERAL).
4. Rate COMPLEXITY from 1-10 (1=simple fact, 10=multi-step reasoning).
5. Generate 5-8 SYNONYMS for the search.

### OUTPUT JSON ONLY:
{
  "query_type": "FACTUAL" | "REASONING",
  "intent": "ONE_OF_THE_INTENTS",
  "entities": ["ExtractedEntity1", "ExtractedEntity2"],
  "category": "EntityCategory",
  "synonyms": ["Synonym1", "Synonym2", "Synonym3", "Synonym4", "Synonym5"],
  "complexity_score": 1-10
}
`;
        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        const content = response.content.trim();
        const jsonMatch = content.match(/\{.*\}/s);
        if (jsonMatch) {
            const result = JSON.parse(jsonMatch[0]);

            // --- [FIX] PARANOID COMPLEXITY CHECK ---
            // If the LLM thinks it's even slightly complex, force REASONING
            // This prevents edge cases like "Advisor Vesting" slipping through
            if (result.complexity_score >= 4) {
                result.query_type = "REASONING";
                console.log(`[AI] ROUTER: Complexity ${result.complexity_score} >= 4, forcing REASONING`);
            }

            console.log(`[AI] ROUTER: Type=[${result.query_type || 'REASONING'}] Intent=[${result.intent}] Complexity=[${result.complexity_score}] Entities=[${result.entities?.join(", ") || "None"}]`);
            return result;
        }
        return { query_type: "REASONING", intent: "TECHNICAL", entities: [], category: "General", synonyms: [], complexity_score: 5 };
    } catch (e) {
        console.error("⚠️ Router Failed:", e.message);
        return { query_type: "REASONING", intent: "TECHNICAL", entities: [], category: "General", synonyms: [], complexity_score: 5 };
    }
}

// --- [AI] INTELLIGENT MESSAGE CLASSIFIER ---
/**
 * Uses LLM to classify messages and extract actual questions from greeting-prefixed messages.
 * Works for ANY language, ANY greeting style, ANY cultural variation.
 * 
 * Examples:
 *   "Gm, what is the website?" → { type: "QUESTION", extractedQuestion: "what is the website?" }
 *   "Bonjour! Comment ça marche?" → { type: "QUESTION", extractedQuestion: "Comment ça marche?" }
 *   "Gm" → { type: "GREETING", extractedQuestion: null }
 * 
 * @param {string} message - The user's message
 * @returns {Promise<{ type: 'GREETING'|'QUESTION'|'CHITCHAT', extractedQuestion: string|null, greeting: string|null }>}
 */
async function classifyMessage(message) {
    if (!message || message.trim().length === 0) {
        return { type: 'GREETING', extractedQuestion: null, greeting: null };
    }

    try {
        const prompt = `Classify this user message and extract any actual question.

MESSAGE: "${message}"

CLASSIFICATION RULES:
1. GREETING: Message is ONLY a greeting/salutation with NO question (e.g., "Hi", "Gm", "Hello everyone", "Bonjour", "مرحبا")
2. CHITCHAT: Casual conversation with no real question (e.g., "How are you?", "Thanks!", "Nice to meet you", "lol")
3. QUESTION: Contains an actual question or request - even if it STARTS with a greeting

IMPORTANT: If message starts with a greeting BUT contains a question, classify as QUESTION and extract ONLY the question.

OUTPUT JSON ONLY:
{
  "type": "GREETING or CHITCHAT or QUESTION",
  "extractedQuestion": "The question without greeting prefix, or null",
  "greeting": "The greeting that was stripped, or null"
}

Examples:
- "Gm, what is the website?" → {"type":"QUESTION","extractedQuestion":"what is the website?","greeting":"Gm"}
- "Bonjour, pouvez-vous m'aider?" → {"type":"QUESTION","extractedQuestion":"pouvez-vous m'aider?","greeting":"Bonjour"}
- "Gm" → {"type":"GREETING","extractedQuestion":null,"greeting":"Gm"}
- "What are the fees?" → {"type":"QUESTION","extractedQuestion":"What are the fees?","greeting":null}

OUTPUT ONLY VALID JSON:`;

        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        const content = response.content.trim();

        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const result = JSON.parse(jsonMatch[0]);
            console.log(`[AI] MESSAGE CLASSIFIER: Type=[${result.type}] Question=[${result.extractedQuestion || 'none'}]`);
            return {
                type: result.type || 'QUESTION',
                extractedQuestion: result.extractedQuestion || null,
                greeting: result.greeting || null
            };
        }
    } catch (e) {
        console.error("⚠️ Message classifier failed:", e.message);
    }

    // Fallback: treat as question to be safe
    return { type: 'QUESTION', extractedQuestion: message, greeting: null };
}

/**
 * Generates a contextual greeting/chitchat response using LLM.
 * Responds in the same language and style as the user.
 * 
 * @param {string} message - The user's message (greeting or chitchat)
 * @param {string} projectName - The project name for context
 * @param {string} type - 'GREETING' or 'CHITCHAT'
 * @returns {Promise<string>} A friendly response
 */
async function generateSocialResponse(message, projectName, type) {
    try {
        const prompt = `You are a friendly support bot for "${projectName}".
The user said: "${message}"

This is ${type === 'GREETING' ? 'a greeting' : 'casual chitchat'}. Respond with a SHORT, friendly message (1-2 sentences max) that:
1. Matches the user's language and energy
2. ${type === 'GREETING' ? 'Offers to help with questions' : 'Acknowledges what they said'}
3. Uses appropriate emoji

Respond ONLY with the message, nothing else:`;

        const response = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: prompt }]);
        return response.content.trim();
    } catch (e) {
        console.error("⚠️ Social response generation failed:", e.message);
        return `Hello! 👋 How can I help you with ${projectName} today?`;
    }
}

export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId) {
    return limitConcurrency(async () => {
        try {
            if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
            const vectorStore = vectorStores.get(guildId);
            if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

            // Update LRU access time
            touchStore(guildId);

            // ---------------------------------------------------------
            // [AI] INTELLIGENT MESSAGE CLASSIFICATION
            // Uses LLM to detect greetings/chitchat vs actual questions
            // Works for ANY language, ANY greeting style
            // ---------------------------------------------------------
            const classification = await classifyMessage(question);

            // Handle pure greetings and chitchat immediately (no KB search needed)
            if (classification.type === 'GREETING' || classification.type === 'CHITCHAT') {
                console.log(`[AI] ${classification.type} detected - generating social response`);
                const projectName = cfg.projectName || "the platform";
                return await generateSocialResponse(question, projectName, classification.type);
            }

            // Use extracted question (with greeting stripped) for processing
            const actualQuestion = classification.extractedQuestion || question;

            // ---------------------------------------------------------
            // [SHIELD]️ PROMPT INJECTION GUARD
            // ---------------------------------------------------------
            const sanitizedQuestion = sanitizeUserInput(actualQuestion);

            // ---------------------------------------------------------
            // MERGE PER-SERVER CONFIG (if exists)
            // ---------------------------------------------------------
            const serverConfig = loadServerConfig(guildId);
            if (serverConfig) {
                // Merge per-server AI config into cfg (per-server overrides global)
                cfg = {
                    ...cfg,
                    ai: {
                        ...cfg.ai,
                        intents: serverConfig.intents || cfg.ai?.intents,
                        entities: serverConfig.entities || cfg.ai?.entities,
                        slangMap: serverConfig.slangMap || cfg.ai?.slangMap,
                        lifecycle_rules: serverConfig.lifecycle_rules || cfg.ai?.lifecycle_rules,
                        edge_cases: serverConfig.edge_cases || cfg.ai?.edge_cases, // NEW: Include edge_cases for troubleshooting
                        domain: serverConfig.domain || cfg.ai?.domain,
                    },
                    projectName: serverConfig.projectName || cfg.projectName,
                };
                console.log(`[AI] Merged server config. Edge cases: ${serverConfig.edge_cases ? 'YES' : 'NO'}`);
            }

            // ---------------------------------------------------------
            // STEP 1: ROUTER (Analyze Query)
            // ---------------------------------------------------------
            const analysis = await analyzeQuery(sanitizedQuestion, cfg);

            // ---------------------------------------------------------
            // STEP 2: RETRIEVAL (Search Vector DB)
            // ---------------------------------------------------------

            // [TARGET] FACT SEARCH: For FACTUAL queries, try direct fact lookup first
            if (analysis.query_type === "FACTUAL") {
                const factResult = await searchFacts(guildId, sanitizedQuestion);
                if (factResult) {
                    console.log("[TARGET] FACT SEARCH: Found direct match in facts.json!");
                    return factResult;
                }
                console.log("[TARGET] FACT SEARCH: No direct match, falling back to vector search");
            }

            // Construct a rich search query with all terms
            const synonyms = analysis.synonyms || [];
            const entities = analysis.entities || [];
            const category = analysis.category || "";
            const intent = analysis.intent || "";

            // Build comprehensive search query
            let searchQuery = [
                sanitizedQuestion,
                ...synonyms,
                ...entities,
                category,
                intent,
                `General ${category} Rules`
            ].filter(Boolean).join(" ");

            // [START] FACTUAL BOOST: Add extra terms to help find simple facts
            if (analysis.query_type === "FACTUAL") {
                const lowerQ = sanitizedQuestion.toLowerCase();
                if (lowerQ.includes("website") || lowerQ.includes("url") || lowerQ.includes("link")) {
                    searchQuery += " website url http https reference official link";
                }
                if (lowerQ.includes("email") || lowerQ.includes("contact")) {
                    searchQuery += " email contact support reference";
                }
                if (lowerQ.includes("twitter") || lowerQ.includes("discord") || lowerQ.includes("social")) {
                    searchQuery += " twitter discord telegram social media community";
                }
            }

            console.log(`[SEARCH] SEARCH: "${searchQuery.substring(0, 100)}..."`);

            // Retrieve more chunks for FACTUAL queries to increase hit rate
            const chunkCount = analysis.query_type === "FACTUAL" ? 25 : 15;
            const candidates = await vectorStore.similaritySearch(searchQuery, chunkCount);
            console.log(`[DOCS] Retrieved ${candidates.length} chunks (${analysis.query_type} mode)`);

            // Log chunk sections for debugging
            if (candidates.length > 0) {
                const sections = [...new Set(candidates.map(c => c.metadata?.Section || "Unknown"))];
                console.log(`   Sections: ${sections.slice(0, 5).join(", ")}${sections.length > 5 ? "..." : ""}`);
            }

            // Construct Context String
            const context = candidates.map((r, i) => `
--- CHUNK ${i + 1} ---
Source: ${r.metadata.Section || "General"}
Content: ${r.pageContent}
`).join("\n");

            // ---------------------------------------------------------
            // STEP 3: REASONING (Generate Answer)
            // ---------------------------------------------------------

            // Note: Greetings and chitchat are already handled by classifyMessage() above
            // At this point, we know we have an actual QUESTION to answer

            const lowerQuestion = sanitizedQuestion.toLowerCase().trim();

            // Meta questions about the bot itself (use Reasoning Lane with full system prompt)
            const isMetaQuestion = /^(who are you|what are you|what can you do|how do you work|tell me about yourself|introduce yourself|what is your name|what'?s your name)[\s!?.]*$/i.test(lowerQuestion);

            // [START] FAST LANE: For simple factual queries (NOT meta-questions)
            if (analysis.query_type === "FACTUAL" && !isMetaQuestion) {
                console.log("[START] FAST LANE: Using direct extraction for factual query");

                // --- [FIX] ANTI-SCHIZOPHRENIC PROMPT ---
                // Removed the defensive "I don't have that information" clause
                // Bot should ONLY say that if it truly has nothing to cite
                const fastPrompt = `You are a helpful assistant. Answer the user's question directly using ONLY the information in the CONTEXT below.

### CONTEXT
${context}

### USER QUESTION
${sanitizedQuestion}

### INSTRUCTIONS
- Extract the answer directly from the context.
- If the context contains relevant information, answer directly and concisely.
- **CRITICAL:** Do NOT say "I don't have that information" if you are about to provide a citation from the context.
- Only say "I couldn't find that in my knowledge base" if the context truly contains NO relevant information at all.
- For URLs, names, dates, definitions: just provide the fact directly without disclaimers.

Answer:`;

                const fastResponse = await invokeWithBackoff(getModel("gpt-4o-mini"), [{ role: "user", content: fastPrompt }]);
                let fastAnswer = fastResponse.content.trim();

                // [SHIELD]️ ANTI-HALLUCINATION: Validate any URLs in the response
                fastAnswer = validateResponseUrls(fastAnswer, context, guildId);

                console.log("✅ Fast Lane response generated (URLs validated)");
                return fastAnswer;
            }

            // Log if using Reasoning Lane
            if (isMetaQuestion) console.log("[BOT] META QUESTION: Using Reasoning Lane with system prompt");

            // [AI] REASONING LANE: For complex queries, use full analysis
            console.log("[AI] REASONING LANE: Using full analysis for complex query");
            let systemPrompt = cfg.ai?.systemPrompt || PROJECT_CONFIG.ai.systemPrompt || "You are a helpful assistant.";

            // 1. Inject Variables
            systemPrompt = systemPrompt.replace(/{botName}/g, cfg.ai?.botName || "Veritas");
            systemPrompt = systemPrompt.replace(/{projectName}/g, cfg.projectName || "Ostium");

            // 2. Inject Lifecycle Rule + Edge Cases for relevant intents
            const lifecycleRule = cfg.ai?.lifecycle_rules?.[analysis.intent] || "No specific lifecycle constraints.";
            let ruleBlock = lifecycleRule;

            // For TROUBLESHOOTING or TERMINATION, also inject edge_cases
            if (["TROUBLESHOOTING", "TERMINATION"].includes(analysis.intent) && cfg.ai?.edge_cases) {
                const edgeCases = cfg.ai.edge_cases;
                ruleBlock += `\n\n**IMPORTANT EDGE CASES:**`;
                if (edgeCases.disappearing_items) {
                    ruleBlock += `\n- Items/trades can disappear due to: ${edgeCases.disappearing_items}`;
                }
                if (edgeCases.unexpected_closure) {
                    ruleBlock += `\n- Automatic closure triggers: ${edgeCases.unexpected_closure}`;
                }
                ruleBlock += `\n\nWhen a user asks about missing items or unexpected closures, ALWAYS check these protocol-specific causes FIRST before giving generic troubleshooting advice.`;
            }

            systemPrompt = systemPrompt.replace(/{LIFECYCLE_RULE}/g, ruleBlock);

            // 3. Inject Context
            let finalPrompt = systemPrompt;
            if (finalPrompt.includes("{INSERT_RETRIEVED_CHUNKS_HERE}")) {
                finalPrompt = finalPrompt.replace("{INSERT_RETRIEVED_CHUNKS_HERE}", context);
            } else {
                finalPrompt += `\n\n### CONTEXT\n${context}`;
            }

            // 4. Append History & Question
            const historyText = (memory || []).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n");
            finalPrompt += `\n\n### CONVERSATION HISTORY\n${historyText}\n\nUser: ${sanitizedQuestion}\nFinal Answer:`;

            // Call Smart Model (GPT-4o)
            const response = await invokeWithBackoff(getModel("gpt-4o"), [{ role: "user", content: finalPrompt }]);
            let answer = response.content.trim();

            // ---------------------------------------------------------
            // POST-PROCESSING (Extract Final Answer)
            // ---------------------------------------------------------
            // If the model followed instructions, it has a <THOUGHT> block.
            // We want to log the thought but only return the answer to the user.
            const thoughtMatch = answer.match(/<THOUGHT>([\s\S]*?)<\/THOUGHT>/);
            if (thoughtMatch) {
                console.log(`🤔 THOUGHT PROCESS:\n${thoughtMatch[1].trim()}\n-------------------`);
                // Remove the thought block from the final answer
                answer = answer.replace(/<THOUGHT>[\s\S]*?<\/THOUGHT>/, "").trim();
            }

            // Clean up "Final Answer:" prefix if present
            answer = answer.replace(/^Final Answer:\s*/i, "");

            // [SHIELD]️ ANTI-HALLUCINATION: Validate URLs in reasoning response too
            answer = validateResponseUrls(answer, context, guildId);

            return answer;

        } catch (err) {
            console.error("RAG Error:", err);
            return `I encountered an error while analyzing your request. Please try again.`;
        }
    });
}

// --- [AUTO-SYNC] Vector Store Persistence ---

/**
 * Save vector store to disk
 * @param {string} rawGuildId - Guild ID
 */
export async function saveVectorStore(rawGuildId) {
    const guildId = sanitizeGuildId(rawGuildId);
    if (!guildId) return;

    const store = vectorStores.get(guildId);
    if (!store) return;

    const dir = `./data/knowledge_bases/${guildId}`;
    try {
        await store.save(dir);
        console.log(`[SAVE] Vector store saved for guild ${guildId}`);
    } catch (err) {
        console.error(`[SAVE] Failed to save vector store for guild ${guildId}:`, err.message);
    }
}

/**
 * Alias for initKnowledgeBase (for auto-sync.js compatibility)
 */
export const initializeVectorStore = initKnowledgeBase;
