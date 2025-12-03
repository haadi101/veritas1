// Script to enhance the list-clients command
// Run this to update deploy.js with the enhanced list-clients command

import fs from 'fs';

const deployPath = './deploy.js';
let content = fs.readFileSync(deployPath, 'utf8');

// Find and replace the list-clients command implementation
const oldImplementation = `          if (commandName === "list-clients") {
            let msg = "📊 **Active Clients**\\\\n\\\\n";
            for (const [gid, ws] of Object.entries(workspaces)) {
              const usage = getUsage(gid);
              const limit = ws.monthlyLimit ?? PROJECT_CONFIG.limits.monthly;
              msg += \`Server ID: \\\\\`\${gid}\\\\\` | Usage: \\\\\`\${usage}/\${limit}\\\\\` | Token: \${ws.token ? "✅" : "❌"}\\\\n\`;
            }
            await interaction.reply({ content: msg.slice(0, 2000), flags: MessageFlags.Ephemeral });
          }`;

const newImplementation = `          if (commandName === "list-clients") {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            
            let msg = "📊 **Active Bots & Servers**\\n\\n";
            
            if (Object.keys(workspaces).length === 0) {
              msg += "_No client bots configured._";
            } else {
              for (const [gid, ws] of Object.entries(workspaces)) {
                const usage = getUsage(gid);
                const limit = ws.monthlyLimit ?? PROJECT_CONFIG.limits.monthly;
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
                
                msg += \`**\${botName}** \${statusEmoji}\\n\`;
                msg += \`├ Server: \${guildName} (\\\`\${gid}\\\`)\\n\`;
                msg += \`├ Usage: \${usage}/\${limit} (\${percentage}%)\\n\`;
                msg += \`├ Token: \${hasToken}\\n\`;
                if (ws.suspended) {
                  msg += \`└ Reason: \${ws.suspensionReason || "Not specified"}\\n\`;
                } else {
                  msg += \`└ Project: \${ws.projectName || "Default"}\\n\`;
                }
                msg += "\\n";
              }
            }
            
            await interaction.editReply({ content: msg.slice(0, 2000) });
          }`;

if (content.includes('if (commandName === "list-clients")')) {
    // Use a more flexible replacement
    const regex = /if \(commandName === "list-clients"\) \{[\s\S]*?await interaction\.reply\(\{ content: msg\.slice\(0, 2000\), flags: MessageFlags\.Ephemeral \}\);[\s\S]*?\}/;

    content = content.replace(regex, newImplementation);

    fs.writeFileSync(deployPath, content, 'utf8');
    console.log('✅ Successfully enhanced list-clients command!');
} else {
    console.log('❌ Could not find list-clients command to replace');
}
