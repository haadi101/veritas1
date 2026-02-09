import "dotenv/config";
import {
  Client, GatewayIntentBits, PermissionsBitField,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  Events, REST, Routes, SlashCommandBuilder, EmbedBuilder, MessageFlags, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle
} from "discord.js";
import { Document } from "@langchain/core/documents";
import fs from "fs";
import path from "path";
import { google } from "googleapis";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import * as db from './db-postgres.js';
import { saveClient } from './db-postgres.js';
import { readJSON, writeJSON } from "./file.js";
import { PROJECT_CONFIG, WORKSPACES_FILE, RULES_FILE, USAGE_FILE } from "./config.js";
import { detectGreeting, sendSmart, queuedSend } from "./util.js";
import { initKnowledgeBase, getAnswerFromKnowledgeBase, generateAutoConfig, loadServerConfig, checkRateLimit, extractFactsWithGPT, generateTicketSummary, vectorStores } from "./knowledge.js";
import { startArchiver } from "./transcript-archiver.js";
import { autoSync } from "./auto-sync.js";
import { initShadowMonitor, handleShadowMessage, addShadowChannel, removeShadowChannel, getShadowChannels, isShadowChannel } from "./shadow-monitor.js";

// --- [SAFETY] STRUCTURED ERROR LOGGING ---
// Catches unhandled errors across all 30 servers for debugging
const INSTANCE_ID = process.env.SHARD_ID || process.env.RAILWAY_SERVICE_ID || 'main';

process.on('unhandledRejection', (reason, promise) => {
  console.error(`[FATAL][${INSTANCE_ID}] Unhandled Rejection at:`, promise);
  console.error(`[FATAL][${INSTANCE_ID}] Reason:`, reason);
  // Log stack trace if available
  if (reason instanceof Error) {
    console.error(`[FATAL][${INSTANCE_ID}] Stack:`, reason.stack);
  }
});

process.on('uncaughtException', (error) => {
  console.error(`[FATAL][${INSTANCE_ID}] Uncaught Exception:`, error);
  console.error(`[FATAL][${INSTANCE_ID}] Stack:`, error.stack);
  // Give time for logs to flush before crashing
  setTimeout(() => process.exit(1), 1000);
});

// Log startup with instance identifier
console.log(`[BOOT][${INSTANCE_ID}] Starting at ${new Date().toISOString()}`);

const OWNER_ID = process.env.OWNER_ID;
const DATA_DIR = "./data";

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

/* ---------------------------- GOOGLE SHEETS ---------------------------- */
let sheets;
try {
  const auth = new google.auth.GoogleAuth({
    credentials: process.env.GOOGLE_CREDENTIALS_JSON
      ? JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON)
      : readJSON("./credentials.json", {}),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  sheets = google.sheets({ version: "v4", auth });
  console.log("✅ Google Sheets initialized.");
} catch (err) {
  console.error("⚠️ Google Sheets init failed (logging disabled):", err.message);
}

/* ---------------------------- MULTI-BOT STATE ---------------------------- */
const clients = new Map();
const cooldowns = new Map();

/* ---------------------------- CACHING & RATE LIMITING ---------------------------- */
// Member cache (reduces API calls by 50-70%)
const memberCache = new Map();
const MEMBER_CACHE_TTL = 300000; // 5 minutes

// Role cache (reduces API calls for permission checks)
const roleCache = new Map();
const ROLE_CACHE_TTL = 300000; // 5 minutes

// Rate limit tracking
let rateLimitCount = 0;
let rateLimitWarnings = 0;

// 🛡️ [SRE FIX 4] Periodic cache sweep (replaces per-entry setTimeout timers)
// Prevents memory bloat from thousands of dangling setTimeout timers
setInterval(() => {
  const now = Date.now();
  let memberCleared = 0;
  let roleCleared = 0;

  for (const [key, val] of memberCache) {
    if (now - val.timestamp > MEMBER_CACHE_TTL) {
      memberCache.delete(key);
      memberCleared++;
    }
  }

  for (const [key, val] of roleCache) {
    if (now - val.timestamp > ROLE_CACHE_TTL) {
      roleCache.delete(key);
      roleCleared++;
    }
  }

  if (memberCleared > 0 || roleCleared > 0) {
    console.log(`[CACHE] Swept ${memberCleared} members, ${roleCleared} roles`);
  }
}, MEMBER_CACHE_TTL); // Sweep every 5 minutes

// 🛡️ [SRE FIX 3] Queue now imported from util.js (queuedSend)
// This ensures ALL Discord API calls (including sendSmart) go through ONE global queue

// Helper: Get cached member
async function getCachedMember(guild, userId) {
  const key = `${guild.id}-${userId}`;
  const cached = memberCache.get(key);

  if (cached && Date.now() - cached.timestamp < MEMBER_CACHE_TTL) {
    return cached.member;
  }

  try {
    const member = await guild.members.fetch(userId);
    memberCache.set(key, { member, timestamp: Date.now() });
    // 🛡️ [SRE FIX 4] Removed setTimeout - using periodic sweep instead
    return member;
  } catch (error) {
    console.error(`Failed to fetch member ${userId}:`, error.message);
    return null;
  }
}

// Helper: Get cached role
async function getCachedRole(guild, roleId) {
  const key = `${guild.id}-${roleId}`;
  const cached = roleCache.get(key);

  if (cached && Date.now() - cached.timestamp < ROLE_CACHE_TTL) {
    return cached.role;
  }

  try {
    const role = await guild.roles.fetch(roleId);
    if (role) {
      roleCache.set(key, { role, timestamp: Date.now() });
      // 🛡️ [SRE FIX 4] Removed setTimeout - using periodic sweep instead
    }
    return role;
  } catch (error) {
    console.error(`Failed to fetch role ${roleId}:`, error.message);
    return null;
  }
}

// Helper: Safe reply wrapper to handle expired interactions
async function safeReply(interaction, options) {
  try {
    // Check if interaction already handled
    if (interaction.replied || interaction.deferred) {
      return await interaction.editReply(options);
    }
    return await interaction.reply(options);
  } catch (error) {
    // Silently ignore "Unknown interaction" - means Discord already timed out (3s limit)
    if (error.code === 10062) {
      console.log(`[⏱️] Interaction expired for ${interaction.commandName || 'button'} (normal if slow response)`);
      return null;
    }
    throw error; // Re-throw other errors
  }
}

// Reset rate limit counter every hour
setInterval(() => {
  if (rateLimitCount > 0) {
    console.log(`[STATS] Rate Limit Stats (Last Hour):`);
    console.log(`   - Total hits: ${rateLimitCount}`);
    console.log(`   - Warnings: ${rateLimitWarnings}`);

    if (rateLimitCount > 50) {
      console.warn(`⚠️  HIGH RATE LIMIT USAGE: Consider implementing additional caching or upgrading instance`);
    }
  }
  rateLimitCount = 0;
  rateLimitWarnings = 0;
}, 3600000); // Every hour


/* ---------------------------- CONFIG HELPERS ---------------------------- */
let workspaces = readJSON(WORKSPACES_FILE, {});
let rules = readJSON(RULES_FILE, { default: [] });
let projectConfig = readJSON("./config.json", PROJECT_CONFIG);

// --- SHARDING LOGIC ---
if (process.env.IS_SHARDED === 'true' && process.env.SHARD_CLIENTS) {
  try {
    const shardClients = JSON.parse(process.env.SHARD_CLIENTS);
    const shardedWorkspaces = {};

    // Filter workspaces to only include assigned clients
    for (const gid of shardClients) {
      if (workspaces[gid]) {
        shardedWorkspaces[gid] = workspaces[gid];
      }
    }

    // Replace global workspaces with filtered list
    workspaces = shardedWorkspaces;
    console.log(`[Worker ${process.env.SHARD_ID}] [FOLDER] Loaded ${Object.keys(workspaces).length} assigned workspaces.`);
  } catch (err) {
    console.error(`[Worker ${process.env.SHARD_ID}] 🔴 Failed to parse SHARD_CLIENTS:`, err);
  }
}
// ----------------------

// Maintenance State
let maintenanceMode = false;
let maintenanceMessage = "⚠️ We are performing a brief system upgrade. Please try again in a few minutes.";

function getConfig(guildId) {
  const ws = workspaces[guildId] || {};
  return {
    supportChannelId: ws.supportChannelId || projectConfig.discord.supportChannelId,
    modRoleId: ws.modRoleId || projectConfig.discord.modRoleId,
    logChannelId: ws.logChannelId || projectConfig.discord.logChannelId,
    answeredSheetId: ws.answeredSheetId || projectConfig.sheets.answeredId,
    unansweredSheetId: ws.unansweredSheetId || projectConfig.sheets.unansweredId,
    monthlyLimit: ws.monthlyLimit ?? projectConfig.limits.monthly,
    loggingEnabled: ws.loggingEnabled ?? projectConfig.limits.loggingEnabled,
    systemPrompt: ws.systemPrompt || projectConfig.ai.systemPrompt,
    projectName: ws.projectName || projectConfig.projectName || "AI Assistant",
    botDescription: ws.botDescription || projectConfig.ai.description || "the advanced AI assistant",
    expansionPrompt: projectConfig.ai.expansionPrompt,
  };
}

function applyRules(content, cfg) {
  const text = (content || "").toLowerCase();
  const list = rules[cfg.supportChannelId] || rules.default || [];
  for (const r of list) {
    try { if (new RegExp(r.match, "i").test(text)) return r; } catch { }
  }
  return null;
}

// --- Usage Tracking (Now uses PostgreSQL via db-postgres.js) ---
// These are wrappers that call the persistent PostgreSQL functions
function currentMonth() { const d = new Date(); return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`; }

// Async wrapper for bumpUsage - call without await for fire-and-forget
async function bumpUsage(guildId) {
  await db.bumpUsage(guildId);
}

// Async wrapper for getUsage - must be awaited
async function getUsage(guildId) {
  return await db.getUsage(guildId);
}

function isTicketChannel(channel) {
  // Recognize both channel-based and thread-based tickets
  const isTicketName = channel?.name?.startsWith("ticket-") || channel?.name?.startsWith("🔴-help-");
  return isTicketName; // Works for both channels and threads
}

// --- Pagination Helper for Open Tickets ---
const TICKETS_PER_PAGE = 10;

function buildTicketPageEmbed(tickets, page, sortOrder = "oldest") {
  const totalPages = Math.ceil(tickets.length / TICKETS_PER_PAGE);
  const currentPage = Math.max(0, Math.min(page, totalPages - 1));
  const start = currentPage * TICKETS_PER_PAGE;
  const end = start + TICKETS_PER_PAGE;
  const pageTickets = tickets.slice(start, end);

  // Format age nicely
  const formatAge = (ms) => {
    const mins = Math.floor(ms / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${mins % 60}m`;
    return `${mins}m`;
  };

  // Build ticket list
  let description = "";
  let count = start;
  for (const t of pageTickets) {
    count++;
    const age = formatAge(t.ageMs);
    const status = t.isLocked ? "🔴 ESCALATED" : "🟢 AI Active";
    const ageWarning = t.ageMs > 24 * 60 * 60 * 1000 ? "⚠️" : "";

    description += `**${count}.** <#${t.channelId}> ${ageWarning}\n`;
    description += `   ├ Status: ${status}\n`;
    description += `   ├ Age: ${age} • Messages: ${t.messageCount}\n`;
    if (t.lastMessage) {
      description += `   └ Last: "${t.lastMessage.slice(0, 50)}..."\n`;
    }
    description += "\n";
  }

  const escalatedCount = tickets.filter(t => t.isLocked).length;
  const activeCount = tickets.length - escalatedCount;

  const embed = new EmbedBuilder()
    .setTitle("🎫 Open Tickets Dashboard")
    .setDescription(description.slice(0, 4000))
    .setColor(escalatedCount > 0 ? 0xFF6B6B : 0x5865F2)
    .addFields(
      { name: "[STATS] Summary", value: `**${tickets.length}** total • **${activeCount}** AI active • **${escalatedCount}** escalated`, inline: false }
    )
    .setFooter({ text: `Page ${currentPage + 1} of ${totalPages} • Sorted: ${sortOrder === "newest" ? "Newest First" : "Oldest First"} • ${start + 1}-${Math.min(end, tickets.length)} of ${tickets.length}` })
    .setTimestamp();

  // Build navigation buttons
  const components = [];
  if (totalPages > 1) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`tickets_page_${currentPage - 1}`)
        .setLabel("◀️ Prev")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(currentPage === 0),
      new ButtonBuilder()
        .setCustomId("tickets_page_refresh")
        .setLabel("[REFRESH] Refresh")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`tickets_page_${currentPage + 1}`)
        .setLabel("Next ▶️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(currentPage >= totalPages - 1)
    );
    components.push(row);
  }

  return { embed, components };
}

