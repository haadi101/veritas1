import {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { config } from "dotenv";
import fs from "fs";
import { google } from "googleapis";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import { OpenAIEmbeddings, ChatOpenAI } from "@langchain/openai";

config();

// ------------------ DISCORD CLIENT ------------------
const bot = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

// ------------------ GOOGLE SHEETS ------------------
const auth = new google.auth.GoogleAuth({
  keyFile: "credentials.json",
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

async function appendToSheet(spreadsheetId, values) {
  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: "Sheet1!A:D",
      valueInputOption: "USER_ENTERED",
      resource: { values: [values] },
    });
  } catch (err) {
    console.error("❌ Google Sheets Error:", err.message);
  }
}

// ------------------ KNOWLEDGE BASE ------------------
let vectorStore = await FaissStore.load(
  "./knowledge_base",
  new OpenAIEmbeddings({
    apiKey: process.env.OPENAI_API_KEY,
    model: "text-embedding-3-small",
  })
);

const model = new ChatOpenAI({
  modelName: "gpt-4-turbo",
  temperature: 0.2,
  apiKey: process.env.OPENAI_API_KEY,
});

async function getAnswerFromKnowledgeBase(question, memory) {
  const results = await vectorStore.similaritySearch(question, 8);
  const context = results.map((r) => r.pageContent).join("\n\n");

  const history = memory
    .map((msg) => `${msg.role === "user" ? "User" : "FutureBot"}: ${msg.content}`)
    .join("\n");

  const prompt = `
You are FutureBot, an AI assistant for the Future project.
Use both the conversation HISTORY and the provided CONTEXT to answer clearly.
If the answer isn’t in the context, reply:
"I’m not sure about that — a <@&1421453075637338123> will follow up."

--- CONTEXT START ---
${context}
--- CONTEXT END ---

--- CONVERSATION HISTORY ---
${history}
--- HISTORY END ---

User Question: ${question}

Answer (based only on the CONTEXT and HISTORY):
`;

  const response = await model.invoke([{ role: "user", content: prompt }]);
  return response.content;
}

// ------------------ VARIABLES ------------------
const answeredSpreadsheetId = process.env.ANSWERED_SHEET_ID;
const unansweredSpreadsheetId = process.env.UNANSWERED_SHEET_ID;
const MOD_ROLE_ID = "1421453075637338123";
const SUPPORT_CHANNEL_ID = "1421846347346350212";
const LOG_CHANNEL_ID = "1421912345678901234"; // 🔹 Replace with your mod-log channel ID
const ticketHistory = new Map();

// ------------------ REGISTER SLASH COMMAND ------------------
const commands = [
  new SlashCommandBuilder()
    .setName("update-knowledge")
    .setDescription("Reload the knowledge base with new data (Admin/Moderator only)"),
];

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
(async () => {
  try {
    await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
    console.log("✅ Slash command /update-knowledge registered globally");
  } catch (err) {
    console.error("❌ Failed to register commands:", err);
  }
})();

// ------------------ BOT EVENTS ------------------
bot.once(Events.ClientReady, () => {
  console.log(`✅ Logged in as ${bot.user.tag}`);
});

