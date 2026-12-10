# Nagham AI — Voice-First Music Discovery

A web demo showcasing **Agora Conversational AI** in a music and podcast experience. Tap the mic, talk naturally — *"play relaxing Arabic music for driving"*, *"open Arabic Drive"*, *"play the third song"* — and the UI updates and plays in real time, driven entirely by conversation.

> Nagham AI is the product; **Nagham** is the voice companion. Built to demonstrate real-time, voice-first discovery powered by Agora's Conversational AI Engine.

**New here?** Follow the step-by-step guide in [RECIPE.md](./RECIPE.md).

---

## What it does

- **Voice discovery** — ask by mood, language, genre, activity, or artist.
- **Conversational refinement** — "make it Arabic", "show podcasts instead", with context carried across turns.
- **Drill-down** — open a playlist or podcast to see its tracks/episodes; play a specific one by name or position.
- **Suggest, then play** — ask for a recommendation and Nagham describes it and asks before playing.
- **Real playback** — plays local demo audio with a floating mini player.
- **Always-on voice dock** — idle / listening / thinking / speaking states, bottom-right.
- **Arabic-first feel** — Nagham can reply in Arabic on request.

---

## Tech stack

- **Backend:** Node.js + Express
- **Frontend:** plain HTML, CSS, JavaScript (no framework, no build step)
- **Voice:** Agora Conversational AI + Agora RTC Web SDK
- **ASR:** Agora ARES · **LLM:** OpenAI (via a custom LLM endpoint) · **TTS:** ElevenLabs
- **Data:** static JSON catalog (self-hosted cover images)

---

## Architecture

The catalog logic and UI are decoupled from the AI layer. The conversational agent understands speech and calls tools on our backend; those tools update the catalog UI.

```
Browser (RTC mic in, agent voice out)  ──audio──►  Agora Conversational AI agent (cloud)
                                                     ARES (ASR) → OpenAI (LLM) → ElevenLabs (TTS)
                                                            │  llm.vendor = "custom"
                                                            ▼
                                     Our backend  /api/agora/llm  (OpenAI-compatible, streamed)
                                       → OpenAI decides a tool call (discover / open / play / suggest)
                                       → tool runs against the catalog
                                       → pushes a structured UI action to the browser (SSE)
                                       → returns a short spoken confirmation to the agent
Browser  ◄── UI action (cards / open / play) over SSE ── our backend
```

Two channels: the **spoken reply** streams back through Agora as voice; the **UI action** reaches the browser over a lightweight SSE stream (`/api/agora/events`) so the existing render functions draw the result. The AI never manipulates the DOM directly — every action is a structured message.

---

## Project structure

```
project-root/
├── server.js                  # Express: serves frontend + API routes
├── package.json
├── .env                        # secrets (NOT committed)
├── .env.example                # placeholder env template
├── scripts/
│   ├── generate-catalog.js     # generates the JSON catalog into /data
│   ├── download-images.js      # (optional helper) bulk image download
│   └── localize-images.js      # downloads catalog covers to /public/images and rewrites data
├── data/                       # generated catalog (committed so the app runs out of the box)
│   ├── songs.json  playlists.json  artists.json  podcasts.json  genres.json  moods.json
├── lib/
│   ├── catalog.js              # loads JSON + card/detail builders
│   ├── intent.js               # keyword intent parser, command parser, fuzzy helpers
│   ├── fuzzy.js                # spelling-tolerant matching (Levenshtein)
│   ├── agentTools.js           # LLM tools (discover/open/play/suggest) + deterministic fallback
│   ├── realtime.js             # SSE hub (push UI actions to the browser by channel)
│   └── agora.js                # token generation + start/stop agent + agent config
├── routes/
│   ├── catalog.js              # /api/catalog/* endpoints
│   └── agora.js                # token, start/stop agent, SSE events, custom LLM endpoint
└── public/
    ├── index.html
    ├── css/styles.css
    ├── images/                 # self-hosted cover images
    ├── audio/                  # 5 demo mp3 files (you provide these)
    └── js/ (api.js, player.js, voice.js, app.js)
```

---

## Prerequisites

