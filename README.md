# Ziranek Flace Predict — Telegram football research bot

A separate Telegram football bot starter. The bot supports `/start`, `/help`, `/today`, `/markets`, `/analyze`, and `/slip`. Fixtures come from football-data.org; AI match breakdowns require `OPENAI_API_KEY`.

## Important limits

- It does **not** create or invent SportyBet booking codes.
- A valid SportyBet code requires a supported, verified betslip creation/share mechanism. Do not rely on undocumented endpoints or claim a code works until tested in SportyBet.
- AI match breakdowns are explanatory, not guaranteed predictions. They must not invent current form, injuries, lineups, odds or statistics that were not supplied or verified.
- The market guide is a broad reference. SportyBet's actual market availability varies by event and account. The slip helper formats text only; it does not submit bets or create booking codes.
- Live SportyBet odds, full worldwide fixture coverage, player props and verified booking-code creation require appropriate data access and/or an authorized SportyBet integration.
- football-data.org competition coverage and rate limits depend on the account plan.

## 1. Secure the Telegram bot token

A bot token was exposed in a chat. In [@BotFather](https://t.me/BotFather), use `/revoke` for that bot and generate a fresh token. Never put the token in source code or a public GitHub repository.

## 2. Deploy to Vercel

1. Import this repository into Vercel as a **new project** named `ziranek-flace-predict`.
2. Add these Environment Variables (Production, Preview and Development as appropriate):
   - `TELEGRAM_BOT_TOKEN` — the newly generated BotFather token
   - `FOOTBALL_DATA_TOKEN` — API token from https://www.football-data.org/client/register
   - `OPENAI_API_KEY` — required to enable AI match breakdowns. Create an API key in your OpenAI developer account and save it only as a Vercel Environment Variable.
   - `OPENAI_MODEL` — optional model name; defaults to `gpt-4.1-mini`.
   - `TELEGRAM_WEBHOOK_SECRET` — a long random secret you create, using letters, numbers, underscores or hyphens
3. Deploy or redeploy after adding variables.

## 3. Set the Telegram webhook

After deployment, open this URL in a browser, replacing the placeholders:

`https://api.telegram.org/bot<YOUR_NEW_TOKEN>/setWebhook?url=https://<YOUR-VERCEL-DOMAIN>/telegram-webhook&secret_token=<YOUR_WEBHOOK_SECRET>`

Keep the token and secret private.

## 4. Test

Open your Telegram bot and send `/start`, then `/today`.

## Next development phase

1. Add a licensed football data and odds provider with worldwide competition coverage and live market prices.
2. Build transparent statistical analysis (recent form, home/away performance, goals, and injuries where data is available).
3. Backtest probability estimates and show uncertainty rather than unsupported confidence percentages.
4. Investigate an authorized SportyBet booking-code workflow. Until verified, show selections as text and clearly label them **not a booking code**.
5. Add admin-only controls, rate limits, logging and user privacy controls.
