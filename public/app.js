'use strict';
// Dashboard Omni Digital: visão geral dos sites, relatório por site (modo apresentação em francês para o cliente),
// gestão dos sites e link de partilha só de leitura (/r/<token>).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');

const CLIENT_TOKEN = (/^\/r\/([A-Za-z0-9_-]{20,40})\/?$/.exec(location.pathname) || [])[1] || null;
let timers = [];
const clearTimers = () => { timers.forEach(clearInterval); timers = []; };

// ---------------------------------------------------------------- textos (pt: uso interno · fr: o que o cliente vê)
const TXT = {
  pt: {
    locale: 'pt-PT', now: 'agora no site', now_hint: 'Visitantes nos últimos 30 minutos', visitors: 'Visitantes', new_visitors: 'Novos visitantes',
    sessions: 'Visitas (sessões)', views: 'Páginas vistas', engagement: 'Taxa de envolvimento', duration: 'Duração média de uma visita',
    contacts: 'Conversões', vs: 'vs. período anterior', trend: 'Visitantes', trend_by: { hour: 'por hora (hoje)', date: 'por dia', yearMonth: 'por mês' },
    channels: 'De onde vêm as visitas', devices: 'Aparelhos', cities: 'Cidades', pages: 'Páginas mais vistas', page: 'Página', users: 'Visitantes',
    events: 'Conversões (eventos-chave)', no_events: 'Nenhum evento-chave neste período. Configure-os no GA4 (ex.: envio de formulário, clique no telefone).',
    show_table: 'Ver tabela', hide_table: 'Ver gráfico', period: 'Período', value: 'Valor', no_data: 'Sem dados neste período.',
    ranges: { today: 'Hoje', '7d': '7 dias', '28d': '28 dias', '90d': '90 dias', '12m': '12 meses' },
    range_long: { today: 'hoje', '7d': 'últimos 7 dias', '28d': 'últimos 28 dias', '90d': 'últimos 90 dias', '12m': 'últimos 12 meses' },
    updated: 'Dados Google Analytics atualizados às', demo: 'Dados de demonstração: o Google Analytics ainda não está ligado.',
    missing: 'Este site ainda não está ligado ao Google Analytics 4.', foot: 'Relatório preparado pela Omni Digital',
  },
  fr: {
    locale: 'fr-FR', now: 'en ce moment sur le site', now_hint: 'Visiteurs des 30 dernières minutes', visitors: 'Visiteurs', new_visitors: 'Nouveaux visiteurs',
    sessions: 'Visites', views: 'Pages vues', engagement: "Taux d'engagement", duration: "Durée moyenne d'une visite",
    contacts: 'Contacts et conversions', vs: 'vs période précédente', trend: 'Visiteurs', trend_by: { hour: 'par heure (aujourd’hui)', date: 'par jour', yearMonth: 'par mois' },
    channels: "D'où viennent vos visiteurs", devices: 'Appareils', cities: 'Villes', pages: 'Pages les plus vues', page: 'Page', users: 'Visiteurs',
    events: 'Conversions', no_events: 'Aucune conversion enregistrée sur cette période.',
    show_table: 'Voir le tableau', hide_table: 'Voir le graphique', period: 'Période', value: 'Valeur', no_data: 'Pas de données sur cette période.',
    ranges: { today: "Aujourd'hui", '7d': '7 jours', '28d': '28 jours', '90d': '90 jours', '12m': '12 mois' },
    range_long: { today: "aujourd'hui", '7d': '7 derniers jours', '28d': '28 derniers jours', '90d': '90 derniers jours', '12m': '12 derniers mois' },
    updated: 'Données Google Analytics mises à jour à', demo: 'Données de démonstration.',
    missing: "Ce site n'est pas encore relié à Google Analytics.", foot: 'Rapport préparé par Omni Digital',
  },
};
const CHANNELS = {
  pt: { 'Organic Search': 'Pesquisa Google (orgânica)', Direct: 'Acesso direto', 'Organic Social': 'Redes sociais', Referral: 'Outros sites',
    'Paid Search': 'Google Ads', 'Paid Social': 'Publicidade nas redes', Email: 'Email', 'Organic Maps': 'Google Maps', Unassigned: 'Não identificado', Display: 'Publicidade display' },
  fr: { 'Organic Search': 'Recherche Google (naturelle)', Direct: 'Accès direct', 'Organic Social': 'Réseaux sociaux', Referral: 'Autres sites',
    'Paid Search': 'Google Ads', 'Paid Social': 'Publicité sur les réseaux', Email: 'E-mail', 'Organic Maps': 'Google Maps', Unassigned: 'Non identifié', Display: 'Publicité display' },
};
const DEVICES = { pt: { mobile: 'Telemóvel', desktop: 'Computador', tablet: 'Tablet' }, fr: { mobile: 'Mobile', desktop: 'Ordinateur', tablet: 'Tablette' } };
const EVENTS = { pt: { form_submit: 'Formulário enviado', generate_lead: 'Pedido de contacto', click_tel: 'Clique no telefone', phone_click: 'Clique no telefone', purchase: 'Compra', contact: 'Contacto' },
  fr: { form_submit: 'Formulaire envoyé', generate_lead: 'Demande de contact', click_tel: 'Clic sur le téléphone', phone_click: 'Clic sur le téléphone', purchase: 'Achat', contact: 'Contact' } };

