'use strict';
// Google Analytics Data API (GA4) com uma conta de serviço, sem bibliotecas: JWT RS256 assinado com node:crypto.
// Credencial: GA_SERVICE_ACCOUNT_JSON (o JSON inteiro, numa variável de ambiente) ou GA_SERVICE_ACCOUNT_FILE (caminho).
// A conta de serviço só precisa do papel «Leitor» em cada propriedade GA4.
const crypto = require('node:crypto');
const fs = require('node:fs');

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://analyticsdata.googleapis.com/v1beta';

let account;
let token = null; // { value, exp }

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

const configured = () => !!loadAccount();
const serviceEmail = () => (loadAccount() || {}).email || '';
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken() {
  if (token && token.exp > Date.now() + 60000) return token.value;
  const acc = loadAccount();
  if (!acc) throw new Error('Conta de serviço Google não configurada');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: acc.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }))}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(acc.key);
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Autenticação Google recusada: ${j.error_description || j.error || res.status}`);
  token = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.value;
}

async function call(property, method, body) {
  const res = await fetch(`${API}/properties/${encodeURIComponent(property)}:${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (j.error && j.error.message) || `HTTP ${res.status}`;
    // 403: a conta de serviço não foi acrescentada à propriedade.
    throw new Error(res.status === 403 ? `Sem acesso à propriedade ${property}: acrescente ${serviceEmail()} como Leitor no GA4` : msg);
  }
  return j;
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

module.exports = { configured, serviceEmail, runReport, runRealtime };
