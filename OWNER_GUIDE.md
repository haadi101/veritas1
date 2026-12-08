# Veritas Bot - Complete Owner Guide

> **Version**: 2.0 | **Last Updated**: November 2025

## Table of Contents

1. [System Overview](#system-overview)
2. [Initial Setup](#initial-setup)
3. [Environment Configuration](#environment-configuration)
4. [Bot Management Commands](#bot-management-commands)
5. [Client Bot Setup](#client-bot-setup)
6. [Live Management](#live-management)
7. [Monitoring & Analytics](#monitoring--analytics)
8. [Troubleshooting](#troubleshooting)
9. [Best Practices](#best-practices)
10. [Common Issues & Solutions](#common-issues--solutions)

---

## System Overview

Veritas is a multi-bot AI support system that allows you to:
- Run one **Master Bot** on your control server
- Deploy multiple **Client Bots** to customer servers
- Manage all bots from a single codebase
- Track usage, suspend services, and configure each client independently

### Architecture

```
┌─────────────────┐
│  Master Server  │ ← Your control server (Owner Only commands)
│   (Master Bot)  │
└────────┬────────┘
         │
    ┌────┴────┬────────┬────────┐
    │         │        │        │
┌───▼───┐ ┌──▼───┐ ┌──▼───┐ ┌──▼───┐
│Client │ │Client│ │Client│ │Client│
│Bot 1  │ │Bot 2 │ │Bot 3 │ │Bot 4 │
└───────┘ └──────┘ └──────┘ └──────┘
```

---

## Initial Setup

### Prerequisites

- Node.js v18+ installed
- Discord Developer Portal access
- Render.com account (or similar hosting)
- OpenAI API key
- Google Cloud Service Account (for Sheets logging)

### Step 1: Create Master Bot

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Click **New Application** → Name it "Veritas Master"
3. Go to **Bot** section:
   - Click **Reset Token** → Copy the token (save securely)
   - Enable **Privileged Gateway Intents**:
     - ✅ Presence Intent
     - ✅ Server Members Intent
     - ✅ Message Content Intent
4. Go to **OAuth2** → **URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: `Administrator` (or minimum: Manage Channels, Send Messages, Embed Links, Attach Files, Read Message History)
   - Copy the generated URL and invite to your master server

### Step 2: Deploy to Render.com

1. Push your code to GitHub
2. Create new **Web Service** on Render.com
3. Connect your GitHub repository
4. Configure:
   - **Build Command**: `npm install`
   - **Start Command**: `node deploy.js`
   - **Environment**: Node
5. Add environment variables (see next section)
6. Deploy!

---

## Environment Configuration

### Required Environment Variables

Set these in your Render.com dashboard (or `.env` for local testing):

```bash
# Discord Configuration
DISCORD_TOKEN=your_master_bot_token_here
CLIENT_ID=your_master_bot_application_id_here
DISCORD_GUILD_ID=your_master_server_id_here
MASTER_GUILD_ID=your_master_server_id_here  # CRITICAL: Same as DISCORD_GUILD_ID
OWNER_ID=your_discord_user_id_here

# OpenAI Configuration
OPENAI_API_KEY=sk-...your_openai_key_here

# Google Sheets (Optional - for logging)
GOOGLE_SHEETS_CREDENTIALS={"type":"service_account",...}
```

### How to Get IDs

#### Your Discord User ID (OWNER_ID)
1. Enable Developer Mode: Discord Settings → Advanced → Developer Mode
2. Right-click your username → Copy User ID

#### Server ID (DISCORD_GUILD_ID / MASTER_GUILD_ID)
1. Right-click your server icon → Copy Server ID
2. **IMPORTANT**: Set both `DISCORD_GUILD_ID` and `MASTER_GUILD_ID` to the same value

#### Application ID (CLIENT_ID)
1. Discord Developer Portal → Your Application → General Information
2. Copy **Application ID**

### Verification

After deployment, check logs for:
```
🔧 Environment Check:
   OWNER_ID: 123456789012345678
   MASTER_GUILD_ID: 987654321098765432
   DISCORD_GUILD_ID: 987654321098765432
```

If `MASTER_GUILD_ID` shows `undefined`, you forgot to set it!

---

## Bot Management Commands

All commands are **Owner Only** and work only in the master server.

### `/list-clients`

View all active client bots with detailed information.

**Output Example:**
```
📊 Active Bots & Servers

**Veritas Client** 🟢 Online
├ Server: Acme Corp (1234567890)
├ Usage: 45/1000 (5%)
├ Token: ✅
└ Project: Acme Support

**Support Bot** 🔴 SUSPENDED
├ Server: Beta Inc (0987654321)
├ Usage: 1200/1000 (120%)
├ Token: ✅
└ Reason: Payment overdue
```

### `/add-bot`

Add a new client bot to the system.

**Parameters:**
- `token` (required): Client bot token
- `client_id` (required): Client bot application ID
- `server_id` (required): Target server ID
- `mod_role` (optional): Moderator role ID
- `log_channel` (optional): Log channel ID
- `answered_sheet` (optional): Google Sheet ID for answered tickets
- `unanswered_sheet` (optional): Google Sheet ID for unanswered tickets

**Example:**
```
/add-bot
  token: MTIzNDU2Nzg5MDEyMzQ1Njc4.GhIjKl.MnOpQrStUvWxYz...
  client_id: 123456789012345678
  server_id: 987654321098765432
  mod_role: 111222333444555666
```

**What Happens:**
1. Bot configuration saved to `workspaces.json`
2. Bot starts automatically
3. Commands registered to client server
4. Success/failure message returned

### `/remove-bot`

Stop and remove a client bot.

**Parameters:**
- `server_id` (required): Server ID to remove

**Example:**
```
/remove-bot server_id: 987654321098765432
```

**What Happens:**
1. Bot disconnects from Discord
2. Configuration removed from `workspaces.json`
3. Bot will not restart on next deployment

### `/config-client`

Update configuration for an existing client.

**Parameters:**
- `server_id` (required): Target server ID
- `bot_name` (optional): Bot's nickname in that server
- `project_name` (optional): Project name for branding
- `bot_description` (optional): Bot description
- `system_prompt` (optional): Custom AI system prompt
- `mod_role` (optional): Moderator role ID
- `log_channel` (optional): Log channel ID
- `answered_sheet` (optional): Google Sheet ID
- `unanswered_sheet` (optional): Google Sheet ID
- `limit` (optional): Monthly request limit

**Example:**
```
/config-client
  server_id: 987654321098765432
  bot_name: Acme Support Bot
  project_name: Acme Corporation
  limit: 2000
```

### `/set-limit`

Quickly change monthly request limit for a client.

**Parameters:**
- `limit` (required): New monthly limit
- `server_id` (optional): Target server (defaults to current)

**Example:**
```
/set-limit limit: 5000 server_id: 987654321098765432
```

### `/reset-usage`

Reset monthly usage counter for a client.

**Parameters:**
- `server_id` (required): Target server ID

**Example:**
```
/reset-usage server_id: 987654321098765432
```

**Use Case:** Client paid for extra usage mid-month.

### `/check-client-usage`

View detailed usage report for a specific client.

**Parameters:**
- `server_id` (required): Target server ID

**Output Example:**
```
📊 Client Usage Report
Server ID: 987654321098765432

Status: 🟢 Active
Usage: 450 / 1000
Percentage: 45%
Month: 2025-11
```

### `/suspend-client`

Suspend a client's service (bot stops responding).

**Parameters:**
- `server_id` (required): Target server ID
- `reason` (optional): Suspension reason (default: "Payment overdue")

**Example:**
```
/suspend-client
  server_id: 987654321098765432
  reason: Payment failed - account on hold
```

**What Happens:**
1. Bot marked as suspended in `workspaces.json`
2. Bot stops responding to new tickets
3. Users see: "🔴 Service Suspended. Please contact support to resume service."

### `/resume-client`

Resume a suspended client's service.

**Parameters:**
- `server_id` (required): Target server ID

**Example:**
```
/resume-client server_id: 987654321098765432
```

---

## Client Bot Setup

### Creating a Client Bot

1. **Create Discord Application**:
   - Go to Discord Developer Portal
   - Create new application (e.g., "Acme Support Bot")
   - Enable **Privileged Intents** (same as master bot)
   - Copy **Token** and **Application ID**

2. **Invite to Client Server**:
   - OAuth2 → URL Generator
   - Scopes: `bot`, `applications.commands`
   - Permissions: `Administrator`
   - Invite to client's server

3. **Add to Veritas System**:
   ```
   /add-bot
     token: [client_bot_token]
     client_id: [client_application_id]
     server_id: [client_server_id]
   ```

4. **Configure (Optional)**:
   ```
   /config-client
     server_id: [client_server_id]
     bot_name: Acme Support
     project_name: Acme Corporation
     limit: 1000
   ```

### Setting Up Support Channel

In the **client server**, run:
```
/setup-support channel: #support
```

This posts the support dashboard with "Open Ticket" button.

---

## Live Management

### Maintenance Mode

Enable maintenance mode to prevent new tickets during updates or troubleshooting.

**Enable:**
```
/maintenance
  enabled: true
  message: System upgrade in progress. Back in 10 minutes!
```

**Disable:**
```
/maintenance enabled: false
```

**What Happens:**
- Users clicking "Open Ticket" see your custom message
- No new tickets can be created
- Existing tickets remain functional
- All other bot features work normally

**Use Cases:**
- Deploying major updates
- Troubleshooting issues
- Database maintenance
- Knowledge base updates

### Hot Reloading

Reload configuration files without restarting the bot.

**Command:**
```
/reload
```

**What Gets Reloaded:**
- `workspaces.json` - Client configurations
- `rules.json` - Auto-response rules
- `config.json` - Project settings

**Use Cases:**
- Updated client limits
- Changed project settings
- Modified auto-response rules
- No need to restart/redeploy

**Example Workflow:**
1. Edit `config.json` on GitHub
2. Wait for Render to deploy (or SSH and edit directly)
3. Run `/reload`
4. Changes take effect immediately

---

## Monitoring & Analytics

### Usage Tracking

**Check Overall Usage:**
```
/list-clients
```
Shows usage for all clients at a glance.

**Check Specific Client:**
```
/check-client-usage server_id: 987654321098765432
```

**Reset Usage:**
```
/reset-usage server_id: 987654321098765432
```

### Analytics Commands (Client Server)

These commands work in **client servers** (Admin/Mod only):

**`/report`** - Generate analytics digest
- Total tickets
- Answered vs escalated
- Unique users
- Top queries

**`/user-stats`** - Check user's ticket history
```
/user-stats user: @username
```

### Logs & Transcripts

**Transcript Storage:**
- Saved to `./data/transcripts/YYYY-MM-DD/`
- Organized by date
- Sent to log channel (if configured)

**Log Monitoring:**
- Check Render.com logs for errors
- Look for "🔴" error indicators
- Monitor memory usage (logged every minute)

---

## Troubleshooting

### Common Error Messages

#### "⛔ This server is not authorized to use Veritas"

**Cause:** Server not in whitelist OR `MASTER_GUILD_ID` not set correctly.

**Solution:**
1. Check if `MASTER_GUILD_ID` is set in Render environment variables
2. Verify it matches your master server ID
3. Check deployment logs for "🔧 Environment Check"
4. If undefined, add the variable and redeploy

#### "❌ Privileged Intents NOT enabled"

**Cause:** Bot doesn't have required intents enabled.

**Solution:**
1. Go to Discord Developer Portal
2. Select your application → Bot
3. Enable all three Privileged Gateway Intents
4. Restart the bot (redeploy on Render)

#### "🔴 Service Suspended"

**Cause:** Client was suspended via `/suspend-client`.

**Solution:**
```
/resume-client server_id: [server_id]
```

#### "⛔ Monthly Limit Reached"

**Cause:** Client exceeded monthly request limit.

**Solution:**
1. Increase limit: `/set-limit limit: 2000 server_id: [id]`
2. Or reset usage: `/reset-usage server_id: [id]`

#### Bot Not Responding

**Checklist:**
1. ✅ Check Render.com - is service running?
2. ✅ Check logs for errors
3. ✅ Verify bot is online in Discord
4. ✅ Check if client is suspended: `/list-clients`
5. ✅ Verify ticket channel permissions
6. ✅ Check if maintenance mode is enabled

### Debug Mode

**Enable Verbose Logging:**

Add to environment variables:
```
DEBUG=true
```

This will log:
- All interactions
- Configuration loads
- API calls
- Error stack traces

### Database Issues

**Reset Ticket Database:**
```bash
# SSH into Render or run locally
rm data/tickets.db
# Bot will recreate on next start
```

**Check Database:**
```bash
node test_db.js
```

### Knowledge Base Issues

**Reload Knowledge Base:**

In client server:
```
/update-knowledge
```

**Upload New Knowledge:**
```
/upload-knowledge file: [attach .txt file]
```

**Check Knowledge Base:**
```bash
node test_langchain.js
```

---

## Best Practices

### Security

1. **Never Share Tokens**
   - Keep bot tokens in environment variables only
   - Never commit tokens to Git
   - Rotate tokens if exposed

2. **Limit Owner Access**
   - Only set `OWNER_ID` to trusted users
   - Owner has full system control

3. **Use Mod Roles**
   - Configure `mod_role` for each client
   - Limits who can lock/unlock tickets

### Performance

1. **Set Reasonable Limits**
   - Default: 1000 requests/month per client
   - Adjust based on server size
   - Monitor usage regularly

2. **Monitor Memory**
   - Check Render logs for memory usage
   - Upgrade plan if consistently high

3. **Clean Up Transcripts**
   - Archive old transcripts periodically
   - Transcripts stored in `./data/transcripts/`

### Client Management

1. **Document Each Client**
   - Keep spreadsheet of server IDs, limits, contact info
   - Note custom configurations

2. **Regular Check-ins**
   - Run `/list-clients` weekly
   - Check for clients approaching limits
   - Proactively reach out

3. **Suspension Protocol**
   - Always provide clear reason
   - Communicate with client before suspending
   - Resume promptly after resolution

### Maintenance

1. **Use Maintenance Mode**
   - Enable before major updates
   - Provide ETA in message
   - Test in staging first

2. **Hot Reload When Possible**
   - Use `/reload` for config changes
   - Avoids downtime
   - Faster than full redeploy

3. **Backup Regularly**
   - Backup `workspaces.json` weekly
   - Backup `data/tickets.db` monthly
   - Keep transcripts archived

---

## Common Issues & Solutions

### Issue: Bot Commands Not Showing

**Symptoms:** Slash commands don't appear in Discord.

**Solutions:**
1. Wait 5 minutes (Discord caches commands)
2. Kick and re-invite bot
3. Check bot has `applications.commands` scope
4. Verify bot is online
5. Check Render logs for registration errors

### Issue: AI Responses Are Generic

**Symptoms:** Bot gives "I don't know" responses.

**Solutions:**
1. Upload knowledge base: `/upload-knowledge`
2. Check knowledge base exists: `./data/knowledge_bases/[server_id]/`
3. Verify OpenAI API key is valid
4. Check OpenAI API quota/billing

### Issue: Google Sheets Not Logging

**Symptoms:** No data appearing in Google Sheets.

**Solutions:**
1. Verify `GOOGLE_SHEETS_CREDENTIALS` is set correctly
2. Check service account has edit access to sheets
3. Verify sheet IDs are correct
4. Enable logging: `/toggle-logging enabled: true`
5. Check Render logs for "⚠️ Sheets Log Error"

### Issue: High Memory Usage

**Symptoms:** Render shows high memory, potential crashes.

**Solutions:**
1. Check number of active bots (each uses ~50-100MB)
2. Clear old transcripts
3. Restart service (redeploy)
4. Upgrade Render plan if needed
5. Check for memory leaks in logs

### Issue: Client Bot Offline

**Symptoms:** Bot shows offline in client server.

**Solutions:**
1. Check `/list-clients` - is bot listed?
2. Verify token is valid (not reset in Dev Portal)
3. Check Render logs for login errors
4. Verify intents are enabled
5. Try `/remove-bot` then `/add-bot` again

### Issue: Tickets Not Creating

**Symptoms:** "Open Ticket" button doesn't work.

**Solutions:**
1. Check bot has permission to create channels
2. Verify bot role is high enough in hierarchy
3. Check if maintenance mode is enabled: `/maintenance enabled: false`
4. Look for errors in Render logs
5. Verify user doesn't have existing ticket

---

## Quick Reference Card

### Essential Commands

```bash
# View all clients
/list-clients

# Add new client
/add-bot token: [token] client_id: [id] server_id: [id]

# Configure client
/config-client server_id: [id] limit: 1000

# Suspend/Resume
/suspend-client server_id: [id] reason: "Payment overdue"
/resume-client server_id: [id]

# Maintenance
/maintenance enabled: true message: "Upgrading system"
/maintenance enabled: false

# Hot reload
/reload

# Check usage
/check-client-usage server_id: [id]
```

### File Locations

```
./data/
├── tickets.db              # Ticket database
├── usage.json              # Usage tracking
├── workspaces.json         # Client configurations
├── rules.json              # Auto-response rules
├── knowledge_bases/        # AI knowledge bases
│   └── [server_id]/        # Per-server knowledge
└── transcripts/            # Ticket transcripts
    └── YYYY-MM-DD/         # Organized by date
```

### Support Resources

- **GitHub Issues**: Report bugs
- **Discord Developer Portal**: Manage bots
- **Render.com Dashboard**: Monitor deployment
- **OpenAI Platform**: Check API usage

---

## Appendix: Configuration Files

### workspaces.json Structure

```json
{
  "987654321098765432": {
    "token": "MTIzNDU2...",
    "clientId": "123456789012345678",
    "monthlyLimit": 1000,
    "projectName": "Acme Support",
    "botDescription": "Your AI assistant",
    "modRoleId": "111222333444555666",
    "logChannelId": "777888999000111222",
    "answeredSheetId": "1abc...",
    "unansweredSheetId": "2def...",
    "suspended": false,
    "loggingEnabled": true
  }
}
```

### config.json Structure

```json
{
  "projectName": "Veritas",
  "discord": {
    "supportChannelId": "123456789",
    "modRoleId": "987654321",
    "logChannelId": "456789123"
  },
  "sheets": {
    "answeredId": "1abc...",
    "unansweredId": "2def..."
  },
  "ai": {
    "systemPrompt": "You are a helpful support assistant...",
    "model": "gpt-4o-mini",
    "temperature": 0.7
  },
  "limits": {
    "monthly": 1000,
    "loggingEnabled": true
  }
}
```

---

**End of Owner Guide** | For questions or issues, check the troubleshooting section or review deployment logs.
