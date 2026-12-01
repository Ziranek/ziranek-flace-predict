const TELEGRAM_API = () => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;

async function sendMessage(chatId, text, extra = {}) {
  const res = await fetch(`${TELEGRAM_API()}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...extra })
  });
  if (!res.ok) console.error("Telegram sendMessage failed:", await res.text());
}

async function getTodayMatches() {
  if (!process.env.FOOTBALL_DATA_TOKEN) {
    return { error: "Football data is not configured yet. The admin must add FOOTBALL_DATA_TOKEN in Vercel." };
  }
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const url = `https://api.football-data.org/v4/matches?dateFrom=${date}&dateTo=${date}`;
  const res = await fetch(url, {
    headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_TOKEN }
  });
  if (!res.ok) throw new Error(`Football data provider returned ${res.status}`);
  const data = await res.json();
  return { matches: data.matches || [] };
}

function formatMatches(matches) {
  if (!matches.length) return "No fixtures were returned for today. Try again later.";
  return matches.slice(0, 15).map((m, i) => {
    const date = m.utcDate
      ? new Date(m.utcDate).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })
      : "TBC";
    return `${i + 1}. ${m.homeTeam?.name || "Home"} vs ${m.awayTeam?.name || "Away"}\n   ${m.competition?.name || "Competition"} • ${date} WAT`;
  }).join("\n\n");
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id;
  const text = msg.text.trim();
  const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();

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
    } catch (err) {
      console.error(err);
      await sendMessage(chatId, "I couldn't retrieve fixtures right now. Please try again shortly.");
    }
    return;
  }

  await sendMessage(chatId, "I didn't recognise that command. Send /help to see what I can do.");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(200).send("Ziranek Flace Predict webhook is running.");
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers["x-telegram-bot-api-secret-token"] !== secret) {
    return res.status(401).send("Unauthorized");
  }
  try {
    await handleUpdate(req.body || {});
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(200).json({ ok: true });
  }
}
