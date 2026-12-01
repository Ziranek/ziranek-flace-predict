export default async function handler(req, res) {
  if (req.method === "GET") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(`<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Telegram</title>
<style>body{font-family:system-ui;max-width:440px;margin:48px auto;padding:20px;color:#17211b;background:#f6f8f6}main{background:white;padding:24px;border-radius:16px;box-shadow:0 8px 32px #0001}input,button{box-sizing:border-box;width:100%;padding:14px;margin-top:12px;border:1px solid #d8e0da;border-radius:10px;font-size:16px}button{background:#087b50;color:white;border:0;font-weight:700}</style></head>
<body><main><h2>Connect your Telegram bot</h2><p>Enter the webhook secret you saved in Vercel. It is checked on the server and is not displayed back to you.</p>
<form method="POST" action="/api/setup"><input name="secret" type="password" autocomplete="off" placeholder="TELEGRAM_WEBHOOK_SECRET" required><button type="submit">Connect Telegram</button></form></main></body></html>`);
  }
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  const secret = typeof req.body?.secret === "string" ? req.body.secret : "";
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET) {
    return res.status(500).send("Missing Telegram environment variables in Vercel.");
  }
  if (!secret || secret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return res.status(401).send("The secret did not match. Check the value saved in Vercel.");
  }
  const webhookUrl = "https://ziranek-flace-predict.vercel.app/telegram-webhook";
  try {
    const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ["message"]
      })
    });
    const result = await response.json();
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (!response.ok || !result.ok) {
      console.error("Telegram setWebhook failed", result);
      return res.status(502).send("<h2>Telegram connection failed</h2><p>Check the bot token in Vercel and try again.</p>");
    }
    return res.status(200).send("<h2>Telegram connected successfully!</h2><p>Open your bot in Telegram and send /start.</p>");
  } catch (error) {
    console.error(error);
    return res.status(502).send("Could not contact Telegram. Please try again.");
  }
}