// ---------------------------------------------------------------- utilitários
async function api(path, opts = {}) {
  const res = await fetch('/api' + path, { ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (res.status === 401 && !CLIENT_TOKEN) { location.href = '/login'; throw new Error('Sessão expirada'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Erro ${res.status}`);
  return j;
}
function toast(msg, error = false) {
  const t = document.createElement('div'); t.className = 'toast' + (error ? ' error' : ''); t.textContent = msg; document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}
const nf = (loc) => new Intl.NumberFormat(loc);
const fmt = (n, loc) => (n == null ? '—' : nf(loc).format(Math.round(n)));
const pct = (x, loc) => (x == null ? '—' : new Intl.NumberFormat(loc, { style: 'percent', maximumFractionDigits: 0 }).format(x));
function dur(sec, lang) {
  if (!sec) return '—';
  const m = Math.floor(sec / 60); const s = Math.round(sec % 60);
  return m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
}
function delta(cur, prev, lang) {
  if (cur == null || prev == null) return '';
  if (!prev) return cur ? `<span class="delta up">▲ ${lang === 'fr' ? 'nouveau' : 'novo'}</span>` : '';
  const ch = (cur - prev) / prev;
  const p = new Intl.NumberFormat(TXT[lang].locale, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(ch);
  const cls = Math.abs(ch) < 0.02 ? 'flat' : ch > 0 ? 'up' : 'down';
  const arrow = cls === 'flat' ? '■' : cls === 'up' ? '▲' : '▼';
  return `<span class="delta ${cls}" title="${esc(TXT[lang].vs)}">${arrow} ${p}</span>`;
}
function modal(title, body, foot, onMount) {
  const back = document.createElement('div'); back.className = 'modal-back';
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-h"><h2>${title}</h2><div class="spacer"></div><button class="btn sm" data-close aria-label="Fechar">✕</button></div><div class="modal-b">${body}</div><div class="modal-f">${foot}</div></div>`;
  document.body.append(back);
  const close = () => back.remove();
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  $$('[data-close]', back).forEach((b) => b.addEventListener('click', close));
  onMount && onMount(back, close);
}
function uptimeChip(u) {
  if (!u || !u.last) return '<span class="chip"><span class="dot"></span>A verificar</span>';
  if (!u.last.ok) return `<span class="chip critical"><span class="dot"></span>Em baixo${u.last.status ? ` · HTTP ${u.last.status}` : ''}</span>`;
  return `<span class="chip good"><span class="dot"></span>Online · ${fmt(u.last.ms, 'pt-PT')} ms</span>`;
}
const ALERT_ICON = { critical: '!', serious: '!', warning: 'i' };

// ---------------------------------------------------------------- tema
const savedTheme = localStorage.getItem('theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  localStorage.setItem('theme', document.documentElement.dataset.theme);
  route();
});
$('#logout').addEventListener('click', async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.href = '/login'; });

// ---------------------------------------------------------------- visão geral
async function overview() {
  document.title = 'Visão geral · Omni Digital Estatísticas';
  view.innerHTML = '<div class="empty">A carregar…</div>';
  const load = async () => {
    const d = await api('/overview');
    const alerts = d.sites.flatMap((s) => s.alerts.map((a) => ({ ...a, site: s })));
    const order = { critical: 0, serious: 1, warning: 2 };
    alerts.sort((a, b) => order[a.level] - order[b.level]);
    const total = d.sites.reduce((acc, s) => acc + (s.active_now || 0), 0);
    const time = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    view.innerHTML = `
      <div class="head"><div><h1>Visão geral</h1><div class="sub">${d.sites.length} sites · <span class="chip live"><span class="dot"></span>${fmt(total, 'pt-PT')} visitante(s) agora no conjunto</span> · atualizado às ${time}</div></div></div>
      ${d.demo ? `<div class="banner">${esc(TXT.pt.demo)} Os números abaixo são fictícios. Veja <a href="#/sites">Sites</a> para ligar o Google Analytics.</div>` : ''}
      ${alerts.length ? `<div class="alerts">${alerts.map((a) => `<div class="alert ${a.level}"><span class="ico" aria-hidden="true">${ALERT_ICON[a.level]}</span><b>${esc(a.site.name)}</b><span>${esc(a.text)}</span><div class="spacer"></div><a href="#/site/${a.site.id}">abrir</a></div>`).join('')}</div>` : ''}
      <div class="grid g-sites">${d.sites.map(siteCard).join('')}</div>`;
    $$('.site-card', view).forEach((c) => {
      const open = () => { location.hash = `#/site/${c.dataset.id}`; };
      c.addEventListener('click', (e) => { if (!e.target.closest('a')) open(); });
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    });
  };
  await load();
  timers.push(setInterval(() => load().catch(() => {}), 60000));
}
function siteCard(s) {
  const L = 'pt-PT';
  const body = !s.has_ga
    ? `<div class="empty small">${s.measurement_id ? `Tem a etiqueta ${esc(s.measurement_id)}, mas falta o ID da propriedade GA4.` : 'Sem Google Analytics ligado.'}<br><a href="#/sites" class="cfg">Configurar</a></div>`
    : s.d28 ? `
      <div><span class="chip live"><span class="dot"></span>${fmt(s.active_now, L)} ${esc(TXT.pt.now)}</span></div>
      <div class="stat-row" style="margin-top:12px">
        <div><div class="stat-big">${fmt(s.d28.users, L)}</div><div class="stat-label">Visitantes · 28 dias ${delta(s.d28.users, s.d28.prev, 'pt')}</div></div>
        <div class="spacer"></div>${Charts.spark(s.d28.trend)}
      </div>
      <div class="mini"><span>Hoje <b>${fmt(s.today_users, L)}</b></span><span>Conv. 28 d <b>${fmt(s.d28.keyEvents, L)}</b></span><span>Disponib. 24 h <b>${s.uptime.pct_24h == null ? '—' : s.uptime.pct_24h + ' %'}</b></span></div>`
      : `<div class="empty small">${esc(s.error || 'Sem dados')}</div>`;
  return `<div class="card site-card" data-id="${s.id}" tabindex="0" role="link" aria-label="${esc(s.name)}">
    <div class="card-h"><div><h3>${esc(s.name)}</h3><div class="dom">${esc(s.domain)}${s.client ? ` · ${esc(s.client)}` : ''}</div></div><div class="spacer"></div>${uptimeChip(s.uptime)}</div>
    <div class="card-b">${body}</div></div>`;
}

// ---------------------------------------------------------------- relatório de um site
const RANGE_KEYS = ['today', '7d', '28d', '90d', '12m'];
function trendLabels(key, kind, lang) {
  const loc = TXT[lang].locale;
  if (kind === 'hour') return { x: `${key}h`, label: `${key}h00` };
  if (kind === 'yearMonth') { const d = new Date(+key.slice(0, 4), +key.slice(4) - 1, 1); return { x: d.toLocaleDateString(loc, { month: 'short' }), label: d.toLocaleDateString(loc, { month: 'long', year: 'numeric' }) }; }
  const d = new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6));
  return { x: d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }), label: d.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'long' }) };
}

