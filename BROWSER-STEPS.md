# Twilio Voice AI — browser steps incl. free $25 promo (parent/user executes; nothing submitted/paid by this package)
Facts verified 15 Dec 2026: hackathon 1 Dec 2026–**25 Jan 2027, 5:00 PM PT** on Devpost; $30,000 (Track 1 $7,500/$3,000, Track 2 $7,500/$3,000, 6× $1,500 honorable mentions); Conversation Relay / Agent Connect recommended (Media Streams / Elastic SIP also allowed); public open-source repo + public YouTube <3:00 + judge phone number required; winners announced 19 Feb 2027, claim within 10 business days.
Promo facts from secondary summaries of the official rules (verify on the Devpost **Resources** tab before acting): registered entrants may request **one $25 Twilio promo code by 22 Jan 2027**, first-come-first-served, **not processed 23 Dec–4 Jan**; Conversation Relay is **not available on trial accounts**, so the promo/upgrade is required for a live number. Free trial needs no credit card.

## 1) Register (do first — promo requires registration)
1. https://twilio.devpost.com/ → **Join hackathon** (free Devpost account) → agree to Official Rules + Twilio Privacy Policy.
2. Open the **Resources** tab: confirm starter kits, promo-code request mechanism/link, and any eligibility/geo limits in the Official Rules.

## 2) Twilio trial + $25 promo (free; NO payment without explicit user approval)
1. Sign up for a free Twilio trial (no credit card) with the same email.
2. Request the $25 promo code via the Resources-tab mechanism **immediately** (before 23 Dec pause; hard deadline 22 Jan, first-come-first-served).
3. When the code arrives: apply it in Twilio Console billing to upgrade the account so Conversation Relay unlocks. **Stop and ask the user before entering any card/payment detail** — if upgrade demands a card, report that exact screen instead of paying.
4. Buy/claim a voice+SMS-capable number using promo credit only; note the number for the submission + video.

## 3) Deploy + wire the number
1. ✅ DONE 15 Dec 2026: deployed to Cloudflare Workers — https://holdless.fcfs.workers.dev (dashboard, /voice TwiML, /sms, WS /relay, KV store verified live). Remaining: add Worker secrets `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` once the Twilio account exists (Cloudflare dashboard → Workers → holdless → Settings → Variables, or API); optional ONE LLM key only if free/existing.
2. Twilio Console → Phone Numbers → your number → Voice: webhook `POST {PUBLIC_BASE_URL}/voice`; Messaging: `POST {PUBLIC_BASE_URL}/sms`.
3. Call it end-to-end: book → SMS arrives → reply CANCEL → "human" callback → interruption test. Check server logs for `[relay]` lines + latency.

## 4) Repo + video
1. ✅ DONE 15 Dec 2026: https://github.com/sdwous/holdless public, MIT at root, simulator URL in README (add phone number to README after step 2.4).
2. Record per VIDEO-SCRIPT.md → **public** YouTube <3:00.

## 5) Submit on Devpost before 25 Jan 2027, 5:00 PM PT
- [ ] Track 1 selected; fields from SUBMISSION-FIELDS.md; architecture write-up attached.
- [ ] Repo public + license visible; video public <3:00; phone number dialable from outside; simulator URL loads logged-out.
- [ ] Promo credit balance checked so the number stays alive through judging (19 Feb announcement).
- [ ] Submit → save confirmation. Watch email 19 Feb; claim within 10 business days if selected.
