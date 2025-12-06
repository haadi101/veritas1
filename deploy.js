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
import * as db from './db.js';
import { readJSON, writeJSON } from "./file.js";
import { PROJECT_CONFIG, WORKSPACES_FILE, RULES_FILE, USAGE_FILE } from "./config.js";
import { detectGreeting, sendSmart } from "./util.js";
import { initKnowledgeBase, getAnswerFromKnowledgeBase, generateAutoConfig, loadServerConfig } from "./knowledge.js";
import { startArchiver } from "./transcript-archiver.js";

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

    // Auto-cleanup old entries
    setTimeout(() => memberCache.delete(key), MEMBER_CACHE_TTL);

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
      setTimeout(() => roleCache.delete(key), ROLE_CACHE_TTL);
    }
    return role;
  } catch (error) {
    console.error(`Failed to fetch role ${roleId}:`, error.message);
    return null;
  }
}

// Reset rate limit counter every hour
setInterval(() => {
  if (rateLimitCount > 0) {
    console.log(`📊 Rate Limit Stats (Last Hour):`);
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
    console.log(`[Worker ${process.env.SHARD_ID}] 📂 Loaded ${Object.keys(workspaces).length} assigned workspaces.`);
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

const usage = readJSON(USAGE_FILE, {});
function currentMonth() { const d = new Date(); return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`; }
function bumpUsage(guildId) {
  const m = currentMonth();
  usage[guildId] = usage[guildId] || { month: m, count: 0 };
  if (usage[guildId].month !== m) usage[guildId] = { month: m, count: 0 };
  usage[guildId].count++;
  writeJSON(USAGE_FILE, usage);
}
function getUsage(guildId) {
  const u = usage[guildId];
  return (!u || u.month !== currentMonth()) ? 0 : u.count;
}

function isTicketChannel(channel) {
  return channel?.name?.startsWith("ticket-") || channel?.name?.startsWith("🔴-help-");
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
  new SlashCommandBuilder().setName("diagnose").setDescription("Run system health checks (Owner Only)"),
  new SlashCommandBuilder().setName("debug-rag").setDescription("Debug RAG pipeline for a query (Owner Only)")
    .addStringOption(o => o.setName("query").setDescription("The query to test").setRequired(true)),
  new SlashCommandBuilder().setName("reset-knowledge").setDescription("Reset and clear the knowledge base (Owner Only)")
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (optional, defaults to current)").setRequired(false)),
  new SlashCommandBuilder().setName("upload-url").setDescription("Train from a website URL (Admin Only)")
    .addStringOption(o => o.setName("url").setDescription("The URL to fetch content from").setRequired(true))
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (Owner Only)").setRequired(false)),
  new SlashCommandBuilder().setName("crawl-docs").setDescription("Crawl a documentation site (Admin Only)")
    .addStringOption(o => o.setName("url").setDescription("Base URL of the docs site").setRequired(true))
    .addIntegerOption(o => o.setName("max_pages").setDescription("Maximum pages to crawl (default: 20)").setRequired(false))
    .addStringOption(o => o.setName("path_filter").setDescription("Only crawl pages starting with this path").setRequired(false))
    .addStringOption(o => o.setName("server_id").setDescription("Target Server ID (Owner Only)").setRequired(false)),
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

    console.log(`🔄 Registering ${commandsToRegister.length} commands for ${clientId} (Master: ${isMaster}, Guild: ${guildId || "Global"})...`);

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
    console.log(`🔄 Restarting bot for ${clientId}...`);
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

    // Rate limit monitoring
    bot.rest.on('rateLimited', (info) => {
      rateLimitCount++;
      console.log(`⚠️  Rate Limited [${rateLimitCount}]: ${info.route || 'Unknown route'}`);
      console.log(`   - Timeout: ${info.timeout}ms`);
      console.log(`   - Limit: ${info.limit}`);
      console.log(`   - Method: ${info.method} ${info.url}`);

      if (rateLimitCount > 10) {
        rateLimitWarnings++;
        console.warn(`🚨 WARNING: ${rateLimitCount} rate limits hit! Consider implementing additional optimizations.`);
      }
    });
  });

  bot.on(Events.MessageCreate, async (msg) => {
    try {
      if (msg.author.bot) return;
      const guild = msg.guild; if (!guild) return;

      const cfg = getConfig(guild.id);

      // 🛡️ WHITELIST PROTECTION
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
            await msg.channel.send("🔴 **Service Suspended.** Please contact support to resume service.");
          }
          return;
        }
      }

      const used = getUsage(guild.id);
      if (used >= cfg.monthlyLimit) {
        if (isTicketChannel(msg.channel) || msg.channel.id === cfg.supportChannelId) {
          await msg.channel.send("⛔ **Monthly Limit Reached.** Please contact the administrator.");
        }
        return;
      }

      if (isTicketChannel(msg.channel)) {
        const text = msg.content.trim();
        const isLocked = await db.isTicketLocked(msg.channel.id);

        // Determine message role
        const member = msg.member;
        const isAdmin = member?.permissions.has(PermissionsBitField.Flags.Administrator);
        const isMod = cfg.modRoleId && member?.roles.cache.has(cfg.modRoleId);
        const role = (isAdmin || isMod) ? "moderator" : "user";

        // Always log messages, even if locked (for transcript completeness)
        await db.addMessage(msg.channel.id, role, text, msg.author.id, msg.author.tag);

        // If locked, skip AI processing but continue logging
        if (isLocked) return;

        if (detectGreeting(text)) {
          await msg.channel.sendTyping();
          await new Promise(r => setTimeout(r, 600));
          await msg.channel.send(`Hello <@${msg.author.id}> — I'm here. How can I help?`);
          bumpUsage(guild.id);
          return;
        }

        const rule = applyRules(text, cfg);
        if (rule) {
          if (rule.action === "tag_mod") {
            await msg.channel.send(`Flagging for review <@&${cfg.modRoleId}>.`);
            await db.incrementMetric(guild.id, 'escalated', msg.author.id);
          }
          else if (rule.action === "reply" && rule.text) await msg.channel.send(rule.text);
        }

        await msg.channel.sendTyping();

        const history = await db.getTicketHistory(msg.channel.id);
        const answer = await getAnswerFromKnowledgeBase(text, history, cfg, msg.guild.id);

        await sendSmart(msg.channel, `**${bot.user.username}:** ${answer}`);
        await db.addMessage(msg.channel.id, "assistant", answer, bot.user.id, bot.user.tag);
        await db.trackQuery(guild.id, text);
        await db.incrementMetric(guild.id, 'answered', msg.author.id);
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
      await executeLogToSheets(task.spreadsheetId, task.values);
    } catch (err) {
      console.error("⚠️ Queue Processing Error:", err);
    } finally {
      isProcessingQueue = false;
    }
  }, 2000);

  async function logToSheets(spreadsheetId, values) {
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
      console.error("❌ Google Sheets Error:", err.message);
    }
  }

  bot.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (!interaction.guildId) return;
      const cfg = getConfig(interaction.guildId);

      // 🛡️ WHITELIST PROTECTION
      // Master server always has full access
      const isMasterServer = interaction.guildId === process.env.MASTER_GUILD_ID;

      if (!isMasterServer) {
        const ws = workspaces[interaction.guildId];
        if (!ws) {
          // Allow owner-only commands (like /config-client) to work so you can add the server!
          const isOwnerCommand = ["config-client", "add-bot", "list-clients"].includes(interaction.commandName);
          if (!isOwnerCommand) {
            return interaction.reply({ content: "⛔ This server is not authorized to use Veritas. Please contact support.", flags: MessageFlags.Ephemeral });
          }
        }
      }

      if (interaction.isButton()) {
        if (interaction.customId === "create_ticket_start") {
          const cooldownKey = `ticket_${interaction.user.id}`;
          if (cooldowns.has(cooldownKey) && Date.now() - cooldowns.get(cooldownKey) < 300000) {
            return interaction.reply({ content: "⏳ Please wait 5 minutes.", flags: MessageFlags.Ephemeral });
          }
          cooldowns.set(cooldownKey, Date.now());

          if (maintenanceMode) {
            return interaction.reply({ content: maintenanceMessage, flags: MessageFlags.Ephemeral });
          }

          const modal = new ModalBuilder().setCustomId('ticket_modal').setTitle('Open Support Ticket');
          const input = new TextInputBuilder().setCustomId('ticket_issue').setLabel("Issue").setStyle(TextInputStyle.Paragraph).setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          await interaction.showModal(modal);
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
          await interaction.channel.send("Closing...");

          const history = await db.getTicketHistory(interaction.channel.id);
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

            // Save to file system
            const filePath = path.join(transcriptDir, filename);
            fs.writeFileSync(filePath, fullContent);
            console.log(`📝 Transcript saved: ${filePath}`);

            if (cfg.logChannelId) {
              const logChannel = interaction.guild.channels.cache.get(cfg.logChannelId);
              if (logChannel) {
                try {
                  await logChannel.send({ content: `📝 Transcript for **${interaction.channel.name}**`, files: [transcript] });
                } catch (err) {
                  console.error(`⚠️ Failed to send transcript to log channel (${cfg.logChannelId}):`, err.message);
                }
              }
            }
          }

          await db.softDeleteTicket(interaction.channel.id);
          setTimeout(() => interaction.channel.delete().catch(() => { }), 3000);
        }
        if (interaction.customId === "close_ticket_cancel") {
          await interaction.update({ content: "Cancelled", components: [] });
        }
        if (interaction.customId === "request_human") {
          await interaction.deferUpdate();

          // Lock the ticket immediately
          await db.lockTicket(interaction.channel.id);

          // Tag moderators
          const modPing = cfg.modRoleId ? `<@&${cfg.modRoleId}>` : "@Moderators";
          await interaction.channel.send(`🚨 **Human Support Requested**\n${modPing}, <@${interaction.user.id}> needs assistance. The AI has been paused.`);

          // Track escalation
          await db.incrementMetric(interaction.guildId, 'escalated', interaction.user.id);

          // Update button to show ticket is locked
          const row = new ActionRowBuilder().addComponents(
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
      }

      if (interaction.isModalSubmit() && interaction.customId === 'ticket_modal') {
        await interaction.deferReply();
        const issue = interaction.fields.getTextInputValue('ticket_issue');
        const member = interaction.member;
        const guild = interaction.guild;
        const base = member.user.username.replace(/[^a-z0-9]/g, "").slice(0, 10);
        const channelName = `ticket-${base}-${member.id.slice(-4)}`;

        const existing = guild.channels.cache.find(c => c.name === channelName);
        if (existing) {
          await interaction.editReply(`You have a ticket: <#${existing.id}>`);
          return;
        }

        // Fetch member using cache (reduces API calls)
        const fetchedMember = await getCachedMember(guild, member.id);
        if (!fetchedMember) {
          return interaction.editReply('❌ Failed to fetch member data. Please try again.');
        }

        const perms = [
          { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
          { id: fetchedMember.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
          { id: bot.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
        ];

        // Validate and fetch mod role using cache
        if (cfg.modRoleId) {
          const modRole = await getCachedRole(guild, cfg.modRoleId);
          if (modRole) {
            perms.push({ id: modRole.id, allow: [PermissionsBitField.Flags.ViewChannel] });
          }
        }

        const ticket = await guild.channels.create({ name: channelName, type: 0, permissionOverwrites: perms });
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("request_human").setLabel("Request Human").setStyle(ButtonStyle.Primary).setEmoji("👤"),
          new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close").setStyle(ButtonStyle.Danger)
        );

        await ticket.send({ content: `Welcome <@${member.id}>!\n**Issue:** ${issue}`, components: [row] });
        await interaction.editReply(`Ticket created: <#${ticket.id}>`);

        await ticket.sendTyping();
        await db.createTicket(ticket.id, guild.id, member.id); // Track ticket in DB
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

        setTimeout(() => interaction.deleteReply().catch(() => { }), 5000);
      }

      if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        if (["list-clients", "config-client", "add-bot", "remove-bot", "set-limit", "reset-usage", "check-client-usage", "suspend-client", "resume-client", "maintenance", "reload", "reset-knowledge"].includes(commandName)) {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "⛔ **Owner Only**", flags: MessageFlags.Ephemeral });

          if (commandName === "list-clients") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            let msg = "📊 **Active Bots & Servers**\n\n";

            if (Object.keys(workspaces).length === 0) {
              msg += "_No client bots configured._";
            } else {
              for (const [gid, ws] of Object.entries(workspaces)) {
                const usage = getUsage(gid);
                const limit = ws.monthlyLimit ?? projectConfig.limits.monthly;
                const percentage = Math.round((usage / limit) * 100);

                // Try to get the guild and bot info
                let guildName = "Unknown Server";
                let botName = "Unknown Bot";
                let onlineStatus = "🔴 Offline";

                // Find the bot client for this guild
                const botClient = Array.from(clients.values()).find(c =>
                  c.guilds.cache.has(gid)
                );

                if (botClient) {
                  const guild = botClient.guilds.cache.get(gid);
                  if (guild) {
                    guildName = guild.name;
                    botName = guild.members.me?.displayName || botClient.user.username;
                    onlineStatus = "🟢 Online";
                  }
                }

                const statusEmoji = ws.suspended ? "🔴 SUSPENDED" : onlineStatus;
                const hasToken = ws.token ? "✅" : "❌";

                msg += `**${botName}** ${statusEmoji}\n`;
                msg += `├ Server: ${guildName} (\`${gid}\`)\n`;
                msg += `├ Usage: ${usage}/${limit} (${percentage}%)\n`;
                msg += `├ Token: ${hasToken}\n`;
                if (ws.suspended) {
                  msg += `└ Reason: ${ws.suspensionReason || "Not specified"}\n`;
                } else {
                  msg += `└ Project: ${ws.projectName || "Default"}\n`;
                }
                msg += "\n";
              }
            }

            await interaction.editReply({ content: msg.slice(0, 2000) });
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

            workspaces[targetId] = ws;
            writeJSON(WORKSPACES_FILE, workspaces);

            if (botName) {
              const g = bot.guilds.cache.get(targetId);
              if (g) await g.members.me.setNickname(botName).catch(() => { });
            }
            await interaction.reply({ content: `Updated config for ${targetId}.`, flags: MessageFlags.Ephemeral });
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

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const result = await startBot(token, clientId);
            if (result === true) {
              await interaction.editReply({ content: `✅ Added and started new bot for server ${guildId}.` });
            } else {
              await interaction.editReply({ content: `⚠️ Added to config, but **FAILED TO START**:\n${result}` });
            }
          }

          if (commandName === "remove-bot") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `⛔ No bot found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            const ws = workspaces[guildId];
            const token = ws.token;

            // Stop the bot if running
            if (token && clients.has(token)) {
              const botToStop = clients.get(token);
              await botToStop.destroy();
              clients.delete(token);
              console.log(`🛑 Stopped bot for server ${guildId}`);
            }

            // Remove from config
            delete workspaces[guildId];
            writeJSON(WORKSPACES_FILE, workspaces);

            await interaction.reply({ content: `✅ Removed bot for server ${guildId}. The bot has been stopped and removed from configuration.`, flags: MessageFlags.Ephemeral });
          }

          if (commandName === "reset-usage") {
            const guildId = interaction.options.getString("server_id", true);

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `⛔ No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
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
              return interaction.reply({ content: `⛔ No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
            }

            const ws = workspaces[guildId];
            const used = getUsage(guildId);
            const limit = ws.monthlyLimit ?? projectConfig.limits.monthly;
            const percentage = Math.round((used / limit) * 100);
            const status = ws.suspended ? "🔴 SUSPENDED" : "🟢 Active";

            const embed = new EmbedBuilder()
              .setTitle(`📊 Client Usage Report`)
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

          if (commandName === "suspend-client") {
            const guildId = interaction.options.getString("server_id", true);
            const reason = interaction.options.getString("reason") || "Payment overdue";

            if (!workspaces[guildId]) {
              return interaction.reply({ content: `⛔ No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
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
              return interaction.reply({ content: `⛔ No client found for server ID: ${guildId}`, flags: MessageFlags.Ephemeral });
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
            await interaction.reply({ content: `🛠️ **Maintenance Mode ${status}**\n\nMessage: "${maintenanceMessage}"`, flags: MessageFlags.Ephemeral });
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
              await interaction.reply({ content: `❌ **Reload Failed:** ${error.message}`, flags: MessageFlags.Ephemeral });
            }
          }

          if (commandName === "reset-knowledge") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const targetServerId = interaction.options.getString("server_id") || interaction.guildId;
            const kbDir = `./data/knowledge_bases/${targetServerId}`;

            try {
              // 1. Clear from memory (vectorStores Map)
              const { vectorStores } = await import("./knowledge.js");
              if (vectorStores.has(targetServerId)) {
                vectorStores.delete(targetServerId);
                console.log(`🧹 Cleared vector store from memory for Guild ${targetServerId}`);
              }

              // 2. Delete from filesystem
              if (fs.existsSync(kbDir)) {
                fs.rmSync(kbDir, { recursive: true, force: true });
                console.log(`🧹 Deleted knowledge base folder: ${kbDir}`);
              }

              await interaction.editReply({
                content: `✅ **Knowledge Base Reset Complete!**\n\n` +
                  `🗑️ Server: \`${targetServerId}\`\n` +
                  `📁 Folder: \`${kbDir}\` (deleted)\n` +
                  `🧠 Memory: Cleared\n\n` +
                  `**Next Step:** Use \`/upload-knowledge\` to upload a fresh document.`
              });
            } catch (error) {
              console.error(`🔴 Reset Knowledge Error:`, error);
              await interaction.editReply({ content: `❌ **Reset Failed:** ${error.message}` });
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
          await channel.send({ embeds: [embed], components: [row] });
          await interaction.editReply({ content: "Setup complete!" });
        }

        if (commandName === "upload-knowledge") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isOwner = interaction.user.id === OWNER_ID;

          if (!isAdmin && !isOwner) {
            return interaction.reply({ content: "⛔ **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const targetServerId = interaction.options.getString("server_id");

          if (targetServerId && !isOwner) {
            return interaction.reply({ content: "⛔ **Owner Only** - The `server_id` parameter is restricted to the bot owner for remote management.", flags: MessageFlags.Ephemeral });
          }

          let guildId = targetServerId || interaction.guildId;

          // 🛡️ SECURITY: Sanitize guildId to prevent path traversal
          guildId = guildId.replace(/[^0-9]/g, "");
          if (!guildId) {
            return interaction.reply({ content: "⛔ **Invalid Server ID**", flags: MessageFlags.Ephemeral });
          }
          const attachment = interaction.options.getAttachment("file");

          if (attachment.size > 5 * 1024 * 1024) {
            return interaction.reply({ content: "⛔ **File too large.** Maximum size is 5MB (approx. 1500 pages of text).", flags: MessageFlags.Ephemeral });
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
              chunkSize: 1500,      // Bigger chunks = more context
              chunkOverlap: 300,    // Good overlap to not lose info at boundaries
              separators: ["\n\n", "\n", ". ", " ", ""], // Split by paragraphs first
            });

            const docs = await splitter.createDocuments([text]);

            // Add simple metadata
            const finalDocs = docs.map((doc, i) => new Document({
              pageContent: doc.pageContent,
              metadata: { chunk: i + 1, total: docs.length }
            }));

            const dir = `./data/knowledge_bases/${guildId}`;
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

            // Save raw source for future use
            fs.writeFileSync(path.join(dir, "source.txt"), text);

            const vectorStore = await FaissStore.fromDocuments(finalDocs, new OpenAIEmbeddings({
              apiKey: process.env.OPENAI_API_KEY,
              model: "text-embedding-3-small",
              maxRetries: 10
            }));
            await vectorStore.save(dir);

            await initKnowledgeBase(guildId);

            // 🧠 AUTO-GENERATE CONFIG FROM DOCUMENT
            await interaction.editReply(`📊 Created ${finalDocs.length} chunks. Now analyzing document...`);

            const autoConfig = await generateAutoConfig(text, guildId);

            if (autoConfig) {
              const intentsCount = Object.keys(autoConfig.intents || {}).length;
              const entitiesCount = Object.values(autoConfig.entities || {}).flat().length;
              const slangCount = Object.keys(autoConfig.slangMap || {}).length;

              await interaction.editReply(
                `✅ **Knowledge Base Ready for ${guildId}**\n\n` +
                `📊 **Chunks:** ${finalDocs.length} (from ${Math.round(text.length / 1024)}KB)\n\n` +
                `🧠 **Auto-Detected Config:**\n` +
                `> 📌 **Domain:** ${autoConfig.domain || "General"}\n` +
                `> 📋 **Intents:** ${Object.keys(autoConfig.intents || {}).join(", ") || "None"}\n` +
                `> 🏷️ **Entities:** ${entitiesCount} found\n` +
                `> 🗣️ **Slang Terms:** ${slangCount} mapped\n\n` +
                `✅ Ready to answer questions!`
              );
            } else {
              await interaction.editReply(
                `✅ **Knowledge Base Updated for ${guildId}**\n\n` +
                `📊 Created ${finalDocs.length} chunks from ${Math.round(text.length / 1024)}KB of text.\n\n` +
                `⚠️ Auto-config generation failed. Using global config.json settings.`
              );
            }
          } catch (e) {
            await interaction.editReply(`❌ Error: ${e.message}`);
          }
          return;
        }

        // ============================================================
        // /upload-url - Train from a single URL
        // ============================================================
        if (commandName === "upload-url") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isOwner = interaction.user.id === OWNER_ID;

          if (!isAdmin && !isOwner) {
            return interaction.reply({ content: "⛔ **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const url = interaction.options.getString("url", true);
          const targetServerId = interaction.options.getString("server_id");

          if (targetServerId && !isOwner) {
            return interaction.reply({ content: "⛔ **Owner Only** - The `server_id` parameter is restricted.", flags: MessageFlags.Ephemeral });
          }

          let guildId = targetServerId || interaction.guildId;
          guildId = guildId.replace(/[^0-9]/g, "");

          await interaction.deferReply();
          await interaction.editReply(`🌐 Fetching content from: ${url}...`);

          try {
            // Fetch the URL
            const response = await fetch(url, {
              headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VeritasBot/1.0)' }
            });

            if (!response.ok) {
              throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
            }

            const html = await response.text();

            // Convert HTML to plain text (simple regex-based approach)
            let text = html
              .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '') // Remove scripts
              .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')   // Remove styles
              .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')       // Remove nav
              .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '') // Remove footer
              .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '') // Remove header
              .replace(/<[^>]+>/g, '\n')                        // Replace tags with newlines
              .replace(/&nbsp;/g, ' ')
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              .replace(/\n\s*\n/g, '\n\n')                      // Collapse multiple newlines
              .trim();

            if (text.length < 100) {
              throw new Error("Extracted content is too short. The page might be JavaScript-rendered or empty.");
            }

            await interaction.editReply(`📄 Extracted ${Math.round(text.length / 1024)}KB of text. Chunking...`);

            // Chunk the text
            const splitter = new RecursiveCharacterTextSplitter({
              chunkSize: 1500,
              chunkOverlap: 300,
              separators: ["\n\n", "\n", ". ", " ", ""],
            });

            const docs = await splitter.createDocuments([text]);
            const finalDocs = docs.map((doc, i) => new Document({
              pageContent: doc.pageContent,
              metadata: { chunk: i + 1, total: docs.length, source: url }
            }));

            const dir = `./data/knowledge_bases/${guildId}`;
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

            // Append to existing source or create new
            const sourceFile = path.join(dir, "source.txt");
            const existingContent = fs.existsSync(sourceFile) ? fs.readFileSync(sourceFile, 'utf-8') : '';
            fs.writeFileSync(sourceFile, existingContent + `\n\n--- Source: ${url} ---\n\n` + text);

            // Load existing vector store or create new
            let vectorStore;
            if (fs.existsSync(path.join(dir, "docstore.json"))) {
              vectorStore = await FaissStore.load(dir, new OpenAIEmbeddings({
                apiKey: process.env.OPENAI_API_KEY,
                model: "text-embedding-3-small",
                maxRetries: 10
              }));
              await vectorStore.addDocuments(finalDocs);
            } else {
              vectorStore = await FaissStore.fromDocuments(finalDocs, new OpenAIEmbeddings({
                apiKey: process.env.OPENAI_API_KEY,
                model: "text-embedding-3-small",
                maxRetries: 10
              }));
            }
            await vectorStore.save(dir);
            await initKnowledgeBase(guildId);

            // Generate auto-config if this is the first content
            await interaction.editReply(`📊 Created ${finalDocs.length} chunks. Analyzing...`);
            const fullText = fs.readFileSync(sourceFile, 'utf-8');
            const autoConfig = await generateAutoConfig(fullText, guildId);

            if (autoConfig) {
              await interaction.editReply(
                `✅ **URL Added to Knowledge Base**\n\n` +
                `🌐 **Source:** ${url}\n` +
                `📊 **Chunks:** ${finalDocs.length}\n\n` +
                `🧠 **Detected:** ${autoConfig.domain || "General"}\n` +
                `📋 **Intents:** ${Object.keys(autoConfig.intents || {}).join(", ")}\n\n` +
                `✅ Ready to answer questions!`
              );
            } else {
              await interaction.editReply(
                `✅ **URL Added to Knowledge Base**\n\n` +
                `🌐 **Source:** ${url}\n` +
                `📊 **Chunks:** ${finalDocs.length}\n\n` +
                `✅ Ready to answer questions!`
              );
            }
          } catch (e) {
            await interaction.editReply(`❌ Error: ${e.message}`);
          }
          return;
        }

        // ============================================================
        // /crawl-docs - Crawl multiple pages from a docs site
        // ============================================================
        if (commandName === "crawl-docs") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isOwner = interaction.user.id === OWNER_ID;

          if (!isAdmin && !isOwner) {
            return interaction.reply({ content: "⛔ **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const baseUrl = interaction.options.getString("url", true);
          const maxPages = interaction.options.getInteger("max_pages") || 20;
          const pathFilter = interaction.options.getString("path_filter") || "";
          const targetServerId = interaction.options.getString("server_id");

          if (targetServerId && !isOwner) {
            return interaction.reply({ content: "⛔ **Owner Only** - The `server_id` parameter is restricted.", flags: MessageFlags.Ephemeral });
          }

          let guildId = targetServerId || interaction.guildId;
          guildId = guildId.replace(/[^0-9]/g, "");

          await interaction.deferReply();
          await interaction.editReply(`🕷️ Starting crawl of: ${baseUrl}\nMax pages: ${maxPages}${pathFilter ? `\nPath filter: ${pathFilter}` : ""}`);

          try {
            const visited = new Set();
            const toVisit = [baseUrl];
            let allText = "";
            let pageCount = 0;
            const urlObj = new URL(baseUrl);
            const baseDomain = urlObj.origin;

            // Simple BFS crawl
            while (toVisit.length > 0 && pageCount < maxPages) {
              const currentUrl = toVisit.shift();
              if (visited.has(currentUrl)) continue;
              visited.add(currentUrl);

              try {
                const response = await fetch(currentUrl, {
                  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VeritasBot/1.0)' }
                });

                if (!response.ok) continue;
                const html = await response.text();

                // Extract text
                let text = html
                  .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                  .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                  .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
                  .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
                  .replace(/<[^>]+>/g, '\n')
                  .replace(/&nbsp;/g, ' ')
                  .replace(/&amp;/g, '&')
                  .replace(/\n\s*\n/g, '\n\n')
                  .trim();

                if (text.length > 100) {
                  allText += `\n\n--- Page: ${currentUrl} ---\n\n${text}`;
                  pageCount++;

                  if (pageCount % 5 === 0) {
                    await interaction.editReply(`🕷️ Crawled ${pageCount}/${maxPages} pages...`);
                  }
                }

                // Extract links for further crawling
                const linkMatches = html.matchAll(/href=["']([^"']+)["']/gi);
                for (const match of linkMatches) {
                  let href = match[1];

                  // Skip external, anchors, assets
                  if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:')) continue;
                  if (href.match(/\.(css|js|png|jpg|gif|svg|ico|pdf|zip)$/i)) continue;

                  // Resolve relative URLs
                  if (href.startsWith('/')) {
                    href = baseDomain + href;
                  } else if (!href.startsWith('http')) {
                    continue; // Skip weird URLs
                  }

                  // Only follow links on same domain
                  if (!href.startsWith(baseDomain)) continue;

                  // Apply path filter
                  if (pathFilter && !new URL(href).pathname.startsWith(pathFilter)) continue;

                  if (!visited.has(href) && !toVisit.includes(href)) {
                    toVisit.push(href);
                  }
                }
              } catch (e) {
                console.log(`⚠️ Failed to crawl ${currentUrl}: ${e.message}`);
              }
            }

            if (allText.length < 500) {
              throw new Error("Could not extract enough content from the site.");
            }

            await interaction.editReply(`📄 Crawled ${pageCount} pages (${Math.round(allText.length / 1024)}KB). Chunking...`);

            // Chunk and embed
            const splitter = new RecursiveCharacterTextSplitter({
              chunkSize: 1500,
              chunkOverlap: 300,
              separators: ["\n\n", "\n", ". ", " ", ""],
            });

            const docs = await splitter.createDocuments([allText]);
            const finalDocs = docs.map((doc, i) => new Document({
              pageContent: doc.pageContent,
              metadata: { chunk: i + 1, total: docs.length, source: baseUrl }
            }));

            const dir = `./data/knowledge_bases/${guildId}`;
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

            fs.writeFileSync(path.join(dir, "source.txt"), allText);

            const vectorStore = await FaissStore.fromDocuments(finalDocs, new OpenAIEmbeddings({
              apiKey: process.env.OPENAI_API_KEY,
              model: "text-embedding-3-small",
              maxRetries: 10
            }));
            await vectorStore.save(dir);
            await initKnowledgeBase(guildId);

            // Generate auto-config
            await interaction.editReply(`📊 Created ${finalDocs.length} chunks. Analyzing...`);
            const autoConfig = await generateAutoConfig(allText, guildId);

            if (autoConfig) {
              await interaction.editReply(
                `✅ **Docs Site Crawled Successfully**\n\n` +
                `🌐 **Base URL:** ${baseUrl}\n` +
                `📑 **Pages Crawled:** ${pageCount}\n` +
                `📊 **Chunks:** ${finalDocs.length}\n\n` +
                `🧠 **Detected:** ${autoConfig.domain || "General"}\n` +
                `📋 **Intents:** ${Object.keys(autoConfig.intents || {}).join(", ")}\n\n` +
                `✅ Ready to answer questions!`
              );
            } else {
              await interaction.editReply(
                `✅ **Docs Site Crawled Successfully**\n\n` +
                `🌐 **Base URL:** ${baseUrl}\n` +
                `📑 **Pages Crawled:** ${pageCount}\n` +
                `📊 **Chunks:** ${finalDocs.length}\n\n` +
                `✅ Ready to answer questions!`
              );
            }
          } catch (e) {
            await interaction.editReply(`❌ Error: ${e.message}`);
          }
          return;
        }

        if (commandName === "report") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          const digest = await db.getDigest(interaction.guildId);

          const embed = new EmbedBuilder()
            .setTitle("📊 Analytics Digest")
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
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "⛔ This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.lockTicket(interaction.channel.id);
          await interaction.reply({ content: `🔒 Ticket locked. **${interaction.client.user.username}** will stop responding until ticket is unlocked.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "unlock-ticket") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "⛔ This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.unlockTicket(interaction.channel.id);
          await interaction.reply({ content: `🔓 Ticket unlocked. **${interaction.client.user.username}** will resume responding.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "user-stats") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          const user = interaction.options.getUser("user");
          const stats = await db.getUserStats(interaction.guildId, user.id);

          const embed = new EmbedBuilder()
            .setTitle(`📊 User Statistics: ${user.username}`)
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
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          if (!isTicketChannel(interaction.channel)) {
            return interaction.reply({ content: "⛔ This command can only be used in ticket channels.", flags: MessageFlags.Ephemeral });
          }

          await db.clearHistory(interaction.channel.id);
          await interaction.reply({ content: "🗑️ AI conversation history cleared for this ticket.", flags: MessageFlags.Ephemeral });
        }

        if (commandName === "update-knowledge") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
          const isMod = cfg.modRoleId && member.roles.cache.has(cfg.modRoleId);

          if (!isAdmin && !isMod) {
            return interaction.reply({ content: "⛔ **Admin/Mod Only**", flags: MessageFlags.Ephemeral });
          }

          await interaction.deferReply({ flags: MessageFlags.Ephemeral });

          try {
            await initKnowledgeBase(interaction.guildId);
            await interaction.editReply({ content: "✅ Knowledge base reloaded successfully!" });
          } catch (e) {
            await interaction.editReply({ content: `❌ Error reloading knowledge base: ${e.message}` });
          }
        }

        if (commandName === "toggle-logging") {
          const member = interaction.member;
          const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);

          if (!isAdmin) {
            return interaction.reply({ content: "⛔ **Admin Only**", flags: MessageFlags.Ephemeral });
          }

          const enabled = interaction.options.getBoolean("enabled");
          const ws = workspaces[interaction.guildId] || {};
          ws.loggingEnabled = enabled;
          workspaces[interaction.guildId] = ws;
          writeJSON(WORKSPACES_FILE, workspaces);

          await interaction.reply({ content: `✅ Google Sheets logging ${enabled ? "enabled" : "disabled"}.`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "ping") {
          await interaction.reply(`Pong! Latency is ${Date.now() - interaction.createdTimestamp}ms.`);
        }

        if (commandName === "check-usage") {
          const used = getUsage(interaction.guildId);
          await interaction.reply({ content: `This workspace has used ${used} requests this month. Limit: ${cfg.monthlyLimit}`, flags: MessageFlags.Ephemeral });
        }

        if (commandName === "diagnose") {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "⛔ **Owner Only**", flags: MessageFlags.Ephemeral });

          await interaction.deferReply();
          let report = "🩺 **System Diagnostic Report**\n\n";

          // 1. Check Env Vars
          report += "**1. Environment Variables**\n";
          report += `✅ OPENAI_API_KEY: ${process.env.OPENAI_API_KEY ? "Set" : "❌ MISSING"}\n`;
          report += `✅ DISCORD_TOKEN: ${process.env.DISCORD_TOKEN ? "Set" : "❌ MISSING"}\n\n`;

          // 2. Check Config
          report += "**2. Configuration**\n";
          const cfg = getConfig(interaction.guildId);
          report += `✅ Project Name: ${cfg.projectName}\n`;
          report += `✅ Expansion Prompt: ${cfg.expansionPrompt ? "Found" : "❌ MISSING"}\n`;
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
            report += `❌ Failed: ${e.message}\n`;
          }
          await interaction.editReply(report);
        }

        if (commandName === "debug-rag") {
          if (interaction.user.id !== OWNER_ID) return interaction.reply({ content: "⛔ **Owner Only**", flags: MessageFlags.Ephemeral });

          const query = interaction.options.getString("query");
          await interaction.deferReply();

          try {
            await interaction.editReply("🔄 Loading modules...");
            const { expandQuery, initKnowledgeBase, vectorStores } = await import("./knowledge.js");
            const cfg = getConfig(interaction.guildId);

            let log = `🔍 **RAG Debug: "${query}"**\n\n`;

            // 1. Check KB
            await interaction.editReply("🔄 Checking Knowledge Base...");
            if (!vectorStores.has(interaction.guildId)) await initKnowledgeBase(interaction.guildId);
            const store = vectorStores.get(interaction.guildId);
            if (!store) {
              log += "❌ Vector Store NOT loaded.\n";
              await interaction.editReply(log);
              return;
            }
            log += `✅ Vector Store Loaded (Docs: ${store.docstore?._docs?.size || 0})\n`;

            // 2. Expand
            await interaction.editReply("🔄 Expanding Query (AI)...");
            const synonyms = await expandQuery(query, cfg);
            const searchQuery = synonyms.length > 0 ? `${query} ${synonyms.join(" ")}` : query;
            log += `🔀 Expanded: \`${searchQuery}\`\n`;

            // 3. Retrieve
            await interaction.editReply("🔄 Retrieving Candidates...");
            const candidates = await store.similaritySearch(searchQuery, 10);
            log += `📄 Retrieved ${candidates.length} candidates.\n\n`;

            candidates.forEach((c, i) => {
              log += `**[Chunk ${i}]**\n> ${c.pageContent.replace(/\n/g, ' ')}\n\n`;
            });

            await interaction.editReply("🔄 Generating Log File...");
            const buffer = Buffer.from(log, 'utf-8');
            await interaction.editReply({
              content: "🔍 **Debug Log Generated**",
              files: [{ attachment: buffer, name: 'debug_log.txt' }]
            });
          } catch (e) {
            console.error(e);
            await interaction.editReply(`❌ Error: ${e.message}`);
          }
        }
      }
    } catch (err) {
      console.error("🔴 Interaction Error:", err);
    }
  });

  try {
    await bot.login(token);
    return true;
  } catch (err) {
    if (err.code === 'DisallowedIntents' || err.message.includes('disallowed intents')) {
      console.error(`❌ [${clientId}] FAILED: Privileged Intents (MessageContent/GuildMembers) are NOT enabled in Developer Portal.`);
      console.error(`👉 GO TO: https://discord.com/developers/applications/${clientId}/bot and enable ALL Privileged Intents.`);
      return "Disallowed Intents: Enable Message Content & Guild Members in Dev Portal.";
    } else {
      console.error(`❌ [${clientId}] Login Failed:`, err.message);
      return `Login Failed: ${err.message}`;
    }
  }
}

