/**
 * auto-sync.js - Auto-Sync Pipeline with Conflict Resolution
 * 
 * Implements the "Janitor Workflow":
 * 1. Sanitize - Clean Discord syntax
 * 2. Context Stitch - Fetch parent message if reply
 * 3. OCR - Transcribe images via GPT-4o Vision
 * 4. Search - Query FAISS for similar chunks
 * 5. Conflict Check - LLM evaluates obsolete data
 * 6. Delete - Remove old vectors (Filter & Rebuild)
 * 7. Upsert - Add new chunk with metadata
 */

import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { Document } from "@langchain/core/documents";
import { sanitizeDiscordMessage, hasMeaningfulContent } from "./sanitize.js";
import { vectorStores, initializeVectorStore, saveVectorStore } from "./knowledge.js";

const CONFLICT_MODEL = "gpt-4o-mini"; // Cheap/fast for conflict detection
const VISION_MODEL = "gpt-4o";        // For image OCR

/**
 * Main Auto-Sync Pipeline
 * @param {Message} msg - Discord message
 * @param {string} guildId - Guild ID
 * @returns {Promise<{deleted: string[], inserted: boolean, error?: string}>}
 */
export async function autoSync(msg, guildId) {
    const result = { deleted: [], inserted: false };

    try {
        // Step 1: Sanitize
        let content = sanitizeDiscordMessage(msg.content);

        // Step 2: Context Stitching (if reply)
        if (msg.reference?.messageId) {
            try {
                const parentMsg = await msg.channel.messages.fetch(msg.reference.messageId);
                if (parentMsg) {
                    const parentText = sanitizeDiscordMessage(parentMsg.content);
                    content = `Context: ${parentText}\nUpdate: ${content}`;
                }
            } catch (err) {
                console.log(`[AUTO-SYNC] Could not fetch parent message: ${err.message}`);
            }
        }

        // Step 3: OCR for images
        const imageUrls = msg.attachments
            .filter(a => /\.(png|jpg|jpeg|gif|webp)$/i.test(a.name || ''))
            .map(a => a.url);

        if (imageUrls.length > 0) {
            const transcriptions = await transcribeImages(imageUrls);
            if (transcriptions) {
                content += `\n\n[Image Content]: ${transcriptions}`;
            }
        }

        // Skip if no meaningful content
        if (!hasMeaningfulContent(content)) {
            console.log(`[AUTO-SYNC] Skipping message ${msg.id} - no meaningful content`);
            return result;
        }

        // Step 4: Ensure vector store exists
        let vectorStore = vectorStores.get(guildId);
        if (!vectorStore) {
            await initializeVectorStore(guildId);
            vectorStore = vectorStores.get(guildId);
        }

        if (!vectorStore) {
            console.log(`[AUTO-SYNC] No vector store for guild ${guildId}`);
            return result;
        }

        // Step 5: Search for similar chunks
        const similar = await vectorStore.similaritySearchWithScore(content, 3);

        // Step 6: Conflict Detection
        if (similar.length > 0) {
            const idsToDelete = await checkConflicts(content, similar);

            // Step 7: Delete obsolete (Filter & Rebuild)
            if (idsToDelete.length > 0) {
                await deleteFromStore(guildId, idsToDelete);
                result.deleted = idsToDelete;
            }
        }

        // Step 8: Upsert new document
        const doc = new Document({
            pageContent: content,
            metadata: {
                messageId: msg.id,
                channelId: msg.channel.id,
                authorId: msg.author.id,
                timestamp: msg.createdTimestamp,
                hasImage: imageUrls.length > 0,
                source: 'auto-sync'
            }
        });

        // Re-fetch store after potential rebuild
        vectorStore = vectorStores.get(guildId);
        if (vectorStore) {
            await vectorStore.addDocuments([doc]);
            await saveVectorStore(guildId);
            result.inserted = true;
            console.log(`[AUTO-SYNC] Inserted message ${msg.id} into guild ${guildId}`);
        }

    } catch (err) {
        console.error(`[AUTO-SYNC] Error processing message ${msg.id}:`, err.message);
        result.error = err.message;
    }

    return result;
}

