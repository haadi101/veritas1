import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DB_DIR = './data';
const DB_FILE = path.join(DB_DIR, 'bot_db.sqlite');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
}

// Initialize Database
const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL'); // Better performance

// Initialize Tables
db.exec(`
    CREATE TABLE IF NOT EXISTS tickets (
        channel_id TEXT PRIMARY KEY,
        guild_id TEXT,
        user_id TEXT,
        locked INTEGER DEFAULT 0,
        created_at TEXT,
        closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id TEXT,
        role TEXT,
        content TEXT,
        user_id TEXT,
        username TEXT,
        timestamp TEXT
    );

    CREATE TABLE IF NOT EXISTS analytics (
        guild_id TEXT,
        metric TEXT,
        period TEXT,
        count INTEGER DEFAULT 0,
        users TEXT, -- JSON array of user IDs
        PRIMARY KEY (guild_id, metric, period)
    );

    CREATE TABLE IF NOT EXISTS queries (
        guild_id TEXT,
        query TEXT,
        period TEXT,
        count INTEGER DEFAULT 0,
        PRIMARY KEY (guild_id, query, period)
    );

    CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT
    );
`);

// Migration: Add user_id and username columns if they don't exist
try {
    db.exec(`ALTER TABLE messages ADD COLUMN user_id TEXT`);
    db.exec(`ALTER TABLE messages ADD COLUMN username TEXT`);
    console.log("✅ Database migrated: Added user_id and username columns.");
} catch (err) {
    // Columns already exist, ignore error
    if (!err.message.includes('duplicate column name')) {
        console.error("⚠️ Migration warning:", err.message);
    }
}

console.log("✅ SQLite Database initialized.");

// Migration: Add topic_summary and sentiment columns for ticket registry
try {
    db.exec(`ALTER TABLE tickets ADD COLUMN topic_summary TEXT`);
    db.exec(`ALTER TABLE tickets ADD COLUMN sentiment TEXT DEFAULT 'neutral'`);
    console.log("✅ Database migrated: Added topic_summary and sentiment columns.");
} catch (err) {
    if (!err.message.includes('duplicate column name')) {
        console.error("⚠️ Migration warning:", err.message);
    }
}

// Migration: Add alerted_at column for escalation alerts
try {
    db.exec(`ALTER TABLE tickets ADD COLUMN alerted_at TEXT`);
    console.log("✅ Database migrated: Added alerted_at column for escalation alerts.");
} catch (err) {
    if (!err.message.includes('duplicate column name')) {
        console.error("⚠️ Migration warning:", err.message);
    }
}

// --- Prepared Statements (Optimization) ---
const insertTicket = db.prepare('INSERT OR IGNORE INTO tickets (channel_id, guild_id, user_id, locked, created_at, topic_summary, sentiment) VALUES (?, ?, ?, ?, ?, ?, ?)');
const updateTicketLock = db.prepare('UPDATE tickets SET locked = ? WHERE channel_id = ?');
const getTicketStmt = db.prepare('SELECT * FROM tickets WHERE channel_id = ?');
const softDeleteStmt = db.prepare('UPDATE tickets SET closed_at = ? WHERE channel_id = ?');
const hardDeleteTicketStmt = db.prepare('DELETE FROM tickets WHERE channel_id = ?');
const hardDeleteMessagesStmt = db.prepare('DELETE FROM messages WHERE channel_id = ?');

const insertMessage = db.prepare('INSERT INTO messages (channel_id, role, content, user_id, username, timestamp) VALUES (?, ?, ?, ?, ?, ?)');
const getHistoryStmt = db.prepare('SELECT role, content, user_id, username, timestamp FROM messages WHERE channel_id = ? ORDER BY timestamp ASC');
const clearHistoryStmt = db.prepare('DELETE FROM messages WHERE channel_id = ?');

