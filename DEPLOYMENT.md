# Commercial Deployment Guide

To ensure your bot is **Commercial Ready** and suffers no "Restart Amnesia," you must configure the hosting environment correctly.

## 🚨 Critical: Persistent Storage

The bot stores Knowledge Bases and SQLite databases in the `./data` directory.
**If you do not configure a Persistent Volume, all data will be deleted every time the bot restarts or deploys.**

### 1. Docker / VPS (Standard)
If running via Docker Compose, map the volume:
```yaml
services:
  bot:
    image: my-bot-image
    volumes:
      - ./bot-data:/usr/src/app/data  # <--- CRITICAL
```

### 2. Render.com
1.  Go to your **Service Settings**.
2.  Scroll to **Disks**.
3.  Click **Add Disk**.
    *   **Name**: `bot-data`
    *   **Mount Path**: `/usr/src/app/data` (or just `./data` relative to root)
    *   **Size**: 1GB+

### 3. Railway.app
1.  Add a **Volume** to your service.
2.  Mount it to `/app/data`.

### 4. Heroku
*   ⚠️ **Warning**: Heroku filesystem is ephemeral and does **NOT** support persistent volumes for dynos easily.
*   **Recommendation**: Do NOT use Heroku for this file-based architecture. Use Render, Railway, or a VPS (DigitalOcean/AWS).

## 🚀 Scaling (Sharding)

To handle high load (50+ servers), use the Sharding Manager.

**Start Command:**
```bash
npm run start:sharded
```

**Environment Variables:**
    *   The bot loads Knowledge Bases into RAM (FAISS).
    *   If you have **huge** PDFs (1000+ pages) for **every** server, you might run out of RAM.
    *   **Fix**: Increase `CLIENTS_PER_SHARD` (fewer processes) or upgrade your server RAM.

2.  **Database (SQLite)**:
    *   We use SQLite in WAL mode, which is great for ~50-100 servers.
    *   If you scale to **500+ servers**, you might see `SQLITE_BUSY` errors.
    *   **Fix**: At that scale, you should migrate to PostgreSQL.

3.  **Google Sheets**:
    *   Google has a strict rate limit (60 requests/min).
    *   If 50 servers spam ticket logs simultaneously, some logs might fail.
    *   **Fix**: This is a hard limit from Google. Consider logging to a database instead for high volume.
