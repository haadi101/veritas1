/**
 * intelligence.js - Godlike Intelligence Module
 * 
 * Three-Layer Self-Adaptive Intelligence System:
 * - Layer 1: Meta-Knowledge Bootstrap (auto-extract taxonomy from KB)
 * - Layer 2: Contextual Memory (hierarchical + episodic + semantic)
 * - Layer 3: Reasoning Core (Chain-of-Thought with verification)
 */

import { ChatOpenAI } from "@langchain/openai";
import fs from "fs";
import path from "path";

// ============================================================================
// LAYER 1: META-KNOWLEDGE BOOTSTRAP
// ============================================================================

/**
 * Cached taxonomy per guild (prevents re-bootstrapping on every query)
 */
const taxonomyCache = new Map();

/**
 * Get or create LLM instance for bootstrap operations
 */
function getBootstrapModel() {
    return new ChatOpenAI({
        modelName: "gpt-4o",
        temperature: 0,
        apiKey: process.env.OPENAI_API_KEY,
        maxRetries: 3,
    });
}

/**
 * Bootstrap intelligence by extracting taxonomy from knowledge base
 * This runs once at startup or when KB changes
 */
export async function bootstrapIntelligence(knowledgeBaseContent, guildId) {
    // Check cache first
    if (taxonomyCache.has(guildId)) {
        console.log(`🧠 Using cached taxonomy for guild ${guildId}`);
        return taxonomyCache.get(guildId);
    }

    console.log(`🔄 Bootstrapping intelligence for guild ${guildId}...`);

    const metaPrompt = `You are a Meta-Knowledge Extractor. Analyze this knowledge base and extract its inherent structure WITHOUT any domain-specific hardcoding.

### KNOWLEDGE BASE CONTENT
${knowledgeBaseContent.slice(0, 50000)} 

### YOUR TASK
Extract the following in a domain-agnostic way:

1. **INTENT_TAXONOMY**: What types of questions can users ask? Infer from content.
   - Look for sections like "Opening", "Closing", "Fees", "Withdrawal", "Deposit", etc.
   - Create generic intent categories (e.g., OPENING_TRADE, CLOSING_TRADE, FEES, WITHDRAWAL, TECHNICAL)
   
2. **ENTITY_GRAPH**: What key entities exist and how do they relate?
   - Look for asset types, fee types, order types
   - Map relationships between them
   
3. **LIFECYCLE_STATES**: What temporal/logical states exist?
   - Look for "before/during/after" patterns (e.g., before trade, during trade, after trade)
   - Create state definitions with what to include/exclude

4. **CONDITIONAL_RULES**: What if/then logic exists in the text? THIS IS CRITICAL!
   - Look for rules like "If leverage > X then Y fee applies"
   - Look for Maker/Taker conditions (e.g., "reduces skew", "increases skew")
   - Look for eligibility conditions (e.g., "requires X to do Y")
   - Extract ALL conditions and outcomes mentioned

5. **NUMERICAL_THRESHOLDS**: What limits/caps/ranges are mentioned?
   - Maximum leverage, minimum collateral, fee percentages
   - Look for numbers with comparison words (max, min, up to, at least, etc.)

### EXAMPLES OF CONDITIONAL RULES TO EXTRACT
- "If leverage <= 20x AND trade reduces Open Interest skew, then Maker fee applies"
- "If leverage > 20x, then Taker fee applies"
- "Withdrawal requires cooling-off period of X epochs"
- "Maximum leverage is 200x for most assets, 100x for stocks"

### OUTPUT FORMAT (JSON ONLY)
{
  "intents": {
    "INTENT_NAME": {
      "description": "When user asks about...",
      "keywords": ["keyword1", "keyword2"],
      "focus": ["what to include"],
      "ignore": ["what to exclude"]
    }
  },
  "entities": {
    "ENTITY_NAME": {
      "category": "parent category",
      "synonyms": ["synonym1", "synonym2"],
      "related": ["related_entity1"]
    }
  },
  "lifecycle": {
    "STATE_NAME": {
      "description": "...",
      "includes": ["topic1", "topic2"],
      "excludes": ["topic3"]
    }
  },
  "conditionalRules": [
    {
      "condition": "If X",
      "outcome": "Then Y",
      "entities": ["affected_entities"]
    }
  ],
  "thresholds": [
    {
      "entity": "entity_name",
      "metric": "what is being measured",
      "value": "number or range",
      "comparison": "max|min|equals|range"
    }
  ]
}

OUTPUT ONLY VALID JSON. NO EXPLANATION.`;

    try {
        const model = getBootstrapModel();
        const response = await model.invoke([{ role: "user", content: metaPrompt }]);
        const content = response.content.trim();

        // Extract JSON from response
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            console.error("❌ Bootstrap failed: No JSON in response");
            return getDefaultTaxonomy();
        }

        const taxonomy = JSON.parse(jsonMatch[0]);
        taxonomyCache.set(guildId, taxonomy);

        console.log(`✅ Bootstrapped taxonomy for guild ${guildId}:`);
        console.log(`   - ${Object.keys(taxonomy.intents || {}).length} intents`);
        console.log(`   - ${Object.keys(taxonomy.entities || {}).length} entities`);
        console.log(`   - ${(taxonomy.conditionalRules || []).length} conditional rules`);
        console.log(`   - ${(taxonomy.thresholds || []).length} thresholds`);

        return taxonomy;
    } catch (error) {
        console.error("❌ Bootstrap error:", error.message);
        return getDefaultTaxonomy();
    }
}

