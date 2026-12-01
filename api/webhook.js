const TELEGRAM_API = () => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function reply(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

async function sendMessage(chatId, text, extra = {}) {
  const response = await fetch(`${TELEGRAM_API()}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...extra })
  });
  if (!response.ok) console.error("Telegram sendMessage failed:", await response.text());
}

async function getTodayMatches() {
  if (!process.env.FOOTBALL_DATA_TOKEN) {
    return { error: "Football data is not configured yet. The admin must add FOOTBALL_DATA_TOKEN in Vercel." };
  }
  const date = new Date().toISOString().slice(0, 10);
  const url = `https://api.football-data.org/v4/matches?dateFrom=${date}&dateTo=${date}`;
  const response = await fetch(url, { headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_TOKEN } });
  if (!response.ok) throw new Error(`Football data provider returned ${response.status}`);
  const data = await response.json();
  return { matches: data.matches || [] };
}

function formatMatches(matches) {
  if (!matches.length) return "No fixtures were returned for today. Try again later.";
  return matches.slice(0, 15).map((m, i) => {
    const time = m.utcDate
      ? new Date(m.utcDate).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })
      : "TBC";
    return `${i + 1}. ${m.homeTeam?.name || "Home"} vs ${m.awayTeam?.name || "Away"}\n   ${m.competition?.name || "Competition"} • ${time} WAT`;
  }).join("\n\n");
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id;
  const command = msg.text.trim().split(/\\s+/)[0].split("@")[0].toLowerCase();

  if (command === "/start") {
    await sendMessage(chatId,
      "⚽ Welcome to Ziranek Flace Predict — your football research assistant.\n\n" +
      "I help you review fixtures and understand match factors. I do not guarantee wins or place bets.\n\n" +
      "Commands:\n/today — today's available fixtures\n/help — how to use the bot\n\n" +
      "SportyBet booking codes are never fabricated. A valid code can only be shared after a supported betslip-creation flow is available and verified."
    );
    return;
  }
  if (command === "/help") {
    await sendMessage(chatId,
      "Use /today to view fixtures.\n\n" +
      "This first version lists fixtures from the connected data provider. Match probabilities, odds and booking codes will only be shown when reliable data and a supported integration are configured. Always verify details on SportyBet and gamble responsibly."
    );
    return;
  }
  if (command === "/today") {
    await sendMessage(chatId, "Checking today's fixtures…");
    try {
      const result = await getTodayMatches();
      if (result.error) return sendMessage(chatId, result.error);
      await sendMessage(chatId, "📅 TODAY'S FIXTURES (WAT)\n\n" + formatMatches(result.matches));
    } catch (error) {
      console.error(error);
      await sendMessage(chatId, "I couldn't retrieve fixtures right now. Please try again shortly.");
    }
    return;
  }
  await sendMessage(chatId, "I didn't recognise that command. Send /help to see what I can do.");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return reply(res, 200, "Ziranek Flace Predict webhook is running.", "text/plain; charset=utf-8");
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers["x-telegram-bot-api-secret-token"] !== secret) {
    return reply(res, 401, "Unauthorized", "text/plain; charset=utf-8");
  }
  try {
    const update = await readJson(req);
    await handleUpdate(update);
    return reply(res, 200, { ok: true });
  } catch (error) {
    console.error(error);
    return reply(res, 200, { ok: true });
  }
}