// --- Escalated Tickets Paginated Embed Builder ---
function buildEscalatedPageEmbed(tickets, currentPage = 0) {
  const PAGE_SIZE = 10;
  const totalPages = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages - 1);
  const start = page * PAGE_SIZE;
  const pageTickets = tickets.slice(start, start + PAGE_SIZE);

  const formatAge = (ms) => {
    const mins = Math.floor(ms / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${mins % 60}m`;
    return `${mins}m`;
  };

  let description = `**[!] ${tickets.length} tickets need human attention:**\n\n`;

  pageTickets.forEach((t, i) => {
    const age = formatAge(t.ageMs);
    const urgency = t.ageMs > 60 * 60 * 1000 ? "[!]" : "⏰";
    const topic = t.topicSummary ? `"${t.topicSummary}"` : "";

    description += `${urgency} **#${start + i + 1}** <#${t.channelId}>\n`;
    description += `   Waiting: **${age}** | User: <@${t.userId}>\n`;
    if (topic) description += `   Topic: ${topic}\n`;
    description += "\n";
  });

  const embed = new EmbedBuilder()
    .setTitle("[!] Escalated Tickets Queue")
    .setDescription(description.slice(0, 4000))
    .setColor(0xFF0000)
    .setFooter({ text: `Page ${page + 1} of ${totalPages} | ${tickets.length} total | Sorted oldest first` })
    .setTimestamp();

  const components = [];
  if (totalPages > 1) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`escalated_page_${page - 1}`)
        .setLabel("◀ Previous")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId("escalated_page_refresh")
        .setLabel("Refresh")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`escalated_page_${page + 1}`)
        .setLabel("Next ▶")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    );
    components.push(row);
  }

  return { embed, components };
}

// --- Clients List Paginated Embed Builder ---
async function buildClientsPageEmbed(workspaceEntries, clients, getUsage, projectConfig, currentPage = 0) {
  const PAGE_SIZE = 5;
  const totalPages = Math.max(1, Math.ceil(workspaceEntries.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages - 1);
  const start = page * PAGE_SIZE;
  const pageClients = workspaceEntries.slice(start, start + PAGE_SIZE);

  let description = "";

  for (const [gid, ws] of pageClients) {
    const usage = await getUsage(gid);
    const limit = ws.monthlyLimit ?? projectConfig.limits.monthly;
    const percentage = Math.round((usage / limit) * 100);

    let guildName = "Unknown Server";
    let botName = "Unknown Bot";
    let onlineStatus = "🔴 Offline";

    const botClient = Array.from(clients.values()).find(c => c.guilds.cache.has(gid));
    if (botClient) {
      const guild = botClient.guilds.cache.get(gid);
      if (guild) {
        guildName = guild.name;
        botName = guild.members.me?.displayName || botClient.user.username;
        onlineStatus = "🟢 Online";
      }
    }

    const statusEmoji = ws.suspended ? "🔴 SUSPENDED" : onlineStatus;
    const hasToken = ws.token ? "✅" : "[X]";

    description += `**${botName}** ${statusEmoji}\n`;
    description += `├ Server: ${guildName}\n`;
    description += `├ ID: \`${gid}\`\n`;
    description += `├ Usage: ${usage}/${limit} (${percentage}%)\n`;
    description += `├ Token: ${hasToken}\n`;
    if (ws.suspended) {
      description += `└ Reason: ${ws.suspensionReason || "Not specified"}\n`;
    } else {
      description += `└ Project: ${ws.projectName || "Default"}\n`;
    }
    description += "\n";
  }

  if (pageClients.length === 0) {
    description = "_No client bots configured._";
  }

  const embed = new EmbedBuilder()
    .setTitle("[STATS] Active Bots & Servers")
    .setDescription(description.slice(0, 4000))
    .setColor(0x5865F2)
    .setFooter({ text: `Page ${page + 1} of ${totalPages} | ${workspaceEntries.length} total clients` })
    .setTimestamp();

  const components = [];
  if (totalPages > 1) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`clients_page_${page - 1}`)
        .setLabel("◀ Previous")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId("clients_page_refresh")
        .setLabel("Refresh")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`clients_page_${page + 1}`)
        .setLabel("Next ▶")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    );
    components.push(row);
  }

  return { embed, components };
}

// --- Ticket Registry Embed Builder ---
function buildRegistryEmbed(data, filter = 'all') {
  const { tickets, total, page, totalPages } = data;

  const formatAge = (createdAt) => {
    const ms = Date.now() - new Date(createdAt).getTime();
    const mins = Math.floor(ms / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    return `${mins}m ago`;
  };

  const sentimentIcon = (s) => {
    if (s === 'high_risk') return '🔴';
    if (s === 'positive') return '🟢';
    return '[O]';
  };

  const filterLabel = filter === 'open' ? 'Open' : filter === 'closed' ? 'Closed' : 'All';

  let description = "";
  const start = page * 10;

  for (let i = 0; i < tickets.length; i++) {
    const t = tickets[i];
    const num = start + i + 1;
    const sentiment = sentimentIcon(t.sentiment);
    const status = t.closed_at ? '[LOCK] Closed' : (t.locked ? '🔴 Escalated' : '🟢 Open');
    const topic = t.topic_summary || 'No summary';
    const age = formatAge(t.created_at);

    description += `**#${num}** <#${t.channel_id}> | <@${t.user_id}> | ${sentiment}\n`;
    description += `-️ Topic: "${topic}"\n`;
    description += `-️ Status: ${status} • Created: ${age}\n\n`;
  }

  if (tickets.length === 0) {
    description = "No tickets found matching this filter.";
  }

  const embed = new EmbedBuilder()
    .setTitle("[ARCHIVE]️ Global Ticket Registry")
    .setDescription(description.slice(0, 4000))
    .setColor(0x5865F2)
    .setFooter({ text: `Page ${page + 1} of ${totalPages} • Displaying ${start + 1}-${Math.min(start + tickets.length, total)} of ${total} tickets • Filter: ${filterLabel}` })
    .setTimestamp();

  // Navigation + Filter + Export buttons
  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`registry_prev_${page - 1}_${filter}`)
      .setLabel("◀️ Previous")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page === 0),
    new ButtonBuilder()
      .setCustomId(`registry_next_${page + 1}_${filter}`)
      .setLabel("Next ▶️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages - 1)
  );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`registry_filter_${filter === 'all' ? 'open' : filter === 'open' ? 'closed' : 'all'}`)
      .setLabel(`[v] Filter: ${filterLabel}`)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`registry_export_${filter}`)
      .setLabel("📥 Export CSV")
      .setStyle(ButtonStyle.Success)
  );

  return { embed, components: [navRow, actionRow] };
}

/* ---------------------------- COMMANDS DEFINITION ---------------------------- */
const commands = [
  new SlashCommandBuilder().setName("update-knowledge").setDescription("Reload the knowledge base (Admin/Mod)"),
  new SlashCommandBuilder().setName("check-usage").setDescription("Show this workspace's usage this month"),
  new SlashCommandBuilder().setName("set-limit").setDescription("Set monthly request limit (Admin)")
    .addIntegerOption(o => o.setName("limit").setDescription("Requests per month").setRequired(true))
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (Optional)").setRequired(false)),
  new SlashCommandBuilder().setName("list-clients").setDescription("List all active clients and usage (Owner Only)"),
  new SlashCommandBuilder().setName("config-client").setDescription("Configure a client server (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID").setRequired(true))
    .addStringOption(o => o.setName("bot_name").setDescription("Bot Nickname"))
    .addStringOption(o => o.setName("project_name").setDescription("Project Name (for AI)"))
    .addStringOption(o => o.setName("bot_description").setDescription("Bot Description (for AI)"))
    .addStringOption(o => o.setName("system_prompt").setDescription("Custom AI System Prompt"))
    .addStringOption(o => o.setName("mod_role").setDescription("Moderator Role ID"))
    .addStringOption(o => o.setName("log_channel").setDescription("Log Channel ID"))
    .addStringOption(o => o.setName("answered_sheet").setDescription("Answered Sheet ID"))
    .addStringOption(o => o.setName("unanswered_sheet").setDescription("Unanswered Sheet ID"))
    .addIntegerOption(o => o.setName("limit").setDescription("Monthly Limit")),
  new SlashCommandBuilder().setName("add-bot").setDescription("Add a new client bot (Owner Only)")
    .addStringOption(o => o.setName("token").setDescription("Bot Token").setRequired(true))
    .addStringOption(o => o.setName("client_id").setDescription("Client Application ID").setRequired(true))
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID").setRequired(true))
    .addStringOption(o => o.setName("mod_role").setDescription("Moderator Role ID"))
    .addStringOption(o => o.setName("log_channel").setDescription("Log Channel ID"))
    .addStringOption(o => o.setName("answered_sheet").setDescription("Answered Sheet ID"))
    .addStringOption(o => o.setName("unanswered_sheet").setDescription("Unanswered Sheet ID")),
  new SlashCommandBuilder().setName("remove-bot").setDescription("Remove a client bot (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID to remove").setRequired(true)),
  new SlashCommandBuilder().setName("reset-usage").setDescription("Reset monthly usage for a client (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID").setRequired(true)),
  new SlashCommandBuilder().setName("check-client-usage").setDescription("Check usage for a specific client (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID").setRequired(true)),
  new SlashCommandBuilder().setName("suspend-client").setDescription("Suspend a client server (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID").setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for suspension")),
  new SlashCommandBuilder().setName("resume-client").setDescription("Resume a suspended client (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Server ID").setRequired(true)),
  new SlashCommandBuilder().setName("toggle-logging").setDescription("Enable/disable Google Sheets logging (Admin)")
    .addBooleanOption(o => o.setName("enabled").setDescription("true/false").setRequired(true)),
  new SlashCommandBuilder().setName("report").setDescription("Send analytics digest to mod-log (Admin/Mod)"),
  new SlashCommandBuilder().setName("lock-ticket").setDescription("Lock this ticket (Mod/Admin)"),
  new SlashCommandBuilder().setName("unlock-ticket").setDescription("Unlock this ticket (Mod/Admin)"),
  new SlashCommandBuilder().setName("setup-support").setDescription("Post the support dashboard (Admin only)")
    .addChannelOption(o => o.setName("channel").setDescription("Where to post the dashboard").setRequired(true)),
  new SlashCommandBuilder().setName("ping").setDescription("Check bot latency"),
  new SlashCommandBuilder().setName("user-stats").setDescription("Check user ticket history (Mod/Admin)")
    .addUserOption(o => o.setName("user").setDescription("The user to check").setRequired(true)),
  new SlashCommandBuilder().setName("wipe-history").setDescription("Clear AI memory for this ticket (Mod/Admin)"),
  new SlashCommandBuilder().setName("upload-knowledge").setDescription("Upload a document to the knowledge base (Admin Only)")
    .addAttachmentOption(o => o.setName("file").setDescription("The .txt file to upload").setRequired(true))
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (Owner Only)").setRequired(false)),
  new SlashCommandBuilder().setName("maintenance").setDescription("Enable/disable maintenance mode (Owner Only)")
    .addBooleanOption(o => o.setName("enabled").setDescription("Enable maintenance mode").setRequired(true))
    .addStringOption(o => o.setName("message").setDescription("Custom maintenance message")),
  new SlashCommandBuilder().setName("reload").setDescription("Reload all configuration files (Owner Only)"),
  new SlashCommandBuilder().setName("reset-knowledge").setDescription("Reset and clear the knowledge base (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (optional, defaults to current)").setRequired(false)),
  new SlashCommandBuilder().setName("clear-commands").setDescription("Clear duplicate slash commands (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID to clear commands").setRequired(false))
    .addBooleanOption(o => o.setName("global").setDescription("Clear global commands too").setRequired(false)),
  new SlashCommandBuilder().setName("open-tickets").setDescription("View all open tickets (Mod/Admin)")
    .addStringOption(o => o.setName("sort").setDescription("Sort tickets by age").setRequired(false)
      .addChoices(
        { name: "Newest First", value: "newest" },
        { name: "Oldest First", value: "oldest" }
      )),
  new SlashCommandBuilder().setName("escalated").setDescription("View escalated tickets needing human help (Mod/Admin)"),
  new SlashCommandBuilder().setName("search-transcripts").setDescription("Search through past ticket conversations (Mod/Admin)")
    .addStringOption(o => o.setName("query").setDescription("Search term to find in conversations").setRequired(true))
    .addUserOption(o => o.setName("user").setDescription("Filter by user (optional)").setRequired(false)),
  new SlashCommandBuilder().setName("user-history").setDescription("View all tickets from a user (Mod/Admin)")
    .addUserOption(o => o.setName("user").setDescription("The user to search").setRequired(true)),
  new SlashCommandBuilder().setName("tickets").setDescription("Global ticket registry (Mod/Admin)")
    .addSubcommand(sub => sub
      .setName("list")
      .setDescription("View all tickets with filters and export")
      .addStringOption(o => o.setName("filter").setDescription("Filter tickets").addChoices(
        { name: "All Tickets", value: "all" },
        { name: "Open Only", value: "open" },
        { name: "Closed Only", value: "closed" }
      ).setRequired(false))
    )
    .addSubcommand(sub => sub
      .setName("export")
      .setDescription("Export tickets to CSV")
      .addStringOption(o => o.setName("filter").setDescription("Filter tickets").addChoices(
        { name: "All Tickets", value: "all" },
        { name: "Open Only", value: "open" },
        { name: "Closed Only", value: "closed" }
      ).setRequired(false))
      .addIntegerOption(o => o.setName("days").setDescription("Export last N days (Default: 30)").setRequired(false))
      .addIntegerOption(o => o.setName("limit").setDescription("Max rows (Default: 10000)").setRequired(false))
    ),
  new SlashCommandBuilder().setName("auto-sync").setDescription("Manage auto-sync channels (Admin)")
    .addSubcommand(sub => sub
      .setName("add")
      .setDescription("Add a channel to auto-sync")
      .addChannelOption(o => o.setName("channel").setDescription("Channel to auto-sync").setRequired(true)))
    .addSubcommand(sub => sub
      .setName("remove")
      .setDescription("Remove a channel from auto-sync")
      .addChannelOption(o => o.setName("channel").setDescription("Channel to remove").setRequired(true)))
    .addSubcommand(sub => sub
      .setName("list")
      .setDescription("List all auto-sync channels")),
  new SlashCommandBuilder().setName("shadow-monitor").setDescription("Manage passive monitoring channels (Admin)")
    .addSubcommand(sub => sub
      .setName("add")
      .setDescription("Add a channel to shadow monitor")
      .addChannelOption(o => o.setName("channel").setDescription("Channel to monitor").setRequired(true)))
    .addSubcommand(sub => sub
      .setName("remove")
      .setDescription("Remove a channel from shadow monitor")
      .addChannelOption(o => o.setName("channel").setDescription("Channel to remove").setRequired(true)))
    .addSubcommand(sub => sub
      .setName("list")
      .setDescription("List all shadow monitor channels")),
];

