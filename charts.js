// Crisp, dependency-free SVG chart renderers (Radar, Trend Line, Airtime Donut).

import { esc } from "./utils.js";

export function renderRadarChart(data, size = 270) {
  const items = Array.isArray(data) && data.length >= 3 ? data : [];
  if (!items.length) {
    return `<div class="empty-state"><p>Complete a session to see your skill radar.</p></div>`;
  }
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const n = items.length;
  const levels = [25, 50, 75, 100];

  const pt = (idx, pct) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, pct)) / 100) * radius;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  };

  const gridPolys = levels
    .map((lvl) => {
      const pts = items.map((_, i) => pt(i, lvl).join(",")).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="var(--border)" stroke-width="1"/>`;
    })
    .join("");

  const axes = items
    .map((d, i) => {
      const [x, y] = pt(i, 100);
      const [lx, ly] = pt(i, 126);
      const anchor = Math.abs(lx - cx) < 12 ? "middle" : lx > cx ? "start" : "end";
      return `
        <line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle"
          fill="var(--text-secondary)" font-size="11" font-weight="600">${esc(d.axis)}</text>
      `;
    })
    .join("");

  const dataPts = items.map((d, i) => pt(i, d.value || 0));
  const polyPoints = dataPts.map((p) => p.map((c) => c.toFixed(1)).join(",")).join(" ");
  const dots = dataPts
    .map(
      ([x, y], i) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.8">
          <title>${esc(items[i].axis)}: ${items[i].value}/100</title>
        </circle>`
    )
    .join("");

  return `
    <svg viewBox="0 0 ${size} ${size}" width="100%" style="max-width:${size + 40}px;height:auto;">
      ${gridPolys}
      ${axes}
      <polygon points="${polyPoints}" fill="var(--accent)" fill-opacity="0.18" stroke="var(--accent)" stroke-width="2.2"/>
      ${dots}
    </svg>
  `;
}

export function renderTrendChart(points, width = 520, height = 210) {
  if (!points || !points.length) {
    return `<div class="empty-state"><p>No sessions recorded yet — run any AI module to start tracking progress.</p></div>`;
  }
  const padL = 36;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const iw = width - padL - padR;
  const ih = height - padT - padB;

  const xAt = (i) => (points.length === 1 ? padL + iw / 2 : padL + (i / (points.length - 1)) * iw);
  const yAt = (v) => padT + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;

  const grid = [0, 25, 50, 75, 100]
    .map((v) => {
      const y = yAt(v).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${v === 0 ? "" : "3 3"}"/>
        <text x="${padL - 8}" y="${y}" text-anchor="end" dominant-baseline="middle" fill="var(--text-muted)" font-size="10.5">${v}</text>
      `;
    })
    .join("");

  const coords = points.map((p, i) => [xAt(i), yAt(p.score)]);
  const linePath = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath =
    `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${(padT + ih).toFixed(1)} ` +
    `L${coords[0][0].toFixed(1)},${(padT + ih).toFixed(1)} Z`;

  const dots = points
    .map((p, i) => {
      const [x, y] = coords[i];
      return `
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2">
          <title>${esc(p.title)}: ${p.score}/100</title>
        </circle>
        <text x="${x.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${esc(p.label)}</text>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="height:auto;">
      <defs>
        <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24"/>
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${grid}
      ${points.length > 1 ? `<path d="${areaPath}" fill="url(#trendFill)"/>` : ""}
      ${points.length > 1 ? `<path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      ${dots}
    </svg>
  `;
}

export function renderAirtimeBar(airtime) {
  if (!airtime || !airtime.length) return "";
  const segs = airtime
    .map((a) => {
      const w = Math.max(0, Number(a.share) || 0);
      return `<div style="width:${w}%;background:${esc(a.color)};height:100%;" title="${esc(a.name)}: ${w}% (${a.words} words)"></div>`;
    })
    .join("");
  const legend = airtime
    .map(
      (a) => `
      <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text-secondary);">
        <span style="width:9px;height:9px;border-radius:3px;background:${esc(a.color)};display:inline-block;"></span>
        <strong>${esc(a.name)}</strong> ${a.share}%
      </span>`
    )
    .join("");
  return `
    <div style="display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;height:11px;border-radius:999px;overflow:hidden;background:var(--surface-alt);border:1px solid var(--border);">
        ${segs}
      </div>
      <div class="row" style="gap:14px;">${legend}</div>
    </div>
  `;
}
