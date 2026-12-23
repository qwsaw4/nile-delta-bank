/* Canvas charts for the dashboard. No library, no CDN, no build step.
 *
 * renderBalanceLine(canvas, points)      points: [{date, balance}]
 * renderCategoryDoughnut(canvas, items, legendEl)  items: [{category, amount}]
 * renderIncomeSpending(canvas, months)   months: [{month, income, spending}]
 *
 * Colours come from CSS custom properties, so the theme owns them. Everything is
 * drawn at devicePixelRatio, sized from the container, and redrawn on resize.
 */
const DPR = () => Math.max(1, window.devicePixelRatio || 1);

function cssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function palette() {
  return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => cssVar(`--chart-${i}`, '#2fe0a2'));
}

function setup(canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(200, rect.width);
  const height = Math.max(110, rect.height);
  const ratio = DPR();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, w: width, h: height };
}

function observe(canvas, redraw) {
  if (!window.ResizeObserver) return;
  let last = Math.round(canvas.getBoundingClientRect().width);
  const observer = new ResizeObserver(() => {
    const width = Math.round(canvas.getBoundingClientRect().width);
    if (Math.abs(width - last) > 2) { last = width; redraw(); }
  });
  observer.observe(canvas);
}

export function shortMoney(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1000) return `${Math.round(n / 1000)}k`;
  return String(Math.round(n));
}

