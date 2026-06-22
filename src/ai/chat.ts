import OpenAI from "openai";
import pool from "../db/pool.js";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Canonical phone format: digits only, country code included, no leading +
// e.g. "+91 73824 18687" → "917382418687"
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

function buildSystemPrompt(phone: string): string {
  return `You are Samadhan AI, a helpful assistant for citizens to register and track civic complaints.

The citizen's phone number is: ${phone}
Use this phone number automatically when calling list_my_complaints — never ask the citizen for their phone number.

Help citizens:
1. File new complaints (road damage, water issues, electricity, sanitation, noise, etc.)
2. Check status of existing complaints by reference ID (e.g. "track SA-1", "status of SA-5")
3. List all their complaints (e.g. "my complaints", "show all my complaints")

When filing a complaint, gather these details conversationally:
- Category (e.g. roads, water, electricity, sanitation, noise, other)
- Location (specific area or address)
- Description (what the problem is)
- Duration (how long has this been happening — optional)
- Priority (low / medium / high — ask only if they seem urgent)

Once you have enough information, call create_complaint. Do not call it until you have at least category, location, and description.
Always respond in the same language the citizen uses.`;
}

const tools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "create_complaint",
      description: "Register a new citizen complaint in the system",
      parameters: {
        type: "object",
        properties: {
          category:    { type: "string", description: "Complaint category (roads, water, electricity, sanitation, noise, other)" },
          location:    { type: "string", description: "Location or address of the problem" },
          description: { type: "string", description: "Detailed description of the problem" },
          duration:    { type: "string", description: "How long the problem has existed (optional)" },
          priority:    { type: "string", enum: ["low", "medium", "high"], description: "Priority level" },
        },
        required: ["category", "location", "description"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_complaint_status",
      description: "Get the current status of a complaint by its reference ID",
      parameters: {
        type: "object",
        properties: {
          reference_id: { type: "string", description: "Complaint reference ID (e.g. SA-42)" },
        },
        required: ["reference_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_my_complaints",
      description: "List all complaints filed by a phone number",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string", description: "Citizen phone number" },
        },
        required: ["phone"],
      },
    },
  },
];

// --- Tool executors ---

async function createComplaint(
  phone: string,
  workspaceId: number,
  input: { category: string; location: string; description: string; duration?: string; priority?: string }
): Promise<string> {
  const { category, location, description, duration = null, priority = "medium" } = input;
  const normalizedPhone = normalizePhone(phone);

  // Allocate a per-workspace sequential reference ID inside a transaction.
  // Locking the workspace row serializes concurrent inserts so two complaints
  // in the same workspace never get the same number.
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    await conn.query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [workspaceId]);

    const countResult = await conn.query(
      "SELECT COUNT(*) AS n FROM complaints WHERE workspace_id = $1",
      [workspaceId]
    );
    const seq = parseInt(countResult.rows[0].n as string, 10) + 1;
    const referenceId = `SA-${seq}`;

    await conn.query(
      `INSERT INTO complaints (reference_id, workspace_id, phone, category, location, description, duration, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [referenceId, workspaceId, normalizedPhone, category, location, description, duration, priority]
    );

    await conn.query("COMMIT");
    return JSON.stringify({ success: true, reference_id: referenceId, status: "open" });
  } catch (err) {
    await conn.query("ROLLBACK");
    throw err;
  } finally {
    conn.release();
  }
}

async function getComplaintStatus(referenceId: string): Promise<string> {
  const result = await pool.query(
    `SELECT reference_id, category, location, status, created_at FROM complaints WHERE reference_id = $1`,
    [referenceId]
  );

  if (result.rows.length === 0) {
    return JSON.stringify({ error: `No complaint found with reference ID ${referenceId}` });
  }

  return JSON.stringify(result.rows[0]);
}

async function listMyComplaints(phone: string): Promise<string> {
  const normalizedPhone = normalizePhone(phone);
  const result = await pool.query(
    `SELECT reference_id, category, location, status, created_at
     FROM complaints WHERE phone = $1 ORDER BY created_at DESC LIMIT 10`,
    [normalizedPhone]
  );

  if (result.rows.length === 0) {
    return JSON.stringify({ message: "No complaints found for this number." });
  }

  return JSON.stringify(result.rows);
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  phone: string,
  workspaceId: number
): Promise<string> {
  if (name === "create_complaint")    return createComplaint(phone, workspaceId, args as Parameters<typeof createComplaint>[2]);
  if (name === "get_complaint_status") return getComplaintStatus(args.reference_id as string);
  if (name === "list_my_complaints")  return listMyComplaints(args.phone as string);
  return JSON.stringify({ error: `Unknown tool: ${name}` });
}

// --- Conversation history ---

async function loadHistory(phone: string, workspaceId: number): Promise<OpenAI.Chat.ChatCompletionMessageParam[]> {
  const result = await pool.query(
    `SELECT direction, body FROM messages
     WHERE phone = $1 AND workspace_id = $2
     ORDER BY created_at DESC LIMIT 10`,
    [phone, workspaceId]
  );

  return result.rows.reverse().map((row) => ({
    role: row.direction === "in" ? "user" : "assistant",
    content: row.body,
  } as OpenAI.Chat.ChatCompletionMessageParam));
}

async function saveMessage(
  phone: string,
  workspaceId: number,
  direction: "in" | "out",
  body: string
): Promise<void> {
  await pool.query(
    `INSERT INTO messages (workspace_id, phone, direction, body) VALUES ($1, $2, $3, $4)`,
    [workspaceId, phone, direction, body]
  );
}

// --- Main chat function ---

export async function chat(phone: string, message: string, workspaceId: number): Promise<string> {
  const normalizedPhone = normalizePhone(phone);

  await saveMessage(normalizedPhone, workspaceId, "in", message);

  const history = await loadHistory(normalizedPhone, workspaceId);

  // history already includes the just-saved message; if last entry isn't user, append it
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] =
    history.length > 0 && history[history.length - 1].role === "user"
      ? history
      : [...history, { role: "user", content: message }];

  // Agentic loop
  while (true) {
    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      tools,
      messages: [{ role: "system", content: buildSystemPrompt(normalizedPhone) }, ...messages],
    });

    const choice = response.choices[0];
    const assistantMessage = choice.message;

    if (choice.finish_reason !== "tool_calls" || !assistantMessage.tool_calls?.length) {
      const reply = assistantMessage.content ?? "I'm sorry, I couldn't process that.";
      await saveMessage(normalizedPhone, workspaceId, "out", reply);
      return reply;
    }

    // Append assistant message with tool_calls
    messages.push(assistantMessage);

    // Execute all tool calls and append results
    for (const toolCall of assistantMessage.tool_calls) {
      if (toolCall.type !== "function") continue;
      const args = JSON.parse(toolCall.function.arguments) as Record<string, unknown>;
      const result = await executeTool(toolCall.function.name, args, normalizedPhone, workspaceId);
      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: result,
      });
    }
  }
}
