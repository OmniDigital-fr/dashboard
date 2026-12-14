'use strict';
// Autenticação: um administrador (variáveis de ambiente no 1.º arranque), scrypt, sessões por cookie, limite de tentativas.
const crypto = require('node:crypto');
const db = require('./db');

const COOKIE = 'dash_session';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60000;
const fails = new Map();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function bootstrapAdmin() {
  const email = (process.env.DASH_ADMIN_EMAIL || '').trim().toLowerCase();
  const pw = process.env.DASH_ADMIN_PASSWORD || '';
  const count = db.val('SELECT COUNT(*) FROM users');
  if (!email || !pw) {
    if (!count) console.warn('[auth] Nenhum utilizador: defina DASH_ADMIN_EMAIL e DASH_ADMIN_PASSWORD e reinicie.');
    return;
  }
  if (pw.length < 12) { console.warn('[auth] DASH_ADMIN_PASSWORD deve ter pelo menos 12 caracteres'); return; }
  const existing = db.get('SELECT * FROM users WHERE email = ?', email);
  if (!existing && !count) {
    db.run('INSERT INTO users(email, password_hash, created_at) VALUES(?,?,?)', email, hashPassword(pw), db.ts());
    console.log('[auth] Administrador criado:', email);
  } else if (existing && process.env.DASH_ADMIN_RESET === '1') {
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(pw), existing.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', existing.id);
    console.log('[auth] Palavra-passe reposta. Retire DASH_ADMIN_RESET.');
  }
}

function tooManyFails(ip) {
  const now = Date.now();
  const list = (fails.get(ip) || []).filter((t) => now - t < FAIL_WINDOW_MS);
  fails.set(ip, list);
  return list.length >= MAX_FAILS;
}

function login(email, pw, ip) {
  if (tooManyFails(ip)) return { error: 'Demasiadas tentativas. Tente de novo dentro de 15 minutos.', status: 429 };
  const u = db.get('SELECT * FROM users WHERE email = ?', String(email || '').trim().toLowerCase());
  if (!u || !verifyPassword(String(pw || ''), u.password_hash)) {
    fails.get(ip).push(Date.now());
    return { error: 'Email ou palavra-passe incorretos', status: 401 };
  }
  fails.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_DAYS * 86400000);
  db.run('INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES(?,?,?,?)', sha(token), u.id, db.ts(), db.ts(exp));
  db.run('DELETE FROM sessions WHERE expires_at < ?', db.ts());
  return { token, user: { email: u.email } };
}

function cookieValue(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
function userFor(req) {
  const t = cookieValue(req);
  if (!t) return null;
  const s = db.get('SELECT s.*, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE token_hash = ? AND expires_at > ?', sha(t), db.ts());
  return s ? { email: s.email } : null;
}
function logout(req) {
  const t = cookieValue(req);
  if (t) db.run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
}
function cookie(req, token, days = SESSION_DAYS) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${secure}`;
}

module.exports = { bootstrapAdmin, login, logout, userFor, cookie };