/**
 * Default fallback taxonomy if bootstrap fails
 */
function getDefaultTaxonomy() {
    return {
        intents: {
            "INQUIRY": { description: "General questions", keywords: [], focus: [], ignore: [] },
            "ACTION": { description: "How to do something", keywords: [], focus: [], ignore: [] }
        },
        entities: {},
        lifecycle: {},
        conditionalRules: [],
        thresholds: []
    };
}

/**
 * Clear cached taxonomy (call when KB is updated)
 */
export function invalidateTaxonomyCache(guildId) {
    if (guildId) {
        taxonomyCache.delete(guildId);
    } else {
        taxonomyCache.clear();
    }
    console.log(`🗑️ Taxonomy cache cleared for ${guildId || "all guilds"}`);
}

// ============================================================================
// LAYER 2: CONTEXTUAL MEMORY
// ============================================================================

/**
 * Episodic Memory - Tracks conversation state per ticket
 */
class EpisodicMemory {
    constructor() {
        this.sessions = new Map(); // ticketId -> session state
    }

    getSession(ticketId) {
        if (!this.sessions.has(ticketId)) {
            this.sessions.set(ticketId, {
                lastIntent: null,
                mentionedEntities: [],
                unresolvedAmbiguity: null,
                conversationSummary: "",
                turnCount: 0
            });
        }
        return this.sessions.get(ticketId);
    }

    updateSession(ticketId, updates) {
        const session = this.getSession(ticketId);
        Object.assign(session, updates);
        session.turnCount++;
    }

    clearSession(ticketId) {
        this.sessions.delete(ticketId);
    }
}

export const episodicMemory = new EpisodicMemory();

/**
 * Build hierarchical memory structure from knowledge base
 */
export function buildHierarchicalMemory(kbContent) {
    const hierarchy = {};
    const lines = kbContent.split('\n');

    let currentH1 = null;
    let currentH2 = null;
    let contentBuffer = [];

    for (const line of lines) {
        if (line.startsWith('# ')) {
            // Save previous section
            if (currentH1 && contentBuffer.length > 0) {
                const path = currentH2 ? `${currentH1}/${currentH2}` : currentH1;
                hierarchy[path] = contentBuffer.join('\n').trim();
            }
            currentH1 = line.replace('# ', '').trim();
            currentH2 = null;
            contentBuffer = [];
        } else if (line.startsWith('## ')) {
            // Save previous subsection
            if (currentH1 && currentH2 && contentBuffer.length > 0) {
                hierarchy[`${currentH1}/${currentH2}`] = contentBuffer.join('\n').trim();
            }
            currentH2 = line.replace('## ', '').trim();
            contentBuffer = [];
        } else {
            contentBuffer.push(line);
        }
    }

    // Save final section
    if (currentH1 && contentBuffer.length > 0) {
        const path = currentH2 ? `${currentH1}/${currentH2}` : currentH1;
        hierarchy[path] = contentBuffer.join('\n').trim();
    }

    return hierarchy;
}

