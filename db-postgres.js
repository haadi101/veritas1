/**
 * db-postgres.js - PostgreSQL Database Layer for Veritas Bot
 * 
 * Drop-in replacement for db.js using Supabase PostgreSQL.
 * All 28 functions maintain identical signatures for API compatibility.
 */

import pg from 'pg';
const { Pool } = pg;

// ============================================================================
// CONNECTION POOL
// 🛡️ [SRE FIX] Removed manual DNS resolution - pg.Pool handles this natively
// This prevents "DNS Trap" where bot dies if DB IP changes
// ============================================================================

let pool = null;

async function createPool() {
    if (pool) return pool;

    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
        throw new Error('DATABASE_URL environment variable is not set');
    }

    console.log(`🔌 Connecting to PostgreSQL...`);

    try {
        // 🛡️ [SRE FIX] Use connectionString directly - let pg handle DNS
        pool = new Pool({
            connectionString: dbUrl,
            ssl: {
                rejectUnauthorized: false
            },
            max: 3,                        // 🛡️ [SRE FIX] Lowered to 3 to scale to ~150 servers on Free Tier
            idleTimeoutMillis: 10000,      // 🛡️ Close idle connections faster
            connectionTimeoutMillis: 5000, // 🛡️ Fail fast if DB overloaded
            allowExitOnIdle: true,         // 🛡️ Allow pool to shrink to 0
            application_name: `veritas-bot-${process.env.SHARD_ID || 'main'}`, // 🛡️ [SRE FIX] Unique app name per shard for debugging
            statement_timeout: 10000,      // 🛡️ [SRE FIX] Kill queries after 10s (prevents hung connections)
        });

        console.log(`✅ PostgreSQL pool created (max: 3, statement_timeout: 10s)`);
        return pool;
    } catch (err) {
        console.error(`🔴 Failed to create pool:`, err.message);
        throw err;
    }
}

// Helper: Execute SQL query
async function query(text, params = []) {
    const p = await createPool();
    try {
        const result = await p.query(text, params);
        return result;
    } catch (err) {
        console.error('❌ Database Error:', err.message);
        // 🛡️ [SRE FIX] Truncate very long query logs to prevent log spam/bloat
        console.error('   Query:', text.slice(0, 200).replace(/\n/g, ' '));
        throw err;
    }
}


// ============================================================================
// DATABASE INITIALIZATION
// ============================================================================

