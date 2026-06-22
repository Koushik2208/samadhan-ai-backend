import { Router } from "express";
import type { Request, Response } from "express";
import { chat } from "../ai/chat.js";
import { sendWhatsAppMessage } from "../services/whatsapp.js";

const router = Router();

// Meta webhook verification handshake
router.get("/", (req: Request, res: Response) => {
  const mode      = req.query["hub.mode"];
  const token     = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log("WhatsApp webhook verified");
    res.status(200).send(challenge);
    return;
  }

  res.status(403).json({ error: "Forbidden" });
});

// Receive inbound messages from Meta
router.post("/", async (req: Request, res: Response) => {
  // Ack immediately — Meta retries if it doesn't get 200 fast
  res.sendStatus(200);

  try {
    const body = req.body as WhatsAppPayload;
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0];
    const message = change?.value?.messages?.[0];

    if (!message || message.type !== "text") return;

    const from = message.from;           // citizen's phone e.g. "917382418687"
    const text = message.text?.body ?? "";

    console.log(`[WA IN] ${from}: ${text}`);

    const reply = await chat(from, text, 1);

    console.log(`[WA OUT] ${from}: ${reply}`);

    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error("WhatsApp handler error:", err);
  }
});

// Minimal types for the Meta webhook payload
interface WhatsAppPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from: string;
          type: string;
          text?: { body: string };
        }>;
      };
    }>;
  }>;
}

export default router;
