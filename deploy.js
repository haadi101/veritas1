import {
  Client, GatewayIntentBits, PermissionsBitField,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  Events, REST, Routes, SlashCommandBuilder, EmbedBuilder, MessageFlags
} from "discord.js";
import { config } from "dotenv";
import fs from "fs";
import path from "path";
import { google } from "googleapis";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";

config();

/* ---------------------------- CONSTANTS ---------------------------- */
const DATA_DIR = "./data";
const USAGE_FILE = path.join(DATA_DIR, "usage.json");
const WORKSPACES_FILE = path.join(DATA_DIR, "workspaces.json");
const RULES_FILE = path.join(DATA_DIR, "rules.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

// JSON helpers
function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }
function writeJSON(file, data) { try { fs.writeFileSync(file, JSON.stringify(data, null, 2)); } catch {} }

/* ---------------------------- DISCORD ---------------------------- */
const bot = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

/* ---------------------------- GOOGLE SHEETS ---------------------------- */
const auth = new google.auth.GoogleAuth({
  credentials: JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON),
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

// newest-first logging with header
async function prependToSheet(spreadsheetId, values) {
  if (!spreadsheetId) return;
  try {
    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Sheet1!A:D" });
    let rows = res.data.values || [];
    if (rows.length === 0) rows = [["Timestamp", "User", "Question", "Answer"]];
    const newRows = [rows[0], values, ...rows.slice(1)];
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: "Sheet1!A:D",
      valueInputOption: "USER_ENTERED",
      resource: { values: newRows },
    });
    console.log("✅ Logged to Google Sheet");
  } catch (err) {
    console.error("❌ Sheets error:", err.response?.data || err.message);
  }
}

/* ---------------------------- KNOWLEDGE BASE ---------------------------- */
let vectorStore = await FaissStore.load(
  "./knowledge_base",
  new OpenAIEmbeddings({
    apiKey: process.env.OPENAI_API_KEY,
    model: "text-embedding-3-small",
  })
);

const model = new ChatOpenAI({
  modelName: "gpt-4o-mini",
  temperature: 0.2,
  apiKey: process.env.OPENAI_API_KEY,
});

/* ---------------------------- LIGHT NLP ---------------------------- */
// broaden to catch “tell me …”, greetings, and generic prompts
const INTENT_PATTERNS = [
  "what","how","when","why","who","where",
  "tell me","explain","help","support","issue","error","not working",
  "token","supply","staking","reward","earn","claim","xp",
  "wallet","bridge","airdrop","roadmap","team","advisors",
  "fees","marketplace","nft","pool","dao","governance",
  "register","whitelist","sale","tge","how to play","guide","tutorial"
];

function likelyQuestion(text) {
  const t = (text || "").toLowerCase().trim();
  if (!t) return false;
  if (/\?$/.test(t)) return true;
  if (/^(hi|hello|hey|gm|good (morning|afternoon|evening))\b/i.test(t)) return true; // greet = engage
  if (/^tell me\b|^explain\b/i.test(t)) return true;
  return INTENT_PATTERNS.some(p => t.includes(p));
}

function detectTone(text) {
  const t = (text || "").toLowerCase();
  if (/thank|thanks|appreciate|great|awesome|nice/i.test(t)) return "friendly";
  if (/angry|annoyed|wtf|not working|error|issue|broken|bug/i.test(t)) return "frustrated";
  return "neutral";
}

// professional, concise style (no small talk)
function matchToneResponse(tone, answer) {
  switch (tone) {
    case "frustrated": return `Understood. ${answer}`;
    default: return answer;
  }
}

// Discord-safe sender
async function sendSmart(channel, text) {
  if (!text) return;
  const MAX = 2000;
  if (text.length <= MAX) return channel.send(text);
  let buf = "";
  for (const para of text.split("\n")) {
    if ((buf + "\n" + para).length > MAX) { await channel.send(buf); buf = para; }
    else buf = buf ? buf + "\n" + para : para;
  }
  if (buf) await channel.send(buf);
}

/* ---------------------------- RAG ANSWER ---------------------------- */
const botSelfDescription = `
FutureBot is the official assistant for Future Finance — a decentralized Web3 ecosystem building tools for transparent finance and accessible crypto opportunities.
It can explain Future Finance products, tokenomics, staking, and roadmap details, help users with onboarding or technical issues, manage private support tickets, and log support data for moderators.
`.trim();

