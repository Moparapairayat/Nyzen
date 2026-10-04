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

const fs = require('node:fs');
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
  Browsers,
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
const state = { sock: null, connected: false, me: null, qr: null };

let reconnectTimer = null;
let isConnecting = false;

function cleanAuthDir() {
  try {
    if (fs.existsSync(config.authDir)) {
      fs.rmSync(config.authDir, { recursive: true, force: true });
      console.log('Cleaned WhatsApp auth directory.');
    }
  } catch (err) {
    logger.error({ err }, 'Failed to remove auth dir');
  }
}

async function safeCloseSocket() {
  if (state.sock) {
    try {
      state.sock.ev.removeAllListeners();
      state.sock.ws?.close();
    } catch {}
    state.sock = null;
  }
}

function scheduleReconnect(delayMs = 3000) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect().catch((error) => logger.error(error));
  }, delayMs);
}

async function resetSession() {
  console.log('Resetting WhatsApp session and clearing auth...');
  state.connected = false;
  state.qr = null;
  state.me = null;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  await safeCloseSocket();
  cleanAuthDir();
  await connect().catch((error) => logger.error(error));
}

async function connect() {
  if (isConnecting) return;
  isConnecting = true;

  try {
    if (!fs.existsSync(config.authDir)) {
      fs.mkdirSync(config.authDir, { recursive: true });
    }

    const { state: auth, saveCreds } = await useMultiFileAuthState(config.authDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

    await safeCloseSocket();

    const sock = makeWASocket({
      version,
      auth,
      logger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
    });
    state.sock = sock;

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        state.qr = qr;
        console.log(`New WhatsApp QR code generated. Scan in WhatsApp → Linked devices.`);
      }
      if (connection === 'open') {
        state.connected = true;
        state.qr = null;
        state.me = sock.user?.id?.split(':')[0] ?? null;
        console.log(`Linked to WhatsApp as +${state.me}.`);
      }
      if (connection === 'close') {
        state.connected = false;
        state.qr = null;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        console.log(`WhatsApp connection closed (statusCode: ${statusCode}).`);

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired;
        const isRegistered = Boolean(auth?.creds?.registered);

        if (isLoggedOut || (!isRegistered && !isRestartRequired)) {
          console.log(`Clearing unauthenticated or logged-out session for fresh QR...`);
          cleanAuthDir();
        }

        const delay = isRestartRequired ? 1000 : 3000;
        scheduleReconnect(delay);
      }
    });
  } catch (error) {
    logger.error({ error }, 'Failed to initialize WhatsApp connection');
    scheduleReconnect(5000);
  } finally {
    isConnecting = false;
  }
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
      return send(res, 200, { connected: state.connected, number: state.me, sent: queue.stats() });
    }

    if (req.method === 'GET' && url.pathname === '/qr') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });

      const tokenParam = encodeURIComponent(url.searchParams.get('token') || '');

      // Allow manual reset / force fresh QR
      if (url.searchParams.get('reset') === '1' || url.searchParams.get('action') === 'reset') {
        await resetSession();
        return res.end(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta http-equiv="refresh" content="3;url=/qr?token=${tokenParam}">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <style>body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 80vh; text-align: center; background: #f8fafc; color: #1e293b; }</style>
            </head>
            <body>
              <div style="background: white; padding: 32px; border-radius: 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.08); max-width: 400px;">
                <h3 style="margin-top:0">🔄 Resetting WhatsApp Session...</h3>
                <p style="color: #64748b;">Clearing old session data and generating a fresh QR code. Please wait 3 seconds...</p>
              </div>
            </body>
          </html>
        `);
      }

      if (state.connected) {
        return res.end(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <style>body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 80vh; text-align: center; background: #f8fafc; color: #1e293b; } .card { background: white; padding: 36px; border-radius: 16px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); max-width: 420px; } .btn { display: inline-block; margin-top: 20px; padding: 10px 20px; background: #ef4444; color: white; text-decoration: none; border-radius: 8px; font-weight: 500; font-size: 14px; }</style>
            </head>
            <body>
              <div class="card">
                <div style="font-size: 48px; margin-bottom: 12px;">✅</div>
                <h2 style="margin: 0 0 8px 0; color: #059669;">Linked & Connected</h2>
                <p style="color: #475569; font-size: 16px;">WhatsApp number: <strong>+${state.me}</strong></p>
                <p style="color: #64748b; font-size: 14px;">The gateway is ready and sending OTP messages.</p>
                <a href="/qr?token=${tokenParam}&reset=1" class="btn" onclick="return confirm('Disconnect this number and link a new one?')">Disconnect & Link New Number</a>
              </div>
            </body>
          </html>
        `);
      }

      if (!state.qr) {
        if (!isConnecting && !state.sock) {
          scheduleReconnect(100);
        }
        return res.end(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta http-equiv="refresh" content="3">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <style>body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 80vh; text-align: center; background: #f8fafc; color: #1e293b; } .card { background: white; padding: 36px; border-radius: 16px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); max-width: 420px; } .btn { display: inline-block; margin-top: 20px; padding: 10px 20px; background: #0284c7; color: white; text-decoration: none; border-radius: 8px; font-weight: 500; font-size: 14px; }</style>
            </head>
            <body>
              <div class="card">
                <div style="font-size: 36px; margin-bottom: 12px;">⏳</div>
                <h3 style="margin-top:0">Waiting for a QR code…</h3>
                <p style="color: #64748b; font-size: 14px;">Connecting to WhatsApp servers. Page will refresh automatically.</p>
                <a href="/qr?token=${tokenParam}&reset=1" class="btn">🔄 Reset & Force New QR Code</a>
              </div>
            </body>
          </html>
        `);
      }

      const image = await QRCode.toDataURL(state.qr, { margin: 1, width: 320 });
      return res.end(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta http-equiv="refresh" content="18">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 80vh; text-align: center; background: #f8fafc; color: #1e293b; } .card { background: white; padding: 32px; border-radius: 16px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); max-width: 420px; } .btn { display: inline-block; margin-top: 16px; padding: 8px 16px; background: #f1f5f9; color: #475569; text-decoration: none; border-radius: 8px; font-weight: 500; font-size: 13px; border: 1px solid #cbd5e1; }</style>
          </head>
          <body>
            <div class="card">
              <h2 style="margin: 0 0 12px 0; color: #0f172a;">Link WhatsApp Gateway</h2>
              <p style="color: #475569; font-size: 14px; margin-bottom: 20px;">Open <strong>WhatsApp</strong> → <strong>Settings</strong> → <strong>Linked devices</strong> → <strong>Link a device</strong> and scan:</p>
              <img src="${image}" alt="WhatsApp QR Code" style="width: 280px; height: 280px; display: block; margin: 0 auto; border-radius: 8px; border: 1px solid #e2e8f0;">
              <p style="color: #94a3b8; font-size: 12px; margin-top: 12px;">Auto-refreshes every 18 seconds</p>
              <a href="/qr?token=${tokenParam}&reset=1" class="btn">🔄 Refresh / Generate New QR</a>
            </div>
          </body>
        </html>
      `);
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