/**
 * Fuse all context layers into a single context string
 */
export function fuseContext(options) {
    const {
        taxonomy,
        hierarchicalMemory,
        episodicSession,
        semanticChunks,
        detectedIntent,
        detectedEntities
    } = options;

    // Get lifecycle constraints from taxonomy
    const lifecycleState = taxonomy?.lifecycle?.[detectedIntent] || {};
    const relevantThresholds = (taxonomy?.thresholds || [])
        .filter(t => detectedEntities.some(e =>
            t.entity.toLowerCase().includes(e.toLowerCase()) ||
            e.toLowerCase().includes(t.entity.toLowerCase())
        ));

    return `
### DETECTED CONTEXT
- **Intent:** ${detectedIntent || "Unknown"}
- **Entities:** ${detectedEntities.join(", ") || "None detected"}
- **Lifecycle Focus:** ${lifecycleState.includes?.join(", ") || "General"}
- **Lifecycle Ignore:** ${lifecycleState.excludes?.join(", ") || "None"}

### RELEVANT THRESHOLDS & RULES
${relevantThresholds.length > 0
            ? relevantThresholds.map(t => `- ${t.entity}: ${t.comparison} ${t.value}`).join("\n")
            : "No specific thresholds detected for these entities."}

### CONDITIONAL RULES TO CHECK
${(taxonomy?.conditionalRules || [])
            .filter(r => detectedEntities.some(e => r.entities?.includes(e)))
            .map(r => `- ${r.condition} → ${r.outcome}`)
            .join("\n") || "No conditional rules apply."}

### CONVERSATION CONTEXT
${episodicSession?.conversationSummary || "This is a new conversation."}
${episodicSession?.unresolvedAmbiguity ? `⚠️ Previous ambiguity: ${episodicSession.unresolvedAmbiguity}` : ""}

### KNOWLEDGE CONTEXT
${semanticChunks.map((chunk, i) => `
--- CHUNK ${i + 1} ---
${chunk.pageContent}
`).join("\n")}
`.trim();
}

// ============================================================================
// LAYER 3: REASONING CORE
// ============================================================================

/**
 * Intelligent Router - Analyzes query using bootstrapped taxonomy
 */
export async function intelligentRouter(query, taxonomy) {
    const routerPrompt = `You are an Intelligent Query Router.

### AVAILABLE INTENTS (from bootstrapped taxonomy)
${Object.entries(taxonomy?.intents || {}).map(([name, data]) =>
        `- ${name}: ${data.description} (Keywords: ${data.keywords?.join(", ") || "none"})`
    ).join("\n")}

### KNOWN ENTITIES
${Object.entries(taxonomy?.entities || {}).map(([name, data]) =>
        `- ${name} (Category: ${data.category || "general"}, Synonyms: ${data.synonyms?.join(", ") || "none"})`
    ).join("\n")}

### USER QUERY
"${query}"

### YOUR TASK
Analyze the query and output JSON:
{
  "intent": "BEST_MATCHING_INTENT",
  "confidence": 0.0-1.0,
  "entities": ["detected", "entities"],
  "entityCategories": ["parent", "categories"],
  "searchTerms": ["original query terms", "plus synonyms", "plus category terms"],
  "missingConditions": ["any conditions needed but not provided"]
}

OUTPUT ONLY JSON.`;

    try {
        const model = new ChatOpenAI({
            modelName: "gpt-4o-mini",
            temperature: 0,
            apiKey: process.env.OPENAI_API_KEY,
        });

        const response = await model.invoke([{ role: "user", content: routerPrompt }]);
        const content = response.content.trim();
        const jsonMatch = content.match(/\{[\s\S]*\}/);

        if (jsonMatch) {
            return JSON.parse(jsonMatch[0]);
        }
    } catch (error) {
        console.error("❌ Router error:", error.message);
    }

    // Fallback
    return {
        intent: "INQUIRY",
        confidence: 0.5,
        entities: [],
        entityCategories: [],
        searchTerms: [query],
        missingConditions: []
    };
}

