const PHONE_ID = process.env.WHATSAPP_PHONE_ID!;
const TOKEN    = process.env.WHATSAPP_TOKEN!;
const API_URL  = `https://graph.facebook.com/v25.0/${PHONE_ID}/messages`;

export async function sendWhatsAppMessage(to: string, text: string): Promise<void> {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WhatsApp send failed: ${err}`);
  }
}
