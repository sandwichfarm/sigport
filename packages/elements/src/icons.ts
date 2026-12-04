import { svg, type TemplateResult } from 'lit';

/** A 24×24 stroke icon from path strings. */
export function icon(paths: readonly string[], size = 18): TemplateResult {
  return svg`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.map((d) => svg`<path d=${d}></path>`)}</svg>`;
}

export const PATHS = {
  info: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M12 11v5', 'M12 8h.01'],
  download: ['M12 4v12', 'M6 11l6 6 6-6', 'M5 20h14'],
  open: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  chevronRight: ['M9 6l6 6-6 6'],
  chevronDown: ['M6 9l6 6 6-6'],
  chevronUp: ['M6 15l6-6 6 6'],
  back: ['M15 6l-6 6 6 6'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2', 'M18 14h2v2', 'M14 18h2v2h-2'],
  copy: ['M9 9h10v10H9z', 'M5 15V5h10'],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 5v6h-6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  grip: ['M9 6h.01', 'M9 12h.01', 'M9 18h.01', 'M15 6h.01', 'M15 12h.01', 'M15 18h.01'],
  tap: ['M7 17L17 7', 'M8 7h9v9'],
} as const;
