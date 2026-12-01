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

async function telegram(method, payload) {
  const response = await fetch(`${TELEGRAM_API()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    console.error(`Telegram ${method} failed:`, result);
    throw new Error(`Telegram API ${method} failed`);
  }
  return result;
}

async function sendMessage(chatId, text, extra = {}) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...extra
  });
}

function lagosDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function getTodayMatches() {
  if (!process.env.FOOTBALL_DATA_TOKEN) {
    return { error: "Fixture data is not configured. The admin must add FOOTBALL_DATA_TOKEN in Vercel." };
  }
  const date = lagosDate();
  const url = `https://api.football-data.org/v4/matches?dateFrom=${date}&dateTo=${date}`;
  const response = await fetch(url, {
    headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_TOKEN }
  });
  if (!response.ok) throw new Error(`Football data provider returned ${response.status}`);
  const data = await response.json();
  return { matches: data.matches || [] };
}

function formatMatches(matches) {
  if (!matches.length) return "No fixtures were returned for today. Coverage depends on the connected data provider.";
  return matches.slice(0, 20).map((m, i) => {
    const time = m.utcDate
      ? new Date(m.utcDate).toLocaleTimeString("en-GB", {
          hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos"
        })
      : "TBC";
    return `${i + 1}. ${m.homeTeam?.name || "Home"} vs ${m.awayTeam?.name || "Away"}
   ${m.competition?.name || "Competition"} • ${time} WAT`;
  }).join("\n\n");
}

const MARKET_GUIDE = `⚽ SPORTYBET MARKET GUIDE

1X2 & RESULT
• Home win • Draw • Away win
• Double chance: 1X • X2 • 12
• Draw No Bet: Home • Away
• Winning margin • Match winner
• To win either half • Team to win both halves

GOALS
• Over/Under 0.5, 1.5, 2.5, 3.5, 4.5
• Both Teams To Score (Yes/No)
• Team total goals
• First team to score • Last team to score
• Exact total goals • Goal bands
• Clean sheet: Home • Away
• Win to nil: Home • Away
• Odd/Even total goals

HALF & TIME
• Half-time result (1X2)
• Half-time double chance
• Half-time over/under goals
• Second-half result
• Second-half over/under
• Half-time/full-time
• Goal in both halves
• Most goals in a half

HANDICAPS
• Asian handicap
• European handicap
• 3-way handicap
• Goal handicap / winning margin

CORNERS & CARDS
• Total corners over/under
• Home/away corners
• First-half corners
• Corner handicap
• Total cards over/under
• Team cards
• Red card shown (where offered)

PLAYER & SPECIAL MARKETS
• Anytime / first / last goalscorer
• Player shots / shots on target
• Player to be booked
• Penalty awarded / missed
• Own goal
• Exact score / correct score
• Scorecast and other specials (where offered)

Important: this is a broad market reference, not a promise that every market is available for every match or account. SportyBet's actual market list and names can vary by event, country and time. Player props and special markets require reliable player/team data. Always confirm the exact selection and odds inside SportyBet.`;

const HELP_TEXT = `🤖 ZIRANEK FLACE PREDICT

Your football research and betslip assistant.

Commands:
/today — today's available fixtures
/markets — browse common betting markets
/analyze Team A vs Team B — request an AI match breakdown
/slip — format selections into a SportyBet-style checklist
/help — show this guide

For a better analysis, send /analyze followed by the match and any recent form, injuries or odds you have. Missing information will be identified instead of invented.

I do not place bets, guarantee wins, or create fake SportyBet booking codes. Bet responsibly and only stake what you can afford to lose.`;