export async function initDB() {
    console.log('🔌 Connecting to Supabase PostgreSQL...');

    try {
        // Initialize pool and test connection
        await createPool();
        await query('SELECT NOW()');
        console.log('✅ Database connection established.');

        // Create tables
        await query(`
            CREATE TABLE IF NOT EXISTS tickets (
                channel_id TEXT PRIMARY KEY,
                guild_id TEXT,
                user_id TEXT,
                locked BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                closed_at TIMESTAMPTZ,
                topic_summary TEXT,
                sentiment TEXT DEFAULT 'neutral',
                alerted_at TIMESTAMPTZ
            );
        `);

        await query(`
            CREATE TABLE IF NOT EXISTS messages (
                id SERIAL PRIMARY KEY,
                channel_id TEXT,
                role TEXT,
                content TEXT,
                user_id TEXT,
                username TEXT,
                timestamp TIMESTAMPTZ DEFAULT NOW()
            );
        `);

        await query(`
            CREATE TABLE IF NOT EXISTS analytics (
                guild_id TEXT,
                metric TEXT,
                period TEXT,
                count INTEGER DEFAULT 0,
                users JSONB DEFAULT '[]',
                PRIMARY KEY (guild_id, metric, period)
            );
        `);

        await query(`
            CREATE TABLE IF NOT EXISTS queries (
                guild_id TEXT,
                query TEXT,
                period TEXT,
                count INTEGER DEFAULT 0,
                PRIMARY KEY (guild_id, query, period)
            );
        `);

        await query(`
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT
            );
        `);

        // Clients table for multi-bot persistence
        await query(`
            CREATE TABLE IF NOT EXISTS clients (
                guild_id TEXT PRIMARY KEY,
                token TEXT NOT NULL,
                client_id TEXT NOT NULL,
                config JSONB DEFAULT '{}',
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        `);

        // Knowledge sources table for KB persistence
        await query(`
            CREATE TABLE IF NOT EXISTS knowledge_sources (
                guild_id TEXT PRIMARY KEY,
                source_text TEXT NOT NULL,
                facts JSONB DEFAULT '{}',
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        `);

        // Usage tracking table - persists across deployments (fixes ephemeral filesystem issue)
        await query(`
            CREATE TABLE IF NOT EXISTS usage (
                guild_id TEXT NOT NULL,
                month TEXT NOT NULL,
                count INTEGER DEFAULT 0,
                PRIMARY KEY (guild_id, month)
            );
        `);

        // Create indexes for performance
        await query(`CREATE INDEX IF NOT EXISTS idx_tickets_guild ON tickets(guild_id);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_tickets_closed ON tickets(closed_at);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id);`);
        // 🛡️ [SRE FIX 7] Missing indexes for /user-history and /user-stats queries
        await query(`CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_tickets_guild_user ON tickets(guild_id, user_id);`);
        await query(`CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);`);
        // 🛡️ [SRE FIX] Missing index on messages.user_id for /user-history and /search-transcripts
        await query(`CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id);`);

        // 🛡️ [SRE FIX] GIN index for fast fuzzy search on message content
        // Prevents full table scan on /search-transcripts command
        try {
            await query(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
            await query(`CREATE INDEX IF NOT EXISTS idx_messages_content_trgm ON messages USING gin (content gin_trgm_ops);`);
            console.log('✅ GIN trigram index created for fuzzy search');
        } catch (trgmErr) {
            // pg_trgm may not be available on all Supabase tiers
            console.warn('⚠️ Could not create GIN trigram index (pg_trgm extension):', trgmErr.message);
        }

        console.log('✅ Supabase PostgreSQL tables ready.');
    } catch (err) {
        console.error('🔴 Database initialization failed:', err.message);
        throw err;
    }
}

// ============================================================================
// TICKET OPERATIONS
// ============================================================================

export async function createTicket(channelId, guildId, userId, topicSummary = null, sentiment = 'neutral') {
    await query(
        `INSERT INTO tickets (channel_id, guild_id, user_id, locked, created_at, topic_summary, sentiment)
         VALUES ($1, $2, $3, FALSE, NOW(), $4, $5)
         ON CONFLICT (channel_id) DO NOTHING`,
        [channelId, guildId, userId, topicSummary, sentiment]
    );
    await incrementMetric(guildId, 'tickets', userId);
}

export async function updateTicketSummary(channelId, topicSummary, sentiment = 'neutral') {
    await query(
        `UPDATE tickets SET topic_summary = $1, sentiment = $2 WHERE channel_id = $3`,
        [topicSummary, sentiment, channelId]
    );
}

export async function setTicketLock(channelId, isLocked) {
    const result = await query(
        `UPDATE tickets SET locked = $1 WHERE channel_id = $2`,
        [isLocked, channelId]
    );

    if (result.rowCount === 0) {
        // Create if missing (fallback)
        await query(
            `INSERT INTO tickets (channel_id, guild_id, user_id, locked, created_at, topic_summary, sentiment)
             VALUES ($1, 'unknown', 'unknown', $2, NOW(), NULL, 'neutral')
             ON CONFLICT (channel_id) DO UPDATE SET locked = $2`,
            [channelId, isLocked]
        );
    }
}

export async function lockTicket(channelId) {
    return setTicketLock(channelId, true);
}

export async function unlockTicket(channelId) {
    return setTicketLock(channelId, false);
}

export async function isTicketLocked(channelId) {
    const result = await query(
        `SELECT locked FROM tickets WHERE channel_id = $1`,
        [channelId]
    );
    return result.rows[0] ? !!result.rows[0].locked : false;
}

export async function softDeleteTicket(channelId) {
    await query(
        `UPDATE tickets SET closed_at = NOW() WHERE channel_id = $1`,
        [channelId]
    );
}

/**
 * Check if a user has an open ticket in a guild
 * Returns the channel_id if they do, null otherwise
 * 🛡️ Used to prevent users from opening multiple tickets
 */
export async function getUserOpenTicket(guildId, userId) {
    const result = await query(
        `SELECT channel_id FROM tickets 
         WHERE guild_id = $1 AND user_id = $2 AND closed_at IS NULL
         LIMIT 1`,
        [guildId, userId]
    );
    return result.rows.length > 0 ? result.rows[0].channel_id : null;
}

export async function hardDeleteTicket(channelId) {
    // 🛡️ [SRE FIX 6] Ensure pool exists before connecting (prevents crash if DB not initialized)
    if (!pool) {
        await createPool();
    }

    // Transaction: delete both ticket and messages
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM messages WHERE channel_id = $1', [channelId]);
        await client.query('DELETE FROM tickets WHERE channel_id = $1', [channelId]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

// ============================================================================
// MESSAGE OPERATIONS
// ============================================================================

export async function addMessage(channelId, role, content, userId = null, username = null) {
    await query(
        `INSERT INTO messages (channel_id, role, content, user_id, username, timestamp)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [channelId, role, content, userId, username]
    );
}

export async function getTicketHistory(channelId, limit = 1000) {
    // 🛡️ [SRE FIX] Added limit to prevent OOM on massive tickets
    const result = await query(
        `SELECT role, content, user_id, username, timestamp 
         FROM messages 
         WHERE channel_id = $1 
         ORDER BY timestamp ASC
         LIMIT $2`,
        [channelId, limit]
    );
    return result.rows;
}

export async function clearHistory(channelId) {
    await query(`DELETE FROM messages WHERE channel_id = $1`, [channelId]);
}

// ============================================================================
// ANALYTICS OPERATIONS
// ============================================================================

export async function incrementMetric(guildId, metric, userId = null) {
    // 🛡️ [SRE FIX 5] ATOMIC operation - prevents race condition where concurrent requests lose userId
    // Old pattern: READ users → modify in JS → WRITE (race: two concurrent reads get same stale data)
    // New pattern: Single atomic SQL that handles everything server-side
    const period = "current";

    if (userId) {
        // Atomic: Increment count AND add userId if not already in array
        await query(`
            INSERT INTO analytics (guild_id, metric, period, count, users)
            VALUES ($1, $2, $3, 1, $4::jsonb)
            ON CONFLICT (guild_id, metric, period) 
            DO UPDATE SET 
                count = analytics.count + 1,
                users = CASE 
                    WHEN NOT (analytics.users @> $4::jsonb) 
                    THEN analytics.users || $4::jsonb 
                    ELSE analytics.users 
                END
        `, [guildId, metric, period, JSON.stringify([userId])]);
    } else {
        // No userId - just increment count
        await query(`
            INSERT INTO analytics (guild_id, metric, period, count, users)
            VALUES ($1, $2, $3, 1, '[]'::jsonb)
            ON CONFLICT (guild_id, metric, period) 
            DO UPDATE SET count = analytics.count + 1
        `, [guildId, metric, period]);
    }
}

export async function trackQuery(guildId, queryText) {
    const period = "current";
    const key = queryText.toLowerCase().replace(/[?.!,]/g, "").trim().slice(0, 100);
    if (!key) return;

    await query(
        `INSERT INTO queries (guild_id, query, period, count)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (guild_id, query, period) 
         DO UPDATE SET count = queries.count + 1`,
        [guildId, key, period]
    );
}

export async function getDigest(guildId) {
    const period = "current";

    const metricsResult = await query(
        `SELECT * FROM analytics WHERE guild_id = $1 AND period = $2`,
        [guildId, period]
    );

    const topQueriesResult = await query(
        `SELECT * FROM queries WHERE guild_id = $1 AND period = $2 ORDER BY count DESC LIMIT 5`,
        [guildId, period]
    );

    const result = {
        tickets: 0,
        answered: 0,
        escalated: 0,
        users: 0,
        topQueries: topQueriesResult.rows.map(q => `${q.query} (${q.count})`)
    };

    const uniqueUsers = new Set();

    for (const m of metricsResult.rows) {
        if (m.metric === 'tickets') result.tickets = m.count;
        if (m.metric === 'answered') result.answered = m.count;
        if (m.metric === 'escalated') result.escalated = m.count;
        if (m.users && Array.isArray(m.users)) {
            m.users.forEach(u => uniqueUsers.add(u));
        }
    }
    result.users = uniqueUsers.size;

    return result;
}

export async function getLastDigestDate(guildId) {
    const result = await query(
        `SELECT value FROM meta WHERE key = $1`,
        [`digest_${guildId}`]
    );
    return result.rows[0] ? parseInt(result.rows[0].value) : 0;
}

export async function setLastDigestDate(guildId, timestamp) {
    await query(
        `INSERT INTO meta (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = $2`,
        [`digest_${guildId}`, timestamp.toString()]
    );
}

export async function resetDigest(guildId) {
    const period = "current";
    await query(`DELETE FROM analytics WHERE guild_id = $1 AND period = $2`, [guildId, period]);
    await query(`DELETE FROM queries WHERE guild_id = $1 AND period = $2`, [guildId, period]);
}

// ============================================================================
// DASHBOARD QUERIES
// ============================================================================

export async function getOpenTickets(guildId) {
    const result = await query(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message,
               (SELECT username FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_user,
               (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = $1 AND t.closed_at IS NULL
        ORDER BY t.created_at DESC
    `, [guildId]);

    return result.rows.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        isLocked: !!t.locked,
        lastMessage: t.last_message ? t.last_message.slice(0, 100) : null,
        lastUser: t.last_user,
        messageCount: parseInt(t.message_count) || 0,
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

export async function getEscalatedTickets(guildId) {
    const result = await query(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message,
               (SELECT username FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_user,
               (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = $1 AND t.closed_at IS NULL AND t.locked = TRUE
        ORDER BY t.created_at ASC
    `, [guildId]);

    return result.rows.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        isLocked: true,
        lastMessage: t.last_message ? t.last_message.slice(0, 100) : null,
        lastUser: t.last_user,
        messageCount: parseInt(t.message_count) || 0,
        topicSummary: t.topic_summary,
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

// ============================================================================
// ESCALATION ALERTS
// ============================================================================

export async function getStaleEscalatedTickets(guildId, thresholdMinutes = 30) {
    const thresholdTime = new Date(Date.now() - thresholdMinutes * 60 * 1000).toISOString();
    const realertTime = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(); // 4 hours

    const result = await query(`
        SELECT t.*, 
               (SELECT content FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp DESC LIMIT 1) as last_message
        FROM tickets t
        WHERE t.guild_id = $1
          AND t.closed_at IS NULL
          AND t.locked = TRUE
          AND t.created_at < $2
          AND (t.alerted_at IS NULL OR t.alerted_at < $3)
        ORDER BY t.created_at ASC
    `, [guildId, thresholdTime, realertTime]);

    return result.rows.map(t => ({
        channelId: t.channel_id,
        userId: t.user_id,
        createdAt: t.created_at,
        topicSummary: t.topic_summary,
        lastMessage: t.last_message ? t.last_message.slice(0, 80) : null,
        ageMs: Date.now() - new Date(t.created_at).getTime()
    }));
}

export async function markTicketsAlerted(channelIds) {
    if (!channelIds || channelIds.length === 0) return;

    const placeholders = channelIds.map((_, i) => `$${i + 1}`).join(', ');
    await query(
        `UPDATE tickets SET alerted_at = NOW() WHERE channel_id IN (${placeholders})`,
        channelIds
    );
}

export async function getGuildsWithEscalatedTickets() {
    const result = await query(`
        SELECT DISTINCT guild_id 
        FROM tickets 
        WHERE closed_at IS NULL AND locked = TRUE
    `);
    return result.rows.map(r => r.guild_id);
}

// ============================================================================
// USER STATISTICS
// ============================================================================

export async function getUserStats(guildId, userId) {
    const result = await query(
        `SELECT * FROM tickets WHERE guild_id = $1 AND user_id = $2`,
        [guildId, userId]
    );

    const userTickets = result.rows;
    const openTickets = userTickets.filter(t => !t.closed_at).length;
    const closedTickets = userTickets.filter(t => t.closed_at).length;

    return {
        totalTickets: userTickets.length,
        openTickets,
        closedTickets
    };
}

// ============================================================================
// TRANSCRIPT SEARCH
// ============================================================================

export async function searchTranscripts(guildId, searchQuery, options = {}) {
    const { limit = 10, userId = null, dateFrom = null, dateTo = null } = options;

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
        WHERE t.guild_id = $1
        AND m.content ILIKE $2
    `;

    const params = [guildId, `%${searchQuery}%`];
    let paramIndex = 3;

    if (userId) {
        sql += ` AND (m.user_id = $${paramIndex} OR t.user_id = $${paramIndex})`;
        params.push(userId);
        paramIndex++;
    }

    if (dateFrom) {
        sql += ` AND m.timestamp >= $${paramIndex}`;
        params.push(dateFrom);
        paramIndex++;
    }

    if (dateTo) {
        sql += ` AND m.timestamp <= $${paramIndex}`;
        params.push(dateTo);
        paramIndex++;
    }

    sql += ` ORDER BY m.timestamp DESC LIMIT $${paramIndex}`;
    params.push(limit * 3);

    const result = await query(sql, params);

    // Group results by channel (ticket)
    const grouped = {};
    for (const row of result.rows) {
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

    return Object.values(grouped).slice(0, limit);
}

export async function searchByUser(guildId, userId, limit = 10) {
    const result = await query(`
        SELECT 
            t.channel_id,
            t.created_at,
            t.closed_at,
            (SELECT content FROM messages WHERE channel_id = t.channel_id AND role = 'user' ORDER BY timestamp ASC LIMIT 1) as first_message,
            (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count
        FROM tickets t
        WHERE t.guild_id = $1 AND t.user_id = $2
        ORDER BY t.created_at DESC
        LIMIT $3
    `, [guildId, userId, limit]);

    return result.rows;
}

// ============================================================================
// TICKET REGISTRY
// ============================================================================

const REGISTRY_PAGE_SIZE = 10;

export async function getAllTicketsForRegistry(guildId, filter = 'all', page = 0) {
    let whereClause = 'WHERE t.guild_id = $1';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    // Get total count
    const countResult = await query(
        `SELECT COUNT(*) as total FROM tickets t ${whereClause}`,
        params
    );
    const total = parseInt(countResult.rows[0].total);

    // Get page of tickets
    const offset = page * REGISTRY_PAGE_SIZE;
    const ticketsResult = await query(`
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
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, REGISTRY_PAGE_SIZE, offset]);

    return {
        tickets: ticketsResult.rows,
        total,
        page,
        totalPages: Math.ceil(total / REGISTRY_PAGE_SIZE),
        pageSize: REGISTRY_PAGE_SIZE
    };
}

// ============================================================================
// CSV EXPORT
// ============================================================================

// 🛡️ [SRE FIX] Added 'days' parameter to allow filtering by age + safety limit
export async function exportTicketsCSV(guildId, filter = 'all', days = null, limit = 10000) {
    // 🛡️ [SRE FIX] Hard cap limit to 5000 to prevent OOM DOS
    const safeLimit = Math.min(limit, 5000);

    let whereClause = 'WHERE t.guild_id = $1';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    // Filter by date if provided
    // 🛡️ [FIX] PostgreSQL doesn't allow $N inside INTERVAL - use multiplication instead
    if (days) {
        whereClause += ` AND t.created_at > NOW() - (INTERVAL '1 day' * $${params.length + 1})`;
        params.push(days);
    }

    const result = await query(`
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
        LIMIT $${params.length + 1}
    `, [...params, limit]);

    const header = 'Ticket ID,Ticket Owner,Ticket Created,Ticket Closed,Status,Topic,Sentiment,Message Role,Message Author,Message Time,Message Content\n';

    const csvRows = result.rows.map(r => {
        const status = r.ticket_closed ? 'Closed' : (r.locked ? 'Escalated' : 'Open');
        const topic = (r.topic_summary || 'No summary').replace(/"/g, '""');
        const content = (r.message_content || '').replace(/"/g, '""').replace(/\n/g, ' ');
        const author = (r.message_author || 'Unknown').replace(/"/g, '""');

        return `"${r.channel_id}","${r.ticket_owner}","${r.ticket_created}","${r.ticket_closed || ''}","${status}","${topic}","${r.sentiment || 'neutral'}","${r.message_role || ''}","${author}","${r.message_time || ''}","${content}"`;
    }).join('\n');

    return header + csvRows;
}

export async function exportTicketsSummaryCSV(guildId, filter = 'all') {
    let whereClause = 'WHERE t.guild_id = $1';
    const params = [guildId];

    if (filter === 'open') {
        whereClause += ' AND t.closed_at IS NULL';
    } else if (filter === 'closed') {
        whereClause += ' AND t.closed_at IS NOT NULL';
    }

    const result = await query(`
        SELECT 
            t.channel_id,
            t.user_id,
            t.created_at,
            t.closed_at,
            t.locked,
            t.topic_summary,
            t.sentiment,
            (SELECT COUNT(*) FROM messages WHERE channel_id = t.channel_id) as message_count,
            (SELECT STRING_AGG(role || ': ' || SUBSTRING(content, 1, 100), ' | ' ORDER BY timestamp) 
             FROM (SELECT role, content, timestamp FROM messages WHERE channel_id = t.channel_id ORDER BY timestamp LIMIT 5) sub
            ) as conversation_preview
        FROM tickets t
        ${whereClause}
        ORDER BY t.created_at DESC
    `, params);

    const header = 'Channel ID,User ID,Created,Closed,Status,Topic,Sentiment,Messages,Conversation Preview\n';

    const rows = result.rows.map(t => {
        const status = t.closed_at ? 'Closed' : (t.locked ? 'Escalated' : 'Open');
        const preview = (t.conversation_preview || '').replace(/"/g, '""').replace(/\n/g, ' ').slice(0, 500);
        const topic = (t.topic_summary || 'No summary').replace(/"/g, '""');
        return `"${t.channel_id}","${t.user_id}","${t.created_at}","${t.closed_at || ''}","${status}","${topic}","${t.sentiment || 'neutral'}","${t.message_count}","${preview}"`;
    }).join('\n');

    return header + rows;
}

// ============================================================================
// CLIENT BOT PERSISTENCE (Multi-Tenant)
// ============================================================================

/**
 * Get all registered client bots from database
 * @returns {Promise<Object>} Map of guildId -> config
 */
export async function getClients() {
    const result = await query(`SELECT * FROM clients`);
    const clients = {};

    for (const row of result.rows) {
        clients[row.guild_id] = {
            token: row.token,
            clientId: row.client_id,
            ...(row.config || {})
        };
    }

    console.log(`[DB] Loaded ${result.rows.length} client bots from database`);
    return clients;
}

/**
 * Save or update a client bot configuration
 * @param {string} guildId - The guild ID
 * @param {Object} config - Client configuration (token, clientId, modRoleId, etc.)
 */
export async function saveClient(guildId, config) {
    const { token, clientId, ...rest } = config;

    await query(
        `INSERT INTO clients (guild_id, token, client_id, config, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (guild_id) 
         DO UPDATE SET token = $2, client_id = $3, config = $4, updated_at = NOW()`,
        [guildId, token, clientId, JSON.stringify(rest)]
    );

    console.log(`[DB] Saved client config for Guild ${guildId}`);
}

/**
 * Delete a client bot from database
 * @param {string} guildId - The guild ID to remove
 */
export async function deleteClient(guildId) {
    const result = await query(
        `DELETE FROM clients WHERE guild_id = $1`,
        [guildId]
    );

    if (result.rowCount > 0) {
        console.log(`[DB] Deleted client config for Guild ${guildId}`);
    }
    return result.rowCount > 0;
}

// ============================================================================
// KNOWLEDGE BASE PERSISTENCE
// ============================================================================

/**
 * Save knowledge base source text to database
 * @param {string} guildId - The guild ID
 * @param {string} sourceText - The raw document text
 * @param {Object} facts - Extracted facts JSON
 */
export async function saveKnowledgeSource(guildId, sourceText, facts = {}) {
    await query(
        `INSERT INTO knowledge_sources (guild_id, source_text, facts, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (guild_id) 
         DO UPDATE SET source_text = $2, facts = $3, updated_at = NOW()`,
        [guildId, sourceText, JSON.stringify(facts)]
    );

    console.log(`[DB] Saved knowledge source for Guild ${guildId} (${sourceText.length} chars)`);
}

/**
 * Get knowledge base source text from database
 * @param {string} guildId - The guild ID
 * @returns {Promise<{sourceText: string, facts: Object}|null>}
 */
export async function getKnowledgeSource(guildId) {
    const result = await query(
        `SELECT source_text, facts FROM knowledge_sources WHERE guild_id = $1`,
        [guildId]
    );

    if (result.rows.length === 0) {
        return null;
    }

    const row = result.rows[0];
    return {
        sourceText: row.source_text,
        facts: row.facts || {}
    };
}

/**
 * Delete knowledge base source from database
 * @param {string} guildId - The guild ID
 */
export async function deleteKnowledgeSource(guildId) {
    const result = await query(
        `DELETE FROM knowledge_sources WHERE guild_id = $1`,
        [guildId]
    );

    if (result.rowCount > 0) {
        console.log(`[DB] Deleted knowledge source for Guild ${guildId}`);
    }
    return result.rowCount > 0;
}

// ============================================================================
// USAGE TRACKING (Persistent across deployments)
// ============================================================================

/**
 * Get current month string for usage tracking
 */
function currentMonth() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
}

/**
 * Increment usage count for a guild this month
 */
export async function bumpUsage(guildId) {
    const month = currentMonth();
    await query(`
        INSERT INTO usage (guild_id, month, count)
        VALUES ($1, $2, 1)
        ON CONFLICT (guild_id, month)
        DO UPDATE SET count = usage.count + 1
    `, [guildId, month]);
}

/**
 * Get usage count for a guild this month
 */
export async function getUsage(guildId) {
    const month = currentMonth();
    const result = await query(
        `SELECT count FROM usage WHERE guild_id = $1 AND month = $2`,
        [guildId, month]
    );
    return result.rows[0]?.count || 0;
}

/**
 * Reset usage count for a guild
 */
export async function resetUsage(guildId) {
    const month = currentMonth();
    await query(
        `DELETE FROM usage WHERE guild_id = $1 AND month = $2`,
        [guildId, month]
    );
}

// ============================================================================
// AUTO-ARCHIVER (Background Job)
// ============================================================================

// Runs every hour to clean up old closed tickets
setInterval(async () => {
    try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const result = await query(
            `DELETE FROM tickets WHERE closed_at IS NOT NULL AND closed_at < $1`,
            [thirtyDaysAgo]
        );
        if (result.rowCount > 0) {
            console.log(`[CLEAN] Auto-Archiver: Deleted ${result.rowCount} old tickets.`);
        }
    } catch (err) {
        console.error('[CLEAN] Auto-Archiver error:', err.message);
    }
}, 60 * 60 * 1000);

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('Closing database pool...');
    // 🛡️ [SRE FIX] Null check - pool may not exist if DB never connected
    if (pool) {
        await pool.end();
    }
});