async function refreshCommands(token, clientId, isMaster = false, guildId = null) {
  try {
    const rest = new REST({ version: "10" }).setToken(token);

    let commandsToRegister = commands;
    if (!isMaster) {
      // Filter out owner-only commands for client bots
      const ownerCommands = ["list-clients", "config-client", "add-bot", "remove-bot", "set-limit", "reset-usage", "check-client-usage", "suspend-client", "resume-client", "maintenance", "reload", "reset-knowledge"];
      commandsToRegister = commands.filter(cmd => !ownerCommands.includes(cmd.name));
    }

    console.log(`[REFRESH] Registering ${commandsToRegister.length} commands for ${clientId} (Master: ${isMaster}, Guild: ${guildId || "Global"})...`);

    const route = guildId
      ? Routes.applicationGuildCommands(clientId, guildId)
      : Routes.applicationCommands(clientId);

    await rest.put(route, { body: commandsToRegister });
    console.log(`✅ Commands registered for ${clientId} (Master: ${isMaster})`);
  } catch (error) {
    console.error(`🔴 Command deploy error for ${clientId}:`, error);
  }
}

/* ---------------------------- BOT FACTORY ---------------------------- */
async function startBot(token, clientId, isMaster = false) {
  if (!token) return;

  if (clients.has(token)) {
    console.log(`[REFRESH] Restarting bot for ${clientId}...`);
    const oldBot = clients.get(token);
    oldBot.destroy();
    clients.delete(token);
  }

  const bot = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
  });

  bot.once(Events.ClientReady, async () => {
    console.log(`✅ Logged in as ${bot.user.tag} (${isMaster ? "MASTER" : "CLIENT"})`);
    clients.set(token, bot);

    // For client bots, register commands to the specific guild for instant updates
    const guildId = !isMaster && bot.guilds.cache.size > 0 ? bot.guilds.cache.first().id : null;
    await refreshCommands(token, clientId, isMaster, guildId);

    // Initialize Shadow Monitor with Redis (optional - gracefully degrades without Redis)
    await initShadowMonitor({
      redisUrl: process.env.REDIS_URL,
      workspaces,
      vectorStores, // Pass vectorStores for Topic Check
      onTriggerRAG: {
        client: bot,
        trigger: async (msgData) => {
          const channel = await bot.channels.fetch(msgData.channelId).catch(() => null);
          if (!channel) return;

          // Fix argument mismatch here too
          const cfg = getConfig(msgData.guildId);
          const answer = await getAnswerFromKnowledgeBase(msgData.content, [], cfg, msgData.guildId);
          // const answer = await getAnswerFromKnowledgeBase(msgData.guildId, msgData.content, msgData.authorId, msgData.content);

          if (answer) {
            await queuedSend(() => channel.send({ content: answer, reply: { messageReference: msgData.messageId, failIfNotExists: false } }));
          }
        }
      }
    });

    // Rate limit monitoring
    bot.rest.on('rateLimited', (info) => {
      rateLimitCount++;
      console.log(`⚠️  Rate Limited [${rateLimitCount}]: ${info.route || 'Unknown route'}`);
      console.log(`   - Timeout: ${info.timeout}ms`);
      console.log(`   - Limit: ${info.limit}`);
      console.log(`   - Method: ${info.method} ${info.url}`);

      if (rateLimitCount > 10) {
        rateLimitWarnings++;
        console.warn(`[!] WARNING: ${rateLimitCount} rate limits hit! Consider implementing additional optimizations.`);
      }
    });
  });

  bot.on(Events.MessageCreate, async (msg) => {
    try {
      if (msg.author.bot) return;
      const guild = msg.guild; if (!guild) return;

      const cfg = getConfig(guild.id);

      // [SHIELD]️ WHITELIST PROTECTION
      // Master server always has full access
      const isMasterServer = guild.id === process.env.MASTER_GUILD_ID;

      if (!isMasterServer) {
        // If server is not in workspaces.json, ignore it
        // This prevents unauthorized usage if invite link is leaked
        const ws = workspaces[guild.id];
        if (!ws) {
          // Optional: Leave the server automatically
          // await guild.leave();
          return;
        }

        // Check if client is suspended
        if (ws.suspended) {
          if (isTicketChannel(msg.channel) || msg.channel.id === cfg.supportChannelId) {
            await queuedSend(() => msg.channel.send("🔴 **Service Suspended.** Please contact support to resume service."));
          }
          return;
        }
      }

      const used = await getUsage(guild.id);
      if (used >= cfg.monthlyLimit) {
        if (isTicketChannel(msg.channel) || msg.channel.id === cfg.supportChannelId) {
          await queuedSend(() => msg.channel.send("[X] **Monthly Limit Reached.** Please contact the administrator."));
        }
        return;
      }

      // --- [SHADOW MONITOR] Check if this channel is configured for passive monitoring ---
      console.log(`[SHADOW DEBUG] Guild: ${guild.id}, Channel: ${msg.channel.id}, isShadow: ${isShadowChannel(guild.id, msg.channel.id)}`);
      if (isShadowChannel(guild.id, msg.channel.id)) {
        try {
          // Create triggerRAG callback
          const triggerRAG = async (message) => {
            // IMPORTANT: Use message.guild.id, not captured guild variable
            const messageGuildId = message.guild?.id || guild.id;
            console.log(`[SHADOW DEBUG] triggerRAG using GuildID: ${messageGuildId}`);

            const cfg = getConfig(messageGuildId);
            // Fix: knowledge.js signature is (question, memory, cfg, guildId)
            const answer = await getAnswerFromKnowledgeBase(message.content, [], cfg, messageGuildId);
            if (answer) {
              await queuedSend(() => message.reply(answer));
            }
          };

          const handled = await handleShadowMessage(msg, bot, triggerRAG);
          if (handled) return; // Shadow monitor handled it
        } catch (err) {
          console.error('[SHADOW] Error:', err.message);
        }
      }

      // --- [AUTO-SYNC] Check if this channel is configured for auto-sync ---
      const ws = workspaces[guild.id];
      if (ws?.autoSyncChannels?.includes(msg.channel.id)) {
        try {
          const result = await autoSync(msg, guild.id);
          if (result.deleted.length > 0) {
            await msg.react('🧹'); // Cleaned old data
          }
          if (result.inserted) {
            await msg.react('✅'); // New data saved
          }
        } catch (err) {
          console.error('[AUTO-SYNC] Error:', err.message);
        }
        return; // Don't process as ticket
      }

      if (isTicketChannel(msg.channel)) {
        const text = msg.content.trim();
        const isLocked = await db.isTicketLocked(msg.channel.id);

        // Determine message role
        const member = msg.member;
        const isAdmin = member?.permissions.has(PermissionsBitField.Flags.Administrator);
        const isMod = cfg.modRoleId && member?.roles.cache.has(cfg.modRoleId);
        const role = (isAdmin || isMod) ? "moderator" : "user";

        // 🛡️ MENTION PROTECTION: Prevent users from inviting others to the ticket via @mentions
        // Discord auto-adds mentioned users to private threads - we need to undo this
        // EXCEPTION: Users CAN tag mods/admins for help
        if (role === "user" && msg.mentions.users.size > 0) {
          // Filter out: self-mentions, bot mentions, and mod/admin mentions (allowed)
          const unauthorizedMentions = [];

          for (const [userId, user] of msg.mentions.users) {
            // Skip self-mentions and bots
            if (userId === msg.author.id || user.bot) continue;

            // Check if mentioned user is a mod or admin
            try {
              const mentionedMember = await msg.guild.members.fetch(userId);
              const isMentionedAdmin = mentionedMember?.permissions.has(PermissionsBitField.Flags.Administrator);
              const isMentionedMod = cfg.modRoleId && mentionedMember?.roles.cache.has(cfg.modRoleId);

              // If NOT a mod/admin, add to unauthorized list
              if (!isMentionedAdmin && !isMentionedMod) {
                unauthorizedMentions.push({ userId, user });
              }
            } catch (err) {
              // If we can't fetch the member, assume unauthorized
              unauthorizedMentions.push({ userId, user });
            }
          }

          if (unauthorizedMentions.length > 0) {
            // Remove each unauthorized mentioned user from the thread
            for (const { userId, user } of unauthorizedMentions) {
              try {
                await msg.channel.members.remove(userId);
                console.log(`[SHIELD] Removed ${user.tag} from ticket ${msg.channel.name} (mention protection)`);
              } catch (err) {
                console.error(`[SHIELD] Failed to remove ${user.tag} from ticket:`, err.message);
              }
            }

            // Delete the original message that contained the mention
            try {
              await msg.delete();
            } catch (err) {
              console.error(`[SHIELD] Failed to delete mention message:`, err.message);
            }

            // Warn the user
            await queuedSend(() => msg.channel.send({
              content: `**[PRIVACY NOTICE]** <@${msg.author.id}>, you cannot invite other users to this ticket. Tagging mods/admins is allowed. Your message was removed.`
            }));

            return; // Don't process this message further
          }
        }

        // Always log messages, even if locked (for transcript completeness)
        await db.addMessage(msg.channel.id, role, text, msg.author.id, msg.author.tag);

        // If locked, skip AI processing but continue logging
        if (isLocked) return;

        if (detectGreeting(text)) {
          await queuedSend(() => msg.channel.sendTyping());
          await new Promise(r => setTimeout(r, 600));
          await queuedSend(() => msg.channel.send(`Hello <@${msg.author.id}> — I'm here. How can I help?`));
          bumpUsage(guild.id);
          return;
        }

        const rule = applyRules(text, cfg);
        if (rule) {
          if (rule.action === "tag_mod") {
            await queuedSend(() => msg.channel.send(`Flagging for review <@&${cfg.modRoleId}>.`));
            // 🛡️ [SRE FIX] Fire-and-forget - don't block on DB writes
            db.incrementMetric(guild.id, 'escalated', msg.author.id).catch(e => console.error('⚠️ Metric error:', e.message));
          }
          else if (rule.action === "reply" && rule.text) await queuedSend(() => msg.channel.send(rule.text));
        }

        await queuedSend(() => msg.channel.sendTyping());

        const rateCheck = checkRateLimit(msg.author.id);
        if (!rateCheck.allowed) {
          await queuedSend(() => sendSmart(msg.channel, `[TIME]️ **Slow down!** You've reached the query limit (10/minute). Try again in ${rateCheck.resetIn} seconds.`));
          return;
        }

        const history = await db.getTicketHistory(msg.channel.id);
        const answer = await getAnswerFromKnowledgeBase(text, history, cfg, msg.guild.id);

        await sendSmart(msg.channel, `**${bot.user.username}:** ${answer}`);
        await db.addMessage(msg.channel.id, "assistant", answer, bot.user.id, bot.user.tag);
        // 🛡️ [SRE FIX] Fire-and-forget - don't block on DB writes (analytics)
        db.trackQuery(guild.id, text).catch(e => console.error('⚠️ Query tracking error:', e.message));
        db.incrementMetric(guild.id, 'answered', msg.author.id).catch(e => console.error('⚠️ Metric error:', e.message));
        bumpUsage(guild.id);

        // Google Sheets Logging
        if (cfg.loggingEnabled) {
          const isUnanswered = /i (don't|do not) (know|have|find)|no information|cannot answer/i.test(answer);
          const targetSheetId = isUnanswered ? cfg.unansweredSheetId : cfg.answeredSheetId;

          if (targetSheetId) {
            logToSheets(targetSheetId, [new Date().toISOString(), msg.author.tag, text, answer, msg.channel.name, guild.name]);
          }
        }
      }
    } catch (err) {
      console.error(`🔴 [${bot.user?.tag}] Message Error:`, err);
    }
  });

  /* ---------------------------- GOOGLE SHEETS QUEUE ---------------------------- */
  const sheetQueue = [];
  let isProcessingQueue = false;

  // Process one log every 2 seconds to stay well under 60 req/min limit
  setInterval(async () => {
    if (sheetQueue.length === 0 || isProcessingQueue) return;

    isProcessingQueue = true;
    const task = sheetQueue.shift();

    try {
      // 🛡️ [SRE FIX] Add timeout to prevent hung requests from blocking queue forever
      await Promise.race([
        executeLogToSheets(task.spreadsheetId, task.values),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Sheet timeout (10s)')), 10000))
      ]);
    } catch (err) {
      console.error("⚠️ Queue Processing Error:", err.message);
    } finally {
      isProcessingQueue = false;
    }
  }, 2000);

  async function logToSheets(spreadsheetId, values) {
    // 🛡️ [SRE FIX] Backpressure: drop logs if queue is too long (prevents memory bloat)
    if (sheetQueue.length > 100) {
      console.warn(`⚠️ Sheet queue overflow (${sheetQueue.length}) - dropping log`);
      return;
    }
    // Push to queue instead of executing immediately
    sheetQueue.push({ spreadsheetId, values });
  }

  async function executeLogToSheets(spreadsheetId, values) {
    if (!sheets) return;
    try {
      // Step 1: Insert a blank row at position 2 (right after header)
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{
            insertDimension: {
              range: {
                sheetId: 0,
                dimension: "ROWS",
                startIndex: 1,
                endIndex: 2
              }
            }
          }]
        }
      });

      // Step 2: Write data to the newly inserted row
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: "A2",
        valueInputOption: "RAW",
        requestBody: { values: [values] }
      });
    } catch (err) {
      console.error("[X] Google Sheets Error:", err.message);
    }
  }

  bot.on(Events.InteractionCreate, async (interaction) => {
    const receiveTime = Date.now();
    const discordTimestamp = interaction.createdTimestamp;
    const networkLatency = receiveTime - discordTimestamp;

    // Log slow event delivery (indicates event loop blocking)
    if (networkLatency > 1000) {
      console.log(`[⚠️ SLOW] Event received ${networkLatency}ms after Discord sent it (${interaction.commandName || interaction.customId || 'unknown'})`);
    }

    try {
      if (!interaction.guildId) return;
      const cfg = getConfig(interaction.guildId);

      // [SHIELD]️ WHITELIST PROTECTION
      // Master server always has full access
      const isMasterServer = interaction.guildId === process.env.MASTER_GUILD_ID;

      if (!isMasterServer) {
        const ws = workspaces[interaction.guildId];
        if (!ws) {
          // Allow owner-only commands (like /config-client) to work so you can add the server!
          const isOwnerCommand = ["config-client", "add-bot", "list-clients"].includes(interaction.commandName);
          if (!isOwnerCommand) {
            return interaction.reply({ content: "[X] This server is not authorized to use Veritas. Please contact support.", flags: MessageFlags.Ephemeral });
          }
        }
      }

      if (interaction.isButton()) {
        if (interaction.customId === "create_ticket_start") {
          const cooldownKey = `ticket_${interaction.user.id}`;
          if (cooldowns.has(cooldownKey) && Date.now() - cooldowns.get(cooldownKey) < 300000) {
            return interaction.reply({ content: "[WAIT] Please wait 5 minutes.", flags: MessageFlags.Ephemeral });
          }
          cooldowns.set(cooldownKey, Date.now());

          if (maintenanceMode) {
            return interaction.reply({ content: maintenanceMessage, flags: MessageFlags.Ephemeral });
          }

          const modal = new ModalBuilder().setCustomId('ticket_modal').setTitle('Open Support Ticket');
          const input = new TextInputBuilder().setCustomId('ticket_issue').setLabel("Issue").setStyle(TextInputStyle.Paragraph).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));

          // 🛡️ [FIX] Handle case where interaction is already acknowledged
          try {
            await interaction.showModal(modal);
          } catch (modalErr) {
            if (modalErr.code === 40060) {
              // Interaction already acknowledged - likely timeout or duplicate
              console.log(`[⏱️] Modal show failed (already acknowledged): ${interaction.user.tag}`);
            } else {
              throw modalErr; // Re-throw other errors
            }
          }
        }
        if (interaction.customId === "close_ticket_prompt") {
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("close_ticket_confirm").setLabel("Yes, Close").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId("close_ticket_cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
          );
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          await interaction.editReply({ content: "Close ticket?", components: [row] });
        }
        if (interaction.customId === "close_ticket_confirm") {
          await interaction.deferUpdate();
          // 🛡️ [SRE FIX] Queued send to prevent rate limit ban if 50 tickets close at once
          await queuedSend(() => interaction.channel.send("Closing..."));

          // 🛡️ [SRE FIX] Cap history at 500 messages for transcript to prevent OOM
          // The database default is 1000, but 500 is safer for file buffering
          const history = await db.getTicketHistory(interaction.channel.id, 500);
          if (history && history.length > 0) {
            const date = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
            const transcriptDir = `./data/transcripts/${date}`;
            if (!fs.existsSync(transcriptDir)) fs.mkdirSync(transcriptDir, { recursive: true });

            const header = `TRANSCRIPT\nServer: ${interaction.guild.name} (${interaction.guildId})\nChannel: ${interaction.channel.name}\nDate: ${new Date().toISOString()}\n--------------------------------------------------\n\n`;
            const lines = history.map(m => {
              const userInfo = m.username ? `${m.username} (${m.user_id})` : 'Unknown';
              return `[${m.timestamp}] ${m.role.toUpperCase()} [${userInfo}]: ${m.content}`;
            }).join("\n");
            const fullContent = header + lines;

            const buffer = Buffer.from(fullContent, "utf-8");
            const filename = `transcript-${interaction.channel.name}-${Date.now()}.txt`;
            const transcript = new AttachmentBuilder(buffer, { name: filename });

            // Save to file system (async to avoid blocking event loop)
            const filePath = path.join(transcriptDir, filename);
            await fs.promises.writeFile(filePath, fullContent);
            console.log(`[NOTE] Transcript saved: ${filePath}`);

            if (cfg.logChannelId) {
              const logChannel = interaction.guild.channels.cache.get(cfg.logChannelId);
              if (logChannel) {
                try {
                  await logChannel.send({ content: `[NOTE] Transcript for **${interaction.channel.name}**`, files: [transcript] });
                } catch (err) {
                  console.error(`⚠️ Failed to send transcript to log channel (${cfg.logChannelId}):`, err.message);
                }
              }
            }
          }

          await db.softDeleteTicket(interaction.channel.id);

          // 🎫 THREAD CLOSE: Archive and lock instead of delete
          // This preserves the transcript and allows mods to review if needed
          if (interaction.channel.isThread()) {
            // Lock BEFORE archiving - archived threads can't be modified
            await interaction.channel.setLocked(true);
            await interaction.channel.setArchived(true);
          } else {
            // Fallback for legacy channel-based tickets
            // 🛡️ [SRE FIX] Log deletion errors instead of silent catch
            // 🛡️ [SRE FIX] Queued delete to prevent rate limit ban
            setTimeout(async () => {
              try {
                await queuedSend(() => interaction.channel.delete());
              } catch (err) {
                console.error(`⚠️ Failed to delete channel ${interaction.channel.id}: ${err.message}`);
              }
            }, 3000);
          }
        }
        if (interaction.customId === "close_ticket_cancel") {
          await interaction.update({ content: "Cancelled", components: [] });
        }
        // --- Lock Ticket Button (Admin/Mod Only) ---
        if (interaction.customId === "lock_ticket_btn") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "🔒 **Admin/Mod Only** - Only staff can lock tickets.", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();
          await db.lockTicket(interaction.channel.id);

          // Notify in channel
          await queuedSend(() => interaction.channel.send(`🔒 **Ticket Locked** by <@${interaction.user.id}>\n**${interaction.client.user.username}** will stop responding until unlocked.`));

          // Update buttons to show locked state
          const lockedRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("unlock_ticket_btn").setLabel("Unlock Ticket").setStyle(ButtonStyle.Success).setEmoji("🔓"),
            new ButtonBuilder().setCustomId("request_human").setLabel("Human Requested").setStyle(ButtonStyle.Secondary).setDisabled(true),
            new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close").setStyle(ButtonStyle.Danger)
          );

          // Edit the original welcome message to update buttons
          const messages = await interaction.channel.messages.fetch({ limit: 10 });
          const welcomeMsg = messages.find(m => m.author.id === interaction.client.user.id && m.components.length > 0);
          if (welcomeMsg) {
            await welcomeMsg.edit({ components: [lockedRow] });
          }
        }

        // --- Unlock Ticket Button (Admin/Mod Only) ---
        if (interaction.customId === "unlock_ticket_btn") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "🔓 **Admin/Mod Only** - Only staff can unlock tickets.", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();
          await db.unlockTicket(interaction.channel.id);

          // Notify in channel
          await queuedSend(() => interaction.channel.send(`🔓 **Ticket Unlocked** by <@${interaction.user.id}>\n**${interaction.client.user.username}** will resume responding.`));

          // Update buttons back to normal state
          const unlockedRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("lock_ticket_btn").setLabel("Lock Ticket").setStyle(ButtonStyle.Secondary).setEmoji("🔒"),
            new ButtonBuilder().setCustomId("request_human").setLabel("Request Human").setStyle(ButtonStyle.Primary).setEmoji("👤"),
            new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close").setStyle(ButtonStyle.Danger)
          );

          // Edit the original welcome message to update buttons
          const messages = await interaction.channel.messages.fetch({ limit: 10 });
          const welcomeMsg = messages.find(m => m.author.id === interaction.client.user.id && m.components.length > 0);
          if (welcomeMsg) {
            await welcomeMsg.edit({ components: [unlockedRow] });
          }
        }

        if (interaction.customId === "request_human") {
          await interaction.deferUpdate();

          // Lock the ticket immediately
          await db.lockTicket(interaction.channel.id);

          // Tag moderators
          const modPing = cfg.modRoleId ? `<@&${cfg.modRoleId}>` : "@Moderators";
          // 🛡️ [SRE FIX] Queued send
          await queuedSend(() => interaction.channel.send(`[!] **Human Support Requested**\n${modPing}, <@${interaction.user.id}> needs assistance. The AI has been paused.`));

          // Track escalation (🛡️ fire-and-forget)
          db.incrementMetric(interaction.guildId, 'escalated', interaction.user.id).catch(e => console.error('⚠️ Metric error:', e.message));

          // Update button to show ticket is locked
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("unlock_ticket_btn").setLabel("Unlock Ticket").setStyle(ButtonStyle.Success).setEmoji("🔓"),
            new ButtonBuilder().setCustomId("request_human").setLabel("Human Requested").setStyle(ButtonStyle.Secondary).setDisabled(true),
            new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close").setStyle(ButtonStyle.Danger)
          );

          // Edit the original welcome message to update buttons
          const messages = await interaction.channel.messages.fetch({ limit: 10 });
          const welcomeMsg = messages.find(m => m.author.id === interaction.client.user.id && m.components.length > 0);
          if (welcomeMsg) {
            await welcomeMsg.edit({ components: [row] });
          }
        }

        // --- Pagination Buttons for /open-tickets ---
        if (interaction.customId.startsWith("tickets_page_")) {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();

          // Re-fetch tickets for fresh data
          let tickets = await db.getOpenTickets(interaction.guildId);

          if (tickets.length === 0) {
            return interaction.editReply({ content: "✅ **No open tickets!** All caught up.", embeds: [], components: [] });
          }

          // Extract sort order from current embed footer
          const footer = interaction.message.embeds[0]?.footer?.text || "";
          const sortMatch = footer.match(/Sorted: (Newest First|Oldest First)/);
          const sortOrder = sortMatch && sortMatch[1] === "Newest First" ? "newest" : "oldest";

          // Re-apply sorting
          if (sortOrder === "newest") {
            tickets.sort((a, b) => a.ageMs - b.ageMs);
          } else {
            tickets.sort((a, b) => b.ageMs - a.ageMs);
          }

          // Parse page from customId
          let page = 0;
          if (interaction.customId === "tickets_page_refresh") {
            // Get current page from footer
            const pageMatch = footer.match(/Page (\d+)/);
            page = pageMatch ? parseInt(pageMatch[1]) - 1 : 0;
          } else {
            page = parseInt(interaction.customId.replace("tickets_page_", ""));
          }

          const { embed, components } = buildTicketPageEmbed(tickets, page, sortOrder);
          await interaction.editReply({ embeds: [embed], components });
        }

        // --- Escalated Pagination Buttons ---
        if (interaction.customId.startsWith("escalated_page_")) {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();

          const tickets = await db.getEscalatedTickets(interaction.guildId);

          if (tickets.length === 0) {
            return interaction.editReply({ content: "✅ **No escalated tickets!** All caught up.", embeds: [], components: [] });
          }

          let page = 0;
          if (interaction.customId === "escalated_page_refresh") {
            const footer = interaction.message.embeds[0]?.footer?.text || "";
            const match = footer.match(/Page (\d+)/);
            page = match ? parseInt(match[1]) - 1 : 0;
          } else {
            page = parseInt(interaction.customId.replace("escalated_page_", ""));
          }

          const { embed, components } = buildEscalatedPageEmbed(tickets, page);
          await interaction.editReply({ embeds: [embed], components });
        }

        // --- Registry Pagination Buttons ---
        if (interaction.customId.startsWith("registry_prev_") || interaction.customId.startsWith("registry_next_")) {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();

          // Parse customId: registry_prev_2_open or registry_next_3_closed
          const parts = interaction.customId.split("_");
          const page = parseInt(parts[2]);
          const filter = parts[3] || "all";

          const data = await db.getAllTicketsForRegistry(interaction.guildId, filter, page);
          const { embed, components } = buildRegistryEmbed(data, filter);
          await interaction.editReply({ embeds: [embed], components });
        }

        // --- Registry Filter Toggle ---
        if (interaction.customId.startsWith("registry_filter_")) {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();

          const newFilter = interaction.customId.replace("registry_filter_", "");
          const data = await db.getAllTicketsForRegistry(interaction.guildId, newFilter, 0);
          const { embed, components } = buildRegistryEmbed(data, newFilter);
          await interaction.editReply({ embeds: [embed], components });
        }

        // --- Registry CSV Export ---
        if (interaction.customId.startsWith("registry_export_")) {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const filter = interaction.customId.replace("registry_export_", "");
          const csv = await db.exportTicketsCSV(interaction.guildId, filter);

          const buffer = Buffer.from(csv, "utf-8");
          const filename = `tickets_export_${filter}_${Date.now()}.csv`;
          const attachment = new AttachmentBuilder(buffer, { name: filename });

          await interaction.editReply({
            content: `📥 **Ticket Export Complete**\nFilter: ${filter}\nRows: ${csv.split("\n").length - 1}`,
            files: [attachment]
          });
        }

        // --- Clients List Pagination Buttons ---
        if (interaction.customId.startsWith("clients_page_")) {
          if (interaction.user.id !== OWNER_ID) {
            return interaction.reply({ content: "[X] **Owner Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferUpdate();

          const entries = Object.entries(workspaces);

          if (entries.length === 0) {
            return interaction.editReply({ content: "_No client bots configured._", embeds: [], components: [] });
          }

          let page = 0;
          if (interaction.customId === "clients_page_refresh") {
            const footer = interaction.message.embeds[0]?.footer?.text || "";
            const match = footer.match(/Page (\d+)/);
            page = match ? parseInt(match[1]) - 1 : 0;
          } else {
            page = parseInt(interaction.customId.replace("clients_page_", ""));
          }

          const { embed, components } = await buildClientsPageEmbed(entries, clients, getUsage, projectConfig, page);
          await interaction.editReply({ embeds: [embed], components });
        }
      }

      if (interaction.isModalSubmit() && interaction.customId === 'ticket_modal') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const issue = interaction.fields.getTextInputValue('ticket_issue');
        const member = interaction.member;
        const guild = interaction.guild;
        const base = member.user.username.replace(/[^a-z0-9]/g, "").slice(0, 10);
        const threadName = `ticket-${base}-${member.id.slice(-4)}`;

        // 🛡️ [FIX] Check DATABASE for open tickets (not just Discord cache)
        // The cache can be stale - archived threads may linger or be cleared
        const existingTicketId = await db.getUserOpenTicket(guild.id, member.id);
        if (existingTicketId) {
          // Verify the channel still exists in Discord
          try {
            const existingChannel = await guild.channels.fetch(existingTicketId).catch(() => null);

            // Channel doesn't exist or was deleted
            if (!existingChannel) {
              await db.softDeleteTicket(existingTicketId);
              console.log(`[CLEANUP] Auto-closed orphaned ticket: ${existingTicketId}`);
            }
            // Channel is a thread and is archived
            else if (existingChannel.isThread && existingChannel.isThread() && existingChannel.archived) {
              await db.softDeleteTicket(existingTicketId);
              console.log(`[CLEANUP] Auto-closed archived ticket: ${existingTicketId}`);
            }
            // Channel exists and is active - block new ticket
            else {
              await interaction.editReply(`You already have an open ticket: <#${existingTicketId}>`);
              return;
            }
          } catch (fetchErr) {
            // Any error fetching = assume deleted
            await db.softDeleteTicket(existingTicketId);
            console.log(`[CLEANUP] Auto-closed orphaned ticket (fetch error): ${existingTicketId}`);
          }
        }

        const supportChannel = interaction.channel;

        // Fetch member using cache (reduces API calls)
        const fetchedMember = await getCachedMember(guild, member.id);
        if (!fetchedMember) {
          return interaction.editReply('[X] Failed to fetch member data. Please try again.');
        }

        // 🎫 CREATE PRIVATE THREAD (instead of channel)
        // Private threads (type 12) don't count toward the 50 channel limit!
        // They auto-archive after inactivity and are hidden from non-members
        const ticket = await supportChannel.threads.create({
          name: threadName,
          autoArchiveDuration: 1440, // 24 hours (can be 60, 1440, 4320, 10080)
          type: 12, // PrivateThread
          reason: `Support ticket for ${member.user.tag}`
        });

        // Add the user and mod role to the thread
        await ticket.members.add(member.id);
        if (cfg.modRoleId) {
          // Note: Can't add roles directly to threads, but role members with
          // "Manage Threads" permission can see private threads in the channel
        }

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("lock_ticket_btn").setLabel("Lock Ticket").setStyle(ButtonStyle.Secondary).setEmoji("🔒"),
          new ButtonBuilder().setCustomId("request_human").setLabel("Request Human").setStyle(ButtonStyle.Primary).setEmoji("👤"),
          new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close").setStyle(ButtonStyle.Danger)
        );

        await queuedSend(() => ticket.send({ content: `Welcome <@${member.id}>!\n**Issue:** ${issue}`, components: [row] }));
        await interaction.editReply(`🎫 Ticket created: <#${ticket.id}>`);

        // Wrap AI processing in try-catch so failures don't leave user hanging
        try {
          await queuedSend(() => ticket.sendTyping());

          // Generate AI topic summary and sentiment
          const { summary, sentiment } = await generateTicketSummary(issue);
          await db.createTicket(ticket.id, guild.id, member.id, summary, sentiment);

          const answer = await getAnswerFromKnowledgeBase(issue, [], cfg, guild.id);
          await sendSmart(ticket, `**${bot.user.username}:** ${answer}`);
          await db.addMessage(ticket.id, "user", issue, member.id, member.user.tag);
          await db.addMessage(ticket.id, "assistant", answer, bot.user.id, bot.user.tag);

          // Google Sheets Logging
          if (cfg.loggingEnabled) {
            const isUnanswered = /i (don't|do not) (know|have|find)|no information|cannot answer/i.test(answer);
            const targetSheetId = isUnanswered ? cfg.unansweredSheetId : cfg.answeredSheetId;

            if (targetSheetId) {
              logToSheets(targetSheetId, [new Date().toISOString(), member.user.tag, issue, answer, ticket.name, guild.name]);
            }
          }
        } catch (aiError) {
          console.error(`🔴 AI Response Error in ticket ${ticket.id}:`, aiError.message);
          // Send fallback message so user isn't left hanging
          await queuedSend(() => ticket.send({
            content: `**⚠️ I encountered an issue processing your request.**\n\nDon't worry - your ticket is open! A human will assist you shortly.\n\n*Error: ${aiError.message.slice(0, 100)}*`
          })).catch(() => { });
          // Still create the ticket in DB with fallback values
          await db.createTicket(ticket.id, guild.id, member.id, "AI Error - Manual Review", "high_risk").catch(() => { });
          await db.addMessage(ticket.id, "user", issue, member.id, member.user.tag).catch(() => { });
        }

        setTimeout(() => interaction.deleteReply().catch(() => { }), 5000);
      }

      if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        if (["list-clients", "config-client", "add-bot", "remove-bot", "set-limit", "reset-usage", "check-client-usage", "suspend-client", "resume-client", "maintenance", "reload", "reset-knowledge", "clear-commands"].includes(commandName)) {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "[X] **Owner Only**", flags: MessageFlags.Ephemeral });

          if (commandName === "list-clients") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const entries = Object.entries(workspaces);

            if (entries.length === 0) {
              return interaction.editReply({ content: "_No client bots configured._" });
            }

            const { embed, components } = await buildClientsPageEmbed(entries, clients, getUsage, projectConfig, 0);
            await interaction.editReply({ embeds: [embed], components });
          }

          if (commandName === "set-limit") {
            const limit = interaction.options.getInteger("limit", true);
            const targetId = interaction.options.getString("server_id") || interaction.guildId;
            const ws = workspaces[targetId] || {};
            ws.monthlyLimit = limit;
            workspaces[targetId] = ws;
            writeJSON(WORKSPACES_FILE, workspaces);
            await interaction.reply({ content: `Limit for ${targetId} set to ${limit}.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "config-client") {
            const targetId = interaction.options.getString("server_id", true);
            const botName = interaction.options.getString("bot_name");
            const projectName = interaction.options.getString("project_name");
            const botDesc = interaction.options.getString("bot_description");
            const sysPrompt = interaction.options.getString("system_prompt");
            const modRole = interaction.options.getString("mod_role");
            const logChannel = interaction.options.getString("log_channel");
            const answeredSheet = interaction.options.getString("answered_sheet");
            const unansweredSheet = interaction.options.getString("unanswered_sheet");
            const limit = interaction.options.getInteger("limit");

            const ws = workspaces[targetId] || {};
            if (limit !== null) ws.monthlyLimit = limit;
            if (sysPrompt) ws.systemPrompt = sysPrompt;
            if (projectName) ws.projectName = projectName;
            if (botDesc) ws.botDescription = botDesc;
            if (modRole) ws.modRoleId = modRole;
            if (logChannel) ws.logChannelId = logChannel;
            if (answeredSheet) ws.answeredSheetId = answeredSheet;
            if (unansweredSheet) ws.unansweredSheetId = unansweredSheet;
            if (botName) ws.botNickname = botName; // Save for auto-apply on restart

            workspaces[targetId] = ws;
            writeJSON(WORKSPACES_FILE, workspaces);

            // Persist to PostgreSQL for deployment persistence
            await db.saveClient(targetId, ws);

            // Apply nickname immediately if we have access to the guild
            let nicknameStatus = "";
            if (botName) {
              const g = bot.guilds.cache.get(targetId);
              if (g) {
                try {
                  await g.members.me.setNickname(botName);
                  nicknameStatus = `\n✅ Nickname set to: **${botName}**`;
                } catch (e) {
                  nicknameStatus = `\n⚠️ Nickname change failed (missing permissions)`;
                }
              } else {
                nicknameStatus = `\n[NOTE] Nickname saved. Will apply when bot joins server.`;
              }
            }
            await interaction.reply({ content: `✅ Updated config for \`${targetId}\`.${nicknameStatus}`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "add-bot") {
            const token = interaction.options.getString("token", true);
            const clientId = interaction.options.getString("client_id", true);
            const guildId = interaction.options.getString("server_id", true);
            const modRole = interaction.options.getString("mod_role");
            const logChannel = interaction.options.getString("log_channel");
            const answeredSheet = interaction.options.getString("answered_sheet");
            const unansweredSheet = interaction.options.getString("unanswered_sheet");

            const ws = workspaces[guildId] || {};
            ws.token = token;
            ws.clientId = clientId;

            if (modRole) ws.modRoleId = modRole;
            if (logChannel) ws.logChannelId = logChannel;
            if (answeredSheet) ws.answeredSheetId = answeredSheet;
            if (unansweredSheet) ws.unansweredSheetId = unansweredSheet;

            workspaces[guildId] = ws;
            writeJSON(WORKSPACES_FILE, workspaces);

            // Persist to PostgreSQL for deployment persistence
            await db.saveClient(guildId, ws);

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            // Generate invite link with all required permissions
            // Permissions: Manage Roles, Manage Channels, View Channels, Manage Events,
            // Send Messages, Manage Messages, Embed Links, Attach Files, Read Message History,
            // Add Reactions, Use Application Commands
            const PERMISSIONS = "11006059632"; // Calculated from all requested permissions
            const inviteLink = `https://discord.com/api/oauth2/authorize?client_id=${clientId}&permissions=${PERMISSIONS}&scope=bot%20applications.commands`;

            const result = await startBot(token, clientId);
            if (result === true) {
              await interaction.editReply({
                content: `✅ **Bot Added Successfully!**\n\n` +
                  `[HOME] **Server ID:** \`${guildId}\`\n` +
                  `[BOT] **Client ID:** \`${clientId}\`\n\n` +
                  `[LINK] **Invite Link** (copy and send to client):\n\`\`\`\n${inviteLink}\n\`\`\`\n` +
                  `[LIST] [Click to Invite Bot](${inviteLink})`
              });
            } else {
              await interaction.editReply({
                content: `⚠️ **Added to config, but FAILED TO START**\n\n` +
                  `Error: ${result}\n\n` +
                  `[LINK] **Invite Link** (use once issue is fixed):\n\`\`\`\n${inviteLink}\n\`\`\``
              });
            }
          }

          if (commandName === "remove-bot") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `[X] No bot found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            const ws = workspaces[guildId];
            const token = ws.token;

            // Stop the bot if running
            if (token && clients.has(token)) {
              const botToStop = clients.get(token);
              await botToStop.destroy();
              clients.delete(token);
              console.log(`[STOP] Stopped bot for server ${guildId}`);
            }

            // Remove from config
            delete workspaces[guildId];
            writeJSON(WORKSPACES_FILE, workspaces);

            // Remove from PostgreSQL
            await db.deleteClient(guildId);

            await interaction.reply({ content: `✅ Removed bot for server ${guildId}. The bot has been stopped and removed from configuration.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "reset-usage") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `[X] No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            // Reset usage for the current month
            const m = currentMonth();
            usage[guildId] = { month: m, count: 0 };
            writeJSON(USAGE_FILE, usage);

            await interaction.reply({ content: `✅ Usage reset for server ${guildId}. Monthly counter set to 0.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "check-client-usage") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `[X] No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            const ws = workspaces[guildId];
            const used = await getUsage(guildId);
            const limit = ws.monthlyLimit ?? projectConfig.limits.monthly;
            const percentage = Math.round((used / limit) * 100);
            const status = ws.suspended ? "🔴 SUSPENDED" : "🟢 Active";

            const embed = new EmbedBuilder()
              .setTitle(`[STATS] Client Usage Report`)
              .setDescription(`Server ID: \`${guildId}\``)
              .setColor(ws.suspended ? 0xFF0000 : 0x00FF00)
              .addFields(
                { name: "Status", value: status, inline: true },
                { name: "Usage", value: `${used} / ${limit}`, inline: true },
                { name: "Percentage", value: `${percentage}%`, inline: true },
                { name: "Month", value: currentMonth(), inline: true }
              )
              .setTimestamp();

            await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
          }

          if (commandName === "clear-commands") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const targetGuildId = interaction.options.getString("server_id") || interaction.guildId;
            const clearGlobal = interaction.options.getBoolean("global") || false;

            const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

            let report = "**Command Cleanup Report**\n\n";

            try {
              // Clear guild-specific commands
              const guildCommands = await rest.get(
                Routes.applicationGuildCommands(process.env.CLIENT_ID, targetGuildId)
              );

              if (guildCommands.length > 0) {
                await rest.put(
                  Routes.applicationGuildCommands(process.env.CLIENT_ID, targetGuildId),
                  { body: [] }
                );
                report += `✅ Cleared **${guildCommands.length}** guild commands from \`${targetGuildId}\`\n`;
              } else {
                report += `- No guild commands found in \`${targetGuildId}\`\n`;
              }

              // Clear global commands if requested
              if (clearGlobal) {
                const globalCommands = await rest.get(
                  Routes.applicationCommands(process.env.CLIENT_ID)
                );

                if (globalCommands.length > 0) {
                  await rest.put(
                    Routes.applicationCommands(process.env.CLIENT_ID),
                    { body: [] }
                  );
                  report += `✅ Cleared **${globalCommands.length}** global commands\n`;
                } else {
                  report += `- No global commands found\n`;
                }
              }

              report += `\n**Next Steps:**\n`;
              report += `1. Restart the bot to re-register commands\n`;
              report += `2. Wait 1-2 minutes for Discord to update\n`;
              report += `3. Commands will appear once (not duplicated)`;

              await interaction.editReply({ content: report });
            } catch (err) {
              await interaction.editReply({ content: `[X] Error clearing commands: ${err.message}` });
            }
          }

          if (commandName === "suspend-client") {
            const guildId = interaction.options.getString("server_id", true);
            const reason = interaction.options.getString("reason") || "Payment overdue";

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `[X] No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].suspended = true;
            workspaces[guildId].suspensionReason = reason;
            workspaces[guildId].suspendedAt = new Date().toISOString();
            writeJSON(WORKSPACES_FILE, workspaces);

            await interaction.reply({ content: `🔴 Suspended server ${guildId}.\nReason: ${reason}\n\nThe bot will stop responding to new tickets.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "resume-client") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `[X] No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].suspended = false;
            delete workspaces[guildId].suspensionReason;
            delete workspaces[guildId].suspendedAt;
            writeJSON(WORKSPACES_FILE, workspaces);

            await interaction.reply({ content: `✅ Resumed server ${guildId}. The bot is now active again.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "maintenance") {
            const enabled = interaction.options.getBoolean("enabled", true);
            const msg = interaction.options.getString("message");

            maintenanceMode = enabled;
            if (msg) maintenanceMessage = msg;

            const status = enabled ? "🔴 ENABLED" : "🟢 DISABLED";
            await interaction.reply({ content: `[TOOL]️ **Maintenance Mode ${status}**\n\nMessage: "${maintenanceMessage}"`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "reload") {
            try {
              workspaces = readJSON(WORKSPACES_FILE, {});
              rules = readJSON(RULES_FILE, { default: [] });
              // projectConfig is already imported as PROJECT_CONFIG, but if we want to reload it dynamically 
              // we would need to re-import or re-run the config.js logic. 
              // For now, let's just re-read the file but we MUST apply the env vars again if we do this.
              // A better approach is to rely on the static PROJECT_CONFIG or move the loading logic to a helper.
              // Given the constraint, I will just re-read config.json and manually re-apply env vars here to match config.js logic.

              let newConfig = readJSON("./config.json", PROJECT_CONFIG);
              if (process.env.DISCORD_TOKEN) newConfig.discord.token = process.env.DISCORD_TOKEN;
              if (process.env.DISCORD_CLIENT_ID) newConfig.discord.clientId = process.env.DISCORD_CLIENT_ID;
              if (process.env.GUILD_ID) newConfig.discord.guildId = process.env.GUILD_ID;
              if (process.env.SUPPORT_CHANNEL_ID) newConfig.discord.supportChannelId = process.env.SUPPORT_CHANNEL_ID;
              if (process.env.MOD_ROLE_ID) newConfig.discord.modRoleId = process.env.MOD_ROLE_ID;
              if (process.env.ADMIN_ROLE_ID) newConfig.discord.adminRoleId = process.env.ADMIN_ROLE_ID;

              projectConfig = newConfig;

              await interaction.reply({ content: "✅ **Configuration Reloaded!**\n\n- `workspaces.json`\n- `rules.json`\n- `config.json`", flags: MessageFlags.Ephemeral });
            } catch (error) {
              await interaction.reply({ content: `[X] **Reload Failed:** ${error.message}`, flags: MessageFlags.Ephemeral });
            }
          }

          if (commandName === "reset-knowledge") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const targetServerId = interaction.options.getString("server_id") || interaction.guildId;

            // [SHIELD]️ SECURITY: Sanitize and validate server ID
            const sanitizedServerId = targetServerId.replace(/[^0-9]/g, "");
            if (!sanitizedServerId) {
              return interaction.editReply({ content: "[X] **Invalid Server ID**" });
            }

            // [SHIELD]️ SECURITY: Validate workspace exists (multi-tenancy isolation)
            if (interaction.options.getString("server_id") && !workspaces[sanitizedServerId]) {
              console.log(`[SHIELD]️ SECURITY: Denied reset access to unknown workspace ${sanitizedServerId}`);
              return interaction.editReply({ content: "[X] **Server not found** - This server is not registered as a client." });
            }

            const kbDir = `./data/knowledge_bases/${sanitizedServerId}`;

            try {
              // 1. Clear from memory (vectorStores Map)
              const { vectorStores } = await import("./knowledge.js");
              if (vectorStores.has(sanitizedServerId)) {
                vectorStores.delete(sanitizedServerId);
                console.log(`[CLEAN] Cleared vector store from memory for Guild ${sanitizedServerId}`);
              }

              // 2. Delete from filesystem
              if (fs.existsSync(kbDir)) {
                fs.rmSync(kbDir, { recursive: true, force: true });
                console.log(`[CLEAN] Deleted knowledge base folder: ${kbDir}`);
              }

              await interaction.editReply({
                content: `✅ **Knowledge Base Reset Complete!**\n\n` +
                  `[DELETE]️ Server: \`${sanitizedServerId}\`\n` +
                  `[FILE] Folder: \`${kbDir}\` (deleted)\n` +
                  `[AI] Memory: Cleared\n\n` +
                  `**Next Step:** Use \`/upload-knowledge\` to upload a fresh document.`
              });
            } catch (error) {
              console.error(`🔴 Reset Knowledge Error:`, error);
              await interaction.editReply({ content: `[X] **Reset Failed:** ${error.message}` });
            }
          }
          return;
        }

        if (commandName === "setup-support") {
          const channel = interaction.options.getChannel("channel");
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("create_ticket_start").setLabel("Open Ticket").setStyle(ButtonStyle.Primary).setEmoji("🎫")
          );
          const embed = new EmbedBuilder()
            .setTitle("Support Dashboard")
            .setDescription("Click the button below to open a support ticket.")
            .setColor(0x5865F2);
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          await queuedSend(() => channel.send({ embeds: [embed], components: [row] }));
          await interaction.editReply({ content: "Setup complete!" });
        }

        if (commandName === "upload-knowledge") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isOwner = interaction.user.id === OWNER_ID;

          if (!isAdmin && !isOwner) {
            return interaction.reply({ content: "[X] **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const targetServerId = interaction.options.getString("server_id");

          if (targetServerId && !isOwner) {
            return interaction.reply({ content: "[X] **Owner Only** - The `server_id` parameter is restricted to the bot owner for remote management.", flags: MessageFlags.Ephemeral });
          }

          let guildId = targetServerId || interaction.guildId;

          // [SHIELD]️ SECURITY: Sanitize guildId to prevent path traversal
          guildId = guildId.replace(/[^0-9]/g, "");
          if (!guildId) {
            return interaction.reply({ content: "[X] **Invalid Server ID**", flags: MessageFlags.Ephemeral });
          }

          // [SHIELD]️ SECURITY: Validate workspace exists (multi-tenancy isolation)
          if (targetServerId && !workspaces[guildId]) {
            console.log(`[SHIELD]️ SECURITY: Denied access to unknown workspace ${guildId}`);
            return interaction.reply({ content: "[X] **Server not found** - This server is not registered as a client.", flags: MessageFlags.Ephemeral });
          }

          const attachment = interaction.options.getAttachment("file");

          if (attachment.size > 25 * 1024 * 1024) {
            return interaction.reply({ content: "[X] **File too large.** Maximum size is 25MB.", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply();
          await interaction.editReply({ content: `📥 Downloading for Server: ${guildId}...` });

          try {
            const response = await fetch(attachment.url);
            const buffer = await response.arrayBuffer();
            let text = "";

            if (attachment.contentType && attachment.contentType.includes("pdf")) {
              const pdf = await import("pdf-parse/lib/pdf-parse.js");
              const data = await pdf.default(Buffer.from(buffer));
              text = data.text;
            } else {
              text = Buffer.from(buffer).toString("utf-8");
            }

            // Simple chunking - works with ANY text file (no markdown headers needed)
            const splitter = new RecursiveCharacterTextSplitter({
              chunkSize: 3000,      // Bigger chunks = more context
              chunkOverlap: 300,    // Good overlap to not lose info at boundaries
              separators: ["\n\n", "\n", ". ", " ", ""], // Split by paragraphs first
            });

            const docs = await splitter.createDocuments([text]);

            // Add metadata with source:file for differentiation from auto-sync
            const finalDocs = docs.map((doc, i) => new Document({
              pageContent: doc.pageContent,
              metadata: { chunk: i + 1, total: docs.length, source: 'file' }
            }));

            const dir = `./data/knowledge_bases/${guildId}`;
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

            // Save raw source for future use (async to avoid blocking event loop)
            await fs.promises.writeFile(path.join(dir, "source.txt"), text);

            // --- [AUTO-SYNC PRESERVATION] Extract existing auto-sync documents ---
            // CRITICAL: Ensure store is loaded from disk first, otherwise we lose data on "Cold Start"
            if (!vectorStores.has(guildId)) {
              console.log(`[UPLOAD] Cold Start: Loading existing KB to preserve auto-sync data...`);
              await initKnowledgeBase(guildId);
            }

            const existingStore = vectorStores.get(guildId);
            let autoSyncDocs = [];
            if (existingStore?.docstore?._docs) {
              autoSyncDocs = Array.from(existingStore.docstore._docs.values())
                .filter(doc => doc.metadata?.source === 'auto-sync');
              if (autoSyncDocs.length > 0) {
                console.log(`[UPLOAD] Preserving ${autoSyncDocs.length} auto-synced documents`);
              }
            }

            // Merge: new document chunks + preserved auto-sync
            const mergedDocs = [...finalDocs, ...autoSyncDocs];

            const vectorStore = await FaissStore.fromDocuments(mergedDocs, new OpenAIEmbeddings({
              apiKey: process.env.OPENAI_API_KEY,
              model: "text-embedding-3-small",
              maxRetries: 10
            }));
            await vectorStore.save(dir);

            await initKnowledgeBase(guildId);

            // [AI] AUTO-GENERATE CONFIG FROM DOCUMENT
            const preservedMsg = autoSyncDocs.length > 0 ? ` (+ ${autoSyncDocs.length} preserved announcements)` : '';
            await interaction.editReply(`[STATS] Created ${finalDocs.length} chunks${preservedMsg}. Now analyzing document...`);

            const autoConfig = await generateAutoConfig(text, guildId);

            // [LIST] EXTRACT FACTS for hybrid search (URLs, contracts, etc.) - USING GPT!
            const facts = await extractFactsWithGPT(text);
            await fs.promises.writeFile(path.join(dir, "facts.json"), JSON.stringify(facts, null, 2));

            // Persist source text to PostgreSQL for auto-rebuild after deployments
            await db.saveKnowledgeSource(guildId, text, facts);

            if (autoConfig) {
              const intentsCount = Object.keys(autoConfig.intents || {}).length;
              const entitiesCount = Object.values(autoConfig.entities || {}).flat().length;
              const slangCount = Object.keys(autoConfig.slangMap || {}).length;

              await interaction.editReply(
                `✅ **Knowledge Base Ready for ${guildId}**\n\n` +
                `[STATS] **Chunks:** ${finalDocs.length} (from ${Math.round(text.length / 1024)}KB)\n\n` +
                `[AI] **Auto-Detected Config:**\n` +
                `> [PIN] **Domain:** ${autoConfig.domain || "General"}\n` +
                `> [LIST] **Intents:** ${Object.keys(autoConfig.intents || {}).join(", ") || "None"}\n` +
                `> [TAG]️ **Entities:** ${entitiesCount} found\n` +
                `> [TALK]️ **Slang Terms:** ${slangCount} mapped\n\n` +
                `✅ Ready to answer questions!`
              );
            } else {
              await interaction.editReply(
                `✅ **Knowledge Base Updated for ${guildId}**\n\n` +
                `[STATS] Created ${finalDocs.length} chunks from ${Math.round(text.length / 1024)}KB of text.\n\n` +
                `⚠️ Auto-config generation failed. Using global config.json settings.`
              );
            }
          } catch (e) {
            await interaction.editReply(`[X] Error: ${e.message}`);
          }
          return;
        }

        if (commandName === "report") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const digest = await db.getDigest(interaction.guildId);

          const embed = new EmbedBuilder()
            .setTitle("[STATS] Analytics Digest")
            .setDescription(`Analytics summary for ${interaction.guild.name}`)
            .setColor(0x5865F2)
            .addFields(
              { name: "Total Tickets", value: `${digest.tickets}`, inline: true },
              { name: "Answered", value: `${digest.answered}`, inline: true },
              { name: "Escalated", value: `${digest.escalated}`, inline: true },
              { name: "Unique Users", value: `${digest.users}`, inline: true },
              { name: "Top Queries", value: digest.topQueries.length > 0 ? digest.topQueries.join("\n") : "No queries yet", inline: false }
            )
            .setTimestamp();

          if (cfg.logChannelId) {
            const logChannel = interaction.guild.channels.cache.get(cfg.logChannelId);
            if (logChannel) {
              await logChannel.send({ embeds: [embed] });
              await interaction.editReply({ content: "✅ Analytics digest sent to log channel!" });
            } else {
              await interaction.editReply({ content: "⚠️ Log channel not found. Please configure it with `/config-client`." });
            }
          } else {
            await interaction.editReply({ embeds: [embed] });
          }

          return;
        }

        if (commandName === "lock-ticket") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "[X] This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.lockTicket(interaction.channel.id);
          await interaction.reply({ content: `[LOCK] Ticket locked. **${interaction.client.user.username}** will stop responding until ticket is unlocked.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "unlock-ticket") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "[X] This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.unlockTicket(interaction.channel.id);
          await interaction.reply({ content: `[UNLOCK] Ticket unlocked. **${interaction.client.user.username}** will resume responding.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "user-stats") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          const user = interaction.options.getUser("user");
          const stats = await db.getUserStats(interaction.guildId, user.id);

          const embed = new EmbedBuilder()
            .setTitle(`[STATS] User Statistics: ${user.username}`)
            .setThumbnail(user.displayAvatarURL())
            .setColor(0x5865F2)
            .addFields(
              { name: "Total Tickets", value: `${stats.totalTickets}`, inline: true },
              { name: "Open Tickets", value: `${stats.openTickets}`, inline: true },
              { name: "Closed Tickets", value: `${stats.closedTickets}`, inline: true }
            )
            .setTimestamp();

          await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        }

        if (commandName === "wipe-history") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "[X] This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.clearHistory(interaction.channel.id);
          await interaction.reply({ content: "[DELETE]️ AI conversation history cleared for this ticket.", flags: MessageFlags.Ephemeral });
        }

        if (commandName === "update-knowledge") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          try {
            await initKnowledgeBase(interaction.guildId);
            await interaction.editReply({ content: "✅ Knowledge base reloaded successfully!" });
          } catch (e) {
            await interaction.editReply({ content: `[X] Error reloading knowledge base: ${e.message}` });
          }
        }

        if (commandName === "toggle-logging") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);

          if (!isAdmin) {
            return interaction.reply({ content: "[X] **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const enabled = interaction.options.getBoolean("enabled");
          const ws = workspaces[interaction.guildId] || {};
          ws.loggingEnabled = enabled;
          workspaces[interaction.guildId] = ws;
          writeJSON(WORKSPACES_FILE, workspaces);

          await interaction.reply({ content: `✅ Google Sheets logging ${enabled ? "enabled" : "disabled"}.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "ping") {
          const now = Date.now();
          const totalLatency = now - interaction.createdTimestamp;
          const eventLoopDelay = now - receiveTime;
          const networkDelay = receiveTime - interaction.createdTimestamp;

          await interaction.reply(
            `🏓 **Pong!**\n` +
            `• Total: **${totalLatency}ms**\n` +
            `• Network (Discord → Server): ${networkDelay}ms\n` +
            `• Processing (Event Loop): ${eventLoopDelay}ms`
          );
        }

        if (commandName === "open-tickets") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const sortOrder = interaction.options.getString("sort") || "oldest"; // Default: oldest first (priority)
          let tickets = await db.getOpenTickets(interaction.guildId);

          if (tickets.length === 0) {
            return interaction.editReply({ content: "✅ **No open tickets!** All caught up." });
          }

          // Sort tickets by age
          if (sortOrder === "newest") {
            tickets.sort((a, b) => a.ageMs - b.ageMs); // Ascending ageMs = newest first
          } else {
            tickets.sort((a, b) => b.ageMs - a.ageMs); // Descending ageMs = oldest first
          }

          // Build paginated response
          const { embed, components } = buildTicketPageEmbed(tickets, 0, sortOrder);
          await interaction.editReply({ embeds: [embed], components });
        }

        if (commandName === "escalated") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const tickets = await db.getEscalatedTickets(interaction.guildId);

          if (tickets.length === 0) {
            const embed = new EmbedBuilder()
              .setTitle("✅ No Escalated Tickets")
              .setDescription("All tickets are being handled by AI. No human assistance requested.")
              .setColor(0x00FF00)
              .setTimestamp();
            return interaction.editReply({ embeds: [embed] });
          }

          const { embed, components } = buildEscalatedPageEmbed(tickets, 0);
          await interaction.editReply({ embeds: [embed], components });
        }

        if (commandName === "search-transcripts") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const query = interaction.options.getString("query");
          const filterUser = interaction.options.getUser("user");

          if (query.length < 3) {
            return interaction.editReply({ content: "⚠️ Search query must be at least 3 characters." });
          }

          const results = await db.searchTranscripts(interaction.guildId, query, {
            limit: 10,
            userId: filterUser?.id || null
          });

          if (results.length === 0) {
            return interaction.editReply({ content: `[SEARCH] No results found for: **"${query}"**` });
          }

          // Build results embed
          let description = `[SEARCH] **Search Results for:** "${query}"\n`;
          if (filterUser) description += `[USER] **Filtered by:** ${filterUser.username}\n`;
          description += `\n`;

          for (const ticket of results) {
            const status = ticket.closedAt ? "[LOCK] Closed" : "🟢 Open";
            const date = new Date(ticket.createdAt).toLocaleDateString();

            description += `**[FILE] Ticket** <#${ticket.channelId}> ${status}\n`;
            description += `   [DATE] Created: ${date}\n`;

            // Show first matching message as preview
            const firstMatch = ticket.matches[0];
            if (firstMatch) {
              const preview = firstMatch.content.slice(0, 100).replace(/\n/g, " ");
              description += `   [MSG] Match: "${preview}..."\n`;
              description += `   [USER] By: ${firstMatch.username || "Unknown"}\n`;
            }
            description += "\n";
          }

          const embed = new EmbedBuilder()
            .setTitle("[DOCS] Transcript Search")
            .setDescription(description.slice(0, 4000))
            .setColor(0x5865F2)
            .setFooter({ text: `Found ${results.length} tickets with matches` })
            .setTimestamp();

          await interaction.editReply({ embeds: [embed] });
        }

        if (commandName === "user-history") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const targetUser = interaction.options.getUser("user");
          const tickets = await db.searchByUser(interaction.guildId, targetUser.id, 15);

          if (tickets.length === 0) {
            return interaction.editReply({ content: `[EMPTY] No ticket history found for ${targetUser.username}` });
          }

          let description = "";
          for (const t of tickets) {
            const status = t.closed_at ? "[LOCK]" : "🟢";
            const date = new Date(t.created_at).toLocaleDateString();
            const preview = t.first_message ? t.first_message.slice(0, 60).replace(/\n/g, " ") : "No message";

            description += `${status} <#${t.channel_id}> • ${date}\n`;
            description += `   [NOTE] "${preview}..."\n`;
            description += `   [MSG] ${t.message_count} messages\n\n`;
          }

          const embed = new EmbedBuilder()
            .setTitle(`[LIST] Ticket History: ${targetUser.username}`)
            .setThumbnail(targetUser.displayAvatarURL())
            .setDescription(description.slice(0, 4000))
            .setColor(0x5865F2)
            .setFooter({ text: `${tickets.length} tickets found` })
            .setTimestamp();

          await interaction.editReply({ embeds: [embed] });
        }

        if (commandName === "tickets") {
          const subcommand = interaction.options.getSubcommand();

          if (subcommand === "list") {
            const member = interaction.member;
            const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
            const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

            if (!isAdmin && !isMod) {
              return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
            }

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const filter = interaction.options.getString("filter") || "all";
            const data = await db.getAllTicketsForRegistry(interaction.guildId, filter, 0);

            if (data.total === 0) {
              return interaction.editReply({ content: "[EMPTY] No tickets found in this server." });
            }

            const { embed, components } = buildRegistryEmbed(data, filter);
            await interaction.editReply({ embeds: [embed], components });
          }

          if (subcommand === "export") {
            const member = interaction.member;
            const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
            const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

            if (!isAdmin && !isMod) {
              return interaction.reply({ content: "[X] **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
            }

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const filter = interaction.options.getString("filter") || "all";
            const days = interaction.options.getInteger("days") || 30; // Default 30 days
            const limit = interaction.options.getInteger("limit") || 10000;

            const csv = await db.exportTicketsCSV(interaction.guildId, filter, days, limit);

            const buffer = Buffer.from(csv, "utf-8");
            const filename = `tickets_export_${filter}_${days}d_${Date.now()}.csv`;
            const attachment = new AttachmentBuilder(buffer, { name: filename });
            const rowCount = csv.split("\n").length - 1;

            let msg = `📥 **Ticket Export Complete**\n` +
              `Filter: ${filter}\n` +
              `Time Range: Last ${days} days\n` +
              `Rows: ${rowCount}`;

            if (rowCount >= limit) {
              msg += `\n⚠️ **Limit Reached (${limit})**: Try reducing the days range.`;
            }

            await interaction.editReply({ content: msg, files: [attachment] });
          }
        }

        if (commandName === "check-usage") {
          const used = await getUsage(interaction.guildId);
          await interaction.reply({ content: `This workspace has used ${used} requests this month. Limit: ${cfg.monthlyLimit}`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "auto-sync") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);

          if (!isAdmin) {
            return interaction.reply({ content: "[X] **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const subcommand = interaction.options.getSubcommand();
          const guildId = interaction.guildId;

          // Ensure autoSyncChannels array exists
          if (!workspaces[guildId]) {
            workspaces[guildId] = { name: interaction.guild.name };
          }
          if (!workspaces[guildId].autoSyncChannels) {
            workspaces[guildId].autoSyncChannels = [];
          }

          if (subcommand === "add") {
            const channel = interaction.options.getChannel("channel");

            if (workspaces[guildId].autoSyncChannels.includes(channel.id)) {
              return interaction.reply({ content: `⚠️ <#${channel.id}> is already in auto-sync.`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].autoSyncChannels.push(channel.id);
            await fs.promises.writeFile(WORKSPACES_FILE, JSON.stringify(workspaces, null, 2));

            await interaction.reply({ content: `✅ Added <#${channel.id}> to auto-sync. New announcements will be indexed automatically.`, flags: MessageFlags.Ephemeral });
          }

          if (subcommand === "remove") {
            const channel = interaction.options.getChannel("channel");

            const index = workspaces[guildId].autoSyncChannels.indexOf(channel.id);
            if (index === -1) {
              return interaction.reply({ content: `⚠️ <#${channel.id}> is not in auto-sync.`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].autoSyncChannels.splice(index, 1);
            await fs.promises.writeFile(WORKSPACES_FILE, JSON.stringify(workspaces, null, 2));

            await interaction.reply({ content: `✅ Removed <#${channel.id}> from auto-sync.`, flags: MessageFlags.Ephemeral });
          }

          if (subcommand === "list") {
            const channels = workspaces[guildId].autoSyncChannels || [];

            if (channels.length === 0) {
              return interaction.reply({ content: "📋 **Auto-Sync Channels:** None configured.\n\nUse `/auto-sync add` to add channels.", flags: MessageFlags.Ephemeral });
            }

            const channelList = channels.map(id => `• <#${id}>`).join("\n");
            await interaction.reply({ content: `📋 **Auto-Sync Channels (${channels.length}):**\n${channelList}`, flags: MessageFlags.Ephemeral });
          }
        }

        if (commandName === "shadow-monitor") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);

          if (!isAdmin) {
            return interaction.reply({ content: "[X] **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const subcommand = interaction.options.getSubcommand();
          const guildId = interaction.guildId;

          // Ensure shadowChannels array exists in workspaces
          if (!workspaces[guildId]) {
            workspaces[guildId] = { name: interaction.guild.name };
          }
          if (!workspaces[guildId].shadowChannels) {
            workspaces[guildId].shadowChannels = [];
          }

          if (subcommand === "add") {
            const channel = interaction.options.getChannel("channel");

            if (workspaces[guildId].shadowChannels.includes(channel.id)) {
              return interaction.reply({ content: `⚠️ <#${channel.id}> is already being monitored.`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].shadowChannels.push(channel.id);
            addShadowChannel(guildId, channel.id);
            await fs.promises.writeFile(WORKSPACES_FILE, JSON.stringify(workspaces, null, 2));
            await saveClient(guildId, workspaces[guildId]); // Persist to DB

            await interaction.reply({
              content: `👁️ **Shadow Monitor Activated** for <#${channel.id}>\n\n` +
                `The bot will now passively watch this channel and only respond when:\n` +
                `• Someone @mentions the bot (instant)\n` +
                `• A high-confidence question goes unanswered (3-20s delay)\n` +
                `• A vague question goes unanswered for 5 minutes`,
              flags: MessageFlags.Ephemeral
            });
          }

          if (subcommand === "remove") {
            const channel = interaction.options.getChannel("channel");

            const index = workspaces[guildId].shadowChannels.indexOf(channel.id);
            if (index === -1) {
              return interaction.reply({ content: `⚠️ <#${channel.id}> is not being monitored.`, flags: MessageFlags.Ephemeral });
            }

            workspaces[guildId].shadowChannels.splice(index, 1);
            removeShadowChannel(guildId, channel.id);
            await fs.promises.writeFile(WORKSPACES_FILE, JSON.stringify(workspaces, null, 2));
            await saveClient(guildId, workspaces[guildId]); // Persist to DB

            await interaction.reply({ content: `✅ Removed <#${channel.id}> from shadow monitoring.`, flags: MessageFlags.Ephemeral });
          }

          if (subcommand === "list") {
            const channels = workspaces[guildId].shadowChannels || [];

            if (channels.length === 0) {
              return interaction.reply({ content: "👁️ **Shadow Monitor Channels:** None configured.\n\nUse `/shadow-monitor add` to add channels.", flags: MessageFlags.Ephemeral });
            }

            const channelList = channels.map(id => `• <#${id}>`).join("\n");
            await interaction.reply({ content: `👁️ **Shadow Monitor Channels (Guild: ${guildId}):**\n${channelList}`, flags: MessageFlags.Ephemeral });
          }
        }

        if (commandName === "diagnose") {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "[X] **Owner Only**", flags: MessageFlags.Ephemeral });

          await interaction.deferReply();
          let report = "[DIAG] **System Diagnostic Report**\n\n";

          // 1. Check Env Vars
          report += "**1. Environment Variables**\n";
          report += `✅ OPENAI_API_KEY: ${process.env.OPENAI_API_KEY ? "Set" : "[X] MISSING"}\n`;
          report += `✅ DISCORD_TOKEN: ${process.env.DISCORD_TOKEN ? "Set" : "[X] MISSING"}\n\n`;

          // 2. Check Config
          report += "**2. Configuration**\n";
          const cfg = getConfig(interaction.guildId);
          report += `✅ Project Name: ${cfg.projectName}\n`;
          report += `✅ Expansion Prompt: ${cfg.expansionPrompt ? "Found" : "[X] MISSING"}\n`;
          if (cfg.expansionPrompt) {
            report += `   - Role: ${cfg.expansionPrompt.role}\n`;
            report += `   - Content Length: ${cfg.expansionPrompt.content.length} chars\n`;
          }
          report += "\n";

          // 3. Test Expansion
          report += "**3. AI Expansion Test**\n";
          try {
            const { expandQuery } = await import("./knowledge.js");
            const start = Date.now();
            const synonyms = await expandQuery("Test Query", cfg);
            const duration = Date.now() - start;

            if (synonyms.length > 0) {
              report += `✅ Success (${duration}ms): ${JSON.stringify(synonyms)}\n`;
            } else {
              report += `⚠️ Returned Empty (Check logs for error)\n`;
            }
          } catch (e) {
            report += `[X] Failed: ${e.message}\n`;
          }
          await interaction.editReply(report);
        }

        if (commandName === "debug-rag") {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "[X] **Owner Only**", flags: MessageFlags.Ephemeral });

          const query = interaction.options.getString("query");
          await interaction.deferReply();

          try {
            await interaction.editReply("[REFRESH] Loading modules...");
            const { expandQuery, initKnowledgeBase, vectorStores } = await import("./knowledge.js");
            const cfg = getConfig(interaction.guildId);

            let log = `[SEARCH] **RAG Debug: "${query}"**\n\n`;

            // 1. Check KB
            await interaction.editReply("[REFRESH] Checking Knowledge Base...");
            if (!vectorStores.has(interaction.guildId)) await initKnowledgeBase(interaction.guildId);
            const store = vectorStores.get(interaction.guildId);
            if (!store) {
              log += "[X] Vector Store NOT loaded.\n";
              await interaction.editReply(log);
              return;
            }
            log += `✅ Vector Store Loaded (Docs: ${store.docstore?._docs?.size || 0})\n`;

            // 2. Expand
            await interaction.editReply("[REFRESH] Expanding Query (AI)...");
            const synonyms = await expandQuery(query, cfg);
            const searchQuery = synonyms.length > 0 ? `${query} ${synonyms.join(" ")}` : query;
            log += `[SWAP] Expanded: \`${searchQuery}\`\n`;

            // 3. Retrieve
            await interaction.editReply("[REFRESH] Retrieving Candidates...");
            const candidates = await store.similaritySearch(searchQuery, 10);
            log += `[DOC] Retrieved ${candidates.length} candidates.\n\n`;

            candidates.forEach((c, i) => {
              log += `**[Chunk ${i}]**\n> ${c.pageContent.replace(/\n/g, ' ')}\n\n`;
            });

            await interaction.editReply("[REFRESH] Generating Log File...");
            const buffer = Buffer.from(log, 'utf-8');
            await interaction.editReply({
              content: "[SEARCH] **Debug Log Generated**",
              files: [{ attachment: buffer, name: 'debug_log.txt' }]
            });
          } catch (e) {
            console.error(e);
            await interaction.editReply(`[X] Error: ${e.message}`);
          }
        }
      }
    } catch (err) {
      // Silently ignore "Unknown interaction" errors (code 10062)
      // These happen when Discord's 3-second timeout expires before bot responds
      if (err.code === 10062) {
        console.log(`[⏱️] Interaction expired: ${interaction.commandName || interaction.customId || 'unknown'}`);
        return;
      }
      console.error("🔴 Interaction Error:", err);
    }
  });

  try {
    await bot.login(token);
    return true;
  } catch (err) {
    if (err.code === 'DisallowedIntents' || err.message.includes('disallowed intents')) {
      console.error(`[X] [${clientId}] FAILED: Privileged Intents (MessageContent/GuildMembers) are NOT enabled in Developer Portal.`);
      console.error(`-> GO TO: https://discord.com/developers/applications/${clientId}/bot and enable ALL Privileged Intents.`);
      return "Disallowed Intents: Enable Message Content & Guild Members in Dev Portal.";
    } else {
      console.error(`[X] [${clientId}] Login Failed:`, err.message);
      return `Login Failed: ${err.message}`;
    }
  }
}

/* ---------------------------- ESCALATION ALERT SYSTEM ---------------------------- */
const ESCALATION_CHECK_INTERVAL = 15 * 60 * 1000; // 15 minutes
const ESCALATION_THRESHOLD_MINUTES = 30; // Alert after 30 mins

async function startEscalationAlerts() {
  console.log("[!] Escalation Alert System started (checks every 15 mins)");

  const checkEscalations = async () => {
    try {
      // Get all guilds with escalated tickets
      const guilds = await db.getGuildsWithEscalatedTickets();

      for (const guildId of guilds) {
        const staleTickets = await db.getStaleEscalatedTickets(guildId, ESCALATION_THRESHOLD_MINUTES);

        if (staleTickets.length === 0) continue;

        // Get config for this guild
        const cfg = getConfig(guildId);
        if (!cfg.logChannelId) continue;

        // Find the bot client for this guild (🛡️ FIXED: was activeBots, should be clients)
        let client = null;
        for (const [token, c] of clients.entries()) {
          if (c.guilds.cache.has(guildId)) {
            client = c;
            break;
          }
        }
        if (!client) continue;

        const logChannel = client.guilds.cache.get(guildId)?.channels.cache.get(cfg.logChannelId);
        if (!logChannel) continue;

        // Format age nicely
        const formatAge = (ms) => {
          const mins = Math.floor(ms / 60000);
          const hours = Math.floor(mins / 60);
          if (hours > 0) return `${hours}h ${mins % 60}m`;
          return `${mins}m`;
        };

        // Build alert embed
        let description = `**[!] ${staleTickets.length} ticket${staleTickets.length > 1 ? 's have' : ' has'} been waiting 30+ minutes:**\n\n`;

        for (const t of staleTickets.slice(0, 10)) {
          const age = formatAge(t.ageMs);
          const topic = t.topicSummary || "No summary";
          description += `• <#${t.channelId}> — waiting **${age}**\n`;
          description += `  Topic: "${topic}"\n\n`;
        }

        if (staleTickets.length > 10) {
          description += `\n... and ${staleTickets.length - 10} more. Use \`/escalated\` to see all.`;
        }

        const modPing = cfg.modRoleId ? `<@&${cfg.modRoleId}>` : "";

        const embed = new EmbedBuilder()
          .setTitle("[!] ESCALATED TICKETS NEED ATTENTION")
          .setDescription(description)
          .setColor(0xFF0000)
          .addFields({ name: "[TIP] Tip", value: "Use `/escalated` to see the full queue", inline: false })
          .setFooter({ text: "Alerts repeat every 4 hours if unresolved" })
          .setTimestamp();

        await logChannel.send({ content: modPing, embeds: [embed] });

        // Mark as alerted
        await db.markTicketsAlerted(staleTickets.map(t => t.channelId));

        console.log(`[!] Sent escalation alert for ${staleTickets.length} tickets in Guild ${guildId}`);
      }
    } catch (err) {
      console.error("[X] Escalation alert error:", err.message);
    }
  };

  // Run immediately, then every 15 minutes
  setTimeout(checkEscalations, 60000); // Wait 1 min after startup
  setInterval(checkEscalations, ESCALATION_CHECK_INTERVAL);
}

/* ---------------------------- MAIN ENTRY ---------------------------- */
(async () => {
  console.log("[START] Starting Multi-Bot System...");

  // Initialize PostgreSQL database connection
  try {
    await db.initDB();
  } catch (err) {
    console.error("🔴 FATAL: Database initialization failed. Exiting.");
    console.error(err);
    process.exit(1);
  }

  // Load client bots from PostgreSQL (persists across deployments)
  try {
    const dbClients = await db.getClients();
    // Merge DB clients into workspaces (DB takes precedence for persistence)
    for (const [guildId, config] of Object.entries(dbClients)) {
      workspaces[guildId] = { ...workspaces[guildId], ...config };
    }
    console.log(`[DB] Merged ${Object.keys(dbClients).length} clients from PostgreSQL into workspaces`);
  } catch (err) {
    console.error("⚠️ Failed to load clients from PostgreSQL (using local file fallback):", err.message);
  }

  // Check for Sharding Mode
  const isSharded = process.env.IS_SHARDED === 'true';
  const shardId = process.env.SHARD_ID || '0';
  const shardClients = process.env.SHARD_CLIENTS ? JSON.parse(process.env.SHARD_CLIENTS) : null;

  if (isSharded) {
    console.log(`- Running in SHARDED mode (Shard ${shardId})`);
    console.log(`   - Assigned Clients: ${shardClients ? shardClients.length : 0}`);
  }

  // Start transcript archiver (Only on Shard 0 or non-sharded)
  if (!isSharded || shardId === '0') {
    startArchiver();

    // Start escalation alert checker (every 15 minutes)
    startEscalationAlerts();
  }

  // Memory monitoring for Render logs
  setInterval(() => {
    const used = process.memoryUsage();
    const heapMB = Math.round(used.heapUsed / 1024 / 1024);
    const totalMB = Math.round(used.heapTotal / 1024 / 1024);
    console.log(`[STATS] [Shard ${shardId}] Memory: ${heapMB}MB / ${totalMB}MB heap | RSS: ${Math.round(used.rss / 1024 / 1024)}MB`);
  }, 60000); // Log every minute

  // Start Master Bot (Only on Shard 0 or non-sharded)
  if (!isSharded || shardId === '0') {
    if (process.env.DISCORD_TOKEN) {
      await startBot(process.env.DISCORD_TOKEN, process.env.CLIENT_ID, true);
    } else {
      console.error("[X] Missing DISCORD_TOKEN");
    }
  }

  // Start Client Bots
  for (const [guildId, ws] of Object.entries(workspaces)) {
    // If sharded, only start assigned clients
    if (isSharded && shardClients && !shardClients.includes(guildId)) {
      continue;
    }

    if (ws.token && ws.clientId) {
      console.log(`[START] [Shard ${shardId}] Starting Client Bot for Guild ${guildId}...`);
      await startBot(ws.token, ws.clientId);
    }
  }
})();

process.on("unhandledRejection", console.error);
process.on("uncaughtException", console.error);
