'use strict';
// Estatísticas por site: GA4 (ou dados de demonstração sem conta de serviço), em cache na memória,
// verificação de disponibilidade a cada 5 minutos e alertas simples.
const db = require('./db');
const google = require('./google');

// ---------------------------------------------------------------- períodos
// Os períodos terminam ontem (dias completos), comparados com o período anterior do mesmo tamanho.
const RANGES = {
  today: { cur: ['today', 'today'], prev: ['yesterday', 'yesterday'], trend: 'hour', ttl: 10 * 60000 },
  '7d': { cur: ['7daysAgo', 'yesterday'], prev: ['14daysAgo', '8daysAgo'], trend: 'date', ttl: 3 * 3600000 },
  '28d': { cur: ['28daysAgo', 'yesterday'], prev: ['56daysAgo', '29daysAgo'], trend: 'date', ttl: 3 * 3600000 },
  '90d': { cur: ['90daysAgo', 'yesterday'], prev: ['180daysAgo', '91daysAgo'], trend: 'date', ttl: 6 * 3600000 },
  '12m': { cur: ['365daysAgo', 'yesterday'], prev: ['730daysAgo', '366daysAgo'], trend: 'yearMonth', ttl: 12 * 3600000 },
};
const REALTIME_TTL = 60000;
const TOTAL_METRICS = ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration', 'keyEvents'];

const demoMode = () => !google.configured();
const dr = ([startDate, endDate]) => ({ startDate, endDate });

// ---------------------------------------------------------------- cache (com pedidos em curso partilhados)
const cache = new Map();
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && hit.data && Date.now() - hit.at < ttl) return hit.data;
  if (hit && hit.pending) return hit.pending;
  const pending = fn().then((data) => { cache.set(key, { at: Date.now(), data }); return data; })
    .catch((e) => { if (hit && hit.data) cache.set(key, hit); else cache.delete(key); throw e; });
  cache.set(key, { ...(hit || {}), pending });
  return pending;
}
const clearCache = (siteId) => { for (const k of cache.keys()) if (k.startsWith(`${siteId}:`)) cache.delete(k); };
const fetchedAt = (key) => (cache.get(key) || {}).at || null;

// ---------------------------------------------------------------- GA4
async function gaReport(site, range) {
  const R = RANGES[range];
  const p = site.ga4_property_id;
  const cur = dr(R.cur);
  const top = (dimension, metric, limit, extra = {}) => google.runReport(p, {
    dateRanges: [cur], dimensions: [{ name: dimension }], metrics: [{ name: metric }, ...(extra.metrics || [])],
    orderBys: [{ metric: { metricName: metric }, desc: true }], limit, ...(extra.body || {}),
  });
  const [totals, trend, channels, pages, devices, cities, events] = await Promise.all([
    google.runReport(p, { dateRanges: [cur, dr(R.prev)], metrics: TOTAL_METRICS.map((name) => ({ name })) }),
    google.runReport(p, { dateRanges: [cur], dimensions: [{ name: R.trend }], metrics: [{ name: 'activeUsers' }, { name: 'sessions' }],
      orderBys: [{ dimension: { dimensionName: R.trend } }], limit: 400 }),
    top('sessionDefaultChannelGroup', 'sessions', 8, { metrics: [{ name: 'keyEvents' }] }),
    google.runReport(p, { dateRanges: [cur], dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
      metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 10 }),
    top('deviceCategory', 'activeUsers', 5),
    top('city', 'activeUsers', 8),
    top('eventName', 'keyEvents', 6, { body: { metricFilter: { filter: { fieldName: 'keyEvents', numericFilter: { operation: 'GREATER_THAN', value: { int64Value: '0' } } } } } }),
  ]);
  const pick = (name) => totals.find((r) => r.dateRange === name) || {};
  const blank = Object.fromEntries(TOTAL_METRICS.map((m) => [m, 0]));
  return {
    totals: { ...blank, ...strip(pick('date_range_0')) },
    previous: { ...blank, ...strip(pick('date_range_1')) },
    trend: fillTrend(trend.map((r) => ({ key: r[R.trend], users: r.activeUsers, sessions: r.sessions })), range),
    channels: channels.map((r) => ({ name: r.sessionDefaultChannelGroup, sessions: r.sessions, keyEvents: r.keyEvents })),
    pages: pages.map((r) => ({ path: r.pagePath, title: r.pageTitle, views: r.screenPageViews, users: r.activeUsers })),
    devices: devices.map((r) => ({ name: r.deviceCategory, users: r.activeUsers })),
    cities: cities.filter((r) => r.city && r.city !== '(not set)').map((r) => ({ name: r.city, users: r.activeUsers })),
    events: events.map((r) => ({ name: r.eventName, count: r.keyEvents })),
  };
}
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'dateRange'));