function detectGreeting(text) {
  return /^(hi|hello|hey|gm|gmgm|good (morning|afternoon|evening))\b/i.test((text || "").trim());
}

async function getAnswerFromKnowledgeBase(question, memory, modRoleId) {
  try {
    const results = await vectorStore.similaritySearch(question, 12);
    const context = results.map(r => r.pageContent).join("\n\n");
    const history = (memory || []).map(m => `${m.role === "user" ? "User" : "FutureBot"}: ${m.content}`).join("\n");

    const policy = `
You are FutureBot, a professional community assistant.
Use ONLY the CONTEXT below and SELF DESCRIPTION. Do not invent details.
If you cannot answer from CONTEXT/SELF, reply exactly:
"I'm not sure about that — a <@&${modRoleId}> will follow up."
Keep responses concise, clear, and helpful. No small talk.
SELF DESCRIPTION: ${botSelfDescription}
    `.trim();

    const prompt = `
${policy}

--- CONTEXT START ---
${context}
--- CONTEXT END ---

--- RECENT CONVERSATION ---
${history}
--- END HISTORY ---

User: ${question}

Final answer:
    `.trim();

    let responseText = "";
    try {
      const response = await model.invoke([{ role: "user", content: prompt }]);
      responseText = (response.content || "").trim();
    } catch (err) {
      console.error("🔴 OpenAI error:", err?.message || err);
      responseText = `I'm not sure about that — a <@&${modRoleId}> will follow up.`;
    }

    if (responseText.length > 1900) responseText = responseText.slice(0, 1900) + "…";
    return responseText;
  } catch (err) {
    console.error("🔴 RAG fatal:", err?.message || err);
    return `I'm not sure about that — a <@&${modRoleId}> will follow up.`;
  }
}

/* ---------------------------- MULTI-TENANT CONFIG ---------------------------- */
const workspaces = readJSON(WORKSPACES_FILE, {});
function getConfig(guildId) {
  const ws = workspaces[guildId] || {};
  return {
    supportChannelId: ws.supportChannelId || process.env.SUPPORT_CHANNEL_ID,
    modRoleId: ws.modRoleId || process.env.MOD_ROLE_ID,
    logChannelId: ws.logChannelId || process.env.LOG_CHANNEL_ID,
    answeredSheetId: ws.answeredSheetId || process.env.ANSWERED_SHEET_ID,
    unansweredSheetId: ws.unansweredSheetId || process.env.UNANSWERED_SHEET_ID,
    monthlyLimit: ws.monthlyLimit ?? 10000,
    loggingEnabled: ws.loggingEnabled !== false,
  };
}

/* ---------------------------- RULE ENGINE ---------------------------- */
const rules = readJSON(RULES_FILE, { default: [] });
// rules.json example:
// { "default": [ { "match": "refund", "action": "tag_mod" }, { "match": "how to play|tutorial", "action": "reply", "text": "Quick start: ..." } ] }
function applyRules(content, cfg) {
  const text = (content || "").toLowerCase();
  const list = rules[cfg.supportChannelId] || rules.default || [];
  for (const r of list) {
    try { if (new RegExp(r.match, "i").test(text)) return r; } catch {}
  }
  return null;
}