// 🔁 Handle Messages
bot.on(Events.MessageCreate, async (msg) => {
  if (msg.author.bot) return;
  const guild = msg.guild;
  if (!guild) return;

  // ✅ Case 1: Message sent in #support — create or reuse ticket
  if (msg.channel.id === SUPPORT_CHANNEL_ID) {
    const ticketName = `ticket-${msg.author.username.toLowerCase()}`;
    const existingTicket = guild.channels.cache.find((c) => c.name === ticketName);
    await msg.delete().catch(() => {});

    if (existingTicket) {
      const reply = await msg.channel.send({
        content: `⚠️ <@${msg.author.id}>, you already have an open ticket: <#${existingTicket.id}>`,
      });
      setTimeout(() => reply.delete().catch(() => {}), 5000);
      return;
    }

    const ticketChannel = await guild.channels.create({
      name: ticketName,
      type: 0,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionsBitField.Flags.ViewChannel],
        },
        {
          id: msg.author.id,
          allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages],
        },
        {
          id: MOD_ROLE_ID,
          allow: [PermissionsBitField.Flags.ViewChannel],
        },
      ],
    });

    const closeBtn = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("close_ticket")
        .setLabel("🔒 Close Ticket")
        .setStyle(ButtonStyle.Danger)
    );

    await ticketChannel.send({
      content: `👋 Hello <@${msg.author.id}>, this is your private support ticket. A moderator will join if needed.`,
      components: [closeBtn],
    });

    const notice = await msg.channel.send({
      content: `✅ <@${msg.author.id}>, your ticket has been created: <#${ticketChannel.id}>`,
    });
    setTimeout(() => notice.delete().catch(() => {}), 5000);

    ticketHistory.set(ticketChannel.id, [{ role: "user", content: msg.content }]);

    await ticketChannel.sendTyping();
    await new Promise((res) => setTimeout(res, 1500));

    const memory = ticketHistory.get(ticketChannel.id);
    const answer = await getAnswerFromKnowledgeBase(msg.content, memory);
    memory.push({ role: "assistant", content: answer });

    const isUnanswered = answer.includes("will follow up");
    const targetSheet = isUnanswered ? unansweredSpreadsheetId : answeredSpreadsheetId;
    await appendToSheet(targetSheet, [
      new Date().toISOString(),
      msg.author.username,
      msg.content,
      answer,
    ]);

    await ticketChannel.send(`**FutureBot:** ${answer}`);
    return;
  }

  // ✅ Case 2: Conversation in existing ticket
  if (msg.channel.name.startsWith("ticket-")) {
    const memory = ticketHistory.get(msg.channel.id);
    if (!memory) ticketHistory.set(msg.channel.id, []);
    memory.push({ role: "user", content: msg.content });

    await msg.channel.sendTyping();
    await new Promise((res) => setTimeout(res, 1500));

    const answer = await getAnswerFromKnowledgeBase(msg.content, memory);
    memory.push({ role: "assistant", content: answer });

    const isUnanswered = answer.includes("will follow up");
    const targetSheet = isUnanswered ? unansweredSpreadsheetId : answeredSpreadsheetId;
    await appendToSheet(targetSheet, [
      new Date().toISOString(),
      msg.author.username,
      msg.content,
      answer,
    ]);

    await msg.channel.send(`**FutureBot:** ${answer}`);
  }
});

// 🔒 Close Ticket Button
bot.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  if (interaction.customId === "close_ticket") {
    await interaction.reply({
      content: "🔒 Ticket closed. This channel will be deleted in 5 seconds.",
      ephemeral: true,
    });
    ticketHistory.delete(interaction.channel.id);
    setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
  }
});

// 🔄 Handle Slash Command: /update-knowledge
bot.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "update-knowledge") {
    const member = await interaction.guild.members.fetch(interaction.user.id);

    if (
      !member.permissions.has(PermissionsBitField.Flags.Administrator) &&
      !member.roles.cache.has(MOD_ROLE_ID)
    ) {
      const embed = new EmbedBuilder()
        .setColor(0xff0000)
        .setTitle("🚫 Access Denied")
        .setDescription("You don’t have permission to use this command.")
        .setTimestamp()
        .setFooter({ text: "FutureBot" });

      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    const embedLoading = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle("⏳ Updating Knowledge Base")
      .setDescription("Please wait while I reload the FAISS data...")
      .setTimestamp()
      .setFooter({ text: "FutureBot" });

    await interaction.reply({ embeds: [embedLoading] });

    try {
      vectorStore = await FaissStore.load(
        "./knowledge_base",
        new OpenAIEmbeddings({
          apiKey: process.env.OPENAI_API_KEY,
          model: "text-embedding-3-small",
        })
      );

      const embedSuccess = new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle("✅ Knowledge Base Reloaded")
        .setDescription("FutureBot is now using the latest knowledge base.")
        .setTimestamp()
        .setFooter({ text: "FutureBot" });

      await interaction.editReply({ embeds: [embedSuccess] });

      // 🔹 Log the update
      const logEmbed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle("📘 Knowledge Base Updated")
        .setDescription(`**Updated by:** <@${interaction.user.id}>`)
        .setTimestamp()
        .setFooter({ text: "FutureBot Logs" });

      const logChannel = interaction.guild.channels.cache.get(LOG_CHANNEL_ID);
      if (logChannel) await logChannel.send({ embeds: [logEmbed] });
      else console.log(`📝 Knowledge base updated by ${interaction.user.tag}`);
    } catch (err) {
      console.error("❌ Error updating knowledge base:", err);

      const embedError = new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle("❌ Update Failed")
        .setDescription("An error occurred while reloading the knowledge base.")
        .setTimestamp()
        .setFooter({ text: "FutureBot" });

      await interaction.editReply({ embeds: [embedError] });
    }
  }
});

// ------------------ LOGIN ------------------
bot.login(process.env.DISCORD_TOKEN);
