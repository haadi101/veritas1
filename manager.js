import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { readJSON } from './file.js';
import { WORKSPACES_FILE } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, 'deploy.js');

// Configuration
const CLIENTS_PER_SHARD = parseInt(process.env.CLIENTS_PER_SHARD) || 10; // Adjust based on memory constraints

function startManager() {
    console.log('🚀 Starting Bot Manager...');

    const workspaces = readJSON(WORKSPACES_FILE, {});
    const guildIds = Object.keys(workspaces);
    const totalClients = guildIds.length;

    if (totalClients === 0) {
        console.log('⚠️ No clients configured in workspaces.json');
        return;
    }

    console.log(`📦 Found ${totalClients} clients to deploy.`);

    // Split clients into chunks
    const chunks = [];
    for (let i = 0; i < totalClients; i += CLIENTS_PER_SHARD) {
        chunks.push(guildIds.slice(i, i + CLIENTS_PER_SHARD));
    }

    console.log(`🔹 Spawning ${chunks.length} worker processes (approx ${CLIENTS_PER_SHARD} bots/worker)...`);

    chunks.forEach((chunk, index) => {
        spawnWorker(index, chunk);
    });
}

function spawnWorker(shardId, guildIds) {
    const env = {
        ...process.env,
        SHARD_ID: shardId,
        SHARD_CLIENTS: JSON.stringify(guildIds),
        IS_SHARDED: 'true'
    };

    const worker = fork(WORKER_SCRIPT, [], {
        env,
        silent: true // Capture stdout/stderr
    });

    console.log(`[Manager] 🟢 Started Worker ${shardId} (PID: ${worker.pid}) with ${guildIds.length} bots.`);

    // Pipe stdout
    worker.stdout.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
            if (line.trim()) console.log(`[Worker ${shardId}] ${line}`);
        });
    });

    // Pipe stderr
    worker.stderr.on('data', (data) => {
        const lines = data.toString().split('\n');
        lines.forEach(line => {
            if (line.trim()) console.error(`[Worker ${shardId}] 🔴 ${line}`);
        });
    });

    worker.on('exit', (code) => {
        if (code !== 0) {
            console.error(`[Manager] 🔴 Worker ${shardId} crashed (Code: ${code}). Restarting in 5s...`);
            setTimeout(() => spawnWorker(shardId, guildIds), 5000);
        } else {
            console.log(`[Manager] ⚪ Worker ${shardId} stopped gracefully.`);
        }
    });
}

startManager();
