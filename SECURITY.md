# Security Audit Report

## 🚨 Critical Findings

### 1. Path Traversal Vulnerability
*   **Location**: `deploy.js` (`/upload-knowledge`) and `buildKnowledgeBase.js`.
*   **Issue**: The `guildId` is used directly in file paths: `./data/knowledge_bases/${guildId}`.
*   **Risk**: If a malicious actor (or compromised Owner account) passes a `server_id` like `../../etc`, they could potentially write files outside the data directory.
*   **Fix**: Sanitize `guildId` to ensure it only contains digits (Discord IDs are always numeric).

## 🛡️ Best Practices Verified

### 1. Access Control
*   ✅ `/upload-knowledge` is restricted to **Admins** and **Owner**.
*   ✅ The `server_id` parameter (remote management) is restricted to **Owner Only**.

### 2. Rate Limiting
*   ✅ OpenAI calls have `maxRetries` and concurrency limits.
*   ✅ Google Sheets logs are queued to prevent rate limit abuse.

### 3. File Safety
*   ✅ File size is limited to 5MB.
*   ⚠️ **Improvement Needed**: Stricter file extension validation (allow only `.txt`, `.md`, `.pdf`).

## 📝 Action Plan
1.  ✅ **Sanitize Inputs**: Code updated to strip non-numeric characters from `guildId`.
2.  **Validate Extensions**: Reject files that don't end in `.txt`, `.md`, or `.pdf`.