/* ---------------------------- USAGE METERING ---------------------------- */
const usage = readJSON(USAGE_FILE, {}); // { guildId: { month, count } }
function currentMonth() {
  const d = new Date(); return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}`;
}
function bumpUsage(guildId) {
  const m = currentMonth();
  usage[guildId] = usage[guildId] || { month: m, count: 0 };
  if (usage[guildId].month !== m) usage[guildId] = { month: m, count: 0 };
  usage[guildId].count += 1;
  writeJSON(USAGE_FILE, usage);
}
function getUsage(guildId) {
  const u = usage[guildId]; const m = currentMonth();
  return (!u || u.month !== m) ? 0 : (u.count || 0);
}

/* ---------------------------- LOG HELPERS ---------------------------- */
async function logToModChannel(guild, cfg, embed) {
  try {
    const ch = guild.channels.cache.get(cfg.logChannelId);
    if (ch) await ch.send({ embeds: [embed] });
  } catch { console.log("ℹ️ log channel unavailable."); }
}

/* ---------------------------- SLASH COMMANDS ---------------------------- */
const commands = [
  new SlashCommandBuilder().setName("update-knowledge").setDescription("Reload the knowledge base (Admin/Mod)"),
  new SlashCommandBuilder().setName("check-usage").setDescription("Show this workspace’s usage this month"),
  new SlashCommandBuilder().setName("set-limit").setDescription("Set monthly request limit (Admin)")
    .addIntegerOption(o => o.setName("limit").setDescription("Requests per month").setRequired(true)),
  new SlashCommandBuilder().setName("toggle-logging").setDescription("Enable/disable Google Sheets logging (Admin)")
    .addBooleanOption(o => o.setName("enabled").setDescription("true/false").setRequired(true)),
  new SlashCommandBuilder().setName("report").setDescription("Send analytics digest to mod-log (Admin/Mod)"),
  new SlashCommandBuilder().setName("lock-ticket").setDescription("Lock this ticket (Mod/Admin)"),
  new SlashCommandBuilder().setName("unlock-ticket").setDescription("Unlock this ticket (Mod/Admin)")

];
const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
(async () => {
  try {
    await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
    console.log("✅ Slash commands registered globally");
  } catch (err) { console.error("❌ Failed to register commands:", err); }
})();

/* ---------------------------- ANALYTICS DIGEST ---------------------------- */
const ticketHistory = new Map();  // per-channel memory
const ticketLocked = new Map(); // { channelId: true/false }
const digest = {};                 // { guildId: {tickets, answered, escalated, users:Set, topQueries: Map} }

function touchDigest(gid) {
  if (!digest[gid]) digest[gid] = { tickets: 0, answered: 0, escalated: 0, users: new Set(), topQueries: new Map() };
}
function addDigest(gid, username, q, answered) {
  touchDigest(gid);
  const d = digest[gid];
  d.users.add(username);
  if (q) {
    const key = q.toLowerCase().slice(0, 120);
    d.topQueries.set(key, (d.topQueries.get(key) || 0) + 1);
  }
  if (answered === true) d.answered++;
  if (answered === false) d.escalated++;
}
async function sendWeeklyDigest(guild) {
  const cfg = getConfig(guild.id);
  touchDigest(guild.id);
  const d = digest[guild.id];

  const top = [...d.topQueries.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5)
    .map(([q,c],i)=>`${i+1}. ${q} (${c})`).join("\n") || "—";

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("Weekly Support Analytics")
    .addFields(
      { name: "Tickets", value: String(d.tickets), inline: true },
      { name: "Answered", value: String(d.answered), inline: true },
      { name: "Escalated", value: String(d.escalated), inline: true },
      { name: "Active Users", value: String(d.users.size), inline: true },
      { name: "Top Questions", value: top }
    )
    .setTimestamp();

  await logToModChannel(guild, cfg, embed);
  digest[guild.id] = { tickets: 0, answered: 0, escalated: 0, users: new Set(), topQueries: new Map() };
}
setInterval(async () => { for (const [id, g] of bot.guilds.cache) { try { await sendWeeklyDigest(g); } catch {} } }, 7*24*60*60*1000);

/* ---------------------------- READY ---------------------------- */
bot.once(Events.ClientReady, () => {
  console.log(`✅ Logged in as ${bot.user.tag}`);
});
bot.on("debug", info => console.log("🟡 [DEBUG]", info));
bot.on("warn", info => console.warn("⚠️ [WARN]", info));
bot.on("error", err => console.error("🔴 [DISCORD ERROR]", err));
process.on("unhandledRejection", r => console.warn("⚠️ [Unhandled Rejection]:", r));
process.on("uncaughtException", e => console.error("🔴 [Uncaught Exception]:", e));

/* ---------------------------- MESSAGE HANDLER ---------------------------- */
bot.on(Events.MessageCreate, async (msg) => {
  try {
    if (msg.author.bot) return;
    const guild = msg.guild; if (!guild) return;

    const cfg = getConfig(guild.id);
    const { supportChannelId, modRoleId, answeredSheetId, unansweredSheetId, monthlyLimit, loggingEnabled } = cfg;

    // Usage limit
    const used = getUsage(guild.id);
    if (used >= monthlyLimit) {
      if (msg.channel.id === supportChannelId) {
        await msg.channel.send("This workspace has reached its monthly request limit. A moderator has been notified.");
      }
      return;
    }

    // Support entry → ticket
    if (msg.channel.id === supportChannelId) {
      const member = await guild.members.fetch(msg.author.id);
      const base = member.user.username.toLowerCase().replace(/[^a-z0-9\-_.]/g, "");
      const suffix = member.user.id.slice(-4);
      const ticketName = `ticket-${base}-${suffix}`;
      const existing = guild.channels.cache.find(c => c.name === ticketName);

      msg.react("📨").catch(() => {});
      const creating = await msg.channel.send({ content: `Creating a private ticket for <@${msg.author.id}>...` });
      setTimeout(() => msg.delete().catch(() => {}), 4000);

      if (existing) {
        const r = await msg.channel.send({ content: `You already have an open ticket: <#${existing.id}>` });
        setTimeout(() => { creating.delete().catch(() => {}); r.delete().catch(() => {}); }, 5000);
        return;
      }

      const ticketChannel = await guild.channels.create({
        name: ticketName,
        type: 0,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
          { id: msg.author.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
          { id: modRoleId, allow: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("close_ticket_prompt").setLabel("Close Ticket").setStyle(ButtonStyle.Secondary)
      );

      await ticketChannel.send({
        content: `Hello <@${msg.author.id}>, this is your private support ticket. A moderator will join if needed.`,
        components: [closeRow],
      });

      const linked = await msg.channel.send({ content: `Your private ticket has been created: <#${ticketChannel.id}>` });
      setTimeout(() => { creating.delete().catch(() => {}); linked.delete().catch(() => {}); }, 7000);

      // digest + memory
      touchDigest(guild.id); digest[guild.id].tickets++;
      const firstText = msg.content.trim();
      ticketHistory.set(ticketChannel.id, [{ role: "user", content: firstText }]);

      // 🟢 Greet immediately (no LLM) if the first message was a greeting
      if (detectGreeting(firstText)) {
        await ticketChannel.sendTyping(); await new Promise(r => setTimeout(r, 500));
        await ticketChannel.send(`Hello <@${msg.author.id}> — how can I help you with the project today?`);
        bumpUsage(guild.id);
        return;
      }

      // rules before answering
      const rule = applyRules(firstText, cfg);
      if (rule) {
        if (rule.action === "tag_mod") await ticketChannel.send(`Flagging for review <@&${modRoleId}>.`);
        else if (rule.action === "reply" && rule.text) await ticketChannel.send(rule.text);
      }

      // acknowledge general “tell me…” / non-questions politely
      if (!likelyQuestion(firstText)) {
        await ticketChannel.sendTyping(); await new Promise(r => setTimeout(r, 700));
        await ticketChannel.send("Please share your question here and I’ll assist.");
        bumpUsage(guild.id);
        return;
      }

      await ticketChannel.sendTyping(); await new Promise(r => setTimeout(r, 1200));
      const memory = ticketHistory.get(ticketChannel.id) || [];
      const tone = detectTone(firstText);
      let answer = await getAnswerFromKnowledgeBase(firstText, memory, modRoleId);
      answer = matchToneResponse(tone, answer);
      memory.push({ role: "assistant", content: answer });

      const isUnanswered = /will follow up/i.test(answer);
      if (loggingEnabled) {
        await prependToSheet(isUnanswered ? unansweredSheetId : answeredSheetId, [
          new Date().toISOString(), msg.author.username, firstText, answer
        ]);
      }
      await sendSmart(ticketChannel, `**FutureBot:** ${answer}`);
      addDigest(guild.id, msg.author.username, firstText, !isUnanswered);
      bumpUsage(guild.id);
      return;
    }

    // Ticket conversation
    if (msg.channel.name.startsWith("ticket-")) {
      const text = msg.content.trim();
        // 🚫 Ticket lock check — prevents any replies when locked
  if (ticketLocked.get(msg.channel.id)) {
    console.log(`🚫 Locked ticket (${msg.channel.id}) — ignoring ${msg.author.tag}`);
    return; // stop right here
  }
console.log("ticketLocked map:", ticketLocked);


      // 🟢 Greeting inside ticket (no LLM)
      if (detectGreeting(text)) {
        await msg.channel.sendTyping();
        await new Promise(r => setTimeout(r, 600));
        await msg.channel.send(`Hello <@${msg.author.id}> — I’m here. How can I help you with the project?`);
        bumpUsage(guild.id);
        return;
      }

      // apply rules early (spam/scam/keywords)
      const rule = applyRules(text, cfg);
      if (rule) {
        if (rule.action === "tag_mod") await msg.channel.send(`Flagging for review <@&${cfg.modRoleId}>.`);
        else if (rule.action === "reply" && rule.text) await msg.channel.send(rule.text);
      }

      // memory
      let memory = ticketHistory.get(msg.channel.id);
      if (!memory) { memory = []; ticketHistory.set(msg.channel.id, memory); }
      memory.push({ role: "user", content: text });

      // “ok/thanks/tell me …” etc. — keep it human but avoid LLM if not needed
      if (!likelyQuestion(text)) {
        await msg.channel.sendTyping(); await new Promise(r => setTimeout(r, 500));
        await msg.channel.send("Noted. If you have a question, please share it and I’ll assist.");
        bumpUsage(guild.id);
        return;
      }

      const tone = detectTone(text);
      await msg.channel.sendTyping(); await new Promise(r => setTimeout(r, 1200));

      let answer = await getAnswerFromKnowledgeBase(text, memory, cfg.modRoleId);
      answer = matchToneResponse(tone, answer);
      memory.push({ role: "assistant", content: answer });

      const isUnanswered = /will follow up/i.test(answer);
      if (cfg.loggingEnabled) {
        await prependToSheet(
          isUnanswered ? cfg.unansweredSheetId : cfg.answeredSheetId,
          [new Date().toISOString(), msg.author.username, text, answer]
        );
      }
      await sendSmart(msg.channel, `**FutureBot:** ${answer}`);
      addDigest(guild.id, msg.author.username, text, !isUnanswered);
      bumpUsage(guild.id);
    }
      // 🛑 Check if ticket is locked
  if (ticketLocked.get(msg.channel.id)) {
    return; // Bot stays quiet while locked
  }

  } catch (err) {
    console.error("🔴 Message handler error:", err?.message || err);
    try { await msg.channel.send("An internal error occurred. A moderator has been notified."); } catch {}
  }
});

