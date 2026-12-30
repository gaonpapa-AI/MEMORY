// 나만의 공부방 서버. 추가 설치 없이 Node.js만 있으면 돌아간다.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadContent, findItem } from './content.js';
import { Records } from './records.js';
import { AI, readEnv } from './ai.js';
import { getCerts } from './certs.js';
import { programVersion } from './version.js';
import { summary, addDays, plain } from '../public/js/core.js';

const QR = createRequire(import.meta.url)('./vendor/qrcode.cjs');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public'), VERSION = programVersion();
const PORT = Number(process.env.STUDY_PORT) || 8800, TLS_PORT = Number(process.env.STUDY_TLS_PORT) || PORT + 43;
const DATA = process.env.STUDY_DATA || path.join(ROOT, 'data');
const RUNTIME = process.env.STUDY_RUNTIME || path.join(ROOT, 'runtime');
fs.mkdirSync(RUNTIME, { recursive: true });
const log = m => { try { fs.appendFileSync(path.join(RUNTIME, 'log.txt'), `${new Date().toISOString()} ${m}\n`); } catch { /* 기록 실패는 무시 */ } };
process.on('uncaughtException', e => { log('오류: ' + e.message); if (['EADDRINUSE', 'EACCES'].includes(e.code)) process.exit(1); });

const records = new Records(process.env.STUDY_RECORDS || path.join(DATA, 'records'));
const ai = new AI({ env: readEnv([path.join(ROOT, '.env'), path.join(ROOT, '..', '.env')]), cacheDir: process.env.STUDY_CACHE || path.join(DATA, 'cache'), log });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
    const virtual = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|Docker|br-|Tailscale|ZeroTier|VPN|Loopback/i.test(name);
    out.push({ ip: a.address, score: (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) });
  }
  return out.sort((a, b) => a.score - b.score).map(x => x.ip);
}

let tls = null, tlsIps = '', tlsServer = null;
function refreshTls() {
  const ips = addresses(), k = ips.join();
  if (tls && k === tlsIps) return;
  tls = getCerts(path.join(RUNTIME, 'certs'), ips, os.hostname()); tlsIps = k;
  tlsServer?.setSecureContext({ key: tls.key, cert: tls.cert });
}

const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const hostName = req => { try { return new URL('http://' + req.headers.host).hostname; } catch { return ''; } };
const hostOk = h => net.isIP(h) || h === 'localhost' || h.endsWith('.local') || h === os.hostname().toLowerCase();
function send(res, code, body, type = TYPES['.json'], headers = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...headers });
  res.end(type === TYPES['.json'] && typeof body !== 'string' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
}
const readBody = req => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', d => { n += d.length; if (n > 4e6) { no(Object.assign(new Error('too big'), { code: 413 })); req.destroy(); } else parts.push(d); });
  req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { no(Object.assign(new Error('bad json'), { code: 400 })); } });
  req.on('error', no);
});

// 화면 파일이 바뀌면 버전이 저절로 바뀌어 태블릿에 새 화면이 받아진다.
function serviceWorker() {
  const files = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
  walk(PUBLIC);
  const h = crypto.createHash('sha256'); files.sort();
  for (const f of files) h.update(path.relative(PUBLIC, f)).update(fs.readFileSync(f));
  const urls = files.map(f => '/' + path.relative(PUBLIC, f).split(path.sep).join('/')).filter(u => !/^\/(sw\.js|start\.html|tablet\.html|index\.html)$|\.txt$/.test(u));
  return fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace("['__FILES__']", JSON.stringify(['/', ...urls]));
}

