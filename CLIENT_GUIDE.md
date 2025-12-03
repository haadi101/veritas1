# Veritas AI Support Bot
## Client Guide

---

## Getting Started

### For Your Customers

1. Navigate to the support channel
2. Click the Open Ticket button
3. Describe the issue in the form
4. Receive instant AI assistance in a private channel
5. Request human help if needed

### For Server Administrators

1. Run `/setup-support channel: #support`
2. Upload your documentation with `/upload-knowledge`
3. Configure additional settings as needed

---

## How the System Works

When a user opens a ticket the system creates a private channel and provides an instant AI response based on your knowledge base. Users can continue the conversation or escalate to your support team. All interactions are logged and archived.

### Core Features

- Instant responses available 24/7
- Private channels for each support request
- AI trained on your specific documentation
- Simple escalation to human support
- Complete conversation transcripts
- Performance analytics and reporting

---

## Commands for All Users

### Check Bot Status

Command: `/ping`

Shows current bot response time

### View Usage Statistics

Command: `/check-usage`

Displays monthly request count and limit

---

## Administrator Commands

### Setup Support Dashboard

Command: `/setup-support channel: #support`

Posts the support interface in your chosen channel. Best practice is to create a dedicated support or help channel.

### Upload Documentation

Command: `/upload-knowledge file: documentation.txt`

Trains the AI on your products and services. Files must be plain text format with a maximum size of 5MB.

**What to Include**

Include frequently asked questions, product guides, company policies, troubleshooting steps, contact information, and pricing details.

**Documentation Tips**

Write clearly and simply. Use question and answer format for FAQs. Include specific examples. Keep information current. Focus on common issues.

**Sample Format**

```
COMPANY INFORMATION

Name: Acme Corporation
Hours: Monday to Friday 9am to 5pm EST
Email: support@acme.com

COMMON QUESTIONS

How do I reset my password
Click Forgot Password on the login page and follow the email instructions

What payment methods are accepted
We accept Visa, Mastercard, American Express, and PayPal

PRODUCTS

Basic Plan - $9.99 per month
10GB storage
Email support
Basic analytics

Premium Plan - $29.99 per month
Unlimited storage
Priority support
Advanced analytics
API access

TROUBLESHOOTING

Cannot log in
Check email and password are correct
Use Forgot Password if needed
Clear browser cache
Try a different browser
Contact support if issue continues
```

### Reload Knowledge Base

Command: `/update-knowledge`

Refreshes the AI with newly uploaded documentation. Use after uploading new files or when responses seem outdated.

### Toggle Analytics Logging

Command: `/toggle-logging enabled: true`

Enables or disables Google Sheets integration for analytics tracking.

---

## Moderator Commands

### Generate Performance Report

Command: `/report`

Creates a summary showing total tickets, resolution rate, escalations, unique users, and most common questions. Report is sent to your log channel or displayed privately.

### Check User History

Command: `/user-stats user: @username`

Shows ticket statistics for a specific user including total tickets, currently open tickets, and closed tickets.

### Pause AI Responses

Command: `/lock-ticket`

Stops AI from responding in the current ticket. Use when human support needs to take over. Must be run inside a ticket channel.

### Resume AI Responses

Command: `/unlock-ticket`

Allows AI to resume responding in a locked ticket. Must be run inside a ticket channel.

### Clear Conversation Memory

Command: `/wipe-history`

Resets the AI memory for the current ticket while keeping the message history visible. Useful when starting fresh or if the conversation has gone off track. Must be run inside a ticket channel.

---

## Managing Your Knowledge Base

The knowledge base contains all information the AI uses to answer questions. Think of it as the reference library for your business.

### Recommended Content

**Customer Service Information**
- Frequently asked questions
- Common troubleshooting steps
- Contact methods and hours
- Return and refund policies

**Product Details**
- Feature descriptions
- Pricing and plans
- Setup instructions
- Technical specifications

**Company Policies**
- Terms of service
- Privacy policy
- Shipping information
- Warranty details

### Writing Effective Documentation