/* ---------------------------- BUTTONS: CLOSE FLOW ---------------------------- */
bot.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (!interaction.isButton()) return;
    const cfg = getConfig(interaction.guildId);

    // NEW: flags instead of ephemeral
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (interaction.customId === "close_ticket_prompt") {
      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("confirm_close_ticket").setLabel("Confirm Close").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("cancel_close_ticket").setLabel("Cancel").setStyle(ButtonStyle.Secondary)
      );
      await interaction.editReply({ content: "Are you sure you want to close this ticket?", components: [confirmRow] });
      return;
    }

    if (interaction.customId === "confirm_close_ticket") {
      await interaction.editReply({ content: "Ticket will close in 5 seconds…", components: [] });

      const closedEmbed = new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle("Ticket Closed")
        .addFields(
          { name: "Channel", value: `<#${interaction.channel.id}>`, inline: true },
          { name: "Closed by", value: `<@${interaction.user.id}>`, inline: true }
        )
        .setTimestamp();
      await logToModChannel(interaction.guild, cfg, closedEmbed);

      setTimeout(async () => {
        try {
          const channel = await interaction.guild.channels.fetch(interaction.channel.id);
          if (channel) await channel.delete("Ticket closed by user confirmation");
        } catch (err) {
          console.error("⚠️ Channel deletion failed:", err.message || err);
        }
      }, 5000);
      return;
    }

    if (interaction.customId === "cancel_close_ticket") {
      await interaction.editReply({ content: "Close cancelled.", components: [] });
      return;
    }
  } catch (err) {
    console.error("🔴 Interaction Error:", err?.message || err);
    try {
      await interaction.followUp({ content: "Button failed. Please try again.", flags: MessageFlags.Ephemeral });
    } catch {}
  }
});

