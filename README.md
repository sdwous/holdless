# HoldLess 📞

**The clinic line that never puts you on hold.** A real-time voice AI agent for community clinics and small service businesses: it picks up instantly, books appointments, requests prescription refills, cancels bookings, and — when you ask for a human — queues a callback with a reference number instead of hold music.

Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/) — **Track 1: The Voice AI Agent**, $30,000 pool (Track 1: $7,500 / $3,000), submit by **Mon 25 Jan 2027, 5:00 PM PT** (= Tue 26 Jan 2027, 08:00 WIB), winners announced 19 Feb 2027.

## Why this wins the "people actually want to talk to" brief
- **Real work, not a chatbot on a phone line**: bookings/refills/callbacks/cancellations are created by deterministic tools with reference numbers (BK-/RF-/CB-), confirmed by SMS, cancellable by replying `CANCEL`.
- **The LLM can never invent a booking.** State changes happen only in `src/agent.mjs` tools; an optional LLM (OpenAI / Anthropic / Gemini — bring your own) may only *rephrase* the tool-approved reply, and a fact-check rejects any rephrase that drops a reference, time or number. No key? Replies are deterministic, free and offline — the demo never dies on an API bill.
- **Natural call feel**: Twilio Conversation Relay owns STT/TTS/turn-taking; HoldLess streams reply tokens word-by-word so speech starts fast, handles barge-in/interruption events, DTMF keypad fallback ("say the number" also works by keypress), and an emergency path that routes to triage instead of chatting.
- **The human escape hatch is the product**: "human" → first in the callback queue + SMS + 15-minute promise. That's the anti-hold-music promise callers remember.

## Live demo
- **Judge dashboard + call simulator:** https://holdless.fcfs.workers.dev (Cloudflare Workers, same agent brain as the phone line)
- **Phone line:** number added once the Twilio promo account is upgraded (see `BROWSER-STEPS.md`); webhooks already live: `POST /voice`, `POST /sms`, `WS /relay` on the host above.

## Run it (zero dependencies, Node ≥ 18)
```bash
node server.mjs     # http://localhost:4180 — judge dashboard + call simulator (same agent brain)
npm test            # TwiML + full booking + human/emergency + Conversation Relay WebSocket smoke test
```
The simulator sends text turns to the exact agent the phone line uses, so judges without a phone can still verify real work being done (bookings appear live in the dashboard).

## Connect a real Twilio number
1. Get the $25 promo + upgrade first (Conversation Relay is not on trial accounts) — see `BROWSER-STEPS.md`. **Request by 22 Jan 2027; do it before the 23 Dec–4 Jan processing pause if possible.**
2. Deploy anywhere with a public HTTPS/WSS URL; set env from `.env.example` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `PUBLIC_BASE_URL`, optional one LLM key). The live host is a Cloudflare Worker: `node deploy/build-worker.mjs` bundles the same agent for Workers (KV-backed store/sessions); add the Twilio values as Worker secrets.
3. In Twilio Console → Phone Numbers → your number → Voice webhook: `POST {PUBLIC_BASE_URL}/voice`; Messaging webhook: `POST {PUBLIC_BASE_URL}/sms`.
4. Call the number. Webhook signatures are verified when `TWILIO_AUTH_TOKEN` is set.

## Architecture
```
Caller ──► Twilio number ──POST /voice──► TwiML <ConversationRelay url=wss://…/relay
                                              │  (Twilio: STT, TTS, turn-taking, interruption)
                              WS /relay ◄─────┘  setup / prompt / dtmf / interrupt events
                                └─► agent.mjs tools (book/refill/cancel/callback/emergency)
                                └─► llm.mjs optional rephrase (fact-checked) ──► streamed text tokens ──► Twilio speaks
                                └─► SMS confirmation via Twilio Messages API; inbound CANCEL via POST /sms
Judges ──► GET / dashboard + POST /api/simulate (same agent) · GET /api/state (work done)
```
Files: `server.mjs` (TwiML/WS/SMS/simulator), `src/agent.mjs` (tools+dialogue), `src/llm.mjs` (provider-agnostic phrasing), `src/ws.mjs` (zero-dep RFC 6455), `public/` (dashboard), `test/smoke.mjs`. MIT licensed.

## Honest limits
- Clinic data (slots/services) is a seeded demo set; production swaps `CLINIC` + store for the real booking/EHR API — the tool contract stays identical.
- In-memory store resets on restart (fine for judging; swap for SQLite/Postgres in production).
- English-first dialogue; Conversation Relay voice/language config is the extension point for Spanish/Indonesian.