async function analyzeMatch(chatId, input) {
  if (!input || input.length < 5) {
    return sendMessage(chatId,
      "Send the match like this:\n/analyze Arsenal vs Chelsea\n\nFor a more useful breakdown, add recent form, injuries and the odds you can see in SportyBet."
    );
  }
  if (!process.env.OPENAI_API_KEY) {
    return sendMessage(chatId,
      "The AI analysis engine is not connected yet. The admin needs to add OPENAI_API_KEY in Vercel Environment Variables, then redeploy. Never send the API key in Telegram or this chat."
    );
  }

  await sendMessage(chatId, "🧠 Analysing the match request. I will separate known information from assumptions…");
  const systemPrompt = `You are Ziranek Flace Predict, a careful football research assistant for users who may use SportyBet.
Be analytical, concise, transparent and conservative. Never claim a bet is safe, guaranteed, fixed, or certain.
The user has supplied only the text below; you do not have verified live access to current fixtures, injuries, lineups, recent results, or SportyBet odds unless they explicitly include them. Never invent those facts, statistics, odds, player availability, or market prices.
If key information is missing, say so clearly and lower confidence. Do not manufacture numerical probabilities. You may give a qualitative lean only when justified by supplied facts.
Organise the answer as: Match requested; information available; key factors to verify; possible lower-risk market types to research (not a betting instruction); markets that are too uncertain; confidence (Low/Medium only, with reason); SportyBet checklist.
Explain that SportyBet market availability varies. Never generate or claim to generate a booking code. Encourage responsible gambling.`;

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        temperature: 0.2,
        max_tokens: 750,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: input }
        ]
      })
    });
    const result = await response.json();
    if (!response.ok) {
      console.error("AI analysis request failed:", result?.error?.message || response.status);
      return sendMessage(chatId, "The AI service could not complete this analysis. Please try again later.");
    }
    const answer = result.choices?.[0]?.message?.content?.trim();
    if (!answer) return sendMessage(chatId, "I couldn't produce an analysis this time. Please try again.");
    return sendMessage(chatId, answer.slice(0, 3900));
  } catch (error) {
    console.error("AI analysis error:", error);
    return sendMessage(chatId, "The analysis service is temporarily unavailable. Please try again shortly.");
  }
}

function formatSlip(input) {
  const selections = input.split(/\n|;/).map((item) => item.trim()).filter(Boolean).slice(0, 20);
  if (!selections.length) {
    return "Send selections after /slip, one per line or separated by semicolons.\n\nExample:\n/slip\nArsenal — Double Chance 1X\nReal Madrid — Over 1.5 Goals\nInter — Both Teams To Score: No";
  }
  return "🧾 SPORTYBET SLIP CHECKLIST\n\n" +
    selections.map((selection, index) => `${index + 1}. ${selection}`).join("\n") +
    "\n\nStatus: Text checklist only — NOT a SportyBet booking code. Add and verify each market manually in the official SportyBet app. Check odds, match time and selection names before confirming.";
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id;
  const rawText = msg.text.trim();
  const command = rawText.split(/\s+/)[0].split("@")[0].toLowerCase();
  const argument = rawText.slice(rawText.split(/\s+/)[0].length).trim();

  if (command === "/start" || rawText === "🏠 Main Menu") {
    await sendMessage(chatId,
      "⚽ Welcome to Ziranek Flace Predict.\n\nI help you explore football fixtures, understand betting markets and request careful match breakdowns. No guaranteed wins and no fake booking codes.\n\nChoose a command below.",
      {
        reply_markup: {
          keyboard: [
            [{ text: "📅 Today's Fixtures" }, { text: "🧠 Analyse a Match" }],
            [{ text: "🎯 Betting Markets" }, { text: "🧾 Build Slip" }],
            [{ text: "ℹ️ Help" }]
          ],
          resize_keyboard: true
        }
      }
    );
    return;
  }

  if (command === "/help" || rawText === "ℹ️ Help") return sendMessage(chatId, HELP_TEXT);
  if (command === "/markets" || rawText === "🎯 Betting Markets") return sendMessage(chatId, MARKET_GUIDE);
  if (command === "/today" || rawText === "📅 Today's Fixtures") {
    await sendMessage(chatId, "Checking today's available fixtures…");
    try {
      const result = await getTodayMatches();
      if (result.error) return sendMessage(chatId, result.error);
      return sendMessage(chatId, "📅 TODAY'S FIXTURES (WAT)\n\n" + formatMatches(result.matches));
    } catch (error) {
      console.error(error);
      return sendMessage(chatId, "I couldn't retrieve fixtures right now. Please try again shortly.");
    }
  }
  if (command === "/analyze" || rawText === "🧠 Analyse a Match") {
    return analyzeMatch(chatId, argument);
  }
  if (command === "/slip" || rawText === "🧾 Build Slip") {
    return sendMessage(chatId, formatSlip(argument));
  }
  if (rawText.includes(" vs ") || rawText.includes(" VS ")) {
    return analyzeMatch(chatId, rawText);
  }
  return sendMessage(chatId, "I didn't recognise that request. Send /help to see the available commands.");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return reply(res, 200, "Ziranek Flace Predict webhook is running.", "text/plain; charset=utf-8");
  }
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers["x-telegram-bot-api-secret-token"] !== secret) {
    return reply(res, 401, "Unauthorized", "text/plain; charset=utf-8");
  }
  try {
    const update = await readJson(req);
    await handleUpdate(update);
    return reply(res, 200, { ok: true });
  } catch (error) {
    console.error("Webhook processing error:", error);
    return reply(res, 200, { ok: true });
  }
}
