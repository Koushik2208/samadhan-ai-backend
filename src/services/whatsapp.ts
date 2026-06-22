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
    if (res.status === 401) {
      console.error(
        "[WA] 401 Unauthorized — WhatsApp token expired or invalid. " +
        "Generate a permanent System User token: Meta Business Settings → " +
        "System Users → Add → Generate Token → select whatsapp_business_messaging " +
        "and whatsapp_business_management permissions. Replace WHATSAPP_TOKEN in .env."
      );
    }
    throw new Error(`WhatsApp send failed (${res.status}): ${err}`);
  }
}
