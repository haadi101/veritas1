# Veritas Bot - User Guide

A simple guide for moderators and admins.

---

## Getting Started

### 1. Set Up the Support Channel

Run this command in the channel where users will open tickets:

```
/setup-support
```

This creates a "Get Support" button. When users click it, they'll get a private ticket thread.

---

## For Users

### Opening a Ticket

1. Click the **"Open Ticket"** button in the support channel
2. Fill in your question/issue
3. A private thread is created just for you
4. The AI will respond immediately

### In Your Ticket

- **Ask questions** → The AI answers from the knowledge base
- **"Request Human"** → Escalates to moderators
- **"Close"** → Closes the ticket when done

---

## For Moderators

### Daily Commands

| Command | What It Does |
|---------|--------------|
| `/open-tickets` | See all active tickets |
| `/escalated` | See tickets waiting for human help |

### Finding Information

| Command | What It Does |
|---------|--------------|
| `/search-transcripts query:"staking"` | Search all past conversations |
| `/user-history @alice` | See all of a user's tickets |

### Managing Tickets

| Command | What It Does |
|---------|--------------|
| `/lock-ticket` | Pause AI responses (in a ticket) |
| `/unlock-ticket` | Resume AI responses |

---

## For Admins

### Knowledge Base

| Command | What It Does |
|---------|--------------|
| `/upload-knowledge` | Upload a new document (.txt) |
| `/update-knowledge` | Reload the knowledge base |

### Analytics

| Command | What It Does |
|---------|--------------|
| `/report` | Weekly stats (tickets, answered, escalated) |
| `/user-stats @alice` | Stats for a specific user |
| `/check-usage` | Monthly API usage |

### Advanced

| Command | What It Does |
|---------|--------------|
| `/tickets list` | Browse ALL tickets with filters |
| `/tickets list` → **Export CSV** | Download full history |

---

## The Dashboard

### `/open-tickets`

Shows all active tickets at a glance:

```
Open Tickets (5 total)

#ticket-alice-1234 | Open | 15m ago
  "How do I deposit funds?" | 3 messages

#ticket-bob-5678 | Escalated ⚠ | 2h ago
  "My withdrawal is stuck" | 8 messages

[◀ Prev] [Refresh] [Next ▶]
```

- Click **channel links** to jump directly to tickets
- ⚠ Warning icon = waiting more than 24 hours

### `/escalated`

Shows tickets that need human attention:

```
Escalated Tickets (2 waiting)

#ticket-bob-5678 — waiting 2h 15m
  Topic: "Withdrawal stuck"

#ticket-charlie-9012 — waiting 45m
  Topic: "Contract error"

[!] Oldest ticket: 2h 15m
```

### `/tickets list`

The master registry with filters:

```
Global Ticket Registry
Page 1 of 42 | Showing 1-10 of 420

#1 | @alice | 🔴 High Risk
   Topic: "Funds disappeared"
   Status: 🟢 Open | 10m ago

#2 | @bob | 🟢 Positive  
   Topic: "Love the new feature"
   Status: 🔒 Closed | 2h ago

[◀ Prev] [Next ▶] [Filter: All] [📥 Export CSV]
```

- **Filter button** cycles: All → Open → Closed
- **Export CSV** downloads everything to Excel

---

## Automatic Alerts

### Escalation Alerts

When tickets wait **30+ minutes** without a response, the bot automatically pings moderators:

```
[!] ESCALATED TICKETS NEED ATTENTION

@Moderators

2 tickets have been waiting 30+ minutes:

• #ticket-alice-1234 — waiting 45m
  Topic: "Withdrawal stuck"

• #ticket-bob-5678 — waiting 1h 12m
  Topic: "Contract error"

Tip: Use /escalated to see full queue
```

Alerts repeat every 4 hours until resolved.

---

## Searching Past Conversations

### `/search-transcripts query:"withdrawal"`

Finds all tickets mentioning "withdrawal":

```
Search Results for: "withdrawal"

#ticket-alice-1234 🔒 Closed
  Created: 12/10/2024
  Match: "How do I withdrawal my funds..."
  By: alice

#ticket-bob-5678 🟢 Open
  Created: 12/13/2024
  Match: "My withdrawal has been pending..."
  By: bob

Found 2 tickets with matches
```

### Filter by user:
```
/search-transcripts query:"error" user:@alice
```

---

## Exporting Data

### From `/tickets list`:

1. Run `/tickets list`
2. Click **📥 Export CSV**
3. Download the file

### CSV Format:

| Ticket ID | Owner | Created | Status | Topic | Messages |
|-----------|-------|---------|--------|-------|----------|
| 123456 | alice | 12/13 | Closed | Deposit Issue | 8 |
| 789012 | bob | 12/13 | Open | Leverage Question | 3 |

Includes **all messages** from each ticket - perfect for reporting.

---

## Tips & Tricks

### Quick Actions

- **Jump to ticket:** Click `#ticket-name` links in any dashboard
- **Mention user:** Click `@username` to see their profile
- **Refresh data:** Use the Refresh button on dashboards

### Best Practices

1. **Check `/escalated` regularly** - don't let tickets wait too long
2. **Search before answering** - use `/search-transcripts` to find similar past issues
3. **Update knowledge base** - when you answer a new type of question, add it to the docs
4. **Export weekly** - keep records with `/tickets list` → Export CSV

### Keyboard Shortcuts

In any ticket thread:
- Type `/lock-ticket` to pause AI
- Type `/unlock-ticket` to resume AI
- The "Close" button saves a transcript automatically

---

## Need Help?

- **Bot not responding?** Check if it's online in the member list
- **Commands not showing?** Re-invite the bot with proper permissions
- **AI giving wrong answers?** Update the knowledge base with `/upload-knowledge`

---

## Quick Reference Card

### User Commands
| Command | Purpose |
|---------|---------|
| Click "Open Ticket" | Start a support thread |
| "Request Human" button | Get human help |
| "Close" button | End the conversation |

### Mod Commands
| Command | Purpose |
|---------|---------|
| `/open-tickets` | See all active |
| `/escalated` | See urgent queue |
| `/search-transcripts` | Find past answers |
| `/user-history @user` | User's ticket history |

### Admin Commands
| Command | Purpose |
|---------|---------|
| `/tickets list` | Master registry |
| `/report` | Weekly analytics |
| `/upload-knowledge` | Update AI knowledge |
| `/setup-support` | Create support button |