async function gaRealtime(site) {
  const p = site.ga4_property_id;
  const [total, pages, devices] = await Promise.all([
    google.runRealtime(p, { metrics: [{ name: 'activeUsers' }] }),
    google.runRealtime(p, { dimensions: [{ name: 'unifiedScreenName' }], metrics: [{ name: 'activeUsers' }], limit: 5,
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }] }),
    google.runRealtime(p, { dimensions: [{ name: 'deviceCategory' }], metrics: [{ name: 'activeUsers' }] }),
  ]);
  return {
    active: (total[0] || {}).activeUsers || 0,
    pages: pages.map((r) => ({ name: r.unifiedScreenName, users: r.activeUsers })),
    devices: devices.map((r) => ({ name: r.deviceCategory, users: r.activeUsers })),
  };
}

// Dias (ou horas, meses) sem visitas não vêm na resposta: completados com zero para o gráfico não mentir.
function fillTrend(list, range) {
  const map = new Map(list.map((x) => [x.key, x]));
  const keys = [];
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  if (range === 'today') for (let h = 0; h <= now.getHours(); h += 1) keys.push(pad(h));
  else if (range === '12m') for (let i = 11; i >= 0; i -= 1) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); keys.push(`${d.getFullYear()}${pad(d.getMonth() + 1)}`); }
  else {
    const n = { '7d': 7, '28d': 28, '90d': 90 }[range];
    for (let i = n; i >= 1; i -= 1) keys.push(ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  }
  return keys.map((key) => map.get(key) || { key, users: 0, sessions: 0 });
}

