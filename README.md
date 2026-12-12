<p align="center">
  <img src="brand/final/cali-logo-claro.png" alt="Cali" width="240">
</p>

<h1 align="center">Cali: the nutrition coach you text</h1>

<p align="center">
  <b>Cancel the calorie-tracking subscription. Just text Cali.</b><br>
  An iMessage agent built on <a href="https://onkeiki.com">Keiki</a> with nutrition and video data from <a href="https://monid.ai">Monid</a>.
</p>

<p align="center">
  <img alt="iMessage" src="https://img.shields.io/badge/iMessage-live-34C759?logo=imessage&logoColor=white">
  <img alt="Keiki" src="https://img.shields.io/badge/agent-Keiki-111111">
  <img alt="Monid" src="https://img.shields.io/badge/data-Monid-5B5BD6">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white">
  <img alt="Bun" src="https://img.shields.io/badge/tests-bun%20test-000000?logo=bun&logoColor=white">
</p>

---

## 📲 Try it now

Text this number from iMessage:

| Number | First message |
| --- | --- |
| **+1 (779) 625-1378** | `Hey I want to start tracking my calories and lose some weight (K-P27LFY)` |

`K-P27LFY` is the join code for Keiki's shared line. Send it once, in your first message, so the line routes you to Cali. After that, just talk.

**Demo video (42 s):** [demo/cali-demo.mp4](demo/cali-demo.mp4). Every reply in it is a real Cali answer; the chat is recreated for the edit.

## 💸 Why it exists

Calorie apps put the useful part (tracking, targets, meal plans) behind a monthly subscription, and you still have to open the app and fill in forms. Cali does that job in the app you already open fifty times a day.

| | Subscription calorie app | Cali |
| --- | --- | --- |
| Where it lives | Another app to install and open | Your Messages app |
| Logging a meal | Search a database, pick portions | "4 tacos al pastor and a coke", or a photo |
| Targets and plans | Behind a paywall | Included |
| Workouts | Separate app | Routines with YouTube links in the same chat |
| Cost to run | Monthly fee | About $0.02 per new food (cached forever), capped at $0.50 a day |

Built for the Keiki + Monid contest: "an iMessage agent that replaces a paid subscription".

## 🧪 Verified conversation

This is a real turn from the deployed agent (Keiki `talk_to_agent`, December 12, 2026). Cali's tools ran and it answered in about 8 seconds:

```
you:  Hey I want to start tracking my calories and lose some weight
cali: You're all set up! Your daily target is 2,317 kcal and 170 g protein
      to get you toward your 78 kg goal.
      Whenever you eat, just text me what you had or snap a photo and I'll
      log it for you. Have you had breakfast yet today?
```

## What it does

- **Sets your targets from your measurements.** Cali asks for your weight, height, age, activity and goal in a normal conversation. It then works out your daily calories and protein (Mifflin-St Jeor, adjusted for your goal).
- **Logs meals from a description.** "4 tacos al pastor and a coke" becomes ingredients with realistic grams. Values come from USDA FoodData Central through Monid, and Cali replies with what's left for the day plus one concrete tip.
- **Logs meals from a photo.** Text a picture of your plate. Keiki turns the photo into a description, and Cali estimates each food and portion, logs it, and replies with the calories and protein. It then asks you to correct it if a count was off. A nutrition label works too: Cali reads the per-serving numbers and asks how many servings you had.
- **Corrects mistakes.** "It was 3 eggs, not 2" re-logs the meal and fixes the day's total.
- **Adapts every week.** When you share your weight, Cali checks your real weekly trend and moves your target up or down.
- **Acts as a nutritionist.** It remembers your allergies, likes, diet, budget and cooking time, and writes recipes and meal plans that never include your allergens.
- **Keeps a shopping list.** Ingredients from a recipe go on the list with one "yes". You can tick off what you bought, remove items, or clear the list.
- **Writes workout routines with videos.** You ask for "20 min at home, beginner" or "leg day at the gym" and get sets, reps and rest. It finds YouTube videos through Monid and sends 2-3 links as plain text.
- **Shows progress.** Ask "how am I doing?" to see your streak, weekly calories and weight trend.