async function siteReport({ id, token, range, present }) {
  const client = !!token;
  const lang = client || present ? 'fr' : 'pt';
  const T = TXT[lang]; const L = T.locale;
  document.body.classList.toggle('present', client || present);
  if (client) range = ['7d', '28d', '90d', '12m'].includes(range) ? range : '28d';
  else range = RANGE_KEYS.includes(range) ? range : '28d';
  const base = client ? `/public/${token}` : `/sites/${id}`;
  if (!view.firstElementChild) view.innerHTML = '<div class="empty">…</div>';
  view.classList.add('loading');
  let d;
  try { d = await api(`${base}/report?range=${range}`); } finally { view.classList.remove('loading'); }
  const s = d.site; const r = d.report;
  document.title = `${s.name} · ${client || present ? 'Statistiques' : 'Estatísticas'}`;
  $('#brand-sub').textContent = client || present ? 'Statistiques de votre site' : 'Estatísticas';
  $('#theme').textContent = lang === 'fr' ? 'Thème' : 'Tema';
  const ranges = client ? ['7d', '28d', '90d', '12m'] : RANGE_KEYS;
  const kind = { today: 'hour', '12m': 'yearMonth' }[range] || 'date';
  const head = `
    <div class="head"><div><h1>${esc(s.name)}</h1><div class="sub"><a href="https://${esc(s.domain)}" target="_blank" rel="noopener">${esc(s.domain)}</a> · ${esc(T.range_long[range])}</div></div></div>
    <div class="filters">
      <div class="seg" role="group" aria-label="${esc(T.period)}">${ranges.map((k) => `<button data-range="${k}" class="${k === range ? 'on' : ''}" aria-pressed="${k === range}">${esc(T.ranges[k])}</button>`).join('')}</div>
      <div class="spacer"></div>
      ${!client ? `<span class="admin-only">
        <button class="btn sm" id="b-present">Modo apresentação (FR)</button>
        <button class="btn sm" id="b-share">Link para o cliente</button>
        <button class="btn sm" id="b-refresh">Atualizar</button></span>` : ''}
      ${present && !client ? '<button class="btn sm no-print" id="b-exit">Sair da apresentação</button>' : ''}
      <button class="btn sm no-print" id="b-print">${lang === 'fr' ? 'Imprimer / PDF' : 'Imprimir / PDF'}</button>
    </div>`;
  if (r.missing) { view.innerHTML = head + `<div class="card"><div class="empty">${esc(T.missing)}${client ? '' : ' <a href="#/sites">Configurar</a>'}</div></div>`; bindReport(); return; }

  const t = r.totals; const p = r.previous;
  const kpi = (label, v, cur, prev, raw = false) => `<div class="card kpi"><div class="stat-label">${esc(label)}</div><div class="v">${raw ? v : fmt(v, L)}</div>${delta(cur, prev, lang)}</div>`;
  const maxCh = Math.max(1, ...r.channels.map((c) => c.sessions));
  const devTotal = r.devices.reduce((a, x) => a + x.users, 0) || 1;
  const devs = r.devices.slice(0, 3);
  view.innerHTML = head + `
    ${r.demo ? `<div class="banner">${esc(T.demo)}</div>` : ''}
    <div class="grid g-2" style="grid-template-columns: 1fr 2.6fr">
      <div class="card hero"><div><span class="chip live"><span class="dot"></span>${esc(T.now)}</span></div>
        <div class="v" id="rt-now">—</div><div class="stat-label">${esc(T.now_hint)}</div><ul class="rt-list" id="rt-pages"></ul></div>
      <div class="grid g-kpi" style="grid-template-columns:repeat(3,1fr)">
        ${kpi(T.visitors, t.activeUsers, t.activeUsers, p.activeUsers)}
        ${kpi(T.sessions, t.sessions, t.sessions, p.sessions)}
        ${kpi(T.views, t.screenPageViews, t.screenPageViews, p.screenPageViews)}
        ${kpi(T.contacts, t.keyEvents, t.keyEvents, p.keyEvents)}
        ${kpi(T.engagement, pct(t.engagementRate, L), t.engagementRate, p.engagementRate, true)}
        ${kpi(T.duration, dur(t.averageSessionDuration, lang), t.averageSessionDuration, p.averageSessionDuration, true)}
      </div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-h"><h2>${esc(T.trend)} <span class="muted" style="font-weight:500">${esc(T.trend_by[kind])}</span></h2><div class="spacer"></div><button class="btn sm no-print" id="b-table">${esc(T.show_table)}</button></div>
      <div class="card-b"><div id="trend"></div><div id="trend-table" hidden></div></div></div>
    <div class="grid g-2" style="margin-top:16px">
      <div class="card"><div class="card-h"><h2>${esc(T.channels)}</h2><span class="hint">${esc(T.sessions.toLowerCase())}</span></div><div class="card-b">
        ${r.channels.length ? `<div class="bars">${r.channels.map((c) => `<div class="bar-row" title="${esc(CHANNELS[lang][c.name] || c.name)} : ${fmt(c.sessions, L)}"><div class="bl"><span>${esc(CHANNELS[lang][c.name] || c.name)}</span><b class="num">${fmt(c.sessions, L)}</b></div><div class="bar-track"><div class="bar-fill" style="width:${(c.sessions / maxCh) * 100}%"></div></div></div>`).join('')}</div>` : `<div class="empty">${esc(T.no_data)}</div>`}
      </div></div>
      <div class="card"><div class="card-h"><h2>${esc(T.devices)}</h2></div><div class="card-b">
        ${devs.length ? `<div class="segbar" role="img" aria-label="${esc(devs.map((x) => `${DEVICES[lang][x.name] || x.name} ${Math.round((x.users / devTotal) * 100)} %`).join(', '))}">${devs.map((x, i) => { const sh = x.users / devTotal; return sh > 0 ? `<div class="c${i + 1}" style="flex:${sh}" title="${esc(DEVICES[lang][x.name] || x.name)} : ${fmt(x.users, L)} (${Math.round(sh * 100)} %)">${sh >= 0.12 ? `${Math.round(sh * 100)} %` : ''}</div>` : ''; }).join('')}</div>
          <div class="legend">${devs.map((x, i) => `<span><i class="c${i + 1}"></i>${esc(DEVICES[lang][x.name] || x.name)}${x.users / devTotal < 0.12 ? ` · ${Math.round((x.users / devTotal) * 100)} %` : ''}</span>`).join('')}</div>` : `<div class="empty">${esc(T.no_data)}</div>`}
        <h3 style="margin:20px 0 6px">${esc(T.cities)}</h3>
        ${r.cities.length ? `<table class="t"><tbody>${r.cities.slice(0, 6).map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${fmt(c.users, L)}</td></tr>`).join('')}</tbody></table>` : `<div class="muted small">${esc(T.no_data)}</div>`}
      </div></div>
    </div>
    <div class="grid g-2" style="margin-top:16px">
      <div class="card"><div class="card-h"><h2>${esc(T.pages)}</h2></div><div class="card-b">
        ${r.pages.length ? `<table class="t"><thead><tr><th>${esc(T.page)}</th><th class="r">${esc(T.views)}</th><th class="r">${esc(T.users)}</th></tr></thead><tbody>
          ${r.pages.map((pg) => `<tr><td><span class="pg-title">${esc(pg.title || pg.path)}</span><span class="pg-path">${esc(pg.path)}</span></td><td class="r">${fmt(pg.views, L)}</td><td class="r">${fmt(pg.users, L)}</td></tr>`).join('')}</tbody></table>` : `<div class="empty">${esc(T.no_data)}</div>`}
      </div></div>
      <div>
        <div class="card"><div class="card-h"><h2>${esc(T.events)}</h2></div><div class="card-b">
          ${r.events.length ? `<table class="t"><tbody>${r.events.map((e) => `<tr><td>${esc(EVENTS[lang][e.name] || e.name)}</td><td class="r"><b>${fmt(e.count, L)}</b></td></tr>`).join('')}</tbody></table>` : `<div class="muted small">${esc(T.no_events)}</div>`}
        </div></div>
        ${!client && !present ? `<div class="card admin-only" style="margin-top:16px"><div class="card-h"><h2>Disponibilidade</h2><div class="spacer"></div>${uptimeChip(d.uptime)}</div><div class="card-b" id="uptime"><div class="muted small">…</div></div></div>` : ''}
      </div>
    </div>
    <div class="report-foot">${[client || present ? `${esc(T.foot)} · omnidigital.fr` : '', r.fetched_at ? `${esc(T.updated)} ${new Date(r.fetched_at).toLocaleTimeString(L, { hour: '2-digit', minute: '2-digit' })}` : ''].filter(Boolean).join(' · ')}</div>`;

  const pts = r.trend.map((x) => ({ ...trendLabels(x.key, kind, lang), value: x.users }));
  const drawTrend = () => Charts.line($('#trend'), pts, { locale: L, name: T.visitors });
  drawTrend();
  const ro = new ResizeObserver(() => { if ($('#trend') && !$('#trend').hidden) drawTrend(); });
  ro.observe($('#trend'));
  $('#trend-table').innerHTML = `<table class="t"><thead><tr><th>${esc(T.period)}</th><th class="r">${esc(T.visitors)}</th><th class="r">${esc(T.sessions)}</th></tr></thead><tbody>${r.trend.map((x) => `<tr><td>${esc(trendLabels(x.key, kind, lang).label)}</td><td class="r">${fmt(x.users, L)}</td><td class="r">${fmt(x.sessions, L)}</td></tr>`).join('')}</tbody></table>`;
  $('#b-table').addEventListener('click', (e) => {
    const showTable = $('#trend-table').hidden;
    $('#trend-table').hidden = !showTable; $('#trend').hidden = showTable;
    e.target.textContent = showTable ? T.hide_table : T.show_table;
    if (!showTable) drawTrend();
  });

  const loadRt = async () => {
    const rt = await api(`${base}/realtime`);
    if (!$('#rt-now')) return;
    $('#rt-now').textContent = rt.active == null ? '—' : fmt(rt.active, L);
    if ($('#rt-pages')) $('#rt-pages').innerHTML = (rt.pages || []).map((x) => `<li><span>${esc(x.name)}</span><b class="num">${fmt(x.users, L)}</b></li>`).join('');
  };
  loadRt().catch(() => {});
  timers.push(setInterval(() => loadRt().catch(() => {}), 60000));
  if ($('#uptime')) {
    api(`/sites/${id}/uptime`).then((u) => {
      // Últimas 24 h em blocos de 1 hora: verde = todas as verificações OK, vermelho = pelo menos uma falha.
      const now = Date.now(); const blocks = [];
      for (let h = 23; h >= 0; h -= 1) {
        const from = now - (h + 1) * 3600000; const to = now - h * 3600000;
        const inb = u.series.filter((x) => x.t >= from && x.t < to);
        blocks.push(!inb.length ? 'none' : inb.some((x) => !x.ok) ? 'bad' : '');
      }
      const sm = u.summary;
      $('#uptime').innerHTML = `<div class="uptime-strip" role="img" aria-label="Disponibilidade das últimas 24 horas">${blocks.map((b) => `<i class="${b}"></i>`).join('')}</div>
        <div class="legend small muted"><span>há 24 h</span><div class="spacer" style="flex:1"></div><span>agora</span></div>
        <div class="mini" style="border:0;margin-top:4px;padding-top:4px"><span>Disponibilidade 24 h <b>${sm.pct_24h == null ? '—' : sm.pct_24h + ' %'}</b></span><span>Tempo de resposta <b>${sm.avg_ms == null ? '—' : fmt(sm.avg_ms, 'pt-PT') + ' ms'}</b></span><span>Verificações <b>${sm.checks_24h}</b></span></div>`;
    }).catch(() => {});
  }
  bindReport();

  function bindReport() {
    $$('[data-range]', view).forEach((b) => b.addEventListener('click', () => {
      if (client) { history.replaceState(null, '', `?range=${b.dataset.range}`); route(); } else location.hash = `#/site/${id}?range=${b.dataset.range}${present ? '&present=1' : ''}`;
    }));
    $('#b-print') && $('#b-print').addEventListener('click', () => window.print());
    $('#b-present') && $('#b-present').addEventListener('click', () => { location.hash = `#/site/${id}?range=${range === 'today' ? '28d' : range}&present=1`; });
    $('#b-exit') && $('#b-exit').addEventListener('click', () => { location.hash = `#/site/${id}?range=${range}`; });
    $('#b-refresh') && $('#b-refresh').addEventListener('click', async () => { await api(`/sites/${id}/refresh`, { method: 'POST' }); toast('Dados pedidos de novo ao Google'); route(); });
    $('#b-share') && $('#b-share').addEventListener('click', () => shareModal(s));
  }
}

