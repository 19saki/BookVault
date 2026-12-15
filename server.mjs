/**
 * BookVault local server — static files + auto-backup into ./backup
 * Usage: node server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const BACKUP = path.join(ROOT, 'backup');
const PORT = Number(process.env.PORT || 5173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

fs.mkdirSync(BACKUP, { recursive: true });

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function safeName(name) {
  return String(name || 'backup')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'backup';
}

function writeBackup(payload) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const kind = safeName(payload.kind || 'bookvault');
  const latest = path.join(BACKUP, `${kind}-latest.json`);
  const dated = path.join(BACKUP, `${kind}-${stamp}.json`);
  const data = payload.data ?? payload;
  // Reject empty / kind-only payloads so a failed beacon cannot wipe good backups
  if (!data || (typeof data === 'object' && !data.bookmarks && data.type !== 'folder' && data.type !== 'bookvault-bundle')) {
    throw new Error('invalid backup payload');
  }
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  fs.writeFileSync(latest, text, 'utf8');
  fs.writeFileSync(dated, text, 'utf8');
  const bmCount = data?.bookmarks?.children?.length
    ?? (data?.type === 'folder' ? data.children?.length : 0)
    ?? 0;
  console.log(`[backup] wrote ${kind}-latest.json (${text.length} bytes, top children≈${bmCount})`);
  // Keep only the newest 12 dated files per kind
  const prefix = `${kind}-`;
  const datedFiles = fs.readdirSync(BACKUP)
    .filter(f => f.startsWith(prefix) && f.endsWith('.json') && !f.endsWith('-latest.json'))
    .sort()
    .reverse();
  datedFiles.slice(12).forEach(f => {
    try { fs.unlinkSync(path.join(BACKUP, f)); } catch { /* ignore */ }
  });
  return { latest: path.basename(latest), dated: path.basename(dated) };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    send(res, 204, '');
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/api/backup/status') {
    send(res, 200, JSON.stringify({ ok: true, backupDir: 'backup' }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/backup') {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 20e6) req.destroy(); });
    req.on('end', () => {
      try {
        const payload = JSON.parse(raw || '{}');
        const result = writeBackup(payload);
        send(res, 200, JSON.stringify({ ok: true, ...result }), 'application/json; charset=utf-8');
      } catch (err) {
        send(res, 400, JSON.stringify({ ok: false, error: String(err.message || err) }), 'application/json; charset=utf-8');
      }
    });
    return;
  }

  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) {
    send(res, 403, 'Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, 404, 'Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    send(res, 200, data, MIME[ext] || 'application/octet-stream');
  });
});

server.listen(PORT, () => {
  console.log(`BookVault → http://localhost:${PORT}`);
  console.log(`Auto-backup folder → ${BACKUP}`);
});