## Example chat

The chat runs in Spanish here; Cali replies in whatever language you write in.

```
you:  dame una rutina de pierna para el gym, soy principiante, 40 min
cali: Aquí tienes una rutina de pierna para el gimnasio perfecta para 40 minutos:
      1. Prensa de piernas - 3 series de 10-12 repeticiones
      2. Extensión de cuádriceps en máquina - 3 series de 12 repeticiones
      3. Curl de isquiotibiales - 3 series de 12 repeticiones
      4. Elevación de talones para gemelos - 3 series de 15 repeticiones
      Videos para guiarte:
      RUTINA DE PIERNAS para principiantes: https://www.youtube.com/watch?v=XoJ8-C-7Jro
      ...
```

## How it works

```
User (iMessage / Slack)
   │
Keiki agent  ── system prompt + 11 webhook tools (scripts/setup.ts)
   │  POST /tools/<name>?key=SECRET
Cloudflare Worker (src/worker.ts) ── state in one D1 row
   │
Monid ── USDA nutrition ($0.02, cached forever per food)
       └ YouTube search (free endpoint first, $0.00015 backup, cached per query)
```

- `src/coach.ts`: targets, weekly weight trend, adjustments, streaks. Pure math with no I/O.
- `src/cali.ts`: the tools the agent calls, plus the nightly summary.
- `src/nutrition.ts`: Monid client, USDA parsing, per-food cache and a daily spend cap.
- `src/videos.ts`: YouTube workout search through Monid.
- `src/server.ts`: the webhook handler, shared by local Bun and the Worker.
- `src/worker.ts`: Cloudflare Worker entry, D1 storage and a cron for the 21:00 summary.
- `scripts/setup.ts`: the agent's prompt and tool schemas, deployed through Keiki's API.

**Spend control.** Every food lookup is cached, including misses, so the same food is never paid twice. A daily cap (`MONID_DAILY_CAP_USD`, default $0.50) stops lookups once it's reached, and after that the agent's own estimate is used. Video search uses a free endpoint first.

**Feels like iMessage.** Replies are short blocks with emoji labels (🍽️ meal, 🔥 kcal, 💪 protein, 📊 what is left, 💡 tip, 🎥 videos), never one wall of text. Cali leaves a tapback on the meals it logs, and Keiki steering is on, so three quick texts ("comí tacos", "y una coca", "ah y un flan") get one answer.

**One model per turn.** Keiki's Maru routing (`features.auto`) is turned off for Cali. With it on, a fast front model and a worker split each turn: sometimes both sent a message, and the front sometimes answered without calling the tools (a food photo went unlogged). With it off, `google/gemini-3.8-flash` runs the whole turn: it calls the tools, then sends one reply. Re-running `scripts/setup.ts` keeps this setting.

## Run it

Requires [Bun](https://bun.sh).

```bash
bun test                      # 7 tests: targets, trends, streaks, parsing, cache, lists
```

Local server (state goes in `data/cali.json`):

```bash
TOOL_SECRET=... MONID_API_KEY=... bun start
```

Deploy to Cloudflare:

```bash
npx wrangler d1 create cali   # put the id in wrangler.jsonc
npx wrangler d1 execute cali --remote --command "CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)"
npx wrangler secret put TOOL_SECRET
npx wrangler secret put MONID_API_KEY
npx wrangler secret put KEIKI_API_KEY
npx wrangler deploy
```

Create or update the Keiki agent:

```bash
PUBLIC_URL=https://<your-worker>.workers.dev TOOL_SECRET=... KEIKI_API_KEY=... bun scripts/setup.ts
```

No keys live in this repo; they are all environment variables or Worker secrets.