const getAnalyticsStmt = db.prepare('SELECT * FROM analytics WHERE guild_id = ? AND metric = ? AND period = ?');
const upsertAnalytics = db.prepare(`
    INSERT INTO analytics (guild_id, metric, period, count, users)
    VALUES (@guild_id, @metric, @period, @count, @users)
    ON CONFLICT(guild_id, metric, period) DO UPDATE SET
    count = count + 1,
    users = @users
`);

const getQueryStmt = db.prepare('SELECT * FROM queries WHERE guild_id = ? AND query = ? AND period = ?');
const upsertQuery = db.prepare(`
    INSERT INTO queries (guild_id, query, period, count)
    VALUES (@guild_id, @query, @period, 1)
    ON CONFLICT(guild_id, query, period) DO UPDATE SET
    count = count + 1
`);

const getMetaStmt = db.prepare('SELECT value FROM meta WHERE key = ?');
const setMetaStmt = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');

// --- API ---

export async function createTicket(channelId, guildId, userId, topicSummary = null, sentiment = 'neutral') {
    insertTicket.run(channelId, guildId, userId, 0, new Date().toISOString(), topicSummary, sentiment);
    await incrementMetric(guildId, 'tickets', userId);
}

export async function updateTicketSummary(channelId, topicSummary, sentiment = 'neutral') {
    db.prepare('UPDATE tickets SET topic_summary = ?, sentiment = ? WHERE channel_id = ?')
        .run(topicSummary, sentiment, channelId);
}

export async function setTicketLock(channelId, isLocked) {
    const info = updateTicketLock.run(isLocked ? 1 : 0, channelId);
    if (info.changes === 0) {
        // Create if missing (fallback)
        insertTicket.run(channelId, 'unknown', 'unknown', isLocked ? 1 : 0, new Date().toISOString(), null, 'neutral');
    }
}

export async function lockTicket(channelId) {
    return setTicketLock(channelId, true);
}

export async function unlockTicket(channelId) {
    return setTicketLock(channelId, false);
}

export async function isTicketLocked(channelId) {
    const ticket = getTicketStmt.get(channelId);
    return ticket ? !!ticket.locked : false;
}

export async function softDeleteTicket(channelId) {
    softDeleteStmt.run(new Date().toISOString(), channelId);
}

export async function hardDeleteTicket(channelId) {
    const deleteTicket = db.transaction(() => {
        hardDeleteTicketStmt.run(channelId);
        hardDeleteMessagesStmt.run(channelId);
    });
    deleteTicket();
}

// --- Messages ---

export async function addMessage(channelId, role, content, userId = null, username = null) {
    insertMessage.run(channelId, role, content, userId, username, new Date().toISOString());
}

export async function getTicketHistory(channelId) {
    return getHistoryStmt.all(channelId);
}

export async function clearHistory(channelId) {
    clearHistoryStmt.run(channelId);
}

// --- Analytics ---

export async function incrementMetric(guildId, metric, userId = null) {
    const period = "current";
    const current = getAnalyticsStmt.get(guildId, metric, period);

    let users = [];
    let count = 1;

    if (current) {
        users = JSON.parse(current.users || '[]');
        count = current.count; // Will be incremented by SQL
    }

    if (userId && !users.includes(userId)) {
        users.push(userId);
    }

    upsertAnalytics.run({
        guild_id: guildId,
        metric,
        period,
        count: 1, // SQL handles increment
        users: JSON.stringify(users)
    });
}

export async function trackQuery(guildId, query) {
    const period = "current";
    const key = query.toLowerCase().replace(/[?.!,]/g, "").trim().slice(0, 100);
    if (!key) return;

    upsertQuery.run({
        guild_id: guildId,
        query: key,
        period
    });
}

