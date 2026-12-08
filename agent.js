import "dotenv/config";
import { ChatOpenAI } from "@langchain/openai";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { z } from "zod";

// --- TOOLS ---

const calculatorTool = new DynamicStructuredTool({
    name: "calculator",
    description: "Perform mathematical calculations. Input should be a valid mathematical expression string.",
    schema: z.object({
        expression: z.string().describe("The mathematical expression to evaluate"),
    }),
    func: async ({ expression }) => {
        try {
            if (!/^[0-9+\-*/().\s]+$/.test(expression)) return "Error: Invalid characters.";
            // eslint-disable-next-line no-eval
            return `Result: ${eval(expression)}`;
        } catch (error) {
            return `Error: ${error.message}`;
        }
    },
});

const databaseTool = new DynamicStructuredTool({
    name: "check_database",
    description: "Look up user information.",
    schema: z.object({
        username: z.string(),
    }),
    func: async ({ username }) => {
        console.log(`[Database] Querying for: ${username}...`);
        const mockDB = {
            "haadi": { status: "VIP", balance: 500, tickets: 12 },
            "john_doe": { status: "BANNED", balance: 0, tickets: 1 },
        };
        const user = mockDB[username.toLowerCase()];
        return user ? JSON.stringify(user) : "User not found.";
    },
});

const banTool = new DynamicStructuredTool({
    name: "global_ban",
    description: "Bans a user from the entire platform.",
    schema: z.object({
        username: z.string(),
        reason: z.string(),
    }),
    func: async ({ username, reason }) => {
        console.log(`[ADMIN] 🚨 EXECUTING GLOBAL BAN ON ${username} FOR: ${reason}`);
        return `SUCCESS: User ${username} annihilated.`;
    },
});

const tools = [calculatorTool, databaseTool, banTool];
const toolMap = tools.reduce((acc, tool) => ({ ...acc, [tool.name]: tool }), {});

// --- AGENT LOGIC ---

const llm = new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0,
}).bindTools(tools);

export async function askAgent(input) {
    const messages = [
        new SystemMessage("You are Veritas Prime. You have tools. Use them."),
        new HumanMessage(input),
    ];

    console.log(`🤖 Thinking...`);

    // Simple Agent Loop (Max 5 steps)
    for (let i = 0; i < 5; i++) {
        const response = await llm.invoke(messages);
        messages.push(response);

        if (!response.tool_calls || response.tool_calls.length === 0) {
            return response.content; // Final answer
        }

        // Execute Tools
        for (const toolCall of response.tool_calls) {
            console.log(`🛠️ Executing: ${toolCall.name}(${JSON.stringify(toolCall.args)})`);
            const tool = toolMap[toolCall.name];
            let output = "Error: Tool not found";
            if (tool) {
                output = await tool.invoke(toolCall.args);
            }
            messages.push(new ToolMessage({
                tool_call_id: toolCall.id,
                content: output,
            }));
        }
    }

    return "Error: Agent stuck in loop.";
}
