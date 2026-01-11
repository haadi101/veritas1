/**
 * sanitize.js - Discord Message Cleaner
 * 
 * Cleans Discord-specific syntax from messages before embedding into Vector DB.
 * Preserves meaningful content while removing mentions, custom emojis, and formatting.
 */

/**
 * Cleans Discord message for embedding
 * @param {string} text - Raw Discord message content
 * @returns {string} - Clean, natural language text
 */
export function sanitizeDiscordMessage(text) {
    if (!text || typeof text !== 'string') return '';

    return text
        // Remove role mentions <@&123>
        .replace(/<@&\d+>/g, '')
        // Remove user mentions <@123> or <@!123>
        .replace(/<@!?\d+>/g, '')
        // Remove @everyone and @here
        .replace(/@(everyone|here)/g, '')
        // Convert custom emojis <:name:123> or animated <a:name:123> to just :name:
        .replace(/<a?:(\w+):\d+>/g, ':$1:')
        // Remove channel mentions <#123>
        .replace(/<#\d+>/g, '')
        // Remove bold/italic/strikethrough but KEEP backticks (preserves code/contract addresses)
        .replace(/\*{1,3}|_{1,3}|~{2}/g, '')
        // Collapse multiple newlines
        .replace(/\n{3,}/g, '\n\n')
        // Collapse multiple spaces
        .replace(/ {2,}/g, ' ')
        .trim();
}

/**
 * Extract URLs from text
 * @param {string} text - Text to extract URLs from
 * @returns {string[]} - Array of URLs found
 */
export function extractUrls(text) {
    if (!text) return [];
    const urlPattern = /https?:\/\/[^\s\)\]\>\"\'\,]+/gi;
    return text.match(urlPattern) || [];
}

/**
 * Check if text has meaningful content (not just mentions/emojis)
 * @param {string} text - Sanitized text
 * @returns {boolean} - True if text has meaningful content
 */
export function hasMeaningfulContent(text) {
    const cleaned = sanitizeDiscordMessage(text);
    // Remove remaining emojis and check length
    const withoutEmojis = cleaned.replace(/:\w+:/g, '').trim();
    return withoutEmojis.length >= 10;
}
