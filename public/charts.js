'use strict';
// Gráficos em SVG, sem bibliotecas. Regras: linha 2 px, área a 10 %, grelha fina, um só eixo,
// cruz de leitura com dica (rato e teclado), texto nas cores de texto (nunca na cor da série).
const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

  // Máximo do eixo = 4 passos «redondos» (1, 2, 2.5, 5 × 10ⁿ), sempre inteiros: contagens nunca mostram 3,75.
  function niceMax(v) {
    const raw = Math.max(1, v / 4);
    const exp = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * exp).find((x) => x >= raw && Number.isInteger(x)) || Math.ceil(raw);
    return step * 4;
  }
  const compact = (n, loc) => (n >= 10000 ? new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : new Intl.NumberFormat(loc).format(n));

  // pts: [{ x: rótulo curto do eixo, label: rótulo completo (dica), value }]
  function line(container, pts, { locale = 'pt-PT', name = '', height = 240 } = {}) {
    container.classList.add('chart');
    container.textContent = '';
    const W = Math.max(280, container.clientWidth || 600);
    const H = height;
    const m = { l: 44, r: 14, t: 10, b: 26 };
    const iw = W - m.l - m.r; const ih = H - m.t - m.b;
    const max = niceMax(Math.max(0, ...pts.map((p) => p.value)));
    const xs = (i) => m.l + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
    const ys = (v) => m.t + ih - (v / max) * ih;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': name });
    for (let i = 0; i <= 4; i += 1) {
      const v = (max / 4) * i; const y = ys(v);
      svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: i === 0 ? 'baseline' : 'gridline' }));
      const t = el('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'tick' }); t.textContent = compact(v, locale); svg.append(t);
    }
    const every = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor(iw / 70))));
    pts.forEach((p, i) => {
      if (i % every && i !== pts.length - 1) return;
      if (i !== pts.length - 1 && pts.length - 1 - i < every * 0.6) return; // evita rótulos sobrepostos no fim
      const t = el('text', { x: xs(i), y: H - 6, 'text-anchor': i === 0 && pts.length > 1 ? 'start' : i === pts.length - 1 && pts.length > 1 ? 'end' : 'middle', class: 'tick' });
      t.textContent = p.x; svg.append(t);
    });
    if (pts.length) {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(p.value).toFixed(1)}`).join('');
      svg.append(el('path', { d: `${d}L${xs(pts.length - 1)},${ys(0)}L${xs(0)},${ys(0)}Z`, class: 'area' }));
      svg.append(el('path', { d, class: 'line' }));
      const last = pts.length - 1;
      svg.append(el('circle', { cx: xs(last), cy: ys(pts[last].value), r: 4, class: 'dot' }));
    }
    const cross = el('line', { y1: m.t, y2: m.t + ih, class: 'cross', visibility: 'hidden' });
    const hd = el('circle', { r: 5, class: 'dot', visibility: 'hidden' });
    const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent', tabindex: 0, 'aria-label': `${name}: use as setas para ler os valores` });
    svg.append(cross, hd, hit);
    container.append(svg);
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; container.append(tip);
    let idx = -1;
    const show = (i) => {
      if (!pts.length) return;
      idx = Math.max(0, Math.min(pts.length - 1, i));
      const p = pts[idx]; const x = xs(idx); const y = ys(p.value);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      hd.setAttribute('cx', x); hd.setAttribute('cy', y); hd.setAttribute('visibility', 'visible');
      tip.textContent = '';
      const v = document.createElement('div'); v.className = 'tv'; v.textContent = new Intl.NumberFormat(locale).format(p.value);
      const l = document.createElement('div'); const k = document.createElement('span'); k.className = 'tk'; l.append(k, document.createTextNode(`${name} · ${p.label}`));
      tip.append(v, l); tip.hidden = false;
      const scale = container.clientWidth / W;
      const left = x * scale; const tw = tip.offsetWidth;
      tip.style.left = `${Math.min(Math.max(0, left - tw / 2), container.clientWidth - tw)}px`;
      tip.style.top = `${Math.max(0, y * scale - 64)}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); hd.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    hit.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W;
      show(Math.round(((x - m.l) / iw) * (pts.length - 1)));
    });
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
    hit.addEventListener('focus', () => show(idx < 0 ? pts.length - 1 : idx));
    hit.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { show(idx - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { show(idx + 1); e.preventDefault(); }
    });
  }

  // Tendência pequena num cartão: linha discreta, ponto final no acento.
  function spark(values, w = 120, h = 34) {
    if (!values || values.length < 2) return '';
    const max = Math.max(1, ...values);
    const x = (i) => 2 + (i / (values.length - 1)) * (w - 6);
    const y = (v) => h - 4 - (v / max) * (h - 8);
    const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const l = values.length - 1;
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline class="sl" points="${pts}"/><circle class="sd" cx="${x(l)}" cy="${y(values[l])}" r="3.5"/></svg>`;
  }

  return { line, spark, compact };
})();