export async function getDigest(guildId) {
    const period = "current";
    const metrics = db.prepare('SELECT * FROM analytics WHERE guild_id = ? AND period = ?').all(guildId, period);
    const topQueries = db.prepare('SELECT * FROM queries WHERE guild_id = ? AND period = ? ORDER BY count DESC LIMIT 5').all(guildId, period);

    const result = {
        tickets: 0,
        answered: 0,
        escalated: 0,
        users: 0,
        topQueries: topQueries.map(q => `${q.query} (${q.count})`)
    };

    const uniqueUsers = new Set();

    for (const m of metrics) {
        if (m.metric === 'tickets') result.tickets = m.count;
        if (m.metric === 'answered') result.answered = m.count;
        if (m.metric === 'escalated') result.escalated = m.count;
        if (m.users) {
            JSON.parse(m.users).forEach(u => uniqueUsers.add(u));
        }
    }
    result.users = uniqueUsers.size;

    return result;
}

export async function getLastDigestDate(guildId) {
    const row = getMetaStmt.get(`digest_${guildId}`);
    return row ? parseInt(row.value) : 0;
}

export async function setLastDigestDate(guildId, timestamp) {
    setMetaStmt.run(`digest_${guildId}`, timestamp.toString());
}

export async function resetDigest(guildId) {
    const period = "current";
    db.prepare('DELETE FROM analytics WHERE guild_id = ? AND period = ?').run(guildId, period);
    db.prepare('DELETE FROM queries WHERE guild_id = ? AND period = ?').run(guildId, period);
}

// --- Dashboard Queries ---

