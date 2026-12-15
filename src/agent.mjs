// HoldLess agent core — deterministic tools + optional LLM phrasing.
// Design rule: the LLM never invents a booking. State changes happen only in
// these tools; the model (or the built-in phraser) only words the reply.
// That makes every call auditable, testable offline, and safe to demo.
export const CLINIC = {
  name: 'Riverside Community Clinic',
  hours: 'Monday to Saturday, 8 AM to 8 PM',
  slots: ['today at 2:30 PM', 'today at 4:00 PM', 'tomorrow at 9:00 AM', 'tomorrow at 11:30 AM'],
  services: ['general check-up', 'dental cleaning', 'vaccination', 'blood test'],
};

export function createStore() {
  return { bookings: [], callbacks: [], refills: [], seq: 1000 };
}

const has = (t, words) => words.some(w => t.includes(w));

export function classify(text) {
  const t = ` ${String(text).toLowerCase()} `;
  if (has(t, ['emergency', 'chest pain', "can't breathe", 'cannot breathe', 'bleeding', 'unconscious']))
    return 'emergency';
  if (has(t, ['human', 'real person', 'operator', 'agent please', 'someone else'])) return 'human';
  if (has(t, ['cancel', 'reschedule', 'move my'])) return 'cancel';
  if (has(t, ['refill', 'prescription', 'medicine', 'medication'])) return 'refill';
  if (has(t, ['book', 'appointment', 'schedule', 'see a doctor', 'check-up', 'checkup', 'dental', 'vaccin', 'blood test'])) return 'book';
  if (has(t, ['callback', 'call me back', 'call back'])) return 'callback';
  if (has(t, ['hours', 'open', 'when do you', 'where are you', 'address', 'location'])) return 'info';
  if (has(t, ['price', 'cost', 'how much', 'insurance'])) return 'price';
  if (has(t, ['thank', 'bye', 'goodbye', "that's all", 'that is all'])) return 'bye';
  if (has(t, ['yes', 'yeah', 'confirm', 'okay', 'ok ', 'sure', 'correct'])) return 'confirm';
  if (has(t, ['no ', 'nope', 'not that'])) return 'deny';
  return 'unknown';
}

function pickSlot(text, slots) {
  const t = text.toLowerCase();
  const ordinals = [['first', 0], ['second', 1], ['third', 2], ['fourth', 3], ['1', 0], ['2', 1], ['3', 2], ['4', 3]];
  for (const [word, i] of ordinals) if (new RegExp(`\\b${word}\\b`).test(t) && slots[i]) return slots[i];
  return slots.find(s => t.includes(s.split(' at ')[1].toLowerCase().replace(' ', ''))) ||
         slots.find(s => t.includes(s.toLowerCase())) || null;
}
function pickService(text) {
  const t = text.toLowerCase();
  return CLINIC.services.find(s => t.includes(s.split(' ')[0])) || 'general check-up';
}