function shareModal(s) {
  const url = (tok) => `${location.origin}/r/${tok}`;
  const body = (tok) => tok
    ? `<p>Qualquer pessoa com este link vê o relatório deste site, em francês e só de leitura (sem a disponibilidade nem os outros sites).</p>
       <input class="input" id="sh-url" readonly value="${esc(url(tok))}"><p class="help">Desativar o link corta o acesso de imediato.</p>`
    : '<p>Ainda não há link. Ao criar um, o cliente pode ver o relatório deste site sem conta, só de leitura e em francês.</p>';
  modal('Link para o cliente — ' + esc(s.name), body(s.share_token),
    s.share_token ? '<button class="btn danger" id="sh-off">Desativar o link</button><div class="spacer"></div><button class="btn" id="sh-copy">Copiar</button><button class="btn primary" data-close>Fechar</button>'
      : '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sh-on">Criar o link</button>',
    (el, close) => {
      $('#sh-on', el) && $('#sh-on', el).addEventListener('click', async () => { const r = await api(`/sites/${s.id}/share`, { method: 'POST' }); s.share_token = r.share_token; close(); shareModal(s); });
      $('#sh-off', el) && $('#sh-off', el).addEventListener('click', async () => { await api(`/sites/${s.id}/share`, { method: 'DELETE' }); s.share_token = null; close(); toast('Link desativado'); });
      $('#sh-copy', el) && $('#sh-copy', el).addEventListener('click', async () => { await navigator.clipboard.writeText($('#sh-url', el).value).catch(() => {}); toast('Link copiado'); });
    });
}

