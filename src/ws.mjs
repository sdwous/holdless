// Minimal RFC 6455 WebSocket server (text frames, ping/pong, close) — zero dependencies,
// so `node server.mjs` works on a clean machine with no npm install.
// Conversation Relay speaks JSON text frames, which is all this needs to carry.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function acceptKey(key) {
  return createHash('sha1').update(key + GUID).digest('base64');
}

export function encodeFrame(text) {
  const payload = Buffer.from(text);
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  header[0] = 0x81; // FIN + text
  return Buffer.concat([header, payload]);
}

/** Incremental frame parser. Returns complete messages; handles masking + fragmentation. */
export function createParser(onMessage, onPing, onClose) {
  let buf = Buffer.alloc(0); let fragments = [];
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = (buf[0] & 0x80) !== 0, opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, offset = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); offset = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); offset = 10; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + len) return;
      let payload = buf.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) { const mask = buf.subarray(offset, offset + 4);
        payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4])); }
      buf = buf.subarray(offset + maskLen + len);
      if (opcode === 0x9) { onPing?.(payload); continue; }
      if (opcode === 0x8) { onClose?.(); return; }
      if (opcode === 0x1 || opcode === 0x0) {
        fragments.push(payload);
        if (fin) { onMessage(Buffer.concat(fragments).toString('utf8')); fragments = []; }
      }
    }
  };
}

export function handleUpgrade(req, socket, onConnection) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  const conn = {
    send: (obj) => socket.write(encodeFrame(typeof obj === 'string' ? obj : JSON.stringify(obj))),
    close: () => socket.end(),
  };
  const parse = createParser(
    (msg) => onConnection.message?.(msg),
    () => socket.write(Buffer.from([0x8a, 0x00])), // pong
    () => socket.end(),
  );
  socket.on('data', parse);
  socket.on('error', () => socket.destroy());
  onConnection.open?.(conn);
  return conn;
}
