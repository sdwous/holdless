'use strict';
const $ = (id) => document.getElementById(id);
const SCRIPT = ['I need to book a dental cleaning', '2', 'My name is Sari', 'yes',
  'I need a prescription refill', 'human', 'What are your hours?'];
function bubble(who, text, meta) {
  const d = document.createElement('div'); d.className = 'bubble ' + who;
  d.innerHTML = '<b></b><p></p><small></small>';
  d.querySelector('b').textContent = who === 'caller' ? '☎ Caller' : '🤖 HoldLess';
  d.querySelector('p').textContent = text; d.querySelector('small').textContent = meta || '';
  $('chat').append(d); d.scrollIntoView({ block: 'nearest' });
}
async function say(text, reset = false) {
  if (text) bubble('caller', text);
  const res = await fetch('/api/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'browser', text, reset }) });
  const d = await res.json();
  bubble('agent', d.reply, [d.intent && `intent: ${d.intent}`, d.action, d.latencyMs != null && `${d.latencyMs} ms`, d.provider].filter(Boolean).join(' · '));
  refresh();
}
async function refresh() {
  const s = await (await fetch('/api/state')).json();
  const list = (title, rows, fmt) => `<h3>${title} (${rows.length})</h3>` +
    (rows.length ? '<ul>' + rows.map(r => `<li>${fmt(r)}</li>`).join('') + '</ul>' : '<p class="hint">None yet — make a simulated call.</p>');
  const esc = (v) => String(v ?? '').replace(/[<>&"]/g, '');
  $('state').innerHTML =
    list('Bookings', s.bookings, b => `<b>${esc(b.id)}</b> ${esc(b.service)}, ${esc(b.slot)}, ${esc(b.name)} — ${esc(b.status)}`) +
    list('Human callbacks queued', s.callbacks, c => `<b>${esc(c.id)}</b> ${esc(c.reason)}`) +
    list('Refill requests', s.refills, r => `<b>${esc(r.id)}</b> ${esc(r.name)}`) +
    `<p class="hint">LLM phrasing: ${esc(s.llm)}</p>`;
}
$('sendBtn').onclick = () => { const v = $('input').value.trim(); if (v) { $('input').value = ''; say(v); } };
$('input').onkeydown = (e) => { if (e.key === 'Enter') $('sendBtn').click(); };
$('resetBtn').onclick = () => { $('chat').innerHTML = ''; say('', true); };
$('refreshBtn').onclick = refresh;
for (const q of SCRIPT) { const b = document.createElement('button'); b.textContent = q; b.onclick = () => say(q); $('chips').append(b); }
fetch('/api/health').then(r => r.json()).then(h => {
  $('health').textContent = h.twilioConfigured ? '● Twilio configured' : '● Local demo (add Twilio keys for a live number)';
});
say('', true);
