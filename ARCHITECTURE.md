# HoldLess architecture (Devpost optional write-up — include it)

```
Caller ─► Twilio number ─POST /voice─► TwiML <ConversationRelay url="wss://host/relay"
                                            welcomeGreeting interruptible="any" dtmfDetection="true"/>
   Twilio owns: STT · TTS · turn-taking · barge-in/interruption · DTMF
        │  WS events: setup · prompt(voicePrompt) · dtmf · interrupt · error
        ▼
server.mjs ─► src/agent.mjs  deterministic dialogue + tools
        │       book / refill / cancel / callback / info / price / emergency→triage / human→callback queue
        │       every state change = a record with reference (BK-/RF-/CB-) in the store
        ├─► src/llm.mjs  OPTIONAL rephrase (OpenAI | Anthropic | Gemini, first key found)
        │       fact-check: references/times/numbers must survive verbatim, else deterministic reply is used
        │       6 s timeout → fallback; a live call never waits on the LLM
        ├─► streamed {type:"text", token, last} frames ─► Twilio speaks (low perceived latency)
        └─► Twilio Messages API: SMS confirmation; inbound POST /sms "CANCEL" cancels latest booking
Judges: GET / dashboard + POST /api/simulate (same agent) · GET /api/state (bookings/callbacks/refills)
Security: X-Twilio-Signature verified on /voice + /sms when TWILIO_AUTH_TOKEN set; keys only in server env.
```

## Design decisions judges should notice
1. **Tools own truth, LLM owns wording.** The model cannot create, move or invent a booking; it can only rephrase a tool-approved sentence, and the rephrase is rejected if any fact drops. With no LLM key the agent is fully functional and free — reliability first, flair second.
2. **Zero-dependency server** (including a hand-rolled RFC 6455 WebSocket layer for Conversation Relay): `node server.mjs` on a clean machine, `npm test` proves TwiML, a full booking, human/emergency routing and the relay protocol end-to-end.
3. **The escape hatch is the feature**: "human" yields a queued callback + reference + SMS, directly answering the brief ("agents people actually want to talk to" / no hold music).
4. **Same brain, two doors**: phone (Conversation Relay) and browser simulator share `agent.mjs`, so judging never depends on international dialling.
