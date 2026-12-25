// 圖示：24x24、currentColor、2.2 粗線圓角
const f = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;
const p = d => `<path d="${d}"/>`;
const dot = (x, y, r = 1.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const STAR = 'M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.3l-5.7 3.1 1.1-6.4L2.8 9.5l6.4-.9z';
const SPK = 'M3.5 9.3h3.2L11.5 5v14l-4.8-4.3H3.5z';
const ICONS = {
  home: p('M3.5 11.2L12 3.8l8.5 7.4M5.8 9.5V20h12.4V9.5') + p('M12 20v-5.5'),
  career: p('M5.5 21V3.5M5.5 4.5h12.5l-3 4 3 4H5.5') + p('M3 21h5'),
  table: p('M6.8 5.5h10.4l3.8 8H3zM5.5 14v6M18.5 14v6') + p('M9.7 9.5h4.6'),
  drill: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.6"/>` + dot(12, 12, 1.6),
  book: p('M12 6.5C9.8 4.7 6.5 4.3 3 4.5v13.8c3.5-.2 6.8.2 9 2 2.2-1.8 5.5-2.2 9-2V4.5c-3.5-.2-6.8.2-9 2zM12 6.5v13.8'),
  chart: p('M3.5 3.5v17h17') + p('M8.5 16.5v-4M13 16.5V8M17.5 16.5V5'),
  gear: '<g stroke-linecap="butt"><path stroke-width="4" d="M12 2v4M12 18v4M2 12h4M18 12h4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="5.4" stroke-width="3.6"/></g>',
  sound: `<path d="${SPK}" fill="currentColor"/>` + p('M15 9.2a4 4 0 0 1 0 5.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6'),
  mute: `<path d="${SPK}" fill="currentColor"/>` + p('M15.8 9.5l5 5M20.8 9.5l-5 5'),
  music: p('M9 17.5V5.5l11-2.3v12') + dot(6.3, 17.6, 3.2) + dot(17.3, 15.3, 3.2),
  back: p('M14.8 4.5L7.3 12l7.5 7.5'),
  next: p('M9.2 4.5l7.5 7.5-7.5 7.5'),
  close: p('M5.5 5.5l13 13M18.5 5.5l-13 13'),
  star: `<path d="${STAR}" fill="currentColor"/>`,
  starEmpty: p(STAR),
  lock: `<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" fill="currentColor"/>` + p('M8 10.5V7.3a4 4 0 0 1 8 0v3.2'),
  play: `<path d="M7.5 4.5v15l12-7.5z" fill="currentColor"/>`,
  pause: p('M8 5v14M16 5v14').replace('/>', ' stroke-width="4"/>'),
  replay: p('M4.2 9.5A8.5 8.5 0 1 1 3.7 14M3.6 4.3v5.5h5.5') + f('M10.2 8.7v6.8l5.5-3.4z'),
  crown: `<path d="M3.5 7.5l4.7 4L12 4.5l3.8 7 4.7-4-1.7 9.5H5.2z" fill="currentColor"/>` + p('M5.5 20.7h13'),
  flame: `<path d="M12.5 2.5c.5 3.8 6.2 6.3 6.2 11.7a6.7 6.7 0 0 1-13.4 0c0-2.7 1.5-4.3 2.5-5.9.4 1.5 1 2.3 2 2.9.2-3.3.7-6 2.7-8.7z"/>` + f('M12.2 12.7c1.5 1.4 2.9 2.3 2.9 4.2a3 3 0 0 1-6 0c0-1.8 2.3-2.3 3.1-4.2z'),
  trophy: `<path d="M7 3.5h10v6a5 5 0 0 1-10 0z" fill="currentColor"/>` + p('M7 5H3.5c0 3.5 1.3 5.3 4 5.7M17 5h3.5c0 3.5-1.3 5.3-4 5.7M12 14.5v5.5M7.5 20.5h9'),
  dealer: `<circle cx="12" cy="12" r="9.3"/>` + p('M12 6v1.2M7.4 7.7h9.4M8.4 7.9c0 4-.1 6.5-1.8 9.3M13 10.2v6.3M10.6 12.6h5M9.9 16.7h6.7').replace('/>', ' stroke-width="1.9"/>'),
  hint: p('M8.8 17.2c0-2.3-3-3.6-3-7.3a6.2 6.2 0 0 1 12.4 0c0 3.7-3 5-3 7.3zM9.8 21h4.4') + p('M12 17v-4.5l-2-2M12 12.5l2-2').replace('/>', ' stroke-width="1.7"/>'),
  eye: p('M2.5 12C5 7.7 8.2 5.7 12 5.7s7 2 9.5 6.3c-2.5 4.3-5.7 6.3-9.5 6.3S5 16.3 2.5 12z') + dot(12, 12, 3.1),
  fast: `<path d="M3.5 5.5v13l8.5-6.5zM12.5 5.5v13l8.5-6.5z" fill="currentColor"/>`,
  help: `<circle cx="12" cy="12" r="9.3"/>` + p('M9.2 9.5a2.9 2.9 0 1 1 4.4 2.5c-1.1.7-1.6 1.2-1.6 2.2') + dot(12, 17.1, 1.4),
  wind: p('M3 8.8h10.5a2.9 2.9 0 1 0-2.7-4M3 13h15a2.9 2.9 0 1 1-2.7 4M3 17.2h7.5'),
  check: p('M4.5 12.5l5 5 10-11'),
  shield: p('M12 2.8l7.8 2.9v5.6c0 4.9-3.3 8.2-7.8 9.9-4.5-1.7-7.8-5-7.8-9.9V5.7zM8.5 12l2.6 2.6 4.6-5'),
  menu: p('M4 6.5h16M4 12h16M4 17.5h16'),
};
export const ICON_NAMES = Object.keys(ICONS);
/** 圖示。未知名稱回傳 help，避免畫面破掉。 */
export const icon = name => `<svg class="ico ico-${ICONS[name] ? name : 'help'}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.help}</svg>`;
