# Twilio demo video script — public YouTube, <3:00 (target 2:30)
Devpost guidance: live call working in the first 10–15 s, script first, cut setup/dead air, team story goes in the written description.

| Time | Visual | Audio / narration |
|---|---|---|
| 0:00–0:15 | Phone dials the real Twilio number on speaker; HoldLess answers instantly; caller: "I need to book a dental cleaning." Agent offers slots. | (Live call audio only — no narration. This is the hook.) |
| 0:15–0:55 | Same call continues: "Two." → "My name is Sari." → "Yes." → "Booked. Your reference is BK-1001…" SMS confirmation pops on the phone. Dashboard shows the booking appear. | Narration after: "A real booking, a real reference, confirmed by SMS — created by tools, never invented by the LLM." |
| 0:55–1:25 | Second call: caller interrupts mid-sentence (barge-in), then says "Actually, I want a real person." → callback reference + SMS. | "Interrupt it any time — Conversation Relay handles turn-taking. Ask for a human and you get a callback queue position, not hold music." |
| 1:25–1:50 | Reply `CANCEL` by SMS → cancellation SMS + dashboard updates. Quick refill call snippet. | "Cancel by text. Refills, hours, prices — same line, always picked up." |
| 1:50–2:20 | Architecture diagram (ARCHITECTURE.md): Twilio STT/TTS ↔ WS /relay ↔ tools ↔ optional LLM rephrase with fact-check. | "Twilio owns the voice. Our zero-dependency server owns the work: deterministic tools, streamed tokens for low latency, and an LLM that may only rephrase — a fact-check rejects any reply that drops a reference or time." |
| 2:20–2:30 | End card: number to call, repo + simulator URL. | "HoldLess. Call the number in the description — it always picks up." |

## Recording checklist
- [ ] Real number, real call audio (speaker + screen capture); rehearse the exact dialogue; keep latency honest (no speedup tricks).
- [ ] Show the SMS arriving and the dashboard booking in the same take if possible.
- [ ] <3:00 hard cap (judges need not watch past 3:00); public (not unlisted) on YouTube per rules.
- [ ] Title: "HoldLess — voice AI clinic line that never puts you on hold (Twilio Voice AI Hackathon)"
- [ ] Description: phone number, repo, simulator URL, track.

## YouTube fields (ready to paste; fill number after Twilio upgrade)
- Title: HoldLess — voice AI clinic line that never puts you on hold (Twilio Voice AI Hackathon)
- Description:
  HoldLess answers instantly, books real appointments, queues human callbacks instead of hold music — built on Twilio Conversation Relay (Track 1: The Voice AI Agent).
  Call it: [TWILIO NUMBER] · Try the simulator: https://holdless.fcfs.workers.dev · Code (MIT): https://github.com/sdwous/holdless
  Bookings are created by deterministic tools with reference numbers and confirmed by SMS; an optional LLM may only rephrase, fact-checked. Reply CANCEL by SMS to cancel.
- Tags: Twilio, Conversation Relay, voice AI, hackathon, AI agent, clinic, appointment booking
- Visibility: Public. Length < 3:00. Thumbnail/end card: deploy/video-endcard.png
