# Twilio Voice AI — Devpost submission fields (copy-paste ready)
Deadline: **Mon 25 Jan 2027, 5:00 PM PT / 8:00 PM ET** (= Tue 26 Jan 2027, 08:00 WIB). Required: working agent (Conversation Relay/Agent Connect/Media Streams/SIP), text description, **public repo with open-source license visible at top**, **public YouTube demo <3:00**, testing phone number or outbound-call trigger (+ login creds if gated). Keep the number/agent testable through judging (winners 19 Feb 2027; claim within 10 business days).

**Project name:** HoldLess — the clinic line that never puts you on hold
**Track:** Track 1: The Voice AI Agent
**Tagline:** A voice agent that picks up instantly, books real appointments, and replaces hold music with a human-callback queue.

**Text description (what / who / how Twilio):**
HoldLess is a real-time voice AI agent for community clinics and small service businesses whose phones ring out or park callers on hold. A caller dials the Twilio number and HoldLess answers instantly — no menus, no hold music. It books appointments into real slots, requests prescription refills, cancels bookings, answers hours/price questions, and when a caller asks for a human it queues a callback with a reference number and a 15-minute promise instead of making them wait. Emergency language routes straight to triage. Every action is confirmed by SMS, and replying CANCEL cancels by text.

How it uses Twilio: the number's Voice webhook returns TwiML connecting the call to Conversation Relay, so Twilio handles speech recognition, text-to-speech, turn-taking and interruption/barge-in on the live call while our WebSocket server runs the agent. Replies stream back as text tokens so speech starts with low latency; DTMF keypad input is supported as a fallback. Twilio Messaging sends booking/refill/callback confirmations and receives CANCEL replies. Webhook signatures are verified.

The agent design is the point: bookings and callbacks are created only by deterministic tools with reference numbers — an optional LLM (OpenAI, Anthropic or Gemini, bring your own) may rephrase the tool-approved reply, but a fact-check rejects any rephrase that drops a reference, time or number, and with no LLM key the agent still works fully offline. The LLM can never invent an appointment. A public dashboard + call simulator runs the exact same agent brain so anyone can verify the work being done, even without a phone.

**Built with:** Twilio Conversation Relay, Twilio Voice (TwiML), Twilio Messaging (SMS), Node.js (zero-dependency WebSocket server), optional OpenAI/Anthropic/Gemini.

**Public repo:** https://github.com/sdwous/holdless (MIT LICENSE at repo root)
**Demo video:** [public YouTube <3:00 — script di VIDEO-SCRIPT.md]
**Testing access:** Call **[Twilio number]** any time (English; try "book a dental cleaning", then say a slot number; say "human" for the callback queue). No login. Simulator/dashboard: https://holdless.fcfs.workers.dev

**Architecture write-up (optional, include it):** see ARCHITECTURE.md — paste summary + diagram.