export async function getOpenTickets(guildId) {
    // Get all open tickets (not closed) for a guild
    const tickets = db.prepare(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message,
               (SELECT username FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_user,
               (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = ? AND t.closed_at IS NULL
        ORDER BY t.created_at DESC
    `).all(guildId);

    return tickets.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        isLocked: !!t.locked,
        lastMessage: t.last_message ? t.last_message.slice(0, 100) : null,
        lastUser: t.last_user,
        messageCount: t.message_count,
        // Calculate age
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

export async function getEscalatedTickets(guildId) {
    // Get all open tickets that are LOCKED (human requested = locked state)
    const tickets = db.prepare(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message,
               (SELECT username FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_user,
               (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = ? AND t.closed_at IS NULL AND t.locked = 1
        ORDER BY t.created_at ASC
    `).all(guildId);

    return tickets.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        isLocked: true,
        lastMessage: t.last_message ? t.last_message.slice(0, 100) : null,
        lastUser: t.last_user,
        messageCount: t.message_count,
        topicSummary: t.topic_summary,
        // Calculate age (oldest first for escalated)
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

// --- Escalation Alerts ---

/**
 * Get escalated tickets that have been waiting longer than the threshold
 * and haven't been alerted yet (or were alerted more than 4 hours ago)
 * @param {string} guildId - The guild to check
 * @param {number} thresholdMinutes - Minutes before alerting (default 30)
 */
export async function getStaleEscalatedTickets(guildId, thresholdMinutes = 30) {
    const thresholdTime = new Date(Date.now() - thresholdMinutes * 60 * 1000).toISOString();
    const realertTime = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(); // 4 hours

    const tickets = db.prepare(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message
        FROM tickets t
        WHERE t.guild_id = ?
          AND t.closed_at IS NULL
          AND t.locked = 1
          AND t.created_at < ?
          AND (t.alerted_at IS NULL OR t.alerted_at < ?)
        ORDER BY t.created_at ASC
    `).all(guildId, thresholdTime, realertTime);

    return tickets.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        topicSummary: t.topic_summary,
        lastMessage: t.last_message ? t.last_message.slice(0, 80) : null,
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

/**
 * Mark tickets as alerted so we don't spam
 */
export async function markTicketsAlerted(channelIds) {
    const now = new Date().toISOString();
    const stmt = db.prepare('UPDATE tickets SET alerted_at = ? WHERE channel_id = ?');
    for (const id of channelIds) {
        stmt.run(now, id);
    }
}

/**
 * Get all guilds that have escalated tickets (for background job)
 */
export async function getGuildsWithEscalatedTickets() {
    return db.prepare(`
        SELECT DISTINCT guild_id 
        FROM tickets 
        WHERE closed_at IS NULL AND locked = 1
    `).all().map(r => r.guild_id);
}


export async function getUserStats(guildId, userId) {
    const userTickets = db.prepare('SELECT * FROM tickets WHERE guild_id = ? AND user_id = ?').all(guildId, userId);
    const openTickets = userTickets.filter(t => !t.closed_at).length;
    const closedTickets = userTickets.filter(t => t.closed_at).length;

    return {
        totalTickets: userTickets.length,
        openTickets,
        closedTickets
    };
}

// --- Transcript Search ---

export async function searchTranscripts(guildId, query, options = {}) {
    const { limit = 10, userId = null, dateFrom = null, dateTo = null } = options;

    // Build the search query with optional filters
    let sql = `
        SELECT 
            m.channel_id,
            m.content,
            m.role,
            m.username,
            m.user_id,
            m.timestamp,
            t.created_at as ticket_created,
            t.closed_at as ticket_closed,
            t.user_id as ticket_owner
        FROM messages m
        LEFT JOIN tickets t ON m.channel_id = t.channel_id
        WHERE t.guild_id = ?
        AND m.content LIKE ?
    `;

    const params = [guildId, `%${query}%`];

    if (userId) {
        sql += ` AND (m.user_id = ? OR t.user_id = ?)`;
        params.push(userId, userId);
    }

    if (dateFrom) {
        sql += ` AND m.timestamp >= ?`;
        params.push(dateFrom);
    }

    if (dateTo) {
        sql += ` AND m.timestamp <= ?`;
        params.push(dateTo);
    }

    sql += ` ORDER BY m.timestamp DESC LIMIT ?`;
    params.push(limit * 3); // Get more results to group by ticket

    const results = db.prepare(sql).all(...params);

    // Group results by channel (ticket)
    const grouped = {};
    for (const row of results) {
        if (!grouped[row.channel_id]) {
            grouped[row.channel_id] = {
                channelId: row.channel_id,
                ticketOwner: row.ticket_owner,
                createdAt: row.ticket_created,
                closedAt: row.ticket_closed,
                matches: []
            };
        }
        grouped[row.channel_id].matches.push({
            content: row.content,
            role: row.role,
            username: row.username,
            userId: row.user_id,
            timestamp: row.timestamp
        });
    }

    // Return top N tickets with their matches
    return Object.values(grouped).slice(0, limit);
}

// Search by user - find all tickets and messages from a specific user
export async function searchByUser(guildId, userId, limit = 10) {
    const sql = `
        SELECT 
            t.channel_id,
            t.created_at,
            t.closed_at,
            (SELECT content FROM messages WHERE channel_id = t.channel_id AND role = 'user' ORDER BY timestamp ASC LIMIT 1) as first_message,
            (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = ? AND t.user_id = ?
        ORDER BY t.created_at DESC
        LIMIT ?
    `;

    return db.prepare(sql).all(guildId, userId, limit);
}

// --- Ticket Registry (for /tickets list) ---

const REGISTRY_PAGE_SIZE = 10;

export async function getAllTicketsForRegistry(guildId, filter = 'all', page = 0) {
    let whereClause = 'WHERE t.guild_id = ?';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    // Get total count
    const countSql = `SELECT COUNT(*) as total FROM tickets t ${whereClause}`;
    const { total } = db.prepare(countSql).get(...params);

    // Get page of tickets
    const offset = page * REGISTRY_PAGE_SIZE;
    const sql = `
        SELECT 
            t.channel_id,
            t.user_id,
            t.created_at,
            t.closed_at,
            t.locked,
            t.topic_summary,
            t.sentiment,
            (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        ${whereClause}
        ORDER BY t.created_at DESC
        LIMIT ? OFFSET ?
    `;

    const tickets = db.prepare(sql).all(...params, REGISTRY_PAGE_SIZE, offset);

    return {
        tickets,
        total,
        page,
        totalPages: Math.ceil(total / REGISTRY_PAGE_SIZE),
        pageSize: REGISTRY_PAGE_SIZE
    };
}

export async function exportTicketsCSV(guildId, filter = 'all') {
    let whereClause = 'WHERE t.guild_id = ?';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    // Get all tickets with their messages (one row per message)
    const sql = `
        SELECT 
            t.channel_id,
            t.user_id as ticket_owner,
            t.created_at as ticket_created,
            t.closed_at as ticket_closed,
            t.locked,
            t.topic_summary,
            t.sentiment,
            m.role as message_role,
            m.username as message_author,
            m.content as message_content,
            m.timestamp as message_time
        FROM tickets t
        LEFT JOIN messages m ON t.channel_id = m.channel_id
        ${whereClause}
        ORDER BY t.created_at DESC, m.timestamp ASC
    `;

    const rows = db.prepare(sql).all(...params);

    // Generate CSV with all messages
    const header = 'Ticket ID,Ticket Owner,Ticket Created,Ticket Closed,Status,Topic,Sentiment,Message Role,Message Author,Message Time,Message Content\n';

    const csvRows = rows.map(r => {
        const status = r.ticket_closed ? 'Closed' : (r.locked ? 'Escalated' : 'Open');
        const topic = (r.topic_summary || 'No summary').replace(/"/g, '""');
        const content = (r.message_content || '').replace(/"/g, '""').replace(/\n/g, ' ');
        const author = (r.message_author || 'Unknown').replace(/"/g, '""');

        return `"${r.channel_id}","${r.ticket_owner}","${r.ticket_created}","${r.ticket_closed || ''}","${status}","${topic}","${r.sentiment || 'neutral'}","${r.message_role || ''}","${author}","${r.message_time || ''}","${content}"`;
    }).join('\n');

    return header + csvRows;
}

// Export summary-only version (one row per ticket)
export async function exportTicketsSummaryCSV(guildId, filter = 'all') {
    let whereClause = 'WHERE t.guild_id = ?';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    const sql = `
        SELECT 
            t.channel_id,
            t.user_id,
            t.created_at,
            t.closed_at,
            t.locked,
            t.topic_summary,
            t.sentiment,
            (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count,
            (SELECT GROUP_CONCAT(role || ': ' || SUBSTR(content, 1, 100), ' | ') FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp LIMIT 5) as conversation_preview
        FROM tickets t
        ${whereClause}
        ORDER BY t.created_at DESC
    `;

    const tickets = db.prepare(sql).all(...params);

    const header = 'Channel ID,User ID,Created,Closed,Status,Topic,Sentiment,Messages,Conversation Preview\n';
    const rows = tickets.map(t => {
        const status = t.closed_at ? 'Closed' : (t.locked ? 'Escalated' : 'Open');
        const preview = (t.conversation_preview || '').replace(/"/g, '""').replace(/\n/g, ' ').slice(0, 500);
        const topic = (t.topic_summary || 'No summary').replace(/"/g, '""');
        return `"${t.channel_id}","${t.user_id}","${t.created_at}","${t.closed_at || ''}","${status}","${topic}","${t.sentiment || 'neutral'}","${t.message_count}","${preview}"`;
    }).join('\n');

    return header + rows;
}

// --- Auto-Archiver (Optional for SQLite, but good for hygiene) ---
// Runs every hour instead of 5 seconds
setInterval(() => {
    const THIRTY_DAYS_AGO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const result = db.prepare('DELETE FROM tickets WHERE closed_at IS NOT NULL AND closed_at < ?').run(THIRTY_DAYS_AGO);
    if (result.changes > 0) {
        console.log(`[CLEAN] Auto-Archiver: Deleted ${result.changes} old tickets.`);
    }
}, 60 * 60 * 1000);
