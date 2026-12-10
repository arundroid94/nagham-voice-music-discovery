# Nagham (نغم) AI — Voice-First Music Discovery

Build a voice-first music and podcast discovery web app with **Agora Conversational AI**. The user taps the mic and talks — *"play relaxing Arabic music for driving"*, *"make it more upbeat"*, *"open the first playlist"*, *"play the third song"* — and the UI updates and plays in real time, driven entirely by the conversation.

Nagham (نغم) is Arabic for *a sweet tone, melody, or musical note*. The demo is designed for Arabic-speaking markets: the voice companion can reply in Arabic or English, and the catalog is Arabic-first. The pattern applies to any audio or content platform that wants conversational discovery.

**Difficulty:** Intermediate · **Platform:** Web · **Stack:** Node.js, Express, plain HTML/CSS/JS

> **Language support:** speech input is recognized in **English and Arabic**. The speech recognizer (Agora ARES) is configured with `en-IN,ar-AE`, and the language model answers in the language the user speaks, with ElevenLabs speaking the reply. Details and the verification note are in [Speech recognition languages](#speech-recognition-languages).

## What you will learn

- Start and stop an Agora Conversational AI agent from a backend over the REST API.
- Join the agent's channel from the browser with the Agora RTC Web SDK and stream microphone audio.
- Plug a **custom LLM** (`llm.vendor: "custom"`) into the agent: Agora calls your OpenAI-compatible endpoint, you stream the response back.
- Use **tool calling** so the model never touches the UI directly. It calls structured tools (`discover`, `open_item`, `play_item`, `play_track`, `suggest_track`) and your backend turns those into UI actions.
- Push those UI actions to the browser over **Server-Sent Events (SSE)**, keyed by channel, while the spoken reply streams back through Agora as voice.
- Add a deterministic fallback so the UI stays in sync even if the model skips a tool call.

## How it works

```
Browser (mic in, agent voice out) ──RTC audio──►  Agora Conversational AI agent (cloud)
                                                    ASR: Agora ARES → LLM: your endpoint → TTS: ElevenLabs
                                                          │  llm.vendor = "custom"
                                                          ▼
                                        Your backend  POST /api/agora/llm   (OpenAI-compatible, streamed)
                                          → OpenAI decides a tool call (discover / open / play / suggest)
                                          → the tool runs against the JSON catalog
                                          → a structured UI action is pushed to the browser (SSE)
                                          → a short spoken confirmation is returned to the agent
Browser ◄── UI action (cards / open / play) over SSE ── your backend
```

Two channels carry two different things: the **voice** goes through Agora, and the **UI action** goes over SSE. Keeping them separate means the model only ever produces structured actions, and the front end renders them with its normal functions.

## Prerequisites

- Node.js 18 or later
- An Agora project with an **App ID**, **App Certificate**, and **Customer ID / Customer Secret** (REST key), with **Conversational AI** enabled
- An **OpenAI** API key
- An **ElevenLabs** API key and a voice ID
- A public HTTPS URL that points at your local server so Agora's cloud can call your LLM endpoint. For local development use [ngrok](https://ngrok.com): `ngrok http 3000`
- Five `.mp3` files for playback, with a license that lets you use them (see `public/audio/README.md`)
- Desktop Chrome with a microphone. Browsers only allow microphone access on `https` or `localhost`.
- `openssl` (or any tool that makes random strings) to create two secrets for [securing the server](#secure-the-server)

## Quickstart

1. Clone the repository and install dependencies.

   ```bash
   git clone https://github.com/arundroid94/nagham-voice-music-discovery.git
   cd nagham-voice-music-discovery
   npm install
   ```

2. Create your environment file and fill in the values.

   ```bash
   cp .env.example .env
   ```

   | Variable | Purpose |
   | --- | --- |
   | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | Agora project credentials, used to build RTC tokens |
   | `AGORA_CUSTOMER_ID`, `AGORA_CUSTOMER_SECRET` | REST credentials for the Conversational AI API (HTTP Basic auth) |
   | `OPENAI_API_KEY`, `OPENAI_MODEL` | The language model behind your custom LLM endpoint (default `gpt-4o-mini`) |
   | `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Text-to-speech voice |
   | `PUBLIC_BASE_URL` | The public `https` URL Agora uses to reach `/api/agora/llm` |
   | `USE_CUSTOM_LLM` | `true` to route the agent's LLM calls to your endpoint |
   | `DEMO_ACCESS_CODE` | Access code the browser must send to get tokens and start agents (at least 8 characters). Required when the server is exposed |
   | `LLM_AUTH_TOKEN` | Secret that Agora presents to `/api/agora/llm` (at least 24 characters). Required when `USE_CUSTOM_LLM=true` |
   | `MAX_AGENTS` | Optional cap on simultaneous voice sessions (default `5`) |
   | `ASR_LANGUAGE` | Optional. Speech recognition languages as comma-separated BCP-47 tags, no spaces (default `en-IN,ar-AE`) |

   Generate the two secrets with:

   ```bash
   openssl rand -hex 12   # use as DEMO_ACCESS_CODE
   openssl rand -hex 24   # use as LLM_AUTH_TOKEN
   ```

   Never commit `.env`. It is already in `.gitignore`.

3. Start a tunnel and copy its HTTPS URL into `PUBLIC_BASE_URL`.

   ```bash
   ngrok http 3000
   ```

4. Run the server.

   ```bash
   npm run dev
   ```

5. Open http://localhost:3000, tap the mic, enter your `DEMO_ACCESS_CODE` when prompted, allow microphone access, and talk in English or Arabic.

## Try it

| Say | What happens |
| --- | --- |
| "Play relaxing Arabic music for driving" | Matching playlists appear while Nagham confirms by voice |
| "Make it more upbeat, and add some Amr Diab" | The previous request is kept and the results refine |
| "Reply to me in Arabic, and show me sports podcasts" | Nagham answers in Arabic and podcast cards render |
| "Open the first playlist" | The playlist detail opens with its tracks |
| "Play the third song" | The mini player starts the track |

## Speech recognition languages

Nagham understands spoken **English and Arabic**. The speech recognizer is Agora ARES, and the languages are set in the agent configuration in `lib/agora.js`:

```json
"asr": { "language": "en-IN,ar-AE" }
```

`language` takes one or more BCP-47 tags in a single comma-separated string, with no spaces, as described in the [ARES documentation](https://docs.agora.io/en/ai/models/asr/ares). Here `en-IN` is English (India) and `ar-AE` is Arabic (United Arab Emirates). The value comes from the `ASR_LANGUAGE` environment variable, so you can change it without editing code, for example to `en-US,ar-AE`. See Agora's [supported languages](https://docs.agora.io/en/realtime-media/speech-to-text/reference/supported-languages#real-time-transcription) for the full list.

**How this was verified.** With `ASR_LANGUAGE=en-IN,ar-AE`, the agent started and was spoken to in English and in Arabic in the same running app, and both were recognized. This was a manual check in desktop Chrome, not an automated test.

Things to know:

- **Only the languages in the list are recognized.** To add another language, add its tag to `ASR_LANGUAGE`.
- **End of speech uses silence detection.** Agora's semantic end-of-speech detection works only for a single supported language, so with more than one language the agent uses voice-activity (silence) detection. This recipe already configures `vad`, with a 900 ms pause.
- **Arabic requests rely on the language model.** The catalog names, and the keyword fallback in `lib/agentTools.js` that recovers an action when the model skips a tool, are English. Arabic speech is understood by the model, which calls the same tools, but the fallback does not parse Arabic. If you build on this, add Arabic names and keywords to your catalog and fallback.
- **Reply voice.** ElevenLabs speaks the reply. Choose a voice and model (`eleven_flash_v2_5` here) that handle Arabic well.

## Secure the server

The demo is reachable from the internet (through ngrok or your domain), and it can start paid voice sessions on your Agora, OpenAI and ElevenLabs accounts. Without protection, anyone who finds the URL could mint tokens and run up your usage. The recipe includes three layers, all in `lib/security.js`:

| Layer | What it protects | How it works |
| --- | --- | --- |
| **Access code** | `GET /api/agora/token`, `POST /api/agora/start-agent`, `POST /api/agora/stop-agent`, `GET /api/agora/events` | The browser sends `DEMO_ACCESS_CODE` (header `x-demo-key`, or `?key=` for the SSE stream and the unload beacon, which can't set headers). The server compares it in constant time and returns `401` otherwise. The front end asks for the code once per tab. |
| **Bearer token** | `POST /api/agora/llm` (called by Agora's cloud) | The token in `LLM_AUTH_TOKEN` is passed to Agora as `llm.api_key`. For a custom LLM service, the Agora docs say to put authentication information in `api_key`. Agora sends it with each request and the endpoint rejects anything without it. A copy is also sent in an `X-Nagham-Token` header as a fallback. |
| **Limits and validation** | All of the above | A per-IP rate limit (60 requests a minute), a cap on simultaneous agents (`MAX_AGENTS`), strict checks on channel names, user ids and agent ids, and `stop-agent` only accepts agents this server started. |

The server also **fails closed**. It refuses to start if `PUBLIC_BASE_URL` is set (or `NODE_ENV=production`) without a `DEMO_ACCESS_CODE`, or if `USE_CUSTOM_LLM=true` without an `LLM_AUTH_TOKEN`. With no access code and no public URL, it listens on `127.0.0.1` only.

Notes for production:

- Serve the app over HTTPS, so the access code and token aren't sent in clear text.
- The access code is a shared secret, which is right for a demo. For a real product, replace it with per-user sign-in and issue short-lived session tokens.
- Keys in a query string can end up in proxy logs. If that matters, put the access check behind a session cookie instead.
- The rate limiter is in memory and per process. Use a shared store if you run several instances.
- `.env` holds your real keys. Never commit it, and rotate any key that was ever exposed.

## Project structure

```
server.js                 Express app: serves the front end and API routes
routes/agora.js           /auth-check, /token, /start-agent, /stop-agent, /events (SSE), /llm (custom LLM endpoint)
routes/catalog.js         Catalog endpoints used by the home page and detail views
lib/agora.js              RTC token generation, agent start/stop, agent configuration, system prompt
lib/security.js           Access code, LLM bearer token, rate limit, input validation, startup checks
lib/agentTools.js         The LLM tools and the deterministic fallback
lib/realtime.js           SSE hub that pushes UI actions to the browser by channel
lib/intent.js, fuzzy.js   Intent parsing and spelling-tolerant name matching
public/js/voice.js        RTC join, SSE listener, voice dock states
public/js/app.js          Cards, detail views, rendering
public/js/player.js       Queue-based audio player and mini player
data/                     Static JSON catalog (songs, playlists, artists, podcasts, genres, moods)
```

## Key pieces

**1. Start the agent.** `lib/agora.js` builds the agent configuration and starts it with `POST https://api.agora.io/api/conversational-ai-agent/v2/projects/{appId}/join`. Authentication is HTTP Basic with `base64(CustomerID:CustomerSecret)`. The agent's own RTC identity uses a wildcard token. The configuration sets ARES as the ASR, your endpoint as the LLM, and ElevenLabs as the TTS.

**2. Custom LLM endpoint.** With `llm.vendor` set to `custom`, Agora calls `PUBLIC_BASE_URL/api/agora/llm?channel=<channel>`. The route in `routes/agora.js` first checks the bearer token (see [Secure the server](#secure-the-server)), then forwards the conversation to OpenAI with the tool definitions, runs any tool call, and returns an OpenAI-compatible **streamed** (SSE) response.

**3. Tools, not DOM access.** `lib/agentTools.js` defines the tools. Each tool searches the catalog, pushes a structured action such as `show_results`, `open_detail` or `play_track` to the browser, and returns a short result the model can speak about.

**4. Push UI actions over SSE.** The browser opens `/api/agora/events?channel=<channel>&key=<access code>`. `lib/realtime.js` keeps one stream per channel and pushes each action to it.

**5. Reliability fallback.** If the model replies without calling a tool when it should have, the backend parses the user's transcript deterministically (play and open verbs, genre and mood terms) and runs the same tool. The UI therefore stays in step with what the agent said.

**6. Smooth playback.** When the user asks to play, the front end ends the voice session first and starts the song about a second later, with a short fade-in. This avoids the operating system lowering media volume while a call-style audio session is active.

## Customize it

- **Your own catalog.** Replace the files in `data/` with your content. Keep the same field names, or update `lib/catalog.js`.
- **Your own voice.** Change `ELEVENLABS_VOICE_ID` and the voice settings in `lib/agora.js`.
- **Persona and rules.** Edit `SYSTEM_PROMPT` in `lib/agora.js`.
- **A different model.** Set `OPENAI_MODEL`, or change the request in `routes/agora.js` to point at any OpenAI-compatible endpoint.
- **Spoken language input.** Set `ASR_LANGUAGE` in `.env` to the BCP-47 tags you want, comma-separated with no spaces (default `en-IN,ar-AE`). See [Speech recognition languages](#speech-recognition-languages).

## Troubleshooting

- **The agent starts but never responds.** Agora's cloud cannot reach your LLM endpoint. Check that `PUBLIC_BASE_URL` is the current public HTTPS URL, and that the tunnel is running.
- **The microphone does not start.** Use `http://localhost:3000` or an `https` URL, and allow the permission prompt.
- **A 401 or 403 from the agent API.** Re-check `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`, and confirm Conversational AI is enabled for the project.
- **Cards update but there is no voice, or the reverse.** The two channels are independent. Check the TTS key and voice ID for voice, and the SSE connection in the browser network tab for the UI.
- **The page keeps asking for the access code.** The code doesn't match `DEMO_ACCESS_CODE` in your `.env`. Restart the server after you change `.env`.
- **The server exits at startup with a `[security]` message.** A required secret is missing. Set `DEMO_ACCESS_CODE` and `LLM_AUTH_TOKEN` as described in [Secure the server](#secure-the-server).
- **The agent starts but never answers, and the server log shows `401` on `/api/agora/llm`.** `LLM_AUTH_TOKEN` changed after the agent started, or isn't set the same way on both sides. Restart the server and start a new session.
- **`429 Too many requests`.** You hit the rate limit or `MAX_AGENTS`. Wait a minute, or raise `MAX_AGENTS`.
- **Song volume is low right after playback starts.** Keep the end-session-then-play behavior in `public/js/voice.js`.

## Known limitations

- **Speech recognition covers the languages in `ASR_LANGUAGE`** (English and Arabic by default). The catalog names and the keyword fallback are English, so Arabic requests depend on the language model mapping them to the tools.
- Playback uses five audio files that you add yourself. Playlists and podcasts reuse them. The catalog is generated mock data.
- This version covers discovery through to playback. Wake word, always-on listening, and voice controls for pause, skip and volume are not included.
- It needs your own Agora, OpenAI and ElevenLabs credentials.
- The access code is a shared secret meant for demos, not per-user authentication.

## Resources

- [Agora Conversational AI documentation](https://docs.agora.io/en/ai/documentation-versions)
- [Agora Recipes](https://recipes.agora.io/)
