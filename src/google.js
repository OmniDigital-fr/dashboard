'use strict';
// Google Analytics (GA4) sem bibliotecas. Duas formas de autenticação:
//  1. Conta Google do administrador (OAuth, recomendado): GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET no
//     ambiente; o administrador clica «Ligar conta Google» em Sites e o refresh token fica na base de dados.
//     Lê todas as propriedades a que essa conta tem acesso, sem acrescentar ninguém no Analytics.
//  2. Conta de serviço: GA_SERVICE_ACCOUNT_JSON (o JSON inteiro) ou GA_SERVICE_ACCOUNT_FILE (caminho), com o
//     email da conta acrescentado como «Leitor» em cada propriedade. Usada só se a conta Google não estiver ligada.
const crypto = require('node:crypto');
const fs = require('node:fs');
const db = require('./db');

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const DATA_API = 'https://analyticsdata.googleapis.com/v1beta';
const ADMIN_API = 'https://analyticsadmin.googleapis.com/v1beta';

let account;
let token = null; // { value, exp, mode }

// ---------------------------------------------------------------- conta de serviço
function loadAccount() {
  if (account !== undefined) return account;
  account = null;
  try {
    let raw = process.env.GA_SERVICE_ACCOUNT_JSON || '';
    if (!raw && process.env.GA_SERVICE_ACCOUNT_FILE) raw = fs.readFileSync(process.env.GA_SERVICE_ACCOUNT_FILE, 'utf8');
    if (raw) {
      const j = JSON.parse(raw);
      if (j.client_email && j.private_key) account = { email: j.client_email, key: j.private_key.replace(/\\n/g, '\n') };
      else console.warn('[google] Conta de serviço sem client_email ou private_key');
    }
  } catch (e) {
    console.warn('[google] Conta de serviço ilegível:', e.message);
  }
  return account;
}
const serviceEmail = () => (loadAccount() || {}).email || '';
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(`Autenticação Google recusada: ${j.error_description || j.error || res.status}`); e.code = j.error; throw e; }
  return j;
}

