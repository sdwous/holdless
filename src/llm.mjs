// Optional LLM phrasing layer. Provider-agnostic, key-optional:
// with no key the deterministic agent replies are used verbatim (free, offline, demo-safe).
// With a key, the model may ONLY rephrase the tool-approved reply — it cannot
// change facts, times, references or actions (enforced by prompt + fact check).
// Env source: Node process.env locally, Worker env binding when deployed (passed to phrase()).
let RUNTIME_ENV = (typeof process !== 'undefined' && process.env) || {};
const PROVIDERS = {
  openai: { env: 'OPENAI_API_KEY', url: 'https://api.openai.com/v1/chat/completions', model: () => RUNTIME_ENV.OPENAI_MODEL || 'gpt-4o-mini',
    headers: (k) => ({ Authorization: `Bearer ${k}` }),
    body: (m, s, u) => ({ model: m, temperature: 0.4, messages: [{ role: 'system', content: s }, { role: 'user', content: u }] }),
    pick: (d) => d.choices?.[0]?.message?.content },
  anthropic: { env: 'ANTHROPIC_API_KEY', url: 'https://api.anthropic.com/v1/messages', model: () => RUNTIME_ENV.ANTHROPIC_MODEL || 'claude-haiku-4-5',
    headers: (k) => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01' }),
    body: (m, s, u) => ({ model: m, max_tokens: 220, system: s, messages: [{ role: 'user', content: u }] }),
    pick: (d) => d.content?.[0]?.text },
  gemini: { env: 'GEMINI_API_KEY', url: () => `https://generativelanguage.googleapis.com/v1beta/models/${RUNTIME_ENV.GEMINI_MODEL || 'gemini-2.0-flash'}:generateContent`,
    headers: (k) => ({ 'x-goog-api-key': k }),
    body: (m, s, u) => ({ systemInstruction: { parts: [{ text: s }] }, contents: [{ parts: [{ text: u }] }] }),
    pick: (d) => d.candidates?.[0]?.content?.parts?.[0]?.text },
};

export function activeProvider() {
  for (const [name, p] of Object.entries(PROVIDERS)) if (RUNTIME_ENV[p.env]) return name;
  return null;
}

/** Facts that must survive rephrasing verbatim (references, times, numbers). */
export function factsIn(text) {
  return [...String(text).matchAll(/\b(?:BK|CB|RF)-\d+\b|\d{1,2}:\d{2}\s?[AP]M|\b\d+\b/gi)].map(m => m[0].toUpperCase());
}

export async function phrase(reply, { callerSaid = '', env = null } = {}) {
  if (env) RUNTIME_ENV = env;
  const name = activeProvider();
  if (!name) return { text: reply, provider: 'deterministic' };
  const p = PROVIDERS[name];
  const system = 'You are HoldLess, a warm clinic phone assistant. Rephrase the approved reply in one or two natural spoken sentences. ' +
    'Keep every reference code, time and number EXACTLY as given. Never add facts, promises or questions that are not in the approved reply.';
  try {
    const res = await fetch(typeof p.url === 'function' ? p.url() : p.url, {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', ...p.headers(RUNTIME_ENV[p.env]) },
      body: JSON.stringify(p.body(p.model(), system, `Caller said: "${callerSaid}"\nApproved reply: "${reply}"`)),
    });
    const out = p.pick(await res.json())?.trim();
    if (!out) return { text: reply, provider: name, fallback: 'empty' };
    const missing = factsIn(reply).filter(f => !out.toUpperCase().includes(f));
    if (missing.length) return { text: reply, provider: name, fallback: `facts-dropped:${missing.join(',')}` };
    return { text: out, provider: name };
  } catch {
    return { text: reply, provider: name, fallback: 'error-or-timeout' }; // a live call never waits on the LLM
  }
}
