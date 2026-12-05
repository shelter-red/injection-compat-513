// One byte per unordered pair. Bits 0–6 represent legends 1–7, bit 7 is
// the unresolved dark mark. A zero byte means legend 8 (no recorded mark).
export function pairOffset(a, b) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return (hi - 1) * (hi - 2) / 2 + lo - 1;
}

export function pairDescription(mask, labels, inferred=false) {
  if (!mask) return `8 · ${labels[8] ?? '空缺'}（无确定配伍资料）`;
  const items = [];
  for (let id = 1; id <= 7; id++) {
    if (mask & (1 << (id - 1))) items.push(`${id} · ${labels[id]}`);
  }
  if (mask & 128) items.push('待核实（图例 5 或 6 尚待区分）');
  return items.join('；') + (inferred ? '（据原图同一印刷标记推定）' : '');
}

if (typeof document !== 'undefined') {
  const query = document.getElementById('pair-query');
  const revision = document.getElementById('pair-revision');
  const output = document.getElementById('current-pair');
  const bytes = atob(output.dataset.index);
  const labels = JSON.parse(output.dataset.labels);
  const inferred = new Set((output.dataset.inferred || '').split(',').filter(Boolean).map(Number));
  function refresh() {
    const a = Number(query.elements.a.value), b = Number(query.elements.b.value);
    const valid = a > 0 && b > 0 && a !== b;
    revision.elements.a.value = valid ? a : '';
    revision.elements.b.value = valid ? b : '';
    revision.elements['save-pair'].disabled = !valid;
    output.textContent = valid ? pairDescription(bytes.charCodeAt(pairOffset(a, b)), labels, inferred.has(pairOffset(a, b)))
      : a && b ? '请选择两种不同的药品。' : '请选择两种药品。';
    document.getElementById('pair-target').textContent = valid
      ? `${query.elements.a.selectedOptions[0].textContent} × ${query.elements.b.selectedOptions[0].textContent}` : '';
  }
  query.addEventListener('change', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
  query.querySelector('button[type="submit"]').hidden = true;
}