const api = {
  'GET /api/ping': (req, res) => send(res, 200, { app: 'study-room', ok: true, version: VERSION }, undefined, { 'access-control-allow-origin': '*' }),
  'GET /api/content': (req, res) => { const { subjects } = loadContent(DATA); send(res, 200, { subjects }); },
  'GET /api/info': async (req, res) => {
    refreshTls();
    const ips = addresses(), c = loadContent(DATA);
    const tablets = await Promise.all(ips.slice(0, 3).map(async ip => ({ url: `http://${ip}:${PORT}/tablet`, open: `http://${ip}:${PORT}`, qr: await QR.toString(`http://${ip}:${PORT}/tablet`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) })));
    send(res, 200, { tablets, tlsPort: TLS_PORT, local: isLocal(req), problems: c.problems, ai: ai.mode, records: records.events.length });
  },
  'GET /study-room.crt': (req, res) => { refreshTls(); send(res, 200, tls.ca, 'application/x-x509-ca-cert'); },
  'GET /sw.js': (req, res) => send(res, 200, serviceWorker(), TYPES['.js']),
  'POST /api/sync': async (req, res) => {
    const b = await readBody(req);
    records.add(b.events); records.saveSettings(b.settings);
    send(res, 200, records.since(b.log, b.cursor));
  },
  'POST /api/explain': async (req, res) => {
    const b = await readBody(req), hit = findItem(loadContent(DATA), b.subject, b.item);
    if (!hit) return send(res, 404, { error: '문제를 찾지 못했어요' });
    send(res, 200, await ai.explain(hit.subject, hit.item));
  },
  'POST /api/briefing': async (req, res) => {
    const b = await readBody(req);
    if (!/^\d{4}-\d\d-\d\d$/.test(b.week) || Number.isNaN(Date.parse(b.week))) return send(res, 400, { error: '날짜가 올바르지 않아요' });
    const s = summary(records.events, b.week, addDays(b.week, 6)), c = loadContent(DATA);
    const all = new Map(c.subjects.flatMap(x => x.units.flatMap(u => u.items)).map(i => [i.id, i]));
    const words = s.topWrong.filter(w => all.has(w.item)).slice(0, 5).map(w => { const i = all.get(w.item); return { question: plain(i.question), answer: plain(i.answer), wrong: w.wrong }; });
    send(res, 200, await ai.briefing(s, words, b.refresh === true));
  },
  'POST /api/pin-reset': (req, res) => { if (!isLocal(req)) return send(res, 403, { error: 'PC에서만 할 수 있어요' }); records.resetPin(); send(res, 200, { ok: true }); },
  'POST /api/quit': (req, res) => { if (!isLocal(req)) return send(res, 403, { error: 'PC에서만 할 수 있어요' }); send(res, 200, { ok: true }); log('끔'); setTimeout(() => process.exit(0), 300); },
};
const PAGES = { '/': 'index.html', '/start': 'start.html', '/tablet': 'tablet.html' };

async function handle(req, res) {
  try {
    if (!hostOk(hostName(req))) return send(res, 403, { error: '주소를 확인해 주세요' });
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), fn = api[`${req.method} ${p}`];
    if (req.method === 'POST') { // 다른 웹사이트가 몰래 보내는 요청을 막는다
      const o = req.headers.origin;
      if (!/^application\/json/.test(req.headers['content-type'] || '') || (o && new URL(o).host !== req.headers.host)) return send(res, 403, { error: '허용되지 않은 요청이에요' });
    }
    if (fn) return await fn(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: '지원하지 않아요' });
    const file = path.join(PUBLIC, PAGES[p] || p);
    if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, '페이지를 찾지 못했어요', TYPES['.txt']);
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream', { 'content-security-policy': `default-src 'self'; connect-src 'self' https:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'` });
  } catch (e) {
    if (!e.code || typeof e.code !== 'number') log('요청 오류: ' + e.message);
    if (!res.headersSent) send(res, typeof e.code === 'number' ? e.code : 500, { error: '잠시 뒤에 다시 해 주세요' });
  }
}

http.createServer(handle).listen(PORT, '0.0.0.0', () => {
  log(`켜짐: http://127.0.0.1:${PORT}`); console.log(`나만의 공부방이 켜졌어요: http://127.0.0.1:${PORT}/start`);
  try {
    refreshTls();
    tlsServer = https.createServer({ key: tls.key, cert: tls.cert }, handle);
    tlsServer.on('error', e => log('https 오류: ' + e.message)); tlsServer.listen(TLS_PORT, '0.0.0.0');
    setInterval(() => { try { refreshTls(); } catch (e) { log('인증서 오류: ' + e.message); } }, 60_000);
  } catch (e) { log('인증서 오류: ' + e.message); }
});
