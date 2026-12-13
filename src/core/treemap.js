// Squarified treemap (Bruls, Huizing & van Wijk). Pure function, no DOM.
function worst(row, w) {
  const s = row.reduce((a, r) => a + r.area, 0);
  let max = 0, min = Infinity;
  for (const r of row) { max = Math.max(max, r.area); min = Math.min(min, r.area); }
  return Math.max((w * w * max) / (s * s), (s * s) / (w * w * min));
}

export function squarify(items, x, y, w, h) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const out = [];
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  const queue = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value).map((i) => ({ item: i, area: i.value * scale }));
  let rect = { x, y, w, h };
  let row = [];
  const layoutRow = (row) => {
    const s = row.reduce((a, r) => a + r.area, 0);
    if (rect.w >= rect.h) {
      const rw = s / rect.h; let cy = rect.y;
      for (const r of row) { const rh = r.area / rw; out.push({ ...r.item, x: rect.x, y: cy, w: rw, h: rh }); cy += rh; }
      rect = { x: rect.x + rw, y: rect.y, w: rect.w - rw, h: rect.h };
    } else {
      const rh = s / rect.w; let cx = rect.x;
      for (const r of row) { const rw = r.area / rh; out.push({ ...r.item, x: cx, y: rect.y, w: rw, h: rh }); cx += rw; }
      rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh };
    }
  };
  while (queue.length) {
    const side = Math.min(rect.w, rect.h);
    const next = queue[0];
    if (!row.length || worst([...row, next], side) <= worst(row, side)) { row.push(queue.shift()); }
    else { layoutRow(row); row = []; }
  }
  if (row.length) layoutRow(row);
  return out;
}

// Two-level layout: groups (e.g. block kinds) then children.
export function nestedTreemap(groups, x, y, w, h, pad = 2, header = 18) {
  const g = squarify(groups.map((gr) => ({ ...gr, value: gr.children.reduce((s, c) => s + c.value, 0) })), x, y, w, h);
  const leaves = [];
  for (const gr of g) {
    const hh = gr.h > header * 2.2 && gr.w > 60 ? header : 0;
    const inner = squarify(gr.children, gr.x + pad, gr.y + pad + hh, Math.max(0, gr.w - pad * 2), Math.max(0, gr.h - pad * 2 - hh));
    leaves.push(...inner.map((c) => ({ ...c, group: gr.id })));
  }
  return { groups: g, leaves };
}
