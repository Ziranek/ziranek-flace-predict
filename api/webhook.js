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

Your football research and mixed-market betslip assistant.

Commands:
10 odds — build a mixed-market SportyBet ticket targeting 10.00 combined odds
10 odds today — use only today’s fixtures
/odds 10 today — same today-only option
/today — today's available fixtures
/markets — browse common betting markets
/analyze Team A vs Team B — request an AI match breakdown
/slip — format selections into a SportyBet-style checklist
/help — show this guide

For a better analysis, send /analyze followed by the match and any recent form, injuries or odds you have. Missing information will be identified instead of invented.

I only prepare shareable betslips; I never place bets or guarantee wins. Booking codes depend on SportyBet availability. Bet responsibly and only stake what you can afford to lose.`;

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
      "⚽ Welcome to Ziranek Flace Predict.\n\nI help you explore football fixtures, understand betting markets and request careful match breakdowns. No guaranteed wins and no fake booking codes.\n\nType your target odds, for example 10 odds. Add “today” to use only today’s games: 10 odds today.\n\nChoose a command below.",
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
  if (command === "/odds" || /^\d+(?:[.,]\d+)?$/.test(rawText) || /\b\d+(?:[.,]\d+)?\s*(?:odds|odd)\b/i.test(rawText) ||
      /\b(?:odds|odd)\s*\d+(?:[.,]\d+)?\b/i.test(rawText)) {
    const target = parseTargetOdds(command === "/odds" ? argument : rawText);
    if (!target) return sendMessage(chatId, "Send your target combined odds like this:\n10 odds\n/odds 10\n\nChoose a target from 1.20 to 1000.");
    const todayOnly = /\btoday\b/i.test(command === "/odds" ? argument : rawText);
    return buildAutomaticTicket(chatId, target, { todayOnly });
  }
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


// Broad set of SportyBet Nigeria football market IDs. Actual availability varies by fixture.
const SPORTY_MARKET_IDS = ["1", "10", "11", "18", "19", "20", "25", "26", "29", "36", "50", "51", "60", "68", "69", "70", "14", "548", "60100", "162", "166", "900300", "900301"];
const SPORTY_BASE = "https://www.sportybet.com";

function flattenSportyFixtures(payload) {
  const out = [];
  for (const tournament of payload?.data?.tournaments || []) {
    for (const event of tournament.events || []) {
      out.push({
        eventId: String(event.eventId || ""),
        home: String(event.homeTeamName || ""),
        away: String(event.awayTeamName || ""),
        league: String(tournament.name || tournament.categoryName || "Football"),
        start: Number(event.estimateStartTime || 0),
        status: String(event.matchStatus || "Not start"),
        markets: (event.markets || []).map((market) => ({
          id: String(market.id || ""),
          name: String(market.desc || market.name || market.id || "Market"),
          specifier: market.specifier == null ? null : String(market.specifier),
          status: Number(market.status ?? 0),
          outcomes: (market.outcomes || []).map((outcome) => ({
            id: String(outcome.id || ""),
            name: String(outcome.desc || ""),
            odds: Number(outcome.odds),
            active: Number(outcome.isActive ?? 1) === 1
          }))
        }))
      });
    }
  }
  return out;
}

async function sportyRequest(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(SPORTY_BASE + "/api/ng" + path, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Current-Country": "NG",
        Origin: SPORTY_BASE,
        Referer: SPORTY_BASE + "/ng/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        ...(options.headers || {})
      }
    });
    const responseText = await response.text();
    let body = null;
    try { body = responseText ? JSON.parse(responseText) : null; } catch { body = null; }
    if (!response.ok) {
      const detail = body?.innerMsg || body?.message || body?.msg || body?.bizMsg || body?.error?.message || "";
      const bizCode = body?.bizCode == null ? "" : String(body.bizCode);
      // Log only the upstream status and short diagnostic fields, never request headers or secrets.
      let safeRequestSelections = [];
      try {
        const requestBody = options.body ? JSON.parse(options.body) : null;
        if (Array.isArray(requestBody?.selections)) {
          safeRequestSelections = requestBody.selections.map((item) => ({
            eventId: item.eventId,
            marketId: item.marketId,
            specifier: item.specifier,
            outcomeId: item.outcomeId
          }));
        }
      } catch {}
      console.error("SportyBet rejected request:", {
        path,
        method: options.method || "GET",
        status: response.status,
        bizCode,
        message: String(detail).slice(0, 180),
        responseKeys: body && typeof body === "object" ? Object.keys(body).slice(0, 20) : [],
        requestBodyLength: typeof options.body === "string" ? options.body.length : 0,
        requestSelections: safeRequestSelections
      });
      throw new Error("SportyBet returned HTTP " + response.status +
        (detail ? ": " + String(detail).slice(0, 140) : ""));
    }
    if (!body || (body.bizCode != null && Number(body.bizCode) !== 10000)) {
      const detail = body?.message || body?.msg || "SportyBet returned an invalid response";
      console.error("SportyBet business response rejected:", {
        bizCode: body?.bizCode == null ? "" : String(body.bizCode),
        message: String(detail).slice(0, 180)
      });
      throw new Error(String(detail).slice(0, 140));
    }
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

function marketFamily(marketName, outcomeName) {
  const label = (String(marketName || "") + " " + String(outcomeName || "")).toLowerCase();
  if (/corner/.test(label)) return "corners";
  if (/both teams|\bbtts\b|gg\b|\bng\b/.test(label)) return "btts";
  if (/card|booking|yellow card|red card/.test(label)) return "cards";
  if (/over\/under|total goals|team goals|goals total|goal line/.test(label)) return "goals";
  if (/handicap|asian line|european handicap/.test(label)) return "handicap";
  if (/half.?time|1st half|first half|2nd half|second half/.test(label)) return "halves";
  if (/correct score|exact score|scorecast/.test(label)) return "correct-score";
  if (/shots|scorer|player|penalty|own goal/.test(label)) return "player-special";
  if (/double chance|draw no bet|1x2|match result|full.?time result|winner/.test(label)) return "result";
  return "other";
}

function chooseSportySelections(fixtures, target) {
  const now = Date.now();
  const candidates = [];
  for (const fixture of fixtures) {
    if (!fixture.eventId || !fixture.home || !fixture.away ||
        fixture.start <= now + 2 * 60 * 1000 || fixture.status !== "Not start") continue;
    for (const market of fixture.markets) {
      // Use every active market SportyBet actually returned, including markets
      // not present in our known-ID list. Availability is fixture-specific.
      for (const outcome of market.outcomes) {
        if (market.status !== 0 || !outcome.active || !outcome.id || !Number.isFinite(outcome.odds) ||
            outcome.odds < 1.15 || outcome.odds > 3.50) continue;
        const name = outcome.name.toLowerCase();
        if (!name) continue;
        const family = marketFamily(market.name, outcome.name);
        candidates.push({
          eventId: fixture.eventId,
          marketId: market.id,
          specifier: market.specifier,
          outcomeId: outcome.id,
          odds: outcome.odds,
          event: fixture.home + " vs " + fixture.away,
          league: fixture.league,
          start: fixture.start,
          market: market.name,
          outcome: outcome.name,
          family,
          // Avoid very long shots; this is a price/market-quality heuristic,
          // not a claim of statistical certainty or verified team-form modelling.
          impliedProbability: 1 / outcome.odds
        });
      }
    }
  }

  if (!candidates.length) return null;
  const logTarget = Math.log(target);
  let best = null;
  const maxLegs = Math.min(12, new Set(candidates.map((item) => item.eventId)).size);
  for (let count = 2; count <= maxLegs; count++) {
    const chosen = [];
    const remaining = [...candidates];
    const usedEvents = new Set();
    const familyCounts = new Map();
    let logProduct = 0;
    while (chosen.length < count && remaining.length) {
      const slotsLeft = count - chosen.length;
      const desired = (logTarget - logProduct) / slotsLeft;
      remaining.sort((a, b) => {
        const score = (item) => {
          const priceFit = Math.abs(Math.log(item.odds) - desired);
          const familyPenalty = (familyCounts.get(item.family) || 0) * 0.32;
          const duplicateMarketPenalty = chosen.some((pick) => pick.marketId === item.marketId) ? 0.08 : 0;
          // Favour selections with a stronger implied chance when price fit is similar.
          const probabilityPenalty = (1 - item.impliedProbability) * 0.10;
          return priceFit + familyPenalty + duplicateMarketPenalty + probabilityPenalty;
        };
        return score(a) - score(b);
      });

      let chosenIndex = remaining.findIndex((item) => !usedEvents.has(item.eventId));
      if (chosenIndex < 0) break;
      const next = remaining.splice(chosenIndex, 1)[0];
      chosen.push(next);
      usedEvents.add(next.eventId);
      familyCounts.set(next.family, (familyCounts.get(next.family) || 0) + 1);
      logProduct += Math.log(next.odds);
      for (let i = remaining.length - 1; i >= 0; i--) {
        if (remaining[i].eventId === next.eventId) remaining.splice(i, 1);
      }
    }
    if (chosen.length !== count) continue;
    const families = new Set(chosen.map((item) => item.family));
    const combined = Math.round(Math.exp(logProduct) * 100) / 100;
    const error = Math.abs(Math.log(combined / target));
    // Reward market variety, penalise one-family tickets, and avoid excessive legs.
    const diversityBonus = Math.min(families.size, 5) * 0.025;
    const score = error + count * 0.001 - diversityBonus;
    if (!best || score < best.score) best = { chosen: [...chosen], combined, score, error, families: [...families] };
  }
  return best;
}

function parseTargetOdds(text) {
  const cleaned = String(text || "").replace(/\btoday\b/gi, "").trim().replace(",", ".");
  const match = cleaned.match(/(?:^|\s)(\d+(?:\.\d+)?)(?:\s*(?:odds|odd|x))?\s*$/i) ||
    cleaned.match(/(?:odds|odd)\s*(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const target = Number(match[1]);
  return Number.isFinite(target) && target >= 1.2 && target <= 1000 ? target : null;
}

async function buildAutomaticTicket(chatId, target, options = {}) {
  const todayOnly = options.todayOnly === true;
  await sendMessage(chatId, "🔎 Scanning SportyBet Nigeria " + (todayOnly ? "today’s fixtures only" : "upcoming fixtures") + " for a target of " + target.toFixed(2) + " combined odds…");
  try {
    const params = new URLSearchParams({
      sportId: "sr:sport:1",
      marketId: SPORTY_MARKET_IDS.join(","),
      pageSize: "100",
      pageNum: "1",
      todayGames: todayOnly ? "true" : "false",
      timeline: todayOnly ? "24" : "168",
      _t: String(Date.now())
    });
    const raw = await sportyRequest("/factsCenter/pcUpcomingEvents?" + params.toString());
    let fixtures = flattenSportyFixtures(raw);
    if (todayOnly) {
      const today = lagosDate();
      fixtures = fixtures.filter((fixture) => {
        if (!fixture.start) return false;
        const fixtureDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(fixture.start));
        return fixtureDate === today;
      });
    }
    const best = chooseSportySelections(fixtures, target);
    if (!best?.chosen?.length) {
      return sendMessage(chatId, "I couldn't find enough eligible upcoming SportyBet markets right now. No booking code was created. Try again later.");
    }

    for (const selection of best.chosen) {
      const event = fixtures.find((item) => item.eventId === selection.eventId);
      const market = event?.markets.find((item) =>
        item.id === selection.marketId && item.specifier === selection.specifier && item.status === 0);
      const outcome = market?.outcomes.find((item) => item.id === selection.outcomeId);
      if (!event || event.start <= Date.now() || event.status !== "Not start" ||
          !outcome?.active || !Number.isFinite(outcome.odds)) {
        return sendMessage(chatId, "One of the selected markets changed during validation. No booking code was created. Please try again.");
      }
    }

    const bookingSelections = best.chosen.map((selection) => ({
      eventId: selection.eventId,
      marketId: selection.marketId,
      // SportyBet expects an empty string when a market has no specifier.
      specifier: selection.specifier || "",
      outcomeId: selection.outcomeId
    }));
    // Safe diagnostics: selection identifiers and labels only; no credentials or user data.
    console.error("SportyBet share request selections:", bookingSelections.map((item, index) => ({
      index,
      eventId: item.eventId,
      marketId: item.marketId,
      specifier: item.specifier,
      outcomeId: item.outcomeId,
      market: best.chosen[index].market,
      outcome: best.chosen[index].outcome,
      odds: best.chosen[index].odds,
      family: best.chosen[index].family
    })));
    const booked = await sportyRequest("/orders/share", {
      method: "POST",
      body: JSON.stringify({ selections: bookingSelections })
    });
    const data = booked?.data || {};
    const code = String(data.shareCode || "").trim();
    if (!code) {
      return sendMessage(chatId, "SportyBet did not return a booking code. The ticket was not confirmed. Please try again later.");
    }

    const legs = Array.isArray(data.outcomes) ? data.outcomes : [];
    const readLegOdds = (leg) => {
      const candidates = [
        leg?.odds,
        leg?.markets?.[0]?.outcomes?.[0]?.odds,
        leg?.market?.outcomes?.[0]?.odds,
        leg?.outcomes?.[0]?.odds
      ];
      for (const candidate of candidates) {
        const value = Number(candidate);
        if (Number.isFinite(value) && value > 1) return value;
      }
      return null;
    };
    const liveOdds = legs.map(readLegOdds);
    const actualCombined = legs.length === best.chosen.length && liveOdds.every((value) => value !== null)
      ? Math.round(liveOdds.reduce((product, value) => product * value, 1) * 100) / 100
      : null;
    const familyLabel = { corners: "Corners", btts: "GG/NG", cards: "Cards", goals: "Goals", handicap: "Handicap", halves: "Half markets", "correct-score": "Correct score", "player-special": "Player/special", result: "Match result", other: "Other" };
    const diversityLine = "Market mix: " + [...new Set(best.chosen.map((pick) => familyLabel[pick.family] || "Other"))].join(" • ");
    const lines = best.chosen.map((selection, index) =>
      (index + 1) + ". " + selection.event + "\n   " + selection.market + ": " + selection.outcome + " @ " + selection.odds.toFixed(2)
    ).join("\n\n");
    const shareUrl = String(data.shareURL || "").trim();
    const expiry = Number(data.deadline) > 0
      ? "\nCode expiry: " + new Date(Number(data.deadline)).toLocaleString("en-GB", { timeZone: "Africa/Lagos" }) + " WAT"
      : "";
    const mismatch = legs.length && legs.length !== best.chosen.length
      ? "\n⚠️ SportyBet returned " + legs.length + " of " + best.chosen.length + " requested selections. Check the code before using it."
      : "";
    const oddsLine = actualCombined
      ? "Combined odds from SportyBet returned leg prices: " + actualCombined.toFixed(2)
      : "⚠️ Final combined odds could not be verified from SportyBet response. Open the booking code in SportyBet and check the displayed total before using it.";
    return sendMessage(chatId,
      "🎟️ SPORTYBET BETSLIP PREPARED\n\nTarget odds: " + target.toFixed(2) + "\n" + oddsLine +
      "\nSelections: " + (legs.length || best.chosen.length) + "\n" + diversityLine + "\n\n" + lines +
      "\n\nBooking code: " + code + (shareUrl ? "\n\nOpen ticket: " + shareUrl : "") + expiry + mismatch +
      "\n\n⚠️ This is a prepared betslip only. No bet has been placed. Odds can change; review every leg and the final total in SportyBet before deciding whether to stake."
    );
  } catch (error) {
    console.error("Automatic SportyBet ticket error:", error);
    const message = error?.name === "AbortError"
      ? "SportyBet took too long to respond. No booking code was confirmed. Try again shortly."
      : "I couldn't complete the SportyBet ticket request: " + String(error?.message || "upstream error").slice(0, 180) + ". No code was confirmed.";
    return sendMessage(chatId, message);
  }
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