Use plain language without jargon. Structure information in question and answer format. Provide specific examples. Update regularly as your business changes. Cover the most common issues thoroughly.

Avoid technical terminology unless necessary. Do not include outdated information. Keep content focused and relevant. Maintain accuracy across all documentation.

---

## Understanding Analytics

### Report Metrics

**Total Tickets**
All support requests opened during the period

**Answered**
Issues resolved by AI without human intervention

**Escalated**
Tickets requiring human support

**Unique Users**
Number of different people requesting support

**Top Queries**
Most frequently asked questions

### Using Data to Improve

High escalation rates indicate gaps in your knowledge base. Add more detailed documentation for commonly escalated issues.

Track the ratio of AI resolved versus human escalated tickets. Aim for 80 percent or higher AI resolution.

Monitor when support requests peak. Schedule moderator coverage accordingly.

Update documentation based on frequently asked questions. Keep content current with product changes.

---

## Best Practices

### Initial Setup

Create a dedicated support channel. Upload comprehensive documentation covering your most common questions. Configure moderator roles and permissions. Set up a log channel for transcript storage. Test the system before going live.

### Regular Maintenance

Review analytics weekly to identify trends. Update knowledge base monthly or when products change. Monitor AI response accuracy. Train your team on escalation procedures.

### Moderator Guidelines

Check the log channel regularly for new tickets. Watch for escalation requests from users. Review AI responses to ensure accuracy.

Intervene when users request human help, when AI provides incorrect information, for sensitive issues like billing or account security, or when handling complaints.

**Escalation Steps**
1. Lock the ticket to pause AI responses
2. Review the complete conversation history
3. Respond directly to the user
4. Resolve the issue
5. Close the ticket when complete

### User Guidelines

Be specific when describing issues. Include relevant details like order numbers or error messages. Submit one issue per ticket.

Read AI responses carefully before asking follow up questions. Request human help if the AI cannot resolve your issue.

Confirm resolution before closing tickets.

---

## Common Questions

### Privacy and Security

**Is my conversation private**
Yes. Tickets are private channels visible only to you and server moderators.

**Are conversations saved**
Yes. All tickets are logged and archived.

### Response Times

**How fast will I get help**
AI responds instantly. Human support depends on moderator availability.

### Ticket Management

**Can I open multiple tickets**
No. Close your current ticket before opening another.

**What if AI does not understand**
Click Request Human to connect with your support team.

### Administration

**What is the monthly limit**
Use `/check-usage` to view your limit. Default is typically 1000 requests per month.

**Can we customize AI responses**
Yes. Contact your provider to configure custom behavior.

**What happens when we hit the limit**
Users are notified the limit is reached. Contact your provider to increase capacity.

### Troubleshooting

**Bot not responding**
Check that bot is online, has proper permissions, server has not hit monthly limit, and service is not suspended.

**Incorrect AI answers**
Update your knowledge base with correct information and run `/update-knowledge` to reload.

**Cannot create tickets**
Verify user does not have an existing ticket, is in the correct channel, and bot has permission to create channels.

**Transcripts not logging**
Confirm log channel is configured, bot has send permissions, and logging is enabled.

---

## Getting Support

### If You Need Help

Consult this guide for common questions. Contact your Veritas provider for configuration changes. Check bot logs for error messages.

### Providing Feedback

Report inaccurate responses. Suggest knowledge base improvements. Share feature requests. Note technical issues.

---

## Command Reference

**Everyone**
- `/ping` Check bot status
- `/check-usage` View monthly usage

**Administrators**
- `/setup-support` Post support dashboard
- `/upload-knowledge` Upload documentation
- `/update-knowledge` Reload knowledge base
- `/toggle-logging` Enable or disable logging

**Moderators**
- `/report` View analytics
- `/user-stats` Check user history
- `/lock-ticket` Pause AI responses
- `/unlock-ticket` Resume AI responses
- `/wipe-history` Clear AI memory

---

For technical support or questions about your subscription contact your service provider.

Version 2.0 | November 2025
