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
  const date = lagosDate();
  const params = new URLSearchParams({
    sportId: "sr:sport:1",
    marketId: SPORTY_MARKET_IDS.join(","),
    pageSize: "100",
    pageNum: "1",
    todayGames: "true",
    timeline: "24",
    _t: String(Date.now())
  });
  const payload = await sportyRequest("/factsCenter/pcUpcomingEvents?" + params.toString());
  const matches = flattenSportyFixtures(payload).filter((fixture) => {
    if (!fixture.start || fixture.status !== "Not start") return false;
    const fixtureDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date(fixture.start));
    return fixtureDate === date;
  });
  return { matches };
}

function formatMatches(matches) {
  if (!matches.length) return "No upcoming SportyBet football fixtures were found for today (WAT).";
  return matches.slice(0, 20).map((m, i) => {
    const time = m.start
      ? new Date(m.start).toLocaleTimeString("en-GB", {
          hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos"
        })
      : "TBC";
    return `${i + 1}. ${m.home || "Home"} vs ${m.away || "Away"}
   ${m.league || "Football"} • ${time} WAT`;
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
/safebet — build a form-screened multi-match accumulator (default target 3.00)
/safebet 5 today — target about 5.00 using only today’s games
/today — find today's safest form-supported single match and selection
/markets — browse common betting markets
/analyze Team A vs Team B — request a free rule-based match review
/slip — format selections into a SportyBet-style checklist
/help — show this guide

For a better free review, send /analyze followed by the match and any recent form, injuries or SportyBet odds you have. Missing information will be identified instead of invented.

I only prepare shareable betslips; I never place bets or guarantee wins. Booking codes depend on SportyBet availability. Bet responsibly and only stake what you can afford to lose.`;

async function analyzeMatch(chatId, input) {
  if (!input || input.length < 5) {
    return sendMessage(chatId,
      "Send the match like this:\n/analyze Arsenal vs Chelsea\n\nYou can also include recent results and the SportyBet odds you can see. This free review will only use information you provide or data the bot can verify."
    );
  }
  const hasOdds = /(?:odds?|@)\s*\d+(?:[.,]\d+)?/i.test(input);
  const hasForm = /(?:last\s*5|form|won|lost|drawn|\bW\s*[-/]\s*D\s*[-/]\s*L\b)/i.test(input);
  const hasTeamNews = /(?:injur|suspend|line.?up|absen|returning|team news)/i.test(input);
  const match = input.match(/^\s*(?:\/analyze\s+)?(.+?\s+vs\s+.+?)(?:\s*[;|,]\s*|$)/i);
  const requestedMatch = match ? match[1].trim() : input.trim();
  const checks = [
    hasForm ? "Recent form: details supplied; verify dates and competition." : "Recent form: not supplied or verified.",
    hasOdds ? "Odds: details supplied; recheck the live SportyBet price." : "SportyBet odds: not supplied or verified.",
    hasTeamNews ? "Team news: details supplied; confirm official lineups and availability." : "Injuries/lineups: not supplied or verified."
  ];
  return sendMessage(chatId,
    "📊 FREE MATCH REVIEW\n\nMatch: " + requestedMatch +
    "\n\nINFORMATION CHECK\n" + checks.map((item) => "• " + item).join("\n") +
    "\n\nRESEARCH GUIDANCE\n• Compare each team's recent home/away results, not just overall form.\n• Check goals scored and conceded, opponent strength, rest days and confirmed team news.\n• Compare the market price with the evidence; a shorter price is not proof that a selection is safe.\n\nCURRENT VERDICT\nInsufficient verified match data to recommend a selection or assign a probability. No pick has been invented.\n\nThis is a free rule-based checklist, not a live AI prediction. Send recent results and current SportyBet odds if you want the review to assess those details. Never stake money you cannot afford to lose."
  );
}

async function apiNinjasRequest(path) {
  if (!process.env.API_NINJAS_KEY) throw new Error("API Ninjas is not configured. Add API_NINJAS_KEY in Vercel.");
  const response = await fetch("https://api.api-ninjas.com/v1" + path, {
    headers: { "X-Api-Key": process.env.API_NINJAS_KEY, Accept: "application/json" }
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240);
    throw new Error("API Ninjas returned HTTP " + response.status + (detail ? ": " + detail : ""));
  }
  return response.json();
}
async function resolveNinjaTeamId(name) {
  const clubs = await apiNinjasRequest("/soccerclubs?team=" + encodeURIComponent(name));
  if (!Array.isArray(clubs) || !clubs.length) return null;
  const wanted = normalizeTeamName(name);
  const exact = clubs.find((club) => normalizeTeamName(club.name) === wanted);
  const partial = exact || clubs.find((club) => {
    const candidate = normalizeTeamName(club.name);
    return candidate && wanted && (candidate.includes(wanted) || wanted.includes(candidate));
  });
  return partial?.team_id || null;
}
function summarizeNinjaRecentMatches(matches, teamId) {
  const id = String(teamId || "");
  const recent = (Array.isArray(matches) ? matches : [])
    .filter((m) => m.status === "final" &&
      Number.isFinite(Number(m.home_score)) && Number.isFinite(Number(m.away_score)))
    // Match by the provider's stable team ID, not its display name. SportyBet
    // and API Ninjas often use different suffixes or spellings for the same club.
    .filter((m) => String(m.home_team?.team_id || "") === id || String(m.away_team?.team_id || "") === id)
    .sort((a, b) => new Date(b.start_time || b.date || 0) - new Date(a.start_time || a.date || 0))
    .slice(0, 5);
  if (recent.length < 3) return null;
  const games = recent.map((m) => {
    const home = String(m.home_team?.team_id || "") === id;
    const scored = Number(home ? m.home_score : m.away_score);
    const conceded = Number(home ? m.away_score : m.home_score);
    return { scored, conceded, result: scored > conceded ? "W" : scored === conceded ? "D" : "L" };
  });
  const totalScored = games.reduce((n, g) => n + g.scored, 0);
  const totalConceded = games.reduce((n, g) => n + g.conceded, 0);
  return {
    played: games.length,
    form: games.map((g) => g.result).join(""),
    points: games.reduce((n, g) => n + (g.result === "W" ? 3 : g.result === "D" ? 1 : 0), 0),
    scored: totalScored,
    conceded: totalConceded,
    scoredIn: games.filter((g) => g.scored > 0).length,
    concededIn: games.filter((g) => g.conceded > 0).length,
    cleanSheets: games.filter((g) => g.conceded === 0).length,
    failedToScore: games.filter((g) => g.scored === 0).length,
    underFour: games.filter((g) => g.scored + g.conceded < 4).length,
    averageScored: Number((totalScored / games.length).toFixed(2)),
    averageConceded: Number((totalConceded / games.length).toFixed(2))
  };
}
function normalizeTeamName(value) {
  return String(value || "").toLowerCase().replace(/\b(fc|afc|cf|sc|club|football club)\b/g, "").replace(/[^a-z0-9]/g, "");
}
async function footballDataRequest(path) {
  if (!process.env.FOOTBALL_DATA_TOKEN) throw new Error("Recent-form data is not configured. Add FOOTBALL_DATA_TOKEN in Vercel.");
  const response = await fetch("https://api.football-data.org/v4" + path, { headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_TOKEN } });
  if (!response.ok) throw new Error("Recent-form provider returned HTTP " + response.status);
  return response.json();
}
function findFootballDataTeam(directory, name) {
  const wanted = normalizeTeamName(name);
  const exact = directory.find((team) => [team.name, team.shortName, team.tla].some((v) => normalizeTeamName(v) === wanted));
  if (exact) return exact;
  const matches = directory.filter((team) => [team.name, team.shortName].some((v) => {
    const n = normalizeTeamName(v);
    return n.length >= 5 && wanted.length >= 5 && (n.includes(wanted) || wanted.includes(n));
  }));
  return matches.length === 1 ? matches[0] : null;
}
function summarizeRecentMatches(matches, teamId) {
  const recent = (matches || []).filter((m) => m.status === "FINISHED" && m.score?.fullTime?.home != null && m.score?.fullTime?.away != null)
    .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate)).slice(0, 5);
  if (recent.length < 3) return null;
  const games = recent.map((m) => {
    const home = Number(m.homeTeam?.id) === Number(teamId);
    const scored = Number(home ? m.score.fullTime.home : m.score.fullTime.away);
    const conceded = Number(home ? m.score.fullTime.away : m.score.fullTime.home);
    return { scored, conceded, result: scored > conceded ? "W" : scored === conceded ? "D" : "L" };
  });
  return {
    played: games.length, form: games.map((g) => g.result).join(""),
    points: games.reduce((n, g) => n + (g.result === "W" ? 3 : g.result === "D" ? 1 : 0), 0),
    scored: games.reduce((n, g) => n + g.scored, 0),
    conceded: games.reduce((n, g) => n + g.conceded, 0),
    scoredIn: games.filter((g) => g.scored > 0).length,
    underFour: games.filter((g) => g.scored + g.conceded < 4).length
  };
}
function assessSafeMarket(fixture, home, away) {
  const picks = [];
  const totalAverage = (home.scored + home.conceded + away.scored + away.conceded) / (home.played + away.played);
  for (const market of fixture.markets) {
    if (market.status !== 0) continue;
    for (const outcome of market.outcomes) {
      if (!outcome.active || !Number.isFinite(outcome.odds) || outcome.odds < 1.18 || outcome.odds > 1.85) continue;
      const label = (market.name + " " + outcome.name).toLowerCase();
      let support = 0, reason = "";
      if (/both teams|btts|gg\/ng/.test(label)) {
        if (/\byes\b|\bgg\b/.test(outcome.name.toLowerCase()) && home.scoredIn >= 4 && away.scoredIn >= 4) {
          support = 3; reason = "Both teams scored in at least 4 of their last 5 recorded matches.";
        } else if (/\bno\b|\bng\b/.test(outcome.name.toLowerCase()) && (home.scoredIn <= 2 || away.scoredIn <= 2)) {
          support = 3; reason = "At least one team scored in no more than 2 of its last 5 recorded matches.";
        }
      } else if (/over\/under|total goals/.test(label)) {
        if (/over\s*1[.,]5/.test(label) && totalAverage >= 2.4) {
          support = 2.5; reason = "Recent matches average at least 2.4 total goals across these teams.";
        } else if (/under\s*3[.,]5/.test(label) && home.underFour >= 4 && away.underFour >= 4) {
          support = 2.5; reason = "At least 4 of each team's last 5 recorded matches finished below 4 total goals.";
        }
      } else if (/double chance/.test(market.name.toLowerCase())) {
        const pick = outcome.name.toLowerCase().replace(/\s/g, "");
        if ((pick.includes("1x") || /home\/draw/.test(pick)) && home.points >= away.points + 3) {
          support = 2; reason = "The home side has at least 3 more points across the last 5 recorded matches.";
        } else if ((pick.includes("x2") || /draw\/away/.test(pick)) && away.points >= home.points + 3) {
          support = 2; reason = "The away side has at least 3 more points across the last 5 recorded matches.";
        }
      }
      if (support) picks.push({
        eventId: fixture.eventId, marketId: market.id, specifier: market.specifier, outcomeId: outcome.id,
        odds: outcome.odds, event: fixture.home + " vs " + fixture.away, market: market.name,
        outcome: outcome.name, reason, support, homeForm: home, awayForm: away
      });
    }
  }
  return picks.sort((a, b) => (b.support + 1 / b.odds) - (a.support + 1 / a.odds))[0] || null;
}
async function buildSafestTodayPick(chatId) {
  await sendMessage(chatId, "🛡️ Checking today's SportyBet fixtures for the strongest form-supported single pick. I will skip matches if the evidence cannot be verified…");
  try {
    const params = new URLSearchParams({
      sportId: "sr:sport:1", marketId: SPORTY_MARKET_IDS.join(","), pageSize: "100", pageNum: "1",
      todayGames: "true", timeline: "24", _t: String(Date.now())
    });
    const today = lagosDate();
    const fixtures = flattenSportyFixtures(await sportyRequest("/factsCenter/pcUpcomingEvents?" + params.toString()))
      .filter((f) => f.start > Date.now() + 120000 && f.status === "Not start" && f.eventId)
      .filter((f) => new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date(f.start)) === today)
      .filter((f) => f.markets.some((m) => m.status === 0 &&
        m.outcomes.some((o) => o.active && Number.isFinite(o.odds) && o.odds >= 1.18 && o.odds <= 1.85)))
      .sort((a, b) => a.start - b.start)
      .slice(0, 4);

    if (!fixtures.length) {
      return sendMessage(chatId, "📅 TODAY'S SAFEST PICK\n\nI couldn't find a suitable upcoming SportyBet fixture with available prices today. I won't invent a selection. Try again later.");
    }

    const cache = new Map();
    const getForm = async (name) => {
      const key = normalizeTeamName(name);
      if (!cache.has(key)) {
        try {
          const teamId = await resolveNinjaTeamId(name);
          if (!teamId) {
            cache.set(key, null);
            return null;
          }
          const data = await apiNinjasRequest("/soccermatches?team=" + encodeURIComponent(teamId));
          cache.set(key, summarizeNinjaRecentMatches(data, teamId));
        } catch (error) {
          console.warn("Recent form unavailable:", { team: name, error: String(error?.message || "unknown") });
          cache.set(key, null);
        }
      }
      return cache.get(key);
    };
    const ranked = [];
    let skipped = 0;
    for (const fixture of fixtures) {
      const home = await getForm(fixture.home);
      const away = await getForm(fixture.away);
      if (!home || !away) { skipped++; continue; }
      const pick = assessSafeMarket(fixture, home, away);
      if (pick) ranked.push({ ...pick, start: fixture.start, league: fixture.league });
    }
    ranked.sort((a, b) => (b.support + 1 / b.odds) - (a.support + 1 / a.odds));
    const best = ranked[0];
    if (!best) {
      const coverage = skipped
        ? "The recent-form provider could not verify enough team histories for today's shortlist."
        : "The available recent-form evidence did not strongly support any of the screened markets.";
      return sendMessage(chatId, "📅 TODAY'S SAFEST PICK\n\n" + coverage +
        "\n\nNo pick recommended. This is better than forcing a weak prediction. Try /safebet for a multi-match scan, or check again closer to kick-off.");
    }

    const time = new Date(best.start).toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos"
    });
    const combinedMessage = "🛡️ TODAY'S TOP FORM-SUPPORTED PICK\n\n" +
      "Match: " + best.event + "\nCompetition: " + (best.league || "Football") +
      "\nKick-off: " + time + " WAT\n\nRecommended market: " + best.market +
      "\nSelection: " + best.outcome + "\nCurrent SportyBet odds checked: " + best.odds.toFixed(2) +
      "\n\nWHY IT RANKED TOP\n• " + best.reason +
      "\n• Home team's last 5: " + best.homeForm.form + " (" + best.homeForm.points + " points)" +
      "\n• Away team's last 5: " + best.awayForm.form + " (" + best.awayForm.points + " points)" +
      "\n\nThis is the strongest pick found in the limited scan, not a verified guarantee or a statistical certainty. Recent-form coverage may be incomplete; injuries and confirmed lineups were not verified, and no public-picks feed is connected. Recheck the market and odds in SportyBet before deciding. No bet has been placed.";
    return sendMessage(chatId, combinedMessage);
  } catch (error) {
    console.error("Today's safest pick error:", error);
    return sendMessage(chatId, "📅 TODAY'S SAFEST PICK\n\nI couldn't verify today's fixtures and recent-form data: " +
      String(error?.message || "data unavailable").slice(0, 150) +
      ". No selection was recommended. Please try again later.");
  }
}

async function buildSafeBetTicket(chatId, target, options = {}) {
  const todayOnly = options.todayOnly === true;
  await sendMessage(chatId, "🛡️ SafeBet is checking SportyBet markets and each team's last 5 recorded matches" +
    (todayOnly ? " for today only" : " across upcoming fixtures") + "…");
  try {
    const params = new URLSearchParams({
      sportId: "sr:sport:1", marketId: SPORTY_MARKET_IDS.join(","), pageSize: "100", pageNum: "1",
      todayGames: todayOnly ? "true" : "false", timeline: todayOnly ? "24" : "168", _t: String(Date.now())
    });
    let fixtures = flattenSportyFixtures(await sportyRequest("/factsCenter/pcUpcomingEvents?" + params.toString()));
    const now = Date.now();
    fixtures = fixtures.filter((f) => f.start > now + 120000 && f.status === "Not start");
    if (todayOnly) {
      const today = lagosDate();
      fixtures = fixtures.filter((f) => f.start && new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date(f.start)) === today);
    }
    const shortlist = fixtures.filter((f) => f.markets.some((m) => m.status === 0 &&
      m.outcomes.some((o) => o.active && Number.isFinite(o.odds) && o.odds >= 1.18 && o.odds <= 1.85)))
      .sort((a, b) => a.start - b.start).slice(0, 4);
    if (shortlist.length < 2) return sendMessage(chatId, "I couldn't find at least two suitable upcoming matches. No SafeBet accumulator was created.");
    const cache = new Map();
    const getForm = async (name) => {
      const key = normalizeTeamName(name);
      if (!cache.has(key)) {
        try {
          const teamId = await resolveNinjaTeamId(name);
          if (!teamId) {
            cache.set(key, null);
            return null;
          }
          const data = await apiNinjasRequest("/soccermatches?team=" + encodeURIComponent(teamId));
          cache.set(key, summarizeNinjaRecentMatches(data, teamId));
        } catch (error) {
          console.warn("Recent form unavailable:", { team: name, error: String(error?.message || "unknown") });
          cache.set(key, null);
        }
      }
      return cache.get(key);
    };
    const assessed = [];
    let restrictedFormTeams = 0;
    for (const fixture of shortlist) {
      const home = await getForm(fixture.home);
      if (!home) { restrictedFormTeams++; continue; }
      const away = await getForm(fixture.away);
      if (!away) { restrictedFormTeams++; continue; }
      const pick = assessSafeMarket(fixture, home, away);
      if (pick) assessed.push(pick);
    }
    assessed.sort((a, b) => (b.support + 1 / b.odds) - (a.support + 1 / a.odds));
    const chosen = [];
    let combined = 1;
    for (const pick of assessed) {
      if (chosen.length >= 5 || chosen.some((p) => p.eventId === pick.eventId)) continue;
      if (combined * pick.odds > target * 1.15 && chosen.length >= 2) continue;
      chosen.push(pick); combined *= pick.odds;
      if (combined >= target) break;
    }
    if (chosen.length < 2) {
      const reason = restrictedFormTeams
        ? "Some teams are outside your football-data.org plan's accessible coverage."
        : "There was not enough recent-form evidence for the available fixtures.";
      return sendMessage(chatId, "I couldn't verify enough form-supported selections. " + reason + " No SafeBet accumulator was created. Try again with fixtures from the covered competitions or use /analyze for an individual match.");
    }
    const lines = chosen.map((p, i) => (i + 1) + ". " + p.event + "\n   " + p.market + ": " + p.outcome +
      " @ " + p.odds.toFixed(2) + "\n   Last 5: " + p.homeForm.form + " (home) / " + p.awayForm.form +
      " (away)\n   Evidence: " + p.reason).join("\n\n");
    const evidence = chosen.map((p) => ({
      match: p.event, market: p.market, selection: p.outcome, odds: p.odds,
      homeRecentForm: p.homeForm, awayRecentForm: p.awayForm, evidence: p.reason
    }));
    const aiReview = "Free rule-based review: every displayed leg met the code's recent-form screening rules. This is a simple heuristic, not machine-learning analysis. It does not assess injuries, confirmed lineups, head-to-head context or public betting sentiment. Review each leg manually.";
    return sendMessage(chatId, "🛡️ SAFEBET MULTI-MATCH REVIEW\n\nTarget: " + target.toFixed(2) +
      "\nEstimated combined odds from current SportyBet prices: " + (Math.round(combined * 100) / 100).toFixed(2) +
      "\nMatches: " + chosen.length + "\n\n" + lines + "\n\n🤖 AI REVIEW\n" + aiReview +
      "\n\n📣 Public picks/sentiment: no verified crowd-picks feed is connected, so I have not guessed what people are backing. SportyBet odds are bookmaker prices, not proof of public consensus." +
      "\n\n⚠️ Recent-form coverage depends on the data provider and may not cover every league. Odds can change. This is a risk-screened suggestion, not a safe or guaranteed bet. No wager has been placed.");
  } catch (error) {
    console.error("SafeBet accumulator error:", error);
    return sendMessage(chatId, "SafeBet couldn't verify the required recent-form data: " +
      String(error?.message || "data unavailable").slice(0, 160) +
      ". No accumulator was created. Check the football-data connection and try again.");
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
      "⚽ Welcome to Ziranek Flace Predict.\n\nI help you review football fixtures, compare betting markets and build form-screened SafeBet accumulators. No guaranteed wins.\n\nType your target odds, for example 10 odds. Add “today” to use only today’s games: 10 odds today.\n\nChoose a command below.",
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
  if (command === "/safebet" || /^safebet(?:\s|$)/i.test(rawText)) {
    const safeInput = command === "/safebet" ? argument : rawText.replace(/^safebet/i, "").trim();
    const target = parseTargetOdds(safeInput) || 3.0;
    const todayOnly = /\btoday\b/i.test(safeInput);
    return buildSafeBetTicket(chatId, target, { todayOnly });
  }
  if (command === "/markets" || rawText === "🎯 Betting Markets") return sendMessage(chatId, MARKET_GUIDE);
  if (rawText === "🛡️ SafeBet") return buildSafeBetTicket(chatId, 3.0, {});
  if (command === "/today" || rawText === "📅 Today's Fixtures") {
    return buildSafestTodayPick(chatId);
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