// ---------------------------------------------------------------- gestão dos sites
function googleCard(st) {
  const chip = st.mode === 'oauth' ? '<span class="chip good"><span class="dot"></span>Ligada</span>'
    : st.mode === 'service' ? '<span class="chip good"><span class="dot"></span>Conta de serviço</span>'
      : '<span class="chip warning"><span class="dot"></span>Não ligada: dados de demonstração</span>';
  let body;
  if (st.mode === 'oauth') {
    body = `<p style="margin:0 0 12px">Ligada com a conta Google <b>${esc(st.oauth_email || '')}</b>${st.oauth_connected_at ? ` desde ${esc(st.oauth_connected_at.slice(0, 16))}` : ''}. O dashboard lê todas as propriedades GA4 a que esta conta tem acesso.</p>
      <div class="row-btns"><button class="btn" id="g-detect">Detetar propriedades em falta</button><button class="btn danger" id="g-off">Desligar</button></div>`;
  } else if (st.oauth_ready) {
    body = `<p style="margin:0 0 12px">Clique para autorizar a leitura do Google Analytics com a sua conta Google (só leitura). ${st.mode === 'service' ? `Até lá é usada a conta de serviço <code>${esc(st.service_email)}</code>.` : ''}</p>
      <div class="row-btns"><a class="btn primary" href="/api/google/connect">Ligar conta Google</a></div>`;
  } else {
    body = `<p style="margin:0">${st.mode === 'service' ? `Conta de serviço: <code>${esc(st.service_email)}</code>. ` : ''}Para ligar com a sua conta Google, defina <code>GOOGLE_OAUTH_CLIENT_ID</code> e <code>GOOGLE_OAUTH_CLIENT_SECRET</code> no Hostinger (cliente OAuth «Aplicação Web» com o URI de redirecionamento <code>${esc(st.redirect_uri)}</code>). Ver LEIA-ME.md.</p>`;
  }
  return `<div class="card" style="margin-bottom:16px"><div class="card-h"><h2>Ligação Google Analytics</h2><div class="spacer"></div>${chip}</div><div class="card-b">${body}</div></div>`;
}
async function sitesPage(params = new URLSearchParams()) {
  document.title = 'Sites · Omni Digital Estatísticas';
  if (params.get('google') === 'ok') toast('Conta Google ligada');
  if (params.get('google_error')) toast(params.get('google_error'), true);
  if (params.toString()) history.replaceState(null, '', '#/sites');
  const [sites, st] = await Promise.all([api('/sites'), api('/status')]);
  view.innerHTML = `
    <div class="head"><div><h1>Sites</h1><div class="sub">Os sites acompanhados e a ligação ao Google Analytics 4</div></div><div class="spacer"></div><button class="btn primary" id="add">Acrescentar site</button></div>
    ${googleCard(st)}
    <div class="card"><div class="card-b" style="padding:6px 10px"><table class="t"><thead><tr><th>Site</th><th>Cliente</th><th>Propriedade GA4</th><th>ID de medição</th><th>Estado</th><th></th></tr></thead><tbody>
      ${sites.map((s) => `<tr><td><b>${esc(s.name)}</b><div class="pg-path">${esc(s.domain)}</div></td><td>${esc(s.client) || '<span class="muted">—</span>'}</td>
        <td class="num">${s.ga4_property_id ? esc(s.ga4_property_id) : '<span class="chip warning"><span class="dot"></span>em falta</span>'}</td><td class="num">${esc(s.measurement_id) || '<span class="muted">—</span>'}</td>
        <td>${s.active ? '<span class="chip good"><span class="dot"></span>Ativo</span>' : '<span class="chip"><span class="dot"></span>Pausado</span>'}${s.share_token ? ' <span class="chip">Partilhado</span>' : ''}</td>
        <td class="r"><button class="btn sm" data-edit="${s.id}">Editar</button></td></tr>`).join('')}
    </tbody></table></div></div>`;
  $('#add').addEventListener('click', () => siteModal(null));
  $('#g-off') && $('#g-off').addEventListener('click', async () => {
    if (!confirm('Desligar a conta Google? O dashboard deixa de ler o Analytics até voltar a ligar.')) return;
    await api('/google/disconnect', { method: 'POST' }); toast('Conta Google desligada'); sitesPage();
  });
  $('#g-detect') && $('#g-detect').addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'A procurar…';
    try {
      const r = await api('/google/detect', { method: 'POST' });
      toast(r.updated.length ? `Preenchido: ${r.updated.map((u) => u.site).join(', ')}` : 'Nenhuma propriedade nova encontrada');
      sitesPage();
    } catch (err) { toast(err.message, true); e.target.disabled = false; e.target.textContent = 'Detetar propriedades em falta'; }
  });
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => siteModal(sites.find((s) => s.id === +b.dataset.edit))));
}
function siteModal(s) {
  const v = (k) => esc(s ? s[k] ?? '' : '');
  modal(s ? 'Editar ' + esc(s.name) : 'Acrescentar site', `<div class="form">
      <div class="field"><label>Nome</label><input class="input" name="name" value="${v('name')}"></div>
      <div class="field"><label>Domínio</label><input class="input" name="domain" value="${v('domain')}" placeholder="exemplo.fr"></div>
      <div class="field"><label>Cliente</label><input class="input" name="client" value="${v('client')}"></div>
      <div class="field"><label>Estado</label><select class="input" name="active"><option value="1" ${!s || s.active ? 'selected' : ''}>Ativo</option><option value="0" ${s && !s.active ? 'selected' : ''}>Pausado</option></select></div>
      <div class="field"><label>ID da propriedade GA4</label><input class="input" name="ga4_property_id" value="${v('ga4_property_id')}" placeholder="506482162"><div class="help">Número em GA4 → Administração → Detalhes da propriedade (não é o G-…).</div></div>
      <div class="field"><label>ID de medição</label><input class="input" name="measurement_id" value="${v('measurement_id')}" placeholder="G-XXXXXXX"><div class="help">Só para referência.</div></div>
      <div class="field full"><label>Notas internas</label><textarea class="input" name="notes" rows="2">${v('notes')}</textarea></div></div>`,
  `${s ? '<button class="btn danger" id="del">Apagar</button><div class="spacer"></div>' : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="save">Guardar</button>`,
  (el, close) => {
    $('#save', el).addEventListener('click', async () => {
      const body = Object.fromEntries($$('[name]', el).map((i) => [i.name, i.name === 'active' ? i.value === '1' : i.value]));
      try { await api(s ? `/sites/${s.id}` : '/sites', { method: s ? 'PUT' : 'POST', body }); close(); toast('Guardado'); sitesPage(); } catch (e) { toast(e.message, true); }
    });
    $('#del', el) && $('#del', el).addEventListener('click', async () => {
      if (!confirm(`Apagar ${s.name} do dashboard? (o site e o Google Analytics não são afetados)`)) return;
      await api(`/sites/${s.id}`, { method: 'DELETE' }); close(); toast('Apagado'); sitesPage();
    });
  });
}

