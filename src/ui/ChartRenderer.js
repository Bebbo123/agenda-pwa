/**
 * ChartRenderer.js
 * -----------------------------------------------------------------------------
 * Generatore OOP puro di grafici SVG minimalisti in stile editoriale giapponese
 * (Sumi / Washi / Nippon colors) — ZERO librerie esterne, leggerissimo su iPhone.
 *
 * Grafici inclusi:
 * 1. `renderKakeboTrendSVG(points)` — Andamento 6 mesi: Entrate vs Spese + linea Risparmio.
 * 2. `renderHealthTrendSVG(trend, metric)` — Andamento 7 giorni: Kcal / Proteine / Acqua vs Target.
 */

export class ChartRenderer {
  /**
   * Disegna il grafico dell'andamento Kakebo sugli ultimi 6 mesi.
   * @param {Array<{ label: string, incomeCents: number, expenseCents: number, savingsCents: number }>} points
   */
  static renderKakeboTrendSVG(points) {
    if (!Array.isArray(points) || points.length === 0) {
      return '<p class="empty-hint">Nessun dato storico disponibile.</p>';
    }

    const width = 460;
    const height = 168;
    const padL = 42;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;

    const maxVal = Math.max(
      10000, // minimo 100 € per mantenere scala leggibile
      ...points.map((p) => Math.max(p.incomeCents, p.expenseCents, Math.abs(p.savingsCents)))
    );

    const yFor = (cents) => {
      const clamped = Math.max(0, cents);
      return padT + chartH - (clamped / maxVal) * chartH;
    };

    // 3 linee guida orizzontali sottili (0%, 50%, 100%)
    const gridTicks = [0, 0.5, 1];
    const gridSvg = gridTicks
      .map((ratio) => {
        const y = padT + chartH * (1 - ratio);
        const euros = Math.round((maxVal * ratio) / 100);
        const label = euros >= 1000 ? `${(euros / 1000).toFixed(1)}k` : `${euros}`;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#292621" stroke-width="1" />
          <text x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#6E675D" font-family="IBM Plex Mono, monospace" font-size="9">${label}€</text>
        `;
      })
      .join('');

    const slotW = chartW / points.length;
    const barW = Math.min(14, slotW * 0.24);
    const gap = 3;

    const barsSvg = [];
    const lineCoords = [];

    points.forEach((p, idx) => {
      const cx = padL + slotW * idx + slotW / 2;
      const incY = yFor(p.incomeCents);
      const expY = yFor(p.expenseCents);
      const savY = yFor(Math.max(0, p.savingsCents));
      const baseY = padT + chartH;

      // Barra Entrate (Matcha)
      barsSvg.push(
        `<rect x="${(cx - barW - gap / 2).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, baseY - incY).toFixed(1)}" fill="#6F9172" rx="1" />`
      );
      // Barra Spese (Vermiglio)
      barsSvg.push(
        `<rect x="${(cx + gap / 2).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, baseY - expY).toFixed(1)}" fill="#C84B31" rx="1" />`
      );
      // Etichetta mese
      barsSvg.push(
        `<text x="${cx.toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="#A39B8F" font-family="IBM Plex Mono, monospace" font-size="9.5" text-transform="capitalize">${p.label}</text>`
      );

      lineCoords.push({ x: cx, y: savY, savingsCents: p.savingsCents });
    });

    const polylinePoints = lineCoords
      .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');

    const dotsSvg = lineCoords
      .map(
        (c) =>
          `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="2.8" fill="#0E0D0B" stroke="#C49752" stroke-width="1.6" />`
      )
      .join('');

