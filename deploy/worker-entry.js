// HoldLess on Cloudflare Workers — same agent brain as server.mjs (Node),
// bundled by deploy/build-worker.mjs (agent + llm + dashboard inlined).
// Bindings: STATE (KV, optional but recommended), TWILIO_ACCOUNT_SID /
// TWILIO_AUTH_TOKEN / TWILIO_PHONE_NUMBER / PUBLIC_BASE_URL (vars/secrets),
// optional ONE LLM key. Without Twilio vars the dashboard + simulator run
// standalone; /voice still returns valid Conversation Relay TwiML.
/*__AGENT__*/
/*__LLM__*/
const ASSETS = /*__ASSETS__*/{};
const esc = (s) => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const sessions = new Map();
let memoryStore = createStore();

const kvOf = (env) => env.STATE || env.ASSETS || null; // ASSETS = KV binding name used by some deploy routes
async function loadStore(env) {
  const kv = kvOf(env); if (!kv) return memoryStore;
  try { const raw = await kv.get('store'); if (raw) return { ...createStore(), ...JSON.parse(raw) }; } catch {}
  return createStore();
}
async function saveStore(env, store) {
  const kv = kvOf(env); if (!kv) { memoryStore = store; return; }
  try { await kv.put('store', JSON.stringify(store)); } catch {}
}

async function validTwilioSignature(env, request, params, rawUrl) {
  const token = env.TWILIO_AUTH_TOKEN;
  if (!token) return true;
  const sig = request.headers.get('x-twilio-signature') || '';
  const data = rawUrl + Object.keys(params).sort().map(k => k + params[k]).join('');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(token),
    { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  if (sig.length !== expected.length) return false;
  let diff = 0; for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function sendSms(env, to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_PHONE_NUMBER: from } = env;
  if (!sid || !token || !from || !to || to === 'unknown') return { skipped: 'twilio-not-configured' };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Basic ' + btoa(`${sid}:${token}`), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  return { status: res.status };
}

async function agentReply(env, ctx, session, text) {
  const t0 = Date.now();
  const store = await loadStore(env);
  const seqBefore = store.seq;
  const result = turn(store, session, text);
  if (store.seq !== seqBefore || result.action) await saveStore(env, store);
  const phrased = await phrase(result.reply, { callerSaid: text, env });
  if (result.sms) ctx.waitUntil(sendSms(env, session.phone, result.sms).catch(() => {}));
  return { ...result, reply: phrased.text, provider: phrased.provider, latencyMs: Date.now() - t0 };
}

const json = (obj, code = 200) => new Response(JSON.stringify(obj),
  { status: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const xml = (body) => new Response(body,
  { headers: { 'Content-Type': 'text/xml', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

async function readParams(request) {
  const raw = await request.text();
  return (request.headers.get('content-type') || '').includes('json')
    ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw));
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const publicBase = (env.PUBLIC_BASE_URL || url.origin).replace(/\/$/, '');

      if (url.pathname === '/relay' && request.headers.get('Upgrade') === 'websocket') {
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        server.accept();
        let session = newSession();
        server.addEventListener('message', async (event) => {
          let msg; try { msg = JSON.parse(event.data); } catch { return; }
          if (msg.type === 'setup') {
            session = newSession(msg.from || 'unknown');
            sessions.set(msg.callSid || 'call', session);
          } else if (msg.type === 'prompt' && msg.voicePrompt) {
            const r = await agentReply(env, ctx, session, msg.voicePrompt);
            const words = r.reply.split(' ');
            words.forEach((w, i) => server.send(JSON.stringify(
              { type: 'text', token: (i ? ' ' : '') + w, last: i === words.length - 1 })));
          } else if (msg.type === 'dtmf') {
            const r = await agentReply(env, ctx, session, msg.digit);
            server.send(JSON.stringify({ type: 'text', token: r.reply, last: true }));
          }
          // interrupt / error: nothing to send — Twilio stops TTS, we keep listening.
        });
        return new Response(null, { status: 101, webSocket: client });
      }

      if (url.pathname === '/voice' && request.method === 'POST') {
        const params = await readParams(request);
        if (!(await validTwilioSignature(env, request, params, `${publicBase}/voice`)))
          return new Response('Bad signature', { status: 403 });
        const wsUrl = publicBase.replace(/^http/, 'ws') + '/relay';
        return xml(`<?xml version="1.0" encoding="UTF-8"?>\n<Response><Connect><ConversationRelay url="${esc(wsUrl)}" welcomeGreeting="${esc(GREETING)}" interruptible="any" dtmfDetection="true" /></Connect></Response>`);
      }

      if (url.pathname === '/sms' && request.method === 'POST') {
        const params = await readParams(request);
        if (!(await validTwilioSignature(env, request, params, `${publicBase}/sms`)))
          return new Response('Bad signature', { status: 403 });
        let reply = 'HoldLess: Reply CANCEL to cancel your latest booking, or call us and I will pick up instantly.';
        if (/^\s*cancel\s*$/i.test(params.Body || '')) {
          const store = await loadStore(env);
          const b = [...store.bookings].reverse().find(x => x.phone === params.From && x.status === 'confirmed');
          if (b) { b.status = 'cancelled'; await saveStore(env, store); reply = `HoldLess: Booking ${b.id} cancelled. Call any time to rebook.`; }
          else reply = 'HoldLess: No active booking found for this number.';
        }
        return xml(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${esc(reply)}</Message></Response>`);
      }

      if (url.pathname === '/api/simulate' && request.method === 'POST') {
        const { sessionId = 'browser', text = '', reset = false } = await readParams(request);
        // Simulator sessions persist in KV: Worker isolates don't share memory,
        // so an in-memory session would forget the conversation between turns.
        const kv = kvOf(env); const sKey = 'session:' + String(sessionId).slice(0, 64);
        let session = null;
        if (!reset && kv) { try { const raw = await kv.get(sKey); if (raw) session = JSON.parse(raw); } catch {} }
        if (!session) session = sessions.get(sessionId) || newSession('+1-555-0100 (simulator)');
        if (reset) session = newSession('+1-555-0100 (simulator)');
        sessions.set(sessionId, session);
        if (!text) {
          if (kv) { try { await kv.put(sKey, JSON.stringify(session), { expirationTtl: 3600 }); } catch {} }
          return json({ reply: GREETING, provider: 'deterministic' });
        }
        const out = await agentReply(env, ctx, session, text);
        if (kv) { try { await kv.put(sKey, JSON.stringify(session), { expirationTtl: 3600 }); } catch {} }
        return json(out);
      }
      if (url.pathname === '/api/state') {
        const store = await loadStore(env);
        return json({ ...store, llm: (env.OPENAI_API_KEY && 'openai') || (env.ANTHROPIC_API_KEY && 'anthropic') ||
          (env.GEMINI_API_KEY && 'gemini') || 'deterministic (no key)' });
      }
      if (url.pathname === '/api/health')
        return json({ ok: true, twilioConfigured: Boolean(env.TWILIO_ACCOUNT_SID),
          llm: (env.OPENAI_API_KEY && 'openai') || (env.ANTHROPIC_API_KEY && 'anthropic') ||
            (env.GEMINI_API_KEY && 'gemini') || 'deterministic' });

      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      const asset = ASSETS[path];
      if (asset) return new Response(asset.body, { headers: { 'Content-Type': asset.ct, 'Cache-Control': 'no-store' } });
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  },
};
