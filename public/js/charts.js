window.Charts = (() => {
  function sparkline(values, color = 'var(--accent-2)', height = 46) {
    if (!values || values.length < 2) return '';
    const w = 240;
    const min = Math.min(...values) * 0.992;
    const max = Math.max(...values) * 1.005 || 1;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = height - 4 - ((v - min) / (max - min || 1)) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const area = `0,${height} ${pts.join(' ')} ${w},${height}`;
    return `
      <svg viewBox="0 0 ${w} ${height}" class="chart-svg" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="${area}" fill="${color}" opacity="0.14"/>
        <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }

  function barChart(items, { height = 190, color = 'var(--accent)' } = {}) {
    if (!items || !items.length) return '<div class="muted">No chart data</div>';
    const w = 480;
    const padB = 26;
    const padT = 12;
    const max = Math.max(...items.map((i) => i.value), 1);
    const slot = w / items.length;
    const bw = Math.min(34, slot * 0.56);
    const bars = items.map((it, idx) => {
      const cx = idx * slot + slot / 2;
      const h = Math.max(4, ((it.value / max) * (height - padB - padT)));
      const y = height - padB - h;
      return `
        <g>
          <rect x="${(cx - bw / 2).toFixed(1)}" y="${padT}" width="${bw.toFixed(1)}" height="${height - padB - padT}" rx="6" fill="var(--card-2)"/>
          <rect class="chart-bar-anim" x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${color}">
            <title>${UI.esc(it.label)}: ${UI.esc(it.title || it.value)}</title>
          </rect>
          <text x="${cx.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${UI.esc(it.label)}</text>
        </g>`;
    }).join('');
    return `<svg viewBox="0 0 ${w} ${height}" class="chart-svg" role="img" aria-label="Bar chart">${bars}</svg>`;
  }

  function dualLineChart(labels, seriesA, seriesB, { height = 190, colorA = 'var(--accent)', colorB = 'var(--accent-2)', dashB = false } = {}) {
    if (!labels || labels.length < 2) return '<div class="muted">Not enough points</div>';
    const w = 480;
    const padX = 12;
    const padT = 12;
    const padB = 26;
    const max = Math.max(...seriesA, ...seriesB, 1);
    const toPts = (arr) => arr.map((v, i) => {
      const x = padX + (i / (arr.length - 1)) * (w - padX * 2);
      const y = height - padB - (v / max) * (height - padB - padT);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const pA = toPts(seriesA);
    const pB = toPts(seriesB);
    const ticks = labels.filter((_, i) => i === 0 || i === labels.length - 1 || i === Math.floor(labels.length / 2)).map((lbl) => {
      const idx = labels.indexOf(lbl);
      const x = padX + (idx / (labels.length - 1)) * (w - padX * 2);
      return `<text x="${x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${UI.esc(lbl)}</text>`;
    }).join('');
    return `
      <svg viewBox="0 0 ${w} ${height}" class="chart-svg" role="img" aria-label="Trend line chart">
        <line x1="${padX}" y1="${height - padB}" x2="${w - padX}" y2="${height - padB}" stroke="var(--line-strong)"/>
        <polyline points="${pB}" fill="none" stroke="${colorB}" stroke-width="2.4" ${dashB ? 'stroke-dasharray="5 4"' : ''} stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="${pA}" fill="none" stroke="${colorA}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        ${ticks}
      </svg>`;
  }

  function ring(pct, size = 56) {
    const r = (size - 8) / 2;
    const c = 2 * Math.PI * r;
    const dash = (Math.min(100, Math.max(0, pct)) / 100) * c;
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card-2)" stroke-width="6"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent-2)" stroke-width="6" stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 ${size / 2} ${size / 2})"/>
        <text x="50%" y="54%" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${pct}%</text>
      </svg>`;
  }

  return { sparkline, barChart, dualLineChart, ring };
})();
