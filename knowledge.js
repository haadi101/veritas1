/**
 * knowledge.js - Enhanced with Godlike Intelligence
 * 
 * Integrates the 3-layer intelligence system:
 * - Layer 1: Meta-Knowledge Bootstrap
 * - Layer 2: Contextual Memory
 * - Layer 3: Reasoning Core
 */

import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { PROJECT_CONFIG } from "./config.js";
import fs from "fs";
import path from "path";

// Import Godlike Intelligence Module
import {
    bootstrapIntelligence,
    invalidateTaxonomyCache,
    episodicMemory,
    buildHierarchicalMemory,
    fuseContext,
    intelligentRouter,
    generateReasoningPrompt,
    processReasoningResponse
} from "./intelligence.js";

export const vectorStores = new Map(); // Map<GuildID, VectorStore>
const taxonomyStore = new Map(); // Map<GuildID, Taxonomy>
const hierarchicalMemoryStore = new Map(); // Map<GuildID, HierarchicalMemory>

// Simple Concurrency Limiter
const MAX_CONCURRENT_REQUESTS = 5;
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

function getModel(modelName = "gpt-4o-mini") {
    return new ChatOpenAI({
        modelName: modelName,
        temperature: 0.2,
        apiKey: process.env.OPENAI_API_KEY,
        maxRetries: 10,
    });
}

/**
 * Load raw knowledge base content for bootstrapping
 */
function loadRawKnowledgeBase(guildId) {
    // Try multiple possible locations for KB content
    const possiblePaths = [
        `./data/knowledge_bases/${guildId}/source.md`,
        `./data/knowledge_bases/${guildId}/knowledge.md`,
        `./Ostium-Whitepaper.md`,
        `./knowledge_base/whitepaper.md`
    ];

    for (const kbPath of possiblePaths) {
        if (fs.existsSync(kbPath)) {
            console.log(`📖 Loading raw KB from: ${kbPath}`);
            return fs.readFileSync(kbPath, 'utf-8');
        }
    }

    console.log(`⚠️ No raw KB found for guild ${guildId}, using fallback`);
    return "";
}

/**
 * Initialize knowledge base with Godlike Intelligence
 */
export async function initKnowledgeBase(guildId) {
    if (!guildId) return;
    const dir = `./data/knowledge_bases/${guildId}`;

    try {
        // Load Vector Store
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
            console.log(`✅ Knowledge base loaded for Guild ${guildId}. Path: ${dir}`);
        } else {
            console.log(`⚠️ No knowledge base found for Guild ${guildId} at ${dir}. Creating empty one.`);
            const docs = [new Document({ pageContent: "Initial knowledge base." })];
            const store = await FaissStore.fromDocuments(docs, new OpenAIEmbeddings({
                apiKey: process.env.OPENAI_API_KEY,
                model: "text-embedding-3-small",
                maxRetries: 10
            }));
            vectorStores.set(guildId, store);
        }

        // Bootstrap Intelligence (Layer 1)
        const rawKB = loadRawKnowledgeBase(guildId);
        if (rawKB) {
            const taxonomy = await bootstrapIntelligence(rawKB, guildId);
            taxonomyStore.set(guildId, taxonomy);

            // Build Hierarchical Memory (Layer 2)
            const hierarchical = buildHierarchicalMemory(rawKB);
            hierarchicalMemoryStore.set(guildId, hierarchical);
            console.log(`📊 Hierarchical memory built: ${Object.keys(hierarchical).length} sections`);
        }

    } catch (e) {
        console.error(`🔴 Failed to load KB for ${guildId}:`, e);
    }
}

/**
 * LEGACY: Old router for backward compatibility
 * This is now replaced by intelligentRouter but kept for fallback
 */
