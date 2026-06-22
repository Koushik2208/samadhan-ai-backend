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
    const value = change?.value;

    // Delivery/read receipts: no messages array, just statuses — nothing to do
    if (!value?.messages?.length) {
      if (value?.statuses?.length) {
        console.log(`[WA STATUS] delivery/read receipt received`);
      }
      return;
    }

    // Duplicate delivery note: Meta may retry a webhook if it doesn't get 200 quickly.
    // We ack before processing so retries are unlikely. Deduplication on message.id
    // would require a persistent seen-set (Redis or DB table) — noted as future work.

    const message = value.messages[0];
    const from = message.from;

    // Non-text messages (image/voice/sticker/location) — politely decline
    if (message.type !== "text") {
      console.log(`[WA IN] ${from}: non-text message type="${message.type}"`);
      await sendWhatsAppMessage(
        from,
        "I can only read text messages right now — please type your complaint."
      );
      return;
    }

    const text = message.text?.body ?? "";
    console.log(`[WA IN] ${from}: ${text}`);

    // Inner try/catch: chat() failure must not die silently — citizen gets a fallback reply
    try {
      const reply = await chat(from, text, 1);
      console.log(`[WA OUT] ${from}: ${reply}`);
      await sendWhatsAppMessage(from, reply);
    } catch (err) {
      console.error("[WA] chat() failed:", err);
      await sendWhatsAppMessage(
        from,
        "Something went wrong on our side — please try again in a moment."
      );
    }
  } catch (err) {
    console.error("[WA] handler error:", err);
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
        statuses?: Array<{ id: string; status: string }>;
      };
    }>;
  }>;
}

export default router;