// ---------------------------------------------------------------- dados de demonstração (sem conta de serviço)
function rng(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
function demoReport(site, range) {
  const r = rng(site.domain + range);
  const base = 8 + Math.floor(rng(site.domain)() * 90); // visitantes/dia típicos deste site
  const trend = fillTrend([], range).map((t, i, arr) => {
    const wk = range === 'today' ? (+t.key >= 8 && +t.key <= 21 ? 1 : 0.2) : 0.75 + 0.35 * Math.sin(i / 1.1);
    const scale = range === 'today' ? base / 12 : range === '12m' ? base * 30 : base;
    const users = Math.max(0, Math.round(scale * wk * (0.7 + r() * 0.6) * (1 + i / arr.length * 0.15)));
    return { key: t.key, users, sessions: Math.round(users * (1.15 + r() * 0.2)) };
  });
  const sum = trend.reduce((a, t) => a + t.users, 0);
  const tot = (u, f) => ({ activeUsers: u, newUsers: Math.round(u * 0.78), sessions: Math.round(u * 1.24), screenPageViews: Math.round(u * 2.6),
    engagementRate: 0.52 + f * 0.1, averageSessionDuration: 70 + f * 60, keyEvents: Math.round(u * 0.021) });
  const ch = ['Organic Search', 'Direct', 'Organic Social', 'Referral', 'Unassigned'];
  const shares = [0.48, 0.27, 0.13, 0.08, 0.04];
  const sessions = Math.round(sum * 1.24);
  return {
    demo: true,
    totals: tot(sum, r()),
    previous: tot(Math.round(sum * (0.75 + r() * 0.45)), r()),
    trend,
    channels: ch.map((name, i) => ({ name, sessions: Math.round(sessions * shares[i]), keyEvents: Math.round(sum * 0.021 * shares[i]) })),
    pages: ['/', '/contact/', '/services/', '/a-propos/', '/realisations/', '/blog/'].map((path, i) => ({
      path, title: ['Accueil', 'Contact', 'Services', 'À propos', 'Réalisations', 'Blog'][i] + ' — ' + site.name,
      views: Math.round(sum * 2.6 * [0.42, 0.14, 0.12, 0.08, 0.07, 0.05][i]), users: Math.round(sum * [0.6, 0.2, 0.17, 0.11, 0.1, 0.07][i]) })),
    devices: [['mobile', 0.64], ['desktop', 0.32], ['tablet', 0.04]].map(([name, s]) => ({ name, users: Math.round(sum * s) })),
    cities: ['Paris', 'Saint-Maur-des-Fossés', 'Créteil', 'Vincennes', 'Lyon'].map((name, i) => ({ name, users: Math.round(sum * [0.35, 0.18, 0.1, 0.07, 0.04][i]) })),
    events: [{ name: 'form_submit', count: Math.round(sum * 0.012) }, { name: 'click_tel', count: Math.round(sum * 0.009) }],
  };
}
function demoRealtime(site) {
  const r = rng(site.domain + Math.floor(Date.now() / 60000));
  const h = new Date().getHours();
  const active = Math.round((h >= 8 && h <= 22 ? 4 : 1) * r() * (1 + rng(site.domain)() * 3));
  return { demo: true, active, pages: active ? [{ name: 'Accueil — ' + site.name, users: Math.ceil(active * 0.6) }] : [],
    devices: active ? [{ name: 'mobile', users: Math.ceil(active * 0.6) }, { name: 'desktop', users: Math.floor(active * 0.4) }] : [] };
}

// ---------------------------------------------------------------- API interna
const hasGa = (site) => /^\d{6,}$/.test(String(site.ga4_property_id || ''));

async function report(site, range) {
  if (!RANGES[range]) range = '28d';
  if (!hasGa(site)) return { missing: true };
  if (demoMode()) return demoReport(site, range);
  const key = `${site.id}:report:${range}`;
  const data = await cached(key, RANGES[range].ttl, () => gaReport(site, range));
  return { ...data, fetched_at: fetchedAt(key) };
}
async function realtime(site) {
  if (!hasGa(site)) return { missing: true };
  if (demoMode()) return demoRealtime(site);
  const key = `${site.id}:realtime`;
  const data = await cached(key, REALTIME_TTL, () => gaRealtime(site));
  return { ...data, fetched_at: fetchedAt(key) };
}
const safe = (p) => p.then((data) => ({ data }), (e) => ({ error: e.message }));

// Resumo de todos os sites para a página inicial: agora, hoje, 7 e 28 dias, disponibilidade e alertas.
async function overview() {
  const sites = db.all('SELECT * FROM sites WHERE active = 1 ORDER BY position, id');
  return Promise.all(sites.map(async (s) => {
    const [rt, today, d7, d28] = await Promise.all([safe(realtime(s)), safe(report(s, 'today')), safe(report(s, '7d')), safe(report(s, '28d'))]);
    const up = uptimeSummary(s.id);
    const out = {
      id: s.id, name: s.name, domain: s.domain, client: s.client, has_ga: hasGa(s), measurement_id: s.measurement_id,
      active_now: rt.data && !rt.data.missing ? rt.data.active : null,
      today_users: today.data && today.data.totals ? today.data.totals.activeUsers : null,
      d7: d7.data && d7.data.totals ? { users: d7.data.totals.activeUsers, prev: d7.data.previous.activeUsers, keyEvents: d7.data.totals.keyEvents } : null,
      d28: d28.data && d28.data.totals ? { users: d28.data.totals.activeUsers, prev: d28.data.previous.activeUsers, keyEvents: d28.data.totals.keyEvents,
        sessions: d28.data.totals.sessions, trend: d28.data.trend.map((t) => t.users) } : null,
      error: rt.error || today.error || d7.error || d28.error || null,
      uptime: up,
    };
    out.alerts = alertsFor(out);
    return out;
  }));
}

function alertsFor(o) {
  const a = [];
  if (o.uptime.last && !o.uptime.last.ok) a.push({ level: 'critical', text: `Site inacessível${o.uptime.last.status ? ` (HTTP ${o.uptime.last.status})` : ''} desde ${o.uptime.down_since || o.uptime.last.checked_at}` });
  if (!o.has_ga) a.push({ level: 'warning', text: o.measurement_id ? `Falta o ID da propriedade GA4 (${o.measurement_id})` : 'Sem Google Analytics' });
  if (o.error) a.push({ level: 'warning', text: o.error });
  if (o.d7 && o.d7.prev >= 20) {
    const ch = (o.d7.users - o.d7.prev) / o.d7.prev;
    if (ch <= -0.3) a.push({ level: 'serious', text: `Visitas em queda: ${Math.round(ch * 100)} % em 7 dias` });
  }
  if (o.d28 && o.d28.trend.length >= 8) {
    const last = o.d28.trend.slice(-2);
    const avg = o.d28.trend.slice(-9, -2).reduce((x, y) => x + y, 0) / 7;
    if (avg >= 10 && last.every((v) => v === 0)) a.push({ level: 'critical', text: 'Nenhuma visita registada há 2 dias: verificar a etiqueta Google Analytics' });
  }
  return a;
}

// ---------------------------------------------------------------- disponibilidade
async function checkSite(site) {
  const t0 = Date.now();
  let ok = 0; let status = null; let error = '';
  try {
    const res = await fetch(`https://${site.domain}/`, { redirect: 'follow', signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'OmniDigital-Monitor/1.0 (+https://omnidigital.fr)' } });
    status = res.status;
    ok = res.status < 500 ? 1 : 0; // 401/403 (proteção anti-robôs) = o servidor responde
    await res.arrayBuffer().catch(() => null);
  } catch (e) {
    error = String(e.cause && e.cause.code || e.name || e.message).slice(0, 120);
  }
  db.run('INSERT INTO uptime(site_id, checked_at, ok, status, ms, error) VALUES(?,?,?,?,?,?)', site.id, db.ts(), ok, status, Date.now() - t0, error);
}
async function checkAll() {
  const sites = db.all('SELECT * FROM sites WHERE active = 1');
  await Promise.all(sites.map((s) => checkSite(s).catch((e) => console.warn('[uptime]', s.domain, e.message))));
  db.run('DELETE FROM uptime WHERE checked_at < ?', db.ts(new Date(Date.now() - 30 * 86400000)));
}
function uptimeSummary(siteId) {
  const since = db.ts(new Date(Date.now() - 86400000));
  const rows = db.all('SELECT ok, status, ms, checked_at FROM uptime WHERE site_id = ? AND checked_at >= ? ORDER BY checked_at', siteId, since);
  const last = db.get('SELECT ok, status, ms, error, checked_at FROM uptime WHERE site_id = ? ORDER BY id DESC LIMIT 1', siteId) || null;
  let downSince = null;
  if (last && !last.ok) downSince = db.val('SELECT MIN(checked_at) FROM uptime WHERE site_id = ? AND ok = 0 AND checked_at > COALESCE((SELECT MAX(checked_at) FROM uptime WHERE site_id = ? AND ok = 1), ?)', siteId, siteId, '0');
  const okRows = rows.filter((r) => r.ok);
  return {
    last,
    down_since: downSince,
    pct_24h: rows.length ? Math.round((okRows.length / rows.length) * 1000) / 10 : null,
    avg_ms: okRows.length ? Math.round(okRows.reduce((a, r) => a + r.ms, 0) / okRows.length) : null,
    checks_24h: rows.length,
  };
}
function uptimeSeries(siteId, days = 7) {
  // t: instante em ms (as datas da base estão em hora de Paris; o navegador pode estar noutro fuso).
  return db.all('SELECT checked_at, ok, status, ms FROM uptime WHERE site_id = ? AND checked_at >= ? ORDER BY checked_at', siteId, db.ts(new Date(Date.now() - days * 86400000)))
    .map((r) => ({ ...r, t: new Date(r.checked_at.replace(' ', 'T')).getTime() }));
}

let timer = null;
function startMonitor() {
  if (timer) return;
  checkAll().catch(() => {});
  timer = setInterval(() => checkAll().catch(() => {}), 5 * 60000);
  timer.unref();
}

module.exports = { RANGES, demoMode, hasGa, report, realtime, overview, uptimeSummary, uptimeSeries, checkAll, startMonitor, clearCache };