- Node.js 18+
- An **Agora** project with: App ID, App Certificate, Customer ID + Secret, and **Conversational AI** enabled
- An **OpenAI** API key
- An **ElevenLabs** API key and a voice ID
- **ngrok** (for local dev, so Agora's cloud can reach your custom-LLM endpoint) — or a public server
- 5 short `.mp3` files for demo playback, which you add yourself (see `public/audio/README.md`)

---

## Environment variables

Copy `.env.example` to `.env` and fill in:

```bash
AGORA_APP_ID=
AGORA_APP_CERTIFICATE=
AGORA_CUSTOMER_ID=
AGORA_CUSTOMER_SECRET=

OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini

ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=

# Public https base URL the Agora agent uses to reach the custom LLM endpoint.
# Local dev: your ngrok URL. Production: your domain.
PUBLIC_BASE_URL=
USE_CUSTOM_LLM=true

# Security (required when the server is exposed through a public URL)
DEMO_ACCESS_CODE=      # openssl rand -hex 12
LLM_AUTH_TOKEN=        # openssl rand -hex 24
MAX_AGENTS=5           # optional
ASR_LANGUAGE=en-IN,ar-AE   # speech recognition languages (optional)
```

`.env` is gitignored — never commit real keys.

---

## Setup & run (local)

```bash
# 1. install
npm install

# 2. add 5 demo audio files
#    see public/audio/README.md for the five file names

# 3. generate the catalog, then self-host the cover images (one time, while online)
node scripts/generate-catalog.js
node scripts/localize-images.js

# 4. expose your localhost so Agora can reach the custom LLM endpoint
ngrok http 3000
#    copy the https URL into .env as PUBLIC_BASE_URL, keep USE_CUSTOM_LLM=true

# 5. run
npm run dev
```

Open http://localhost:3000, click the mic, enter your `DEMO_ACCESS_CODE` when asked, allow the microphone, and talk to Nagham in English or Arabic.

> Note: after running `localize-images.js`, the catalog is "baked" with local image paths. Don't re-run `generate-catalog.js` without re-running `localize-images.js` afterward, or covers revert to remote URLs.

---

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/catalog/home` | Homepage sections |
| GET | `/api/catalog/:type` | Full list of a type (playlists, artists, podcasts, genres, moods, songs) |
| GET | `/api/catalog/detail/:type/:id` | A playlist/podcast with its tracks, or a genre/mood with its playlists |
| GET | `/api/agora/auth-check` | Verifies the access code (browser routes below need it) |
| GET | `/api/agora/token` | RTC token for the browser user |
| POST | `/api/agora/start-agent` | Start a Conversational AI agent in a channel |
| POST | `/api/agora/stop-agent` | Stop a running agent |
| GET | `/api/agora/events` | SSE stream of UI actions to the browser |
| POST | `/api/agora/llm` | Custom LLM endpoint called by Agora (OpenAI + tools). Requires the `LLM_AUTH_TOKEN` bearer token, not the access code |
| GET | `/api/health` | Health check |

---

## Deployment (summary)

Runs on a small server (e.g. an EC2 `t3.small`) behind **Caddy** for automatic HTTPS, managed by **PM2**:

1. Point a domain's A record at the server's static IP.
2. On the server: install Node + Caddy, clone the repo, `npm install`, create `.env` (with `PUBLIC_BASE_URL` = your https domain), `pm2 start server.js`.
3. Caddy reverse-proxies `443 → localhost:3000` and issues a Let's Encrypt certificate automatically.

HTTPS is required — browsers only allow microphone access over a secure context, and Agora's cloud must reach the custom-LLM endpoint over https.

To ship updates: `git pull && pm2 restart <name>` on the server. Don't run `generate-catalog.js` on the server (the committed `data/` already has local image paths).

---

## Security

The server can start paid voice sessions, so it is protected when exposed: an access code for the browser routes, a bearer token (`llm.api_key`) for the custom LLM endpoint, per-IP rate limiting, a cap on concurrent agents, and strict input validation. It refuses to start if a required secret is missing. Details are in [RECIPE.md](./RECIPE.md#secure-the-server).

---

## Notes & limitations

- **Speech input:** English and Arabic are recognized (`ASR_LANGUAGE=en-IN,ar-AE`, Agora ARES). The catalog names and keyword fallback are English, so Arabic requests rely on the language model mapping them to the tools. See [RECIPE.md](./RECIPE.md#speech-recognition-languages).
- **Playback:** 5 demo songs; playlists/podcasts reuse them.
- **Reliability:** the LLM drives tools; a deterministic parser on the transcript recovers actions if the model skips a tool call, so the UI stays in sync.
- **Scope:** this is a Phase-1 demo focused on discovery → playback via conversation.

---

## License

MIT. See [LICENSE](./LICENSE).

---

## Credits

Built as a demonstration of **Agora Conversational AI**. Uses OpenAI for the language model and ElevenLabs for text-to-speech.
