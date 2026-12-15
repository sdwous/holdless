import assert from 'node:assert';
const { server, store } = await import('../server.mjs');
await new Promise(r => server.listen(0, r));
const port = server.address().port, base = `http://127.0.0.1:${port}`;
const post = async (path, body, type = 'application/json') => fetch(base + path, { method: 'POST',
  headers: { 'Content-Type': type }, body: type === 'application/json' ? JSON.stringify(body) : new URLSearchParams(body) });
try {
  // 1) TwiML connects the call to Conversation Relay
  const twiml = await (await post('/voice', { CallSid: 'CA-test', From: '+15550100' }, 'application/x-www-form-urlencoded')).text();
  assert.match(twiml, /ConversationRelay/); assert.match(twiml, /\/relay/); assert.match(twiml, /interruptible/);

  // 2) Full booking conversation through the simulator (same agent as the phone line)
  const sim = async (text, reset = false) => (await post('/api/simulate', { sessionId: 't1', text, reset })).json();
  assert.match((await sim('', true)).reply, /HoldLess/);
  assert.match((await sim('I need to book a dental cleaning')).reply, /Which one/);
  assert.match((await sim('2')).reply, /What name/);
  assert.match((await sim('My name is Sari')).reply, /Shall I book/);
  const booked = await sim('yes');
  assert.match(booked.reply, /BK-\d+/); assert.equal(booked.action, 'booking-created');
  assert.equal(store.bookings.length, 1); assert.equal(store.bookings[0].status, 'confirmed');

  // 3) Human escape hatch + emergency routing
  await sim('', true); // fresh call
  const human = await sim('I want a real person');
  assert.equal(human.action, 'callback-queued'); assert.match(human.reply, /CB-\d+/);
  await sim('', true);
  const emerg = await sim('emergency, chest pain');
  assert.equal(emerg.action, 'transfer:triage');

  // 4) Conversation Relay WebSocket: setup + prompt -> streamed text tokens
  const tokens = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/relay`);
    const got = []; const timer = setTimeout(() => reject(new Error('WS timeout: ' + JSON.stringify(got))), 5000);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'setup', callSid: 'CA-ws', from: '+15550101' }));
      ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'I need to book an appointment' }));
    };
    ws.onmessage = (e) => { const m = JSON.parse(e.data); got.push(m);
      if (m.last) { clearTimeout(timer); ws.close(); resolve(got); } };
    ws.onerror = reject;
  });
  assert.ok(tokens.length > 3, 'reply streamed as multiple tokens');
  assert.match(tokens.map(t => t.token).join(''), /Which one/);

  console.log('Twilio smoke OK:', JSON.stringify({ booking: store.bookings[0].id, callbacks: store.callbacks.length, wsTokens: tokens.length }));
} finally { server.close(); }