/* ---------------------------- SLASH COMMANDS HANDLER ---------------------------- */
bot.on(Events.InteractionCreate, async (interaction) => {
  try {
    // Only handle slash commands here
    if (!interaction.isChatInputCommand()) return;

    const cfg = getConfig(interaction.guildId);
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const isAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
    const isMod = member.roles.cache.has(cfg.modRoleId);

    /* ---------------------------- CORE COMMANDS ---------------------------- */

    if (interaction.commandName === "update-knowledge") {
      if (!isAdmin && !isMod)
        return interaction.reply({ content: "You don’t have permission to use this.", flags: MessageFlags.Ephemeral });
      await interaction.reply({ content: "Reloading knowledge base..." });
      try {
        vectorStore = await FaissStore.load(
          "./knowledge_base",
          new OpenAIEmbeddings({ apiKey: process.env.OPENAI_API_KEY, model: "text-embedding-3-small" })
        );
        await interaction.editReply({ content: "Knowledge base reloaded." });
      } catch {
        await interaction.editReply({ content: "Reload failed. Check logs." });
      }
      return;
    }

    if (interaction.commandName === "check-usage") {
      const used = getUsage(interaction.guildId);
      await interaction.reply({
        content: `This workspace used **${used}/${cfg.monthlyLimit}** requests this month.`,
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    if (interaction.commandName === "set-limit") {
      if (!isAdmin)
        return interaction.reply({ content: "Admins only.", flags: MessageFlags.Ephemeral });
      const limit = interaction.options.getInteger("limit", true);
      const ws = workspaces[interaction.guildId] || {};
      ws.monthlyLimit = limit;
      workspaces[interaction.guildId] = ws;
      writeJSON(WORKSPACES_FILE, workspaces);
      await interaction.reply({ content: `Monthly limit set to **${limit}**.`, flags: MessageFlags.Ephemeral });
      return;
    }

    if (interaction.commandName === "toggle-logging") {
      if (!isAdmin)
        return interaction.reply({ content: "Admins only.", flags: MessageFlags.Ephemeral });
      const enabled = interaction.options.getBoolean("enabled", true);
      const ws = workspaces[interaction.guildId] || {};
      ws.loggingEnabled = enabled;
      workspaces[interaction.guildId] = ws;
      writeJSON(WORKSPACES_FILE, workspaces);
      await interaction.reply({
        content: `Logging is now **${enabled ? "enabled" : "disabled"}**.`,
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    /* ---------------------------- LOCK / UNLOCK COMMANDS ---------------------------- */

    // 🔒 Lock a ticket
if (interaction.commandName === "lock-ticket") {
  if (!isAdmin && !isMod)
    return interaction.reply({ content: "You don’t have permission to lock tickets.", flags: MessageFlags.Ephemeral });
  if (!interaction.channel || !interaction.channel.name?.startsWith("ticket-"))
    return interaction.reply({ content: "This command can only be used inside a ticket.", flags: MessageFlags.Ephemeral });

  ticketLocked.set(interaction.channel.id, true); // ✅ same variable
  console.log(`🔒 Ticket locked: ${interaction.channel.id}`);

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setDescription("🔒 Ticket locked — FutureBot will stay silent until unlocked.")
    .setTimestamp();

  await interaction.reply({ content: "Ticket locked successfully.", flags: MessageFlags.Ephemeral });
  await interaction.channel.send({ embeds: [embed] });
  return;
}

// 🔓 Unlock a ticket
if (interaction.commandName === "unlock-ticket") {
  if (!isAdmin && !isMod)
    return interaction.reply({ content: "You don’t have permission to unlock tickets.", flags: MessageFlags.Ephemeral });
  if (!interaction.channel || !interaction.channel.name?.startsWith("ticket-"))
    return interaction.reply({ content: "This command can only be used inside a ticket.", flags: MessageFlags.Ephemeral });

  ticketLocked.set(interaction.channel.id, false);
  console.log(`🔓 Ticket unlocked: ${interaction.channel.id}`);

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setDescription("🔓 Ticket unlocked — FutureBot will now resume responding.")
    .setTimestamp();

  await interaction.reply({ content: "Ticket unlocked successfully.", flags: MessageFlags.Ephemeral });
  await interaction.channel.send({ embeds: [embed] });
  return;
}


    /* ---------------------------- REPORT COMMAND ---------------------------- */
    if (interaction.commandName === "report") {
      if (!isAdmin && !isMod)
        return interaction.reply({ content: "You don’t have permission to use this.", flags: MessageFlags.Ephemeral });
      await interaction.reply({ content: "Sending weekly analytics to mod-log…", flags: MessageFlags.Ephemeral });
      await sendWeeklyDigest(interaction.guild);
      return;
    }

  } catch (err) {
    console.error("🔴 Slash command error:", err?.message || err);
    try {
      await interaction.reply({ content: "Command failed. Check logs.", flags: MessageFlags.Ephemeral });
    } catch {}
  }
});


/* ---------------------------- LOGIN ---------------------------- */
bot.login(process.env.DISCORD_TOKEN);
