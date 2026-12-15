'use strict';
// Omni Digital — dashboard de estatísticas dos sites geridos (GA4 + disponibilidade). Ponto de entrada (Hostinger, Node.js).
process.env.TZ = process.env.TZ || 'Europe/Paris';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./src/db');
const auth = require('./src/auth');
const google = require('./src/google');
const metrics = require('./src/metrics');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = +process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'",
};

class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (cond, msg, status = 400) => { if (!cond) throw new ApiError(status, msg); };

function send(res, status, payload, type = 'application/json; charset=utf-8', extra = {}) {
  const data = Buffer.isBuffer(payload) || typeof payload === 'string' ? payload : JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...HEADERS, ...extra });
  res.end(data);
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 100000) { reject(new ApiError(413, 'Pedido demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { const raw = Buffer.concat(chunks).toString('utf8'); if (!raw) return resolve({}); try { resolve(JSON.parse(raw)); } catch { reject(new ApiError(400, 'JSON inválido')); } });
    req.on('error', reject);
  });
}

function serveStatic(res, pathname) {
  let rel = pathname === '/' || pathname.startsWith('/r/') ? '/index.html' : pathname === '/login' ? '/login.html' : pathname;
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8');
  send(res, 200, fs.readFileSync(full), MIME[path.extname(full)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
}

// ---------------------------------------------------------------- rotas
const routes = [];
const route = (method, pattern, handler, { open = false } = {}) => routes.push({ method, re: new RegExp(`^${pattern}$`), handler, open });

const siteById = (id) => { const s = db.get('SELECT * FROM sites WHERE id = ?', +id); need(s, 'Site não encontrado', 404); return s; };
const publicSite = (s) => ({ id: s.id, name: s.name, domain: s.domain, client: s.client, has_ga: metrics.hasGa(s) });
const cleanDomain = (d) => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
function siteFields(body) {
  const f = {};
  if ('name' in body) f.name = String(body.name || '').trim().slice(0, 100);
  if ('domain' in body) f.domain = cleanDomain(body.domain);
  if ('client' in body) f.client = String(body.client || '').trim().slice(0, 100);
  if ('ga4_property_id' in body) f.ga4_property_id = String(body.ga4_property_id || '').replace(/^properties\//, '').trim();
  if ('measurement_id' in body) f.measurement_id = String(body.measurement_id || '').trim().toUpperCase();
  if ('notes' in body) f.notes = String(body.notes || '').slice(0, 2000);
  if ('active' in body) f.active = body.active ? 1 : 0;
  if ('position' in body) f.position = +body.position || 0;
  if (f.name !== undefined) need(f.name, 'Nome obrigatório');
  if (f.domain !== undefined) need(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(f.domain), 'Domínio inválido (ex.: exemplo.fr)');
  if (f.ga4_property_id) need(/^\d{6,}$/.test(f.ga4_property_id), 'O ID da propriedade GA4 é um número (ex.: 506482162), não o ID G-…');
  if (f.measurement_id) need(/^G-[A-Z0-9]{4,}$/.test(f.measurement_id), 'ID de medição inválido (ex.: G-ABC123XYZ)');
  return f;
}

route('POST', '/api/auth/login', async ({ req, res, body }) => {
  const r = auth.login(body.email, body.password, clientIp(req));
  if (r.error) throw new ApiError(r.status, r.error);
  res.setHeader('Set-Cookie', auth.cookie(req, r.token));
  return { user: r.user };
}, { open: true });
route('POST', '/api/auth/logout', ({ req, res }) => { auth.logout(req); res.setHeader('Set-Cookie', auth.cookie(req, '', 0)); return { ok: true }; }, { open: true });
route('GET', '/api/auth/me', ({ user }) => ({ user }));

const publicUrl = (req) => (process.env.DASH_PUBLIC_URL || `${req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(req.headers.host || '') ? 'http' : 'https')}://${req.headers.host}`).replace(/\/+$/, '');
const redirectUri = (req) => `${publicUrl(req)}/api/google/callback`;
const clearAllCaches = () => db.all('SELECT id FROM sites').forEach((s) => metrics.clearCache(s.id));
const redirect = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', ...HEADERS }); res.end(); };

route('GET', '/api/status', ({ req }) => {
  const o = google.oauthStored();
  return {
    google: google.configured(), mode: google.mode(), identity: google.identity(), demo: metrics.demoMode(),
    service_email: google.serviceEmail(), oauth_ready: google.oauthReady(), oauth_email: o ? o.email : null,
    oauth_connected_at: o ? o.connected_at : null, redirect_uri: redirectUri(req),
  };
});

// Ligação da conta Google do administrador (OAuth). O retorno da Google chega por GET com o cookie de sessão (SameSite=Lax).
route('GET', '/api/google/connect', ({ req, res }) => {
  try { redirect(res, google.authUrl(redirectUri(req))); } catch (e) { redirect(res, `/#/sites?google_error=${encodeURIComponent(e.message)}`); }
});
route('GET', '/api/google/callback', async ({ req, res, query }) => {
  let to = '/#/sites?google=ok';
  try {
    if (query.get('error')) throw new Error(query.get('error') === 'access_denied' ? 'Autorização recusada no ecrã da Google' : `Google: ${query.get('error')}`);
    await google.finishAuth(String(query.get('code') || ''), String(query.get('state') || ''), redirectUri(req));
    clearAllCaches();
    console.log('[google] Conta Google ligada:', google.identity());
  } catch (e) {
    console.warn('[google] Ligação falhou:', e.message);
    to = `/#/sites?google_error=${encodeURIComponent(e.message)}`;
  }
  redirect(res, to);
});
route('POST', '/api/google/disconnect', async () => { await google.disconnect(); clearAllCaches(); return { ok: true }; });
// Preenche o ID da propriedade dos sites que não o têm, pelo ID de medição (G-…) ou pelo domínio do fluxo web.
route('POST', '/api/google/detect', async () => {
  need(google.configured(), 'Ligue primeiro a conta Google');
  const props = await google.listProperties();
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const updated = [];
  for (const s of db.all('SELECT * FROM sites ORDER BY position, id')) {
    if (s.ga4_property_id) continue;
    const p = props.find((x) => x.streams.some((st) => s.measurement_id && st.measurement_id === s.measurement_id))
      || props.find((x) => x.streams.some((st) => host(st.uri) === s.domain));
    if (!p) continue;
    const mid = s.measurement_id || (p.streams.find((st) => host(st.uri) === s.domain) || {}).measurement_id || '';
    db.run('UPDATE sites SET ga4_property_id = ?, measurement_id = ? WHERE id = ?', p.id, mid, s.id);
    metrics.clearCache(s.id);
    updated.push({ site: s.name, property: p.id, name: p.name });
  }
  return { updated, properties: props.map((p) => ({ id: p.id, name: p.name, account: p.account, streams: p.streams })) };
});
route('GET', '/api/overview', async () => ({ demo: metrics.demoMode(), generated_at: db.ts(), sites: await metrics.overview() }));

route('GET', '/api/sites', () => db.all('SELECT * FROM sites ORDER BY position, id'));
route('POST', '/api/sites', ({ body }) => {
  const f = siteFields({ active: 1, ...body });
  need(f.name && f.domain, 'Nome e domínio obrigatórios');
  need(!db.get('SELECT 1 x FROM sites WHERE domain = ?', f.domain), 'Este domínio já existe');
  const pos = (db.val('SELECT MAX(position) FROM sites') || 0) + 1;
  const id = db.run('INSERT INTO sites(name, domain, client, ga4_property_id, measurement_id, notes, active, position, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    f.name, f.domain, f.client || '', f.ga4_property_id || '', f.measurement_id || '', f.notes || '', f.active, pos, db.ts()).lastInsertRowid;
  return db.get('SELECT * FROM sites WHERE id = ?', id);
});
route('PUT', '/api/sites/(\\d+)', ({ params: [id], body }) => {
  siteById(id);
  const f = siteFields(body);
  if (f.domain) need(!db.get('SELECT 1 x FROM sites WHERE domain = ? AND id != ?', f.domain, +id), 'Este domínio já existe');
  if (Object.keys(f).length) db.run(`UPDATE sites SET ${Object.keys(f).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(f), +id);
  metrics.clearCache(+id);
  return db.get('SELECT * FROM sites WHERE id = ?', +id);
});
route('DELETE', '/api/sites/(\\d+)', ({ params: [id] }) => { siteById(id); db.run('DELETE FROM sites WHERE id = ?', +id); metrics.clearCache(+id); return { ok: true }; });

route('GET', '/api/sites/(\\d+)/report', async ({ params: [id], query }) => {
  const s = siteById(id);
  return { site: { ...publicSite(s), measurement_id: s.measurement_id, share_token: s.share_token }, range: query.get('range') || '28d',
    report: await metrics.report(s, query.get('range') || '28d'), uptime: metrics.uptimeSummary(s.id) };
});
route('GET', '/api/sites/(\\d+)/realtime', ({ params: [id] }) => metrics.realtime(siteById(id)));
route('GET', '/api/sites/(\\d+)/uptime', ({ params: [id] }) => ({ summary: metrics.uptimeSummary(+id), series: metrics.uptimeSeries(siteById(id).id) }));
route('POST', '/api/sites/(\\d+)/refresh', ({ params: [id] }) => { metrics.clearCache(siteById(id).id); return { ok: true }; });
// Link de partilha (só leitura) para mostrar o relatório a um cliente; apagar o link desativa-o de imediato.
route('POST', '/api/sites/(\\d+)/share', ({ params: [id] }) => {
  siteById(id);
  const token = crypto.randomBytes(18).toString('base64url');
  db.run('UPDATE sites SET share_token = ? WHERE id = ?', token, +id);
  return { share_token: token };
});
route('DELETE', '/api/sites/(\\d+)/share', ({ params: [id] }) => { siteById(id); db.run('UPDATE sites SET share_token = NULL WHERE id = ?', +id); return { ok: true }; });

// Acesso do cliente (link de partilha): só o relatório do seu site, sem disponibilidade interna nem outros sites.
const byToken = (t) => { const s = /^[A-Za-z0-9_-]{20,40}$/.test(t) && db.get('SELECT * FROM sites WHERE share_token = ? AND active = 1', t); need(s, 'Link inválido ou desativado', 404); return s; };
route('GET', '/api/public/([A-Za-z0-9_-]+)/report', async ({ params: [t], query }) => {
  const s = byToken(t);
  const range = ['7d', '28d', '90d', '12m'].includes(query.get('range')) ? query.get('range') : '28d';
  return { site: publicSite(s), range, report: await metrics.report(s, range) };
}, { open: true });
route('GET', '/api/public/([A-Za-z0-9_-]+)/realtime', async ({ params: [t] }) => {
  const r = await metrics.realtime(byToken(t));
  return { active: r.active ?? null, demo: r.demo, missing: r.missing };
}, { open: true });

// ---------------------------------------------------------------- servidor
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const { pathname } = url;
  try {
    if (pathname === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8');
    if (pathname === '/healthz') return send(res, 200, { ok: true });
    if (!pathname.startsWith('/api/')) return serveStatic(res, pathname);
    const r = routes.find((x) => x.method === req.method && x.re.test(pathname));
    if (!r) throw new ApiError(404, 'Rota desconhecida');
    const user = auth.userFor(req);
    if (!r.open && !user) throw new ApiError(401, 'Sessão expirada: entre de novo');
    if (req.method !== 'GET' && !r.open) {
      // Pedidos de escrita só a partir do próprio dashboard (proteção CSRF além do cookie SameSite).
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new ApiError(403, 'Origem não autorizada');
    }
    const body = ['POST', 'PUT'].includes(req.method) ? await readJson(req) : {};
    const out = await r.handler({ req, res, body, user, query: url.searchParams, params: r.re.exec(pathname).slice(1) });
    if (!res.writableEnded) send(res, 200, out);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error('[erro]', req.method, pathname, e);
    if (!res.headersSent) send(res, status, { error: status === 500 ? `Erro interno: ${e.message}` : e.message });
  }
});

db.init();
auth.bootstrapAdmin();
metrics.startMonitor();
server.listen(PORT, () => console.log(`[dashboard] http://localhost:${PORT} · ${google.configured() ? `GA4 via ${google.identity()} (${google.mode() === 'oauth' ? 'conta Google' : 'conta de serviço'})` : `modo demonstração${google.oauthReady() ? ' (cliente OAuth pronto: ligue a conta Google em Sites)' : ''}`}`));