export async function analyzeQuery(query, cfg) {
    try {
        const intents = cfg.ai?.intents || {};
        const entities = cfg.ai?.entities || {};
        const domain = cfg.ai?.domain || "General";

        const prompt = `
You are a Semantic Router for a ${domain} AI Assistant.
User Query: "${query}"

### DEFINITIONS
${Object.entries(intents).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

### ENTITY CATEGORIES
${Object.entries(entities).map(([k, v]) => `- ${k}: ${v.join(", ")}`).join("\n")}

### INSTRUCTIONS
1. Analyze the User's Query.
2. Determine the INTENT from the list above.
3. Extract KEY ENTITIES and map them to a Category (e.g., "TSLA" -> "Stock").
4. Generate 3-5 SYNONYMS for the entities to aid search (e.g., "Oil" -> "CL/USD, Crude, WTI").

### OUTPUT JSON ONLY
{
  "intent": "ONE_OF_THE_INTENTS",
  "entities": ["ExtractedEntity1", "ExtractedEntity2"],
  "category": "EntityCategory",
  "synonyms": ["Synonym1", "Synonym2", "Synonym3"]
}
`;
        const response = await getModel("gpt-4o-mini").invoke([{ role: "user", content: prompt }]);
        const content = response.content.trim();
        const jsonMatch = content.match(/\{.*\}/s);
        if (jsonMatch) return JSON.parse(jsonMatch[0]);
        return { intent: "TECHNICAL", entities: [], category: "General", synonyms: [] };
    } catch (e) {
        console.error("⚠️ Router Failed:", e.message);
        return { intent: "TECHNICAL", entities: [], category: "General", synonyms: [] };
    }
}

/**
 * GODLIKE: Main answer function with 3-layer intelligence
 */