/**
 * Transcribe images using GPT-4o Vision
 * @param {string[]} urls - Image URLs
 * @returns {Promise<string>} - Concatenated transcriptions
 */
async function transcribeImages(urls) {
    try {
        const llm = new ChatOpenAI({ model: VISION_MODEL, maxTokens: 500 });

        const transcriptions = [];
        for (const url of urls.slice(0, 3)) { // Limit to 3 images
            const response = await llm.invoke([
                {
                    role: "user",
                    content: [
                        { type: "text", text: "Transcribe all text in this announcement image. Summarize key data points concisely." },
                        { type: "image_url", image_url: { url } }
                    ]
                }
            ]);
            transcriptions.push(response.content);
        }

        return transcriptions.join('\n');
    } catch (err) {
        console.error(`[AUTO-SYNC] OCR failed:`, err.message);
        return '';
    }
}

/**
 * LLM-based conflict detection
 * @param {string} newContent - New message content
 * @param {Array} existingDocs - Array of [Document, score] tuples
 * @returns {Promise<string[]>} - Array of message IDs to delete
 */
async function checkConflicts(newContent, existingDocs) {
    try {
        const llm = new ChatOpenAI({ model: CONFLICT_MODEL, temperature: 0 });

        const existingList = existingDocs.map((d, i) =>
            `${i + 1}. [ID: ${d[0].metadata?.messageId || 'unknown'}] ${d[0].pageContent.slice(0, 200)}`
        ).join('\n');

        const response = await llm.invoke([
            {
                role: "system",
                content: "You are a Knowledge Base Manager. Identify obsolete information. Return JSON only, no markdown."
            },
            {
                role: "user",
                content: `NEW announcement:\n${newContent.slice(0, 500)}\n\nExisting entries:\n${existingList}\n\nDoes the NEW announcement explicitly contradict or update any existing entries? Return: {"ids_to_delete": []} (list of IDs to remove, or empty if no conflicts)`
            }
        ]);

        // Parse JSON response
        const jsonMatch = response.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            return parsed.ids_to_delete || [];
        }
        return [];
    } catch (err) {
        console.error(`[AUTO-SYNC] Conflict check failed:`, err.message);
        return [];
    }
}

/**
 * 🛡️ [FIX] Delete documents by rebuilding FAISS index
 * FAISS doesn't support direct deletion - must Filter & Rebuild
 * @param {string} guildId - Guild ID
 * @param {string[]} idsToDelete - Message IDs to remove
 */
async function deleteFromStore(guildId, idsToDelete) {
    if (idsToDelete.length === 0) return;

    const vectorStore = vectorStores.get(guildId);
    if (!vectorStore) return;

    try {
        // 1. Get all current documents from the store's docstore
        const allDocs = vectorStore.docstore._docs; // LangChain internal

        if (!allDocs || allDocs.size === 0) {
            console.log(`[AUTO-SYNC] No docs in store, skipping delete`);
            return;
        }

        // 2. Filter OUT the obsolete documents
        const keptDocs = Array.from(allDocs.values()).filter(doc =>
            !idsToDelete.includes(doc.metadata?.messageId)
        );

        console.log(`[AUTO-SYNC] Rebuilding index. Dropping ${idsToDelete.length} obsolete docs, keeping ${keptDocs.length}.`);

        // 3. Rebuild the store with ONLY the good docs
        if (keptDocs.length > 0) {
            const newStore = await FaissStore.fromDocuments(keptDocs, new OpenAIEmbeddings());

            // 4. Swap the memory reference
            vectorStores.set(guildId, newStore);

            // 5. Save to disk immediately
            await saveVectorStore(guildId);
        }
    } catch (err) {
        console.error(`[AUTO-SYNC] Delete/Rebuild failed:`, err.message);
    }
}
