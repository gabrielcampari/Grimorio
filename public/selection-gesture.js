export function bindLongPress(area, onHold, isSelecting = () => false) {
  let timer = null, start;
  const cancel = () => { clearTimeout(timer); timer = null; };
  area.addEventListener('pointerdown', event => {
    cancel(); if (event.pointerType !== 'touch' || event.isPrimary === false) return;
    const row = event.target.closest('[data-entry-id]'); if (!row) return;
    start = { x: event.clientX, y: event.clientY };
    timer = setTimeout(() => { timer = null; onHold(row.dataset.entryId); }, 500);
  }, { passive: true });
  area.addEventListener('pointermove', event => { if (start && (Math.abs(event.clientX - start.x) > 10 || Math.abs(event.clientY - start.y) > 10)) cancel(); }, { passive: true });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) area.addEventListener(name, cancel, { passive: true });
  area.addEventListener('contextmenu', event => { if (timer || isSelecting()) event.preventDefault(); });
}
