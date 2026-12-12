const paths = {
  amp: 'M4 5h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V7q0-2 2-2zM8 5V3h8v2M2 11h20M6 8h.1M10 8h.1M14 8h.1M6 17l2-2m3 2 2-2m3 2 2-2',
  power: 'M12 2v10M6 5a9 9 0 1 0 12 0',
  fork: 'M6 3v8a6 6 0 0 0 12 0V3m-6 14v5M4 3h4m8 0h4',
  metro: 'M4 21h16L15 3H9zM12 16l8-11M7 16h10M16 8l3 2',
  play: 'M6 4v16l13-8z',
  jack: 'M3 21l4-4m-1-5 6 6 6-6-6-6zM13 7l5-5 4 4-5 5M5 15l4 4',
  trend: 'M3 17l6-6 4 4 8-9M14 6h7v7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  note: 'M9 17V5l11-2v12M9 17a3.5 2.7 0 1 1-7 1 3.5 2.7 0 1 1 7-1M20 15a3.5 2.7 0 1 1-7 1 3.5 2.7 0 1 1 7-1',
  interval: 'M5 14V4m-3 3 3-3 3 3m11 3v10m-3-3 3 3 3-3M2 20h8M14 4h8',
  scale: 'M2 19h5v-5h5V9h5V4h5',
  changes: 'M3 7h17l-4-4m5 14H4l4 4M3 7l3 3m15 7-3-3',
  keys: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down: 'M6 9l6 6 6-6',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  bulb: 'M9 18c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9ZM10 22h4',
  skip: 'M5 5v14l10-7zM19 5v14',
  guitar: 'M11.5 8.5c-1.5-1-4-1-5 2L6 12Q1 13 2 17c1 4 6 6 9 3 1-1 1-2 1.5-3l2-.8q3-1.2 1.3-5L21 6l1-3-3 1zM11 14l2-2M6 16l2 2',
  eye: 'M1.5 12s4-7 10.5-7 10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M3 3l18 18M9 5.5Q17 3 22 12l-3 4M5 8l-3 4q5 9 14 6M10 10q-2 5 4 4',
  wave: 'M2 10v4M6 7v10M10 3v18M14 8v8M18 5v14M22 10v4',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  stop: 'M6 6h12v12H6z',
  shield: 'M12 2l8 3v6q0 6-8 11-8-5-8-11V5zM8.5 12l2.5 2.5 5-5',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M4 16l13-13 4 4-13 13-5 1zM14 6l4 4',
  shuffle: 'M3 6h4l10 12h4m-3-3 3 3-3 3M3 18h4l3-4m4-5 3-3h4m-3-3 3 3-3 3',
  check: 'M4 12l5 5L20 6',
  pointer: 'M4 3l16 8-7 2-2 7z'
}
export function icon(key) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${key === 'stop' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${paths[key]}"/></svg>`
}
for (const node of document.querySelectorAll('[data-icon]')) node.outerHTML = icon(node.dataset.icon)