    return `
      <svg class="jp-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Andamento Kakebo ultimi 6 mesi">
        ${gridSvg}
        ${barsSvg.join('')}
        <polyline fill="none" stroke="#C49752" stroke-width="1.75" points="${polylinePoints}" />
        ${dotsSvg}
      </svg>
      <div class="chart-legend tabular">
        <span><i class="legend-dot" style="background: var(--accent-income)"></i>Entrate</span>
        <span><i class="legend-dot" style="background: var(--accent-expense)"></i>Spese</span>
        <span><i class="legend-dot" style="background: var(--accent-pac)"></i>Risparmio</span>
      </div>
    `;
  }

  /**
   * Disegna il grafico dell'andamento Salute degli ultimi 7 giorni con linea Target tratteggiata.
   * @param {import('../models/HealthTrend.js').HealthTrend} trend
   * @param {'kcal'|'protein'|'water'} metric
   */
  static renderHealthTrendSVG(trend, metric = 'kcal') {
    if (!trend || !Array.isArray(trend.days) || trend.days.length === 0) {
      return '<p class="empty-hint">Nessun dato negli ultimi 7 giorni.</p>';
    }

    const configMap = {
      kcal: {
        getValue: (d) => d.kcal,
        target: trend.targets.kcalGoal,
        color: '#ECE7DD',
        unit: '',
        formatShort: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)),
      },
      protein: {
        getValue: (d) => d.proteinG,
        target: trend.targets.proteinGoalG,
        color: '#5C7C99',
        unit: 'g',
        formatShort: (v) => `${v}g`,
      },
      water: {
        getValue: (d) => d.waterMl,
        target: trend.targets.waterGoalMl,
        color: '#698DA6',
        unit: 'L',
        formatShort: (v) => `${(v / 1000).toFixed(1)}L`,
      },
    };

    const cfg = configMap[metric] ?? configMap.kcal;
    const width = 460;
    const height = 158;
    const padL = 40;
    const padR = 14;
    const padT = 18;
    const padB = 28;
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;

    const values = trend.days.map((d) => cfg.getValue(d));
    const maxVal = Math.max(cfg.target * 1.15, ...values, 10);

    const yFor = (val) => padT + chartH - (Math.max(0, val) / maxVal) * chartH;
    const targetY = yFor(cfg.target);

    const gridSvg = [0, 0.5, 1]
      .map((ratio) => {
        const y = padT + chartH * (1 - ratio);
        const val = Math.round(maxVal * ratio);
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#292621" stroke-width="1" />
          <text x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#6E675D" font-family="IBM Plex Mono, monospace" font-size="9">${cfg.formatShort(val)}</text>
        `;
      })
      .join('');

    const slotW = chartW / trend.days.length;
    const barW = Math.min(24, slotW * 0.44);
    const baseY = padT + chartH;

    const barsSvg = trend.days
      .map((d, idx) => {
        const val = cfg.getValue(d);
        const cx = padL + slotW * idx + slotW / 2;
        const y = yFor(val);
        const h = Math.max(val > 0 ? 2 : 0, baseY - y);
        const isToday = idx === trend.days.length - 1;
        const barFill = val > cfg.target * 1.1 && metric === 'kcal' ? '#C84B31' : cfg.color;
        const opacity = isToday ? '1' : '0.72';

        const valLabel =
          val > 0
            ? `<text x="${cx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" fill="#A39B8F" font-family="IBM Plex Mono, monospace" font-size="8.5">${cfg.formatShort(val)}</text>`
            : '';

        return `
          <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${barFill}" fill-opacity="${opacity}" rx="1.5" />
          ${valLabel}
          <text x="${cx.toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="${isToday ? '#ECE7DD' : '#6E675D'}" font-family="IBM Plex Mono, monospace" font-size="9.5">${d.label}</text>
        `;
      })
      .join('');

    return `
      <svg class="jp-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Andamento Salute 7 giorni">
        ${gridSvg}
        ${barsSvg}
        <line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${width - padR}" y2="${targetY.toFixed(1)}" stroke="#C49752" stroke-width="1.2" stroke-dasharray="4 3" />
        <text x="${width - padR}" y="${(targetY - 4).toFixed(1)}" text-anchor="end" fill="#C49752" font-family="IBM Plex Mono, monospace" font-size="8.5">Target ${cfg.formatShort(cfg.target)}</text>
      </svg>
    `;
  }
}
