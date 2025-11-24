import "dotenv/config";
import {
    Client, GatewayIntentBits, PermissionsBitField,
    ActionRowBuilder, ButtonBuilder, ButtonStyle,
    Events, REST, Routes, SlashCommandBuilder, EmbedBuilder, MessageFlags, AttachmentBuilder,
    ModalBuilder, TextInputBuilder, TextInputStyle
} from "discord.js";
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
import { initKnowledgeBase, getAnswerFromKnowledgeBase } from "./knowledge.js";

console.log("✅ All imports successful.");