// ---------------------------------------------------------------- navegação
async function route() {
  clearTimers();
  $$('.modal-back').forEach((m) => m.remove());
  try {
    if (CLIENT_TOKEN) {
      $('#nav').hidden = true; $('#brand').removeAttribute('href');
      return await siteReport({ token: CLIENT_TOKEN, range: new URLSearchParams(location.search).get('range') });
    }
    const [p, q] = location.hash.slice(1).split('?');
    const params = new URLSearchParams(q || '');
    const parts = (p || '/').split('/').filter(Boolean);
    document.body.classList.remove('present');
    $('#brand-sub').textContent = 'Estatísticas';
    $('#theme').textContent = 'Tema';
    $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (parts[0] === 'sites' ? 'sites' : parts[0] ? '' : 'home')));
    if (parts[0] === 'site' && parts[1]) return await siteReport({ id: +parts[1], range: params.get('range'), present: params.get('present') === '1' });
    if (parts[0] === 'sites') return await sitesPage(params);
    return await overview();
  } catch (e) {
    view.innerHTML = `<div class="card"><div class="empty">${esc(e.message)}</div></div>`;
  }
}
window.addEventListener('hashchange', () => { view.innerHTML = ''; route(); });
if (CLIENT_TOKEN) document.documentElement.lang = 'fr';
route();