export function fullMoney(value) {
  return (Number(value) || 0).toLocaleString('en-EG', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

function monthLabel(value) {
  if (!value) return '';
  const d = new Date(String(value).length <= 7 ? `${value}-01T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { month: 'short' });
}

function showTip(tip, x, y, html) {
  if (!tip) return;
  tip.innerHTML = html;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
  tip.classList.add('on');
}

function hideTip(tip) { if (tip) tip.classList.remove('on'); }

function emptyNote(ctx, w, h, text) {
  ctx.fillStyle = cssVar('--chart-axis', '#7f90a8');
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text || 'No data for this period', w / 2, h / 2);
}

function animate(step, duration = 620) {
  const start = performance.now();
  const frame = (now) => {
    const t = Math.min(1, (now - start) / duration);
    step(1 - Math.pow(1 - t, 3));
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* --------------------------------------------------------------- balance */
export function renderBalanceLine(canvas, points, tip) {
  if (!canvas) return;
  const series = (points || [])
    .map((p) => ({ label: monthLabel(p.date), full: p.date, value: Number(p.balance) || 0 }))
    .filter((p) => p.label);
  let hover = -1;

  const draw = (progress = 1) => {
    const { ctx, w, h } = setup(canvas);
    if (!series.length) { emptyNote(ctx, w, h, 'No balance history yet'); return; }

    const pad = { l: 60, r: 14, t: 18, b: 28 };
    const plotW = Math.max(10, w - pad.l - pad.r);
    const plotH = Math.max(10, h - pad.t - pad.b);
    const values = series.map((p) => p.value);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const spread = max - min || Math.max(1, max * 0.15);
    const top = max + spread * 0.2;
    const bottom = Math.max(0, min - spread * 0.3);

    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i += 1) {
      const y = pad.t + (plotH / 4) * i;
      ctx.strokeStyle = cssVar('--chart-grid', 'rgba(255,255,255,.06)');
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(w - pad.r, y);
      ctx.stroke();
      ctx.fillStyle = cssVar('--chart-axis', '#7f90a8');
      ctx.fillText(shortMoney(top - ((top - bottom) / 4) * i), pad.l - 10, y);
    }

    const single = series.length === 1;
    const xAt = (i) => (single ? pad.l + plotW / 2 : pad.l + (plotW / (series.length - 1)) * i);
    const yAt = (v) => pad.t + plotH - ((v - bottom) / (top - bottom)) * plotH;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    series.forEach((p, i) => {
      ctx.fillStyle = cssVar('--chart-axis', '#7f90a8');
      ctx.fillText(p.label, xAt(i), h - pad.b + 9);
    });

    const visible = Math.max(1, Math.ceil(series.length * progress));
    const shown = series.slice(0, visible);
    const accent = cssVar('--chart-1', '#2fe0a2');

    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(xAt(0), yAt(shown[0].value));
      shown.forEach((p, i) => {
        if (i === 0) return;
        const px = xAt(i - 1);
        const py = yAt(shown[i - 1].value);
        const cx = (px + xAt(i)) / 2;
        ctx.bezierCurveTo(cx, py, cx, yAt(p.value), xAt(i), yAt(p.value));
      });
    };

    const gradient = ctx.createLinearGradient(0, pad.t, 0, h - pad.b);
    gradient.addColorStop(0, 'rgba(47,224,162,0.26)');
    gradient.addColorStop(1, 'rgba(47,224,162,0)');
    ctx.beginPath();
    ctx.moveTo(xAt(0), h - pad.b);
    ctx.lineTo(xAt(0), yAt(shown[0].value));
    shown.forEach((p, i) => {
      if (i === 0) return;
      const px = xAt(i - 1);
      const py = yAt(shown[i - 1].value);
      const cx = (px + xAt(i)) / 2;
      ctx.bezierCurveTo(cx, py, cx, yAt(p.value), xAt(i), yAt(p.value));
    });
    ctx.lineTo(xAt(shown.length - 1), h - pad.b);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    trace();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    shown.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(xAt(i), yAt(p.value), i === hover ? 5 : 3, 0, Math.PI * 2);
      ctx.fillStyle = i === hover ? cssVar('--chart-surface', '#0b1524') : accent;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    });

    if (hover >= 0 && hover < shown.length) {
      const x = xAt(hover);
      const y = yAt(shown[hover].value);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, h - pad.b);
      ctx.stroke();
      ctx.setLineDash([]);
      showTip(tip, x, y, `<b>${shown[hover].label}</b> · EGP ${fullMoney(shown[hover].value)}`);
    } else {
      hideTip(tip);
    }
  };

  const point = (clientX) => {
    if (series.length < 2) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = (clientX - rect.left - 60) / Math.max(1, rect.width - 74);
    return Math.max(0, Math.min(series.length - 1, Math.round(ratio * (series.length - 1))));
  };

  canvas.onmousemove = (event) => { hover = point(event.clientX); draw(1); };
  canvas.onmouseleave = () => { hover = -1; draw(1); };
  canvas.ontouchstart = (event) => {
    if (!event.touches.length) return;
    hover = point(event.touches[0].clientX); draw(1);
  };
  canvas.ontouchmove = (event) => {
    if (!event.touches.length) return;
    hover = point(event.touches[0].clientX); draw(1);
  };
  canvas.ontouchend = () => { hover = -1; draw(1); };

  animate(draw);
  observe(canvas, () => draw(1));
}

/* -------------------------------------------------------------- doughnut */
export function renderCategoryDoughnut(canvas, items, legendEl, tip) {
  if (!canvas) return;
  const colors = palette();
  const slices = (items || [])
    .map((item, i) => ({
      label: item.category || 'Other',
      value: Number(item.amount) || 0,
      color: colors[i % colors.length],
    }))
    .filter((s) => s.value > 0);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  let hover = -1;

  const draw = (progress = 1) => {
    const { ctx, w, h } = setup(canvas);
    if (!slices.length) {
      emptyNote(ctx, w, h, 'No spending in the last 90 days');
      if (legendEl) legendEl.innerHTML = '';
      return;
    }
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.max(20, Math.min(w, h) / 2 - 10);
    const inner = radius * 0.64;
    let start = -Math.PI / 2;

    slices.forEach((slice, i) => {
      const angle = (slice.value / total) * Math.PI * 2 * progress;
      const grow = hover === i ? 4 : 0;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + grow, start, start + angle);
      ctx.arc(cx, cy, inner, start + angle, start, true);
      ctx.closePath();
      ctx.globalAlpha = hover === -1 || hover === i ? 1 : 0.5;
      ctx.fillStyle = slice.color;
      ctx.fill();
      ctx.globalAlpha = 1;
      start += angle;
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = cssVar('--text', '#e9eff8');
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(shortMoney(hover >= 0 ? slices[hover].value : total), cx, cy - 7);
    ctx.fillStyle = cssVar('--chart-axis', '#7f90a8');
    ctx.font = '10.5px system-ui, sans-serif';
    const label = hover >= 0 ? slices[hover].label : 'EGP spent';
    ctx.fillText(String(label).slice(0, 16), cx, cy + 11);
  };

  const paintLegend = () => {
    if (!legendEl) return;
    legendEl.innerHTML = slices.map((slice) => {
      const pct = ((slice.value / total) * 100).toFixed(1);
      return `<div class="legend-row">
        <i data-color="${slice.color}"></i>
        <span class="legend-name">${slice.label}</span>
        <span class="legend-amt">${fullMoney(slice.value)}</span>
        <span class="legend-pct">${pct}%</span>
      </div>`;
    }).join('');
    legendEl.querySelectorAll('i[data-color]').forEach((swatch) => {
      swatch.style.background = swatch.dataset.color;
    });
  };

  const pick = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const dx = clientX - rect.left - rect.width / 2;
    const dy = clientY - rect.top - rect.height / 2;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const radius = Math.min(rect.width, rect.height) / 2 - 10;
    if (dist > radius + 4 || dist < radius * 0.58) return -1;
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    let acc = 0;
    let found = -1;
    slices.forEach((slice, i) => {
      const span = (slice.value / total) * Math.PI * 2;
      if (angle >= acc && angle < acc + span) found = i;
      acc += span;
    });
    return found;
  };

  const update = (index, clientX, clientY) => {
    hover = index;
    draw(1);
    if (index >= 0) {
      const rect = canvas.getBoundingClientRect();
      const pct = ((slices[index].value / total) * 100).toFixed(1);
      showTip(tip, clientX - rect.left, clientY - rect.top - 8,
        `<b>${slices[index].label}</b><br>EGP ${fullMoney(slices[index].value)} · ${pct}%`);
    } else {
      hideTip(tip);
    }
  };

  canvas.onmousemove = (event) => update(pick(event.clientX, event.clientY), event.clientX, event.clientY);
  canvas.onmouseleave = () => { hover = -1; draw(1); hideTip(tip); };
  canvas.ontouchstart = (event) => {
    if (!event.touches.length) return;
    const t = event.touches[0];
    update(pick(t.clientX, t.clientY), t.clientX, t.clientY);
  };
  canvas.ontouchend = () => { hover = -1; draw(1); hideTip(tip); };

  paintLegend();
  animate(draw);
  observe(canvas, () => { draw(1); paintLegend(); });
}

/* ---------------------------------------------------------------- income */
export function renderIncomeSpending(canvas, months, tip) {
  if (!canvas) return;
  const rows = (months || []).map((m) => ({
    label: monthLabel(m.month),
    income: Number(m.income) || 0,
    spending: Number(m.spending) || 0,
  })).filter((r) => r.label);
  let hover = -1;

  const draw = (progress = 1) => {
    const { ctx, w, h } = setup(canvas);
    if (!rows.length) { emptyNote(ctx, w, h, 'No monthly totals yet'); return; }

    const pad = { l: 60, r: 14, t: 18, b: 28 };
    const plotW = Math.max(10, w - pad.l - pad.r);
    const plotH = Math.max(10, h - pad.t - pad.b);
    const top = Math.max(1, ...rows.map((r) => Math.max(r.income, r.spending))) * 1.14;
    const incomeColor = cssVar('--chart-income', '#2fe0a2');
    const spendColor = cssVar('--chart-spend', '#5b8cff');

    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i += 1) {
      const y = pad.t + (plotH / 4) * i;
      ctx.strokeStyle = cssVar('--chart-grid', 'rgba(255,255,255,.06)');
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(w - pad.r, y);
      ctx.stroke();
      ctx.fillStyle = cssVar('--chart-axis', '#7f90a8');
      ctx.fillText(shortMoney(top - (top / 4) * i), pad.l - 10, y);
    }

    const groupW = plotW / rows.length;
    const barW = Math.max(6, Math.min(20, (groupW - 16) / 2));

    rows.forEach((row, i) => {
      const groupX = pad.l + groupW * i + groupW / 2;
      const values = [
        { value: row.income, color: incomeColor },
        { value: row.spending, color: spendColor },
      ];
      values.forEach((bar, si) => {
        const barH = Math.max(0, (bar.value / top) * plotH * progress);
        const x = groupX - barW - 2 + si * (barW + 4);
        const y = pad.t + plotH - barH;
        const r = Math.min(4, barW / 2);
        ctx.globalAlpha = hover === -1 || hover === i ? 1 : 0.55;
        ctx.fillStyle = bar.color;
        ctx.beginPath();
        ctx.moveTo(x, pad.t + plotH);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.lineTo(x + barW - r, y);
        ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
        ctx.lineTo(x + barW, pad.t + plotH);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      });
      ctx.fillStyle = hover === i ? cssVar('--text', '#e9eff8') : cssVar('--chart-axis', '#7f90a8');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(row.label, groupX, h - pad.b + 9);
    });

    if (hover >= 0) {
      const groupX = pad.l + groupW * hover + groupW / 2;
      showTip(tip, groupX, pad.t + 8,
        `<b>${rows[hover].label}</b><br>Income EGP ${fullMoney(rows[hover].income)}<br>`
        + `Spending EGP ${fullMoney(rows[hover].spending)}`);
    } else {
      hideTip(tip);
    }
  };

  const pick = (clientX) => {
    const rect = canvas.getBoundingClientRect();
    const groupW = Math.max(1, (rect.width - 74) / rows.length);
    return Math.max(0, Math.min(rows.length - 1, Math.floor((clientX - rect.left - 60) / groupW)));
  };

  canvas.onmousemove = (event) => { hover = pick(event.clientX); draw(1); };
  canvas.onmouseleave = () => { hover = -1; draw(1); };
  canvas.ontouchstart = (event) => {
    if (!event.touches.length) return;
    hover = pick(event.touches[0].clientX); draw(1);
  };
  canvas.ontouchend = () => { hover = -1; draw(1); };

  animate(draw);
  observe(canvas, () => draw(1));
}

export { monthLabel, palette };
