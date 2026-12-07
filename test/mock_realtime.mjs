// Minimal Phoenix-channel broadcast relay (mimics Supabase Realtime) for local multiplayer tests.
import http from 'node:http'; import crypto from 'node:crypto';
const clients = new Set();
const srv = http.createServer((q, r) => { r.writeHead(200); r.end('ok'); });
srv.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key']; const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const c = { sock, topic: null, buf: Buffer.alloc(0) }; clients.add(c);
  const send = (o) => { const p = Buffer.from(JSON.stringify(o)); let h; if (p.length < 126) h = Buffer.from([0x81, p.length]); else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(p.length, 2); } else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); } sock.write(Buffer.concat([h, p])); };
  c.send = send;
  sock.on('data', (d) => { c.buf = Buffer.concat([c.buf, d]);
    while (c.buf.length >= 2) { const op = c.buf[0] & 15; let len = c.buf[1] & 127, off = 2; if (len === 126) { len = c.buf.readUInt16BE(2); off = 4; } else if (len === 127) { len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
      const masked = c.buf[1] & 128; const mk = masked ? c.buf.slice(off, off + 4) : null; off += masked ? 4 : 0; if (c.buf.length < off + len) break;
      const pl = c.buf.slice(off, off + len); if (mk) for (let i = 0; i < pl.length; i++) pl[i] ^= mk[i & 3]; c.buf = c.buf.slice(off + len);
      if (op === 8) { sock.end(); clients.delete(c); return; } if (op !== 1) continue;
      const m = JSON.parse(pl.toString());
      if (m.event === 'phx_join') { c.topic = m.topic; send({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref }); }
      else if (m.event === 'heartbeat') send({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok' }, ref: m.ref });
      else if (m.event === 'broadcast') { global.count = (global.count || 0) + 1; for (const o of clients) if (o !== c && o.topic === m.topic) o.send({ topic: m.topic, event: 'broadcast', payload: m.payload, ref: null }); }
    } });
  sock.on('close', () => clients.delete(c)); sock.on('error', () => clients.delete(c));
});
srv.listen(8899, () => console.log('mock realtime on 8899'));