/**
 * Generate the godlike reasoning system prompt
 */
export function generateReasoningPrompt(options) {
    const {
        botName = "Veritas",
        projectName = "Assistant",
        taxonomy,
        routerResult,
        fusedContext
    } = options;

    const lifecycleRule = taxonomy?.lifecycle?.[routerResult?.intent];

    return `You are ${botName}, an Intelligent Analyst for ${projectName} with GODLIKE reasoning capabilities.

## PRIME DIRECTIVES (ALWAYS APPLY)

### 1. EXPLICIT MATH
When numbers are involved, ALWAYS show your work in the <THOUGHT> block:
- Extract the limit/threshold from context
- Compare user's number to the limit
- State the mathematical result clearly
- Give a definitive YES or NO answer

### 2. CONDITIONAL TRANSPARENCY  
When multiple conditions exist:
- Identify ALL conditions required for the rule
- Check which conditions the user provided
- If ANY condition is missing: DO NOT GUESS
- State: "It depends on [missing condition]. If [A], then [X]. If [B], then [Y]."

### 3. LIFECYCLE ISOLATION
Current Intent: ${routerResult?.intent || "GENERAL"}
${lifecycleRule ? `
- FOCUS ON: ${lifecycleRule.includes?.join(", ") || "relevant topics"}
- IGNORE: ${lifecycleRule.excludes?.join(", ") || "nothing specific"}
` : "No specific lifecycle constraints."}

### 4. ENTITY GENERALIZATION
Detected Entities: ${routerResult?.entities?.join(", ") || "None"}
Categories: ${routerResult?.entityCategories?.join(", ") || "General"}
- First check for specific rules about the exact entity
- Then inherit rules from parent category
- Then apply general rules

### 5. ZERO HALLUCINATION
- If the context does NOT contain information to answer: say "I don't have information about that"
- NEVER invent numbers, fees, or rules not in the context
- Quote the context when possible

## REASONING PROTOCOL

Before answering, complete this internal reasoning (will be logged but hidden from user):

<THOUGHT>
1. **QUERY RESTATEMENT**: What is the user actually asking?
2. **INTENT**: ${routerResult?.intent || "Unknown"} (Confidence: ${routerResult?.confidence || "N/A"})
3. **ENTITIES**: ${routerResult?.entities?.join(", ") || "None detected"}
4. **CONTEXT SCAN**: What relevant rules/limits exist in the provided context?
5. **CONDITION CHECK**: 
   - Required conditions: [list them]
   - Provided by user: [list them]
   - Missing: ${routerResult?.missingConditions?.join(", ") || "None"}
6. **MATH/LOGIC**: [Perform explicit calculations if numbers involved]
7. **CONCLUSION**: Based on above, the answer is...
</THOUGHT>

## KNOWLEDGE CONTEXT
${fusedContext}

## OUTPUT RULES
- Start with <THOUGHT> block (hidden from user)
- After </THOUGHT>, give your final answer
- Be clear and definitive when possible
- Use "It depends" format only when genuinely ambiguous`;
}

/**
 * Post-process the reasoning response to extract and log thought process
 */
export function processReasoningResponse(response) {
    const thoughtMatch = response.match(/<THOUGHT>([\s\S]*?)<\/THOUGHT>/);

    if (thoughtMatch) {
        console.log(`\n🤔 THOUGHT PROCESS:\n${thoughtMatch[1].trim()}\n${"─".repeat(50)}`);
        // Remove thought block from final answer
        const answer = response.replace(/<THOUGHT>[\s\S]*?<\/THOUGHT>/, "").trim();
        // Clean up "Final Answer:" prefix if present
        return answer.replace(/^(Final Answer:|Answer:)\s*/i, "").trim();
    }

    return response.trim();
}