export async function getAnswerFromKnowledgeBase(question, memory, cfg, guildId, ticketId = null) {
    return limitConcurrency(async () => {
        try {
            if (!vectorStores.has(guildId)) await initKnowledgeBase(guildId);
            const vectorStore = vectorStores.get(guildId);
            if (!vectorStore) return "I am currently initializing my knowledge base. Please try again in a moment.";

            // Get or bootstrap taxonomy
            let taxonomy = taxonomyStore.get(guildId);
            if (!taxonomy) {
                const rawKB = loadRawKnowledgeBase(guildId);
                if (rawKB && rawKB.length > 100) {
                    console.log(`🔄 Bootstrapping intelligence from raw KB (${rawKB.length} chars)...`);
                    taxonomy = await bootstrapIntelligence(rawKB, guildId);
                    taxonomyStore.set(guildId, taxonomy);
                } else {
                    // Fallback: Try to reconstruct from vector store chunks
                    console.log(`⚠️ No raw KB found, trying to reconstruct from vector store...`);
                    try {
                        const allChunks = await vectorStore.similaritySearch("", 50);
                        if (allChunks.length > 0) {
                            const reconstructedKB = allChunks.map(c => c.pageContent).join("\n\n");
                            console.log(`🔧 Reconstructed KB from ${allChunks.length} chunks`);
                            taxonomy = await bootstrapIntelligence(reconstructedKB, guildId);
                            taxonomyStore.set(guildId, taxonomy);
                        }
                    } catch (e) {
                        console.log(`⚠️ Vector store reconstruction failed: ${e.message}`);
                    }
                }
            }

            // Ultimate fallback: Use config.json intents if still no taxonomy
            if (!taxonomy || Object.keys(taxonomy.intents || {}).length === 0) {
                console.log(`⚠️ Using config.json fallback for intents`);
                taxonomy = {
                    intents: cfg.ai?.intents || {},
                    entities: cfg.ai?.entities || {},
                    lifecycle: cfg.ai?.lifecycle_rules || {},
                    conditionalRules: [],
                    thresholds: []
                };
            }

            // =================================================================
            // LAYER 1 + 2: INTELLIGENT ROUTER (Uses bootstrapped taxonomy)
            // =================================================================
            console.log(`\n${"═".repeat(60)}`);
            console.log(`🧠 GODLIKE INTELLIGENCE ACTIVATED`);
            console.log(`   Taxonomy: ${Object.keys(taxonomy.intents || {}).length} intents, ${(taxonomy.thresholds || []).length} thresholds`);
            console.log(`${"═".repeat(60)}`);

            const routerResult = await intelligentRouter(question, taxonomy);

            console.log(`📍 ROUTER RESULT:`);
            console.log(`   Intent: ${routerResult.intent} (${(routerResult.confidence * 100).toFixed(0)}%)`);
            console.log(`   Entities: ${routerResult.entities.join(", ") || "None"}`);
            console.log(`   Categories: ${routerResult.entityCategories?.join(", ") || "None"}`);
            console.log(`   Missing Conditions: ${routerResult.missingConditions?.join(", ") || "None"}`);

            // =================================================================
            // LAYER 2: CONTEXTUAL RETRIEVAL (Enhanced search with all terms)
            // =================================================================
            const searchTerms = routerResult.searchTerms || [question];
            const searchQuery = searchTerms.join(" ");
            console.log(`🔍 SEARCH QUERY: "${searchQuery}"`);

            const semanticChunks = await vectorStore.similaritySearch(searchQuery, 15);
            console.log(`📚 Retrieved ${semanticChunks.length} chunks`);

            // Get episodic memory for this conversation
            const episodicSession = ticketId ? episodicMemory.getSession(ticketId) : null;

            // Fuse all context layers
            const fusedContext = fuseContext({
                taxonomy,
                hierarchicalMemory: hierarchicalMemoryStore.get(guildId),
                episodicSession,
                semanticChunks,
                detectedIntent: routerResult.intent,
                detectedEntities: routerResult.entities || []
            });

            // =================================================================
            // LAYER 3: GODLIKE REASONING ENGINE
            // =================================================================
            const reasoningPrompt = generateReasoningPrompt({
                botName: cfg.ai?.botName || "Veritas",
                projectName: cfg.projectName || "Ostium",
                taxonomy,
                routerResult,
                fusedContext
            });

            // Add conversation history
            const historyText = (memory || [])
                .map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
                .join("\n");

            const fullPrompt = reasoningPrompt +
                `\n\n### CONVERSATION HISTORY\n${historyText}\n\nUser: ${question}\n\nNow reason through this step by step:`;

            // Call GPT-4o for reasoning
            const response = await getModel("gpt-4o").invoke([{ role: "user", content: fullPrompt }]);
            const rawAnswer = response.content.trim();

            // Process response (extract THOUGHT, clean answer)
            const answer = processReasoningResponse(rawAnswer);

            // Update episodic memory
            if (ticketId) {
                episodicMemory.updateSession(ticketId, {
                    lastIntent: routerResult.intent,
                    mentionedEntities: [
                        ...(episodicSession?.mentionedEntities || []),
                        ...(routerResult.entities || [])
                    ],
                    unresolvedAmbiguity: routerResult.missingConditions?.length > 0
                        ? routerResult.missingConditions.join(", ")
                        : null
                });
            }

            console.log(`${"═".repeat(60)}\n`);

            return answer;

        } catch (err) {
            console.error("RAG Error:", err);
            return `I encountered an error while analyzing your request. Please try again.`;
        }
    });
}

/**
 * Force re-bootstrap intelligence for a guild
 * Call this when knowledge base is updated
 */
export async function rebootstrapIntelligence(guildId) {
    invalidateTaxonomyCache(guildId);
    taxonomyStore.delete(guildId);
    hierarchicalMemoryStore.delete(guildId);

    const rawKB = loadRawKnowledgeBase(guildId);
    if (rawKB) {
        const taxonomy = await bootstrapIntelligence(rawKB, guildId);
        taxonomyStore.set(guildId, taxonomy);

        const hierarchical = buildHierarchicalMemory(rawKB);
        hierarchicalMemoryStore.set(guildId, hierarchical);

        console.log(`🔄 Re-bootstrapped intelligence for guild ${guildId}`);
        return true;
    }
    return false;
}

/**
 * Clear episodic memory for a ticket (call when ticket closes)
 */
export function clearTicketMemory(ticketId) {
    episodicMemory.clearSession(ticketId);
}