/* ---------------------------- MAIN ENTRY ---------------------------- */
(async () => {
  console.log("🚀 Starting Multi-Bot System...");

  // Check for Sharding Mode
  const isSharded = process.env.IS_SHARDED === 'true';
  const shardId = process.env.SHARD_ID || '0';
  const shardClients = process.env.SHARD_CLIENTS ? JSON.parse(process.env.SHARD_CLIENTS) : null;

  if (isSharded) {
    console.log(`🔹 Running in SHARDED mode (Shard ${shardId})`);
    console.log(`   - Assigned Clients: ${shardClients ? shardClients.length : 0}`);
  }

  // Start transcript archiver (Only on Shard 0 or non-sharded)
  if (!isSharded || shardId === '0') {
    startArchiver();
  }

  // Memory monitoring for Render logs
  setInterval(() => {
    const used = process.memoryUsage();
    const heapMB = Math.round(used.heapUsed / 1024 / 1024);
    const totalMB = Math.round(used.heapTotal / 1024 / 1024);
    console.log(`📊 [Shard ${shardId}] Memory: ${heapMB}MB / ${totalMB}MB heap | RSS: ${Math.round(used.rss / 1024 / 1024)}MB`);
  }, 60000); // Log every minute

  // Start Master Bot (Only on Shard 0 or non-sharded)
  if (!isSharded || shardId === '0') {
    if (process.env.DISCORD_TOKEN) {
      await startBot(process.env.DISCORD_TOKEN, process.env.CLIENT_ID, true);
    } else {
      console.error("❌ Missing DISCORD_TOKEN");
    }
  }

  // Start Client Bots
  for (const [guildId, ws] of Object.entries(workspaces)) {
    // If sharded, only start assigned clients
    if (isSharded && shardClients && !shardClients.includes(guildId)) {
      continue;
    }

    if (ws.token && ws.clientId) {
      console.log(`🚀 [Shard ${shardId}] Starting Client Bot for Guild ${guildId}...`);
      await startBot(ws.token, ws.clientId);
    }
  }
})();

process.on("unhandledRejection", console.error);
process.on("uncaughtException", console.error);
