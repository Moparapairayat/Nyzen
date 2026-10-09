'use strict';

/**
 * NyZen's WhatsApp code sender. It links to a WhatsApp number the way WhatsApp Web does (scan a
 * QR code once), then sends one-time codes for the backend.
 *
 * It only ever sends NyZen's own code message, which it writes itself: the backend passes a
 * number and a code, never text, so a leaked token can't be used to send anything else.
 *
 *   GET  /health            is the number linked?            (token)
 *   GET  /qr?token=…         page with the QR code to link it
 *   POST /send-otp          { phone, code, minutes }          (token)
 */

const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const QRCode = require('qrcode');
const pino = require('pino');
const {
  default: makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} = require('@whiskeysockets/baileys');
const { createQueue } = require('./queue');
const { otpText, toJid, validPhone, validCode } = require('./message');

const config = {
  host: process.env.WA_GATEWAY_HOST || '127.0.0.1',
  // Passenger supplies the public application port through PORT. Keep the local port as a
  // fallback for development and direct operation outside the hosting platform.
  port: Number(process.env.PORT || process.env.WA_GATEWAY_PORT || 3001),
  token: process.env.WA_GATEWAY_TOKEN || '',
  authDir: process.env.WA_AUTH_DIR || path.join(__dirname, '..', 'auth'),
  minGapMs: Number(process.env.WA_MIN_GAP_MS || 4000),
  jitterMs: Number(process.env.WA_JITTER_MS || 3000),
  perHour: Number(process.env.WA_PER_HOUR || 60),
  perDay: Number(process.env.WA_PER_DAY || 400),
};

if (config.token.length < 32) {
  console.error('Set WA_GATEWAY_TOKEN to a random secret of at least 32 characters.');
  process.exit(1);
}

const logger = pino({ level: process.env.WA_LOG_LEVEL || 'warn' });
const queue = createQueue(config);
const state = { sock: null, connected: false, me: null, qr: null, lastError: null };

async function connect() {
  const { state: auth, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    auth,
    logger,
    browser: ['NyZen', 'Chrome', '1.0'],
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  state.sock = sock;

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      state.qr = qr;
      state.lastError = null;
      console.log(`Not linked yet. Open http://${config.host}:${config.port}/qr?token=<WA_GATEWAY_TOKEN> and scan it in WhatsApp → Linked devices.`);
    }
    if (connection === 'open') {
      state.connected = true;
      state.qr = null;
      state.me = sock.user?.id?.split(':')[0] ?? null;
      console.log(`Linked to WhatsApp as +${state.me}.`);
    }
    if (connection === 'close') {
      state.connected = false;
      const status = lastDisconnect?.error?.output?.statusCode;
      const reason =
        lastDisconnect?.error?.message ||
        (lastDisconnect?.error ? String(lastDisconnect.error) : '') ||
        'connection closed';
      state.lastError = { status, reason, date: new Date().toISOString() };
      logger.warn(
        { connection, status, reason },
        'WhatsApp connection closed; retrying',
      );
      if (status === DisconnectReason.loggedOut) {
        console.error('This number was logged out (or unlinked). Delete the auth folder and link it again.');
        return;
      }
      // Dropped connections are normal: come back after a short pause.
      setTimeout(() => connect().catch((error) => logger.error(error)), 3000);
    }
  });
}

function authorised(req, url) {
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '';
  const a = Buffer.from(given);
  const b = Buffer.from(config.token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 4096) reject(new Error('too_large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('bad_json'));
      }
    });
  });
}

async function sendOtp(body) {
  const phone = String(body.phone || '').replace(/\D/g, '');
  const code = String(body.code || '');
  const minutes = Math.min(30, Math.max(1, Number(body.minutes || 10)));
  if (!validPhone(phone) || !validCode(code)) return [422, { error: 'invalid_request' }];
  if (!state.connected || !state.sock) return [503, { error: 'not_linked' }];

  return queue.push(async () => {
    const [found] = await state.sock.onWhatsApp(toJid(phone));
    if (!found?.exists) return [422, { error: 'not_on_whatsapp' }];

    // A moment of "typing…" first, as a person sending it would.
    await state.sock.presenceSubscribe(found.jid).catch(() => undefined);
    await state.sock.sendPresenceUpdate('composing', found.jid).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 800 + Math.floor(Math.random() * 700)));
    await state.sock.sendPresenceUpdate('paused', found.jid).catch(() => undefined);

    const sent = await state.sock.sendMessage(found.jid, { text: otpText(code, minutes) });
    return [200, { ok: true, id: sent?.key?.id ?? null }];
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (!authorised(req, url)) return send(res, 401, { error: 'unauthorised' });

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, {
        connected: state.connected,
        number: state.me,
        sent: queue.stats(),
        last_error: state.lastError,
      });
    }

    if (req.method === 'GET' && url.pathname === '/qr') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      if (state.connected) return res.end(`<p style="font:16px system-ui">Linked as +${state.me}. Nothing to scan.</p>`);
      if (!state.qr) {
        const detail = state.lastError
          ? `<p style="color:#8a1f1a;font-weight:600">Last attempt: ${state.lastError.reason} (code ${state.lastError.status ?? '—'} at ${state.lastError.date}).</p>`
          : '';
        return res.end(
          `<meta http-equiv="refresh" content="5">` +
          `<div style="font:16px system-ui;text-align:center;margin-top:40px">` +
          `<p>Waiting for a QR code…</p>${detail}` +
          `<p style="color:#8a1f1a;font-size:12">If this stays like this, check the gateway logs for the real reason.</p>` +
          `</div>`,
        );
      }
      const image = await QRCode.toDataURL(state.qr, { margin: 1, width: 320 });
      return res.end(
        `<meta http-equiv="refresh" content="20"><div style="font:16px system-ui;text-align:center;margin-top:40px">` +
          `<p>WhatsApp → Settings → Linked devices → Link a device</p><img src="${image}" alt="QR code"></div>`,
      );
    }

    if (req.method === 'POST' && url.pathname === '/send-otp') {
      const [status, body] = await sendOtp(await readJson(req));
      return send(res, status, body);
    }

    return send(res, 404, { error: 'not_found' });
  } catch (error) {
    if (error.code === 'hourly_limit' || error.code === 'daily_limit') return send(res, 429, { error: error.code });
    logger.error(error);
    return send(res, 502, { error: 'send_failed' });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`WhatsApp gateway on http://${config.host}:${config.port}`);
  connect().catch((error) => {
    logger.error(error);
    process.exit(1);
  });
});
