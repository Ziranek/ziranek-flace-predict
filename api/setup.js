function reply(res, status, body, type = "text/html; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(body);
}

async function readForm(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return new URLSearchParams(raw);
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return reply(res, 200, `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Telegram</title>
<style>body{font-family:system-ui;max-width:440px;margin:48px auto;padding:20px;color:#17211b;background:#f6f8f6}main{background:white;padding:24px;border-radius:16px;box-shadow:0 8px 32px #0001}input,button{box-sizing:border-box;width:100%;padding:14px;margin-top:12px;border:1px solid #d8e0da;border-radius:10px;font-size:16px}button{background:#087b50;color:white;border:0;font-weight:700}</style></head>
<body><main><h2>Connect your Telegram bot</h2><p>Enter the webhook secret you saved in Vercel. It is checked on the server and is not displayed back to you.</p>
<form method="POST" action="/api/setup"><input name="secret" type="password" autocomplete="off" placeholder="TELEGRAM_WEBHOOK_SECRET" required><button type="submit">Connect Telegram</button></form></main></body></html>`);
  }
  if (req.method !== "POST") return reply(res, 405, "Method not allowed", "text/plain; charset=utf-8");
  const form = await readForm(req);
  const submittedSecret = form.get("secret") || "";
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET) {
    return reply(res, 500, "<h2>Missing Telegram environment variables in Vercel.</h2>");
  }
  if (!submittedSecret || submittedSecret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return reply(res, 401, "<h2>The secret did not match.</h2><p>Check the value saved in Vercel and try again.</p>");
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: "https://ziranek-flace-predict.vercel.app/telegram-webhook",
        secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ["message"]
      })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      console.error("Telegram setWebhook failed", result);
      return reply(res, 502, "<h2>Telegram connection failed.</h2><p>Check the bot token saved in Vercel.</p>");
    }
    return reply(res, 200, "<h2>Telegram connected successfully!</h2><p>Open your bot in Telegram and send /start.</p>");
  } catch (error) {
    console.error(error);
    return reply(res, 502, "<h2>Could not contact Telegram.</h2><p>Please try again.</p>");
  }
}