async function serviceToken() {
  const acc = loadAccount();
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: acc.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }))}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(acc.key);
  return tokenRequest({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` });
}

// ---------------------------------------------------------------- conta Google (OAuth)
const oauthClient = () => {
  const id = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const secret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  return id && secret ? { id, secret } : null;
};
const oauthStored = () => {
  const r = db.get("SELECT value FROM settings WHERE key = 'google_oauth'");
  try { return r ? JSON.parse(r.value) : null; } catch { return null; }
};
const oauthActive = () => !!(oauthClient() && oauthStored());

const pendingStates = new Map(); // state -> expira (ms)
function authUrl(redirectUri) {
  const c = oauthClient();
  if (!c) throw new Error('Defina GOOGLE_OAUTH_CLIENT_ID e GOOGLE_OAUTH_CLIENT_SECRET no Hostinger e reinicie');
  const state = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  for (const [k, exp] of pendingStates) if (exp < now) pendingStates.delete(k);
  pendingStates.set(state, now + 10 * 60000);
  return `${AUTH_URL}?${new URLSearchParams({
    client_id: c.id, redirect_uri: redirectUri, response_type: 'code', scope: `openid email ${SCOPE}`,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  })}`;
}

async function finishAuth(code, state, redirectUri) {
  const exp = pendingStates.get(state);
  pendingStates.delete(state);
  if (!exp || exp < Date.now()) throw new Error('Pedido expirado: clique de novo em «Ligar conta Google»');
  const c = oauthClient();
  const j = await tokenRequest({ grant_type: 'authorization_code', code, client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri });
  if (!j.refresh_token) throw new Error('A Google não devolveu autorização permanente. Tente de novo.');
  if (!String(j.scope || '').includes(SCOPE)) throw new Error('Autorização sem acesso ao Google Analytics: marque a caixa do Analytics no ecrã da Google');
  let email = '';
  try { email = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString()).email || ''; } catch { /* sem email */ }
  db.run("INSERT INTO settings(key, value) VALUES('google_oauth', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    JSON.stringify({ refresh_token: j.refresh_token, email, connected_at: db.ts() }));
  token = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, mode: 'oauth' };
  return email;
}

async function disconnect() {
  const s = oauthStored();
  db.run("DELETE FROM settings WHERE key = 'google_oauth'");
  token = null;
  if (s) await fetch(`${REVOKE_URL}?token=${encodeURIComponent(s.refresh_token)}`, { method: 'POST', signal: AbortSignal.timeout(10000) }).catch(() => {});
}

// ---------------------------------------------------------------- comum
const mode = () => (oauthActive() ? 'oauth' : loadAccount() ? 'service' : null);
const configured = () => !!mode();
const identity = () => (mode() === 'oauth' ? oauthStored().email || 'conta Google' : serviceEmail());

async function accessToken() {
  const m = mode();
  if (!m) throw new Error('Google Analytics não ligado');
  if (token && token.mode === m && token.exp > Date.now() + 60000) return token.value;
  let j;
  if (m === 'oauth') {
    const c = oauthClient();
    try {
      j = await tokenRequest({ grant_type: 'refresh_token', refresh_token: oauthStored().refresh_token, client_id: c.id, client_secret: c.secret });
    } catch (e) {
      if (e.code === 'invalid_grant') throw new Error('A autorização Google expirou ou foi revogada: em Sites, clique «Ligar conta Google»');
      throw e;
    }
  } else {
    j = await serviceToken();
  }
  token = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, mode: m };
  return token.value;
}

async function request(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error((j.error && j.error.message) || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return j;
}

async function call(property, method, body) {
  try {
    return await request(`${DATA_API}/properties/${encodeURIComponent(property)}:${method}`, { method: 'POST', body });
  } catch (e) {
    if (e.status !== 403) throw e;
    throw new Error(mode() === 'oauth'
      ? `A conta ${identity()} não tem acesso à propriedade ${property}`
      : `Sem acesso à propriedade ${property}: acrescente ${serviceEmail()} como Leitor no GA4`);
  }
}

// Converte uma resposta GA4 em linhas { dimensão: valor, métrica: número }.
function rows(r) {
  const dims = (r.dimensionHeaders || []).map((h) => h.name);
  const mets = (r.metricHeaders || []).map((h) => h.name);
  return (r.rows || []).map((row) => {
    const o = {};
    dims.forEach((d, i) => { o[d] = row.dimensionValues[i].value; });
    mets.forEach((m, i) => { o[m] = Number(row.metricValues[i].value); });
    return o;
  });
}

const runReport = (property, body) => call(property, 'runReport', body).then(rows);
const runRealtime = (property, body) => call(property, 'runRealtimeReport', body).then(rows);

// Propriedades acessíveis, com os fluxos web (ID de medição e endereço). Usa a Google Analytics Admin API.
async function listProperties() {
  const props = [];
  let pageToken = '';
  try {
    do {
      const j = await request(`${ADMIN_API}/accountSummaries?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      for (const a of j.accountSummaries || []) for (const p of a.propertySummaries || []) {
        props.push({ id: p.property.replace('properties/', ''), name: p.displayName, account: a.displayName, streams: [] });
      }
      pageToken = j.nextPageToken || '';
    } while (pageToken);
  } catch (e) {
    if (/has not been used|is disabled|SERVICE_DISABLED/i.test(e.message)) throw new Error('Ative a «Google Analytics Admin API» no projeto Google Cloud e tente de novo');
    throw e;
  }
  await Promise.all(props.map(async (p) => {
    try {
      const j = await request(`${ADMIN_API}/properties/${p.id}/dataStreams?pageSize=50`);
      p.streams = (j.dataStreams || []).filter((s) => s.webStreamData)
        .map((s) => ({ measurement_id: s.webStreamData.measurementId, uri: s.webStreamData.defaultUri || '' }));
    } catch { /* propriedade sem acesso aos fluxos */ }
  }));
  return props;
}

module.exports = {
  configured, mode, identity, serviceEmail, oauthReady: () => !!oauthClient(), oauthStored,
  authUrl, finishAuth, disconnect, runReport, runRealtime, listProperties,
};
