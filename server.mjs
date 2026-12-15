// HoldLess — Twilio Voice AI Hackathon entry (Track 1: The Voice AI Agent).
// Zero-dependency Node 18+. Endpoints:
//   POST /voice          TwiML that connects the call to Conversation Relay (WebSocket)
//   WS   /relay          Conversation Relay messages <-> agent turns (streamed text tokens)
//   POST /sms            inbound SMS (CANCEL a booking by reply)
//   POST /api/simulate   browser call-simulator turn (judges without a phone)
//   GET  /api/state      bookings / callbacks / refills created by calls
//   GET  /               judge dashboard + simulator
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, newSession, turn, GREETING } from './src/agent.mjs';
import { phrase, activeProvider } from './src/llm.mjs';
import { handleUpgrade } from './src/ws.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 4180);
export const store = createStore();
const sessions = new Map(); // callSid -> session
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const esc = (s) => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

/** Verify X-Twilio-Signature when TWILIO_AUTH_TOKEN is set (skipped in local demo). */
export function validTwilioSignature(req, params, rawUrl) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return true;
  const sig = req.headers['x-twilio-signature'] || '';
  const data = rawUrl + Object.keys(params).sort().map(k => k + params[k]).join('');
  const expected = createHmac('sha1', token).update(data).digest('base64');
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

async function sendSms(to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_PHONE_NUMBER: from } = process.env;
  if (!sid || !token || !from || !to || to === 'unknown') return { skipped: 'twilio-not-configured' };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  return { status: res.status };
}

async function agentReply(session, text) {
  const t0 = Date.now();
  const result = turn(store, session, text);
  const phrased = await phrase(result.reply, { callerSaid: text });
  if (result.sms) sendSms(session.phone, result.sms).catch(() => {});
  return { ...result, reply: phrased.text, provider: phrased.provider, latencyMs: Date.now() - t0 };
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function readBody(req) {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  return (req.headers['content-type'] || '').includes('json')
    ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw));
}

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const publicBase = process.env.PUBLIC_BASE_URL || `http://${req.headers.host}`;

    if (url.pathname === '/voice' && req.method === 'POST') {
      const params = await readBody(req);
      if (!validTwilioSignature(req, params, `${publicBase}/voice`)) return send(res, 403, 'Bad signature', 'text/plain');
      const wsUrl = publicBase.replace(/^http/, 'ws') + '/relay';
      // Conversation Relay: Twilio owns STT/TTS/turn-taking/interruption; we stream text tokens.
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>
<Response><Connect><ConversationRelay url="${esc(wsUrl)}" welcomeGreeting="${esc(GREETING)}" interruptible="any" dtmfDetection="true" /></Connect></Response>`, 'text/xml');
    }

    if (url.pathname === '/sms' && req.method === 'POST') {
      const params = await readBody(req);
      if (!validTwilioSignature(req, params, `${publicBase}/sms`)) return send(res, 403, 'Bad signature', 'text/plain');
      let reply = 'HoldLess: Reply CANCEL to cancel your latest booking, or call us and I will pick up instantly.';
      if (/^\s*cancel\s*$/i.test(params.Body || '')) {
        const b = [...store.bookings].reverse().find(x => x.phone === params.From && x.status === 'confirmed');
        if (b) { b.status = 'cancelled'; reply = `HoldLess: Booking ${b.id} cancelled. Call any time to rebook.`; }
        else reply = 'HoldLess: No active booking found for this number.';
      }
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${esc(reply)}</Message></Response>`, 'text/xml');
    }

    if (url.pathname === '/api/simulate' && req.method === 'POST') {
      const { sessionId = 'browser', text = '', reset = false } = await readBody(req);
      if (reset || !sessions.has(sessionId)) sessions.set(sessionId, newSession('+1-555-0100 (simulator)'));
      if (!text) return send(res, 200, { reply: GREETING, provider: 'deterministic' });
      return send(res, 200, await agentReply(sessions.get(sessionId), text));
    }
    if (url.pathname === '/api/state') return send(res, 200, { ...store, llm: activeProvider() || 'deterministic (no key)' });
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, llm: activeProvider() || 'deterministic', twilioConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID) });

    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT)) return send(res, 403, { error: 'Forbidden' });
    return send(res, 200, await readFile(file), MIME[extname(file)] || 'application/octet-stream');
  } catch (e) {
    return send(res, e.code === 'ENOENT' ? 404 : 500, { error: e.message });
  }
});

server.on('upgrade', (req, socket) => {
  if (!req.url.startsWith('/relay')) return socket.destroy();
  let conn, session = newSession();
  handleUpgrade(req, socket, {
    open(c) { conn = c; },
    async message(raw) {
      let msg; try { msg = JSON.parse(raw); } catch { return; }
      // Conversation Relay protocol: setup -> prompt (voicePrompt) / interrupt / dtmf / error
      if (msg.type === 'setup') {
        session = newSession(msg.from || 'unknown');
        sessions.set(msg.callSid || 'call', session);
        console.log(`[relay] call ${msg.callSid || '?'} from ${session.phone}`);
      } else if (msg.type === 'prompt' && msg.voicePrompt) {
        const r = await agentReply(session, msg.voicePrompt);
        // Stream word-by-word so TTS starts before the full reply is ready (lower perceived latency).
        const words = r.reply.split(' ');
        words.forEach((w, i) => conn.send({ type: 'text', token: (i ? ' ' : '') + w, last: i === words.length - 1 }));
        console.log(`[relay] "${msg.voicePrompt}" -> ${r.intent} ${r.action || ''} ${r.latencyMs}ms via ${r.provider}`);
      } else if (msg.type === 'dtmf') {
        const r = await agentReply(session, msg.digit);
        conn.send({ type: 'text', token: r.reply, last: true });
      } else if (msg.type === 'interrupt') {
        console.log('[relay] caller interrupted (barge-in) — agent stops and listens');
      } else if (msg.type === 'error') {
        console.error('[relay] error', msg.description || msg);
      }
    },
  });
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, () => console.log(`HoldLess http://localhost:${PORT}  LLM=${activeProvider() || 'deterministic'}  TwiML: POST /voice  Relay WS: /relay`));
}