/** One conversational turn. session: {step, draft, name, phone, lang} mutated in place. */
export function turn(store, session, userText) {
  const text = String(userText || '').trim();
  const intent = classify(text);
  const say = (reply, extra = {}) => ({ reply, intent, done: false, ...extra });

  if (intent === 'emergency') {
    session.step = 'done';
    return say('This sounds urgent. Please hang up and call your local emergency number now. If you cannot, stay on the line and I will connect you to our triage nurse immediately.',
      { action: 'transfer:triage', done: true });
  }
  if (intent === 'human') {
    const cb = { id: `CB-${++store.seq}`, phone: session.phone || 'unknown', reason: 'asked for a human', at: new Date().toISOString() };
    store.callbacks.push(cb); session.step = 'done';
    return say(`Of course. I have put you first in the human callback queue, reference ${cb.id}. A staff member will call this number back within 15 minutes during opening hours. You do not need to stay on hold.`,
      { action: 'callback-queued', record: cb, done: true,
        sms: `HoldLess: Callback ${cb.id} queued. We call you within 15 min in opening hours.` });
  }

  switch (session.step) {
    case 'greet': {
      if (intent === 'book') {
        session.draft = { service: pickService(text) }; session.step = 'slot';
        return say(`I can book a ${session.draft.service}. I have ${CLINIC.slots.map((s, i) => `${i + 1}, ${s}`).join('; ')}. Which one works for you? Just say the number.`);
      }
      if (intent === 'refill') { session.step = 'refill-name';
        return say('I can request that refill. What name is the prescription under?'); }
      if (intent === 'cancel') { session.step = 'cancel-ref';
        return say('I can help with that. What is your booking reference? It looks like BK, dash, four numbers. Or say your full name.'); }
      if (intent === 'callback') { session.step = 'callback-reason';
        return say('No problem — no hold music here. What should we call you back about?'); }
      if (intent === 'info') return say(`We are open ${CLINIC.hours}. Would you like me to book an appointment, request a prescription refill, or arrange a callback?`);
      if (intent === 'price') return say('A general check-up is a flat fee, and most insurance is accepted. Exact prices depend on the service, so I will text you the price list after this call. Would you like to book, or shall I arrange a callback?');
      if (intent === 'bye') { session.step = 'done'; return say('Thank you for calling. Take care, and call back any time — I always pick up.', { done: true }); }
      return say('I can book an appointment, request a prescription refill, cancel or move a booking, or arrange a human callback. Which would you like?');
    }
    case 'slot': {
      const slot = pickSlot(text, CLINIC.slots);
      if (!slot) return say(`Sorry, I did not catch that. Please say 1, 2, 3 or 4. The options are: ${CLINIC.slots.join('; ')}.`);
      session.draft.slot = slot; session.step = 'name';
      return say(`${slot} it is. What name should I put on the booking?`);
    }
    case 'name': {
      session.draft.name = text.replace(/^(my name is|i am|i'm)\s+/i, '').slice(0, 60) || 'Guest';
      session.step = 'confirm-booking';
      return say(`Let me confirm: ${session.draft.service}, ${session.draft.slot}, under the name ${session.draft.name}. Shall I book it? Say yes or no.`);
    }
    case 'confirm-booking': {
      if (intent === 'deny') { session.step = 'slot';
        return say(`No problem, nothing booked. The open slots are: ${CLINIC.slots.map((s, i) => `${i + 1}, ${s}`).join('; ')}. Which one?`); }
      if (intent !== 'confirm') return say('Shall I book it? Please say yes to confirm, or no to pick a different time.');
      const booking = { id: `BK-${++store.seq}`, ...session.draft, phone: session.phone || 'unknown', at: new Date().toISOString(), status: 'confirmed' };
      store.bookings.push(booking); session.step = 'done';
      return say(`Booked. Your reference is ${booking.id}. ${booking.service}, ${booking.slot}, for ${booking.name}. I will text a confirmation to this number. Anything else? You can also just hang up — thank you for calling.`,
        { action: 'booking-created', record: booking, sms: `HoldLess: Booked ${booking.id} — ${booking.service}, ${booking.slot}, ${booking.name}. Reply CANCEL to cancel.` });
    }
    case 'refill-name': {
      const rec = { id: `RF-${++store.seq}`, name: text.slice(0, 60), phone: session.phone || 'unknown', at: new Date().toISOString() };
      store.refills.push(rec); session.step = 'done';
      return say(`Refill requested for ${rec.name}, reference ${rec.id}. The pharmacy will text this number when it is ready, usually within two hours.`,
        { action: 'refill-created', record: rec, sms: `HoldLess: Refill ${rec.id} requested for ${rec.name}. We will text when ready.` });
    }
    case 'cancel-ref': {
      const ref = (text.toUpperCase().match(/BK-?\d{3,}/) || [])[0]?.replace('BK', 'BK-');
      const booking = store.bookings.find(b => b.id === ref) ||
        store.bookings.find(b => b.name?.toLowerCase() === text.toLowerCase());
      if (!booking) { session.step = 'greet';
        return say('I could not find that booking. A staff member can check for you — say "human" and I will queue a callback, or say "book" to make a new appointment.'); }
      booking.status = 'cancelled'; session.step = 'done';
      return say(`Done. Booking ${booking.id}, ${booking.service} ${booking.slot}, is cancelled. No fee. Would you like to rebook another time? Just call back any time.`,
        { action: 'booking-cancelled', record: booking, sms: `HoldLess: Booking ${booking.id} cancelled.` });
    }
    case 'callback-reason': {
      const cb = { id: `CB-${++store.seq}`, phone: session.phone || 'unknown', reason: text.slice(0, 120), at: new Date().toISOString() };
      store.callbacks.push(cb); session.step = 'done';
      return say(`Done. Callback ${cb.id} is queued: "${cb.reason}". We will call this number within 15 minutes during opening hours. You can hang up now — no waiting on hold.`,
        { action: 'callback-queued', record: cb, sms: `HoldLess: Callback ${cb.id} queued. We call you within 15 min in opening hours.` });
    }
    default:
      session.step = 'greet';
      return say('I can book an appointment, request a refill, or arrange a callback. Which would you like?');
  }
}

export const GREETING = `Hello, you have reached ${CLINIC.name}. I am HoldLess, the clinic's voice assistant — no hold music, I promise. I can book an appointment, request a prescription refill, or arrange a human callback. What do you need?`;
export function newSession(phone = 'unknown') { return { step: 'greet', draft: {}, phone }; }
