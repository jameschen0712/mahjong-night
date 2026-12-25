import { K, pen } from './scenes-lib.js';
// 桌布：俯視直式牌桌 600x820，中央低對比，花樣集中在外緣
const W = 600, H = 820;
export default function skin(id) {
  const a = pen(11), { p, r, rr, c, e, l, two, lin, rad, rnd, glow } = a;
  const pat = (w, h, body, ex = '') => `url(#${a.def('p' + body, i => `<pattern id="${i}" width="${w}" height="${h}" patternUnits="userSpaceOnUse" ${ex}>${body}</pattern>`)})`;
  const full = f => rr(0, 0, W, H, 0, f, 0);
  const inn = (m, rx, f, k, ex) => rr(m, m, W - 2 * m, H - 2 * m, rx, f, k, ex);
  const line = (m, rx, col, w, o = 1) => `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" rx="${rx}" fill="none" stroke-width="${w}" style="stroke:${col}" opacity="${o}"/>`;
  const four = str => [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]].map(([x, y, sx, sy]) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${str}</g>`).join('');
  const light = (o = .3, c1 = '#ffe9b0') => e(300, 380, 330, 400, a.rad([[0, c1, 1], [.5, c1, .35], [1, c1, 0]]), 0, `opacity="${o}"`);
  const vig = (o = .4) => full(a.rad([[0, '#0a0814', 0], [.62, '#0a0814', 0], [1, '#0a0814', o]], 'r=".72"'));
  // 木邊：四片拼接＋木紋
  const wood = (m, c1, c2, c3) => {
    let z = p(`M0 0H${W}L${W - m} ${m}H${m}Z`, c1, 3) + p(`M0 0L${m} ${m}V${H - m}L0 ${H}Z`, c2, 3) + p(`M${W} 0V${H}L${W - m} ${H - m}V${m}Z`, c2, 3) + p(`M0 ${H}L${m} ${H - m}H${W - m}L${W} ${H}Z`, c3, 3), g = '';
    for (let i = 0; i < 16; i++) { const y = rnd(4, m - 4), x = rnd(20, W - 180), n = rnd(50, 150); g += `M${x} ${y}q${n / 2} ${rnd(-3, 3)} ${n} 0M${x} ${H - y}q${n / 2} ${rnd(-3, 3)} ${n} 0`; }
    for (let i = 0; i < 20; i++) { const x = rnd(4, m - 4), y = rnd(20, H - 200), n = rnd(60, 170); g += `M${x} ${y}q${rnd(-3, 3)} ${n / 2} 0 ${n}M${W - x} ${y}q${rnd(-3, 3)} ${n / 2} 0 ${n}`; }
    return z + l(g, '#2a141c', 1.8, 'opacity=".45"') + l(`M3 3H${W - 3}`, '#ffe0b0', 2.4, 'opacity=".5"');
  };
  // 內緣落影，桌面像凹進去
  const inset = (m, o = .42) => p(`M${m} ${m}H${W - m}V${m + 16}H${m + 13}V${H - m}H${m}Z`, '#0a0814', 0, `opacity="${o}"`) + line(m, 3, K, 5);
  const fuzz = (col, o) => full(pat(37, 41, Array.from({ length: 16 }, () => { const x = rnd(35).toFixed(1), y = rnd(38).toFixed(1); return `<path d="M${x} ${y}l${rnd(-3, 3).toFixed(1)} ${rnd(1, 3).toFixed(1)}" stroke="${col}" stroke-width="1.1" opacity="${o}"/>`; }).join('')));
  let z = '';
  const S = {
    classic() { // 墨綠絨布＋胡桃木邊
      z = wood(26, '#a86a3e', '#8a5132', '#6b3a28') + inn(26, 2, '#1c6b57', 0) + a.g(fuzz('#9fe0c0', .22) + light(.24) , '') + line(46, 6, '#e8c87a', 2.4, .5) + line(52, 4, '#e8c87a', 1, .4);
      z += four(l('M46 92q0 -46 46 -46M60 84q0 -24 24 -24M46 110q14 -4 14 -26M110 46q-4 14 -26 14', '#e8c87a', 2.4, 'opacity=".6"') + p('M74 66l8 8 -8 8 -8 -8Z', '#e8c87a', 0, 'opacity=".7"')) + inset(26);
      z += [[13, 13], [587, 13], [13, 807], [587, 807]].map(([x, y]) => c(x, y, 5, '#ffcf6b', 2.4)).join('');
    },
    yard() { // 阿嬤的碎花塑膠桌巾＋藤編邊
      const fl = (x, y, s, col) => `<g transform="translate(${x} ${y}) scale(${s})" stroke-width="2.2" stroke="#4f2424"><path d="M0 -9a6 6 0 0 1 9 6a6 6 0 0 1 -3 10a6 6 0 0 1 -12 0a6 6 0 0 1 -3 -10a6 6 0 0 1 9 -6Z" fill="${col}"/><circle r="3.4" fill="#f0c860"/><path d="M12 6q12 0 14 10q-12 2 -14 -10ZM-12 -2q-10 -6 -16 2q8 8 16 -2Z" fill="#4f8a5a"/></g>`;
      z = full('#8a5432') + full(pat(24, 24, '<path d="M0 6h11v5H0ZM13 18h11v5H13ZM13 0h5v11h-5ZM1 13h5v11H1Z" fill="#d89a52"/><path d="M0 11h11M13 23h11M18 0v11M6 13v11" stroke="#4f2a22" stroke-width="1.6"/>')) + line(3, 8, '#5a3024', 7);
      z += inn(24, 4, '#8a4a3c', 4) + inn(26, 3, pat(92, 92, fl(22, 24, .8, '#b8604e') + fl(68, 70, .8, '#a8583f'), ''), 0, 'opacity=".5"') + inn(74, 20, '#874839', 0, 'opacity=".72"') + light(.16) + line(74, 20, '#f0cfa0', 2, .5) + line(81, 15, '#f0cfa0', 4, .32).replace('stroke-width', 'stroke-dasharray="1 11" stroke-width');
      for (const [x, y, s, q] of [[52, 52, 1.5, '#d9604e'], [92, 46, .9, '#e8a05a'], [46, 94, .9, '#e8a05a']]) z += [[x, y], [W - x, y], [x, H - y], [W - x, H - y]].map(([X, Y]) => fl(X, Y, s, q)).join('');
      z += p('M26 26h170L26 330Z', '#fff', 0, 'opacity=".06"') + p('M250 26h50L26 520V430Z', '#fff', 0, 'opacity=".045"') + inset(24, .3);
    },
    market() { // 白鐵桌＋帆布條紋
      z = full(lin([[0, '#b8ccd4'], [.5, '#8fa6b4'], [1, '#6a8294']], 1, 1)) + full(pat(9, 9, '<path d="M0 4.500h9" stroke="#fff" stroke-width=".8" opacity=".35"/>'));
      z += inn(20, 10, pat(66, 66, '<path d="M0 0h22v66H0Z" fill="#b8394a"/><path d="M22 0h11v66H22ZM55 0h11v66H55Z" fill="#e8dcc8"/><path d="M33 0h22v66H33Z" fill="#2f6a9c"/>', 'patternTransform="rotate(45)"'), 4) + inn(48, 6, '#1f4a66', 4) + inn(48, 6, pat(7, 7, '<path d="M0 0L7 7M7 0L0 7" stroke="#0f2c44" stroke-width="1" opacity=".55"/>'), 0) + light(.18, '#bfe8f0');
      z += line(60, 4, '#9fc8d8', 2, .45).replace('stroke-width', 'stroke-dasharray="12 9" stroke-width') + p('M400 180q40 -14 66 4q20 22 -10 34q-50 10 -66 -8q-8 -20 10 -30ZM120 600q30 -8 48 6q6 20 -20 24q-40 2 -28 -30Z', '#9fd8e8', 0, 'opacity=".09"');
      for (const [x, y] of [[34, 34], [566, 34], [34, 786], [566, 786], [34, 410], [566, 410]]) z += c(x, y, 9, two('#f0d890', '#a8742c', 40, .6), 3) + c(x, y, 3.4, K, 0);
      z += inset(48, .34).replace('rx="3"', 'rx="6"');
    },
    temple() { // 花崗石桌＋雲紋刻邊
      const sp = (cl, n, s, o) => Array.from({ length: n }, () => `<path d="M${rnd(74).toFixed(1)} ${rnd(74).toFixed(1)}l${rnd(s).toFixed(1)} ${rnd(-s, s).toFixed(1)}l${rnd(-s, s).toFixed(1)} ${rnd(s).toFixed(1)}Z" fill="${cl}" opacity="${o}"/>`).join('');
      z = full('#7f8a86') + full(pat(78, 78, sp('#3a4648', 26, 4, .6) + sp('#d8dccc', 18, 4, .6))) + p(`M0 0H${W}L556 44H44V776L0 ${H}Z`, '#fff', 0, 'opacity=".14"') + p(`M${W} 0V${H}H0L44 776H556V44Z`, '#0a1420', 0, 'opacity=".24"');
      z += inn(44, 14, '#4c5f62', 4) + inn(44, 14, pat(91, 87, sp('#26363c', 26, 4.500, .55) + sp('#8fa09a', 16, 3.4, .5)), 0) + light(.2) + line(62, 8, '#26363c', 3, .7) + line(64.500, 8, '#a8b8ac', 1.6, .5);
      let cl = ''; for (let x = 74; x < 540; x += 56) cl += `M${x} 32q-2 -16 12 -16q12 2 8 12q-6 6 -10 0M${x + 14} 32h28M${x} 802q-2 -16 12 -16q12 2 8 12q-6 6 -10 0M${x + 14} 802h28`; for (let y = 80; y < 750; y += 56) cl += `M14 ${y}q14 -4 16 8q0 12 -12 10M14 ${y + 14}v28M570 ${y}q14 -4 16 8q0 12 -12 10M570 ${y + 14}v28`;
      z += l(cl, '#fff', 3, 'opacity=".35" transform="translate(1.5 1.5)"') + l(cl, '#2f3d42', 3) + p('M330 46l-14 40 10 24 -18 34M46 560l36 14 14 26 22 6', 'none', 2.4, 'style="stroke:#26363c" opacity=".6"') + inset(44, .36).replace('rx="3"', 'rx="14"');
    },
    train() { // 車廂美耐板折疊桌＋鋁包邊
      z = full(lin([[0, '#e6f0ec'], [.28, '#a8bcc4'], [.5, '#d8e6e4'], [1, '#6f8a9a']], 1, 1)) + line(4, 16, '#fff', 2, .6) + inn(22, 26, '#2b4a78', 4.4) + inn(22, 26, pat(20, 20, '<circle cx="5" cy="5" r="1.300" fill="#8fb8e0" opacity=".35"/><circle cx="15" cy="15" r="1.300" fill="#13264a" opacity=".6"/>'), 0) + light(.2, '#a8f0e8');
      z += line(42, 14, '#5fd8c8', 3, .6) + line(50, 10, '#5fd8c8', 1.4, .4) + p('M24 60L300 24H420L24 470Z', '#c8f4ff', 0, 'opacity=".06"') + p('M470 24h40L24 610v-60Z', '#c8f4ff', 0, 'opacity=".05"');
      z += four(p('M56 90V70q0 -14 14 -14h20l-9 9h-10q-6 0 -6 6v10Z', '#ffb84d', 0, 'opacity=".85"')) + l('M22 410H8M592 410h-14', K, 5); for (const [x, y] of [[11, 200], [11, 620], [589, 200], [589, 620], [150, 11], [450, 11], [150, 809], [450, 809]]) z += c(x, y, 5, '#8fa6b0', 2.2) + l(`M${x - 3} ${y}h6`, K, 1.6);
      z += inset(22, .3).replace('rx="3"', 'rx="26"').replace('M22 22H578V38H35V798H22Z', 'M22 60Q22 22 60 22H540q30 0 36 24q-8 -10 -36 -10H62Q36 36 36 62V770Q22 780 22 750Z');
    },
    tower() { // 紅木回紋＋紫絨
      z = wood(42, '#a84a36', '#8a3830', '#662430'); let k = ''; for (let x = 58; x < 540; x += 34) k += `M${x} 30v-18h20v12h-11v-5M${x} 808v-18h20v12h-11v-5`; for (let y = 62; y < 750; y += 34) k += `M12 ${y}h18v20H18v-11h5M588 ${y}h-18v20h12v-11h-5`;
      z += l(k, '#2a0f18', 4.4, 'opacity=".7"') + l(k, '#e8a850', 2) + inn(42, 3, '#472a68', 0) + a.g(fuzz('#c8a0e8', .2)) + light(.2, '#ffd8b0') + line(58, 4, '#ffcf6b', 2.6, .7) + line(65, 2, '#ffcf6b', 1.2, .45);
      z += four(l('M58 118q26 -4 30 -30q4 -26 30 -30M58 100q18 -4 20 -20M100 58q-4 18 -20 20', '#ffcf6b', 2.6, 'opacity=".75"') + c(80, 80, 5, '#ffcf6b', 0)) + inset(42);
      z += [[21, 21], [579, 21], [21, 799], [579, 799]].map(([x, y]) => p(`M${x} ${y - 13}L${x + 13} ${y}L${x} ${y + 13}L${x - 13} ${y}Z`, '#ffcf6b', 3) + c(x, y, 4, '#8a1f3c', 1.6)).join('');
    },
    jade() { // 整塊青玉＋金線鑲嵌
      z = full('#1f6a5a') + inn(0, 0, lin([[0, '#6fc4a8'], [.35, '#2a7f78'], [1, '#0e3c48']], 1, 1), 0); let v = '', w = ''; for (let i = 0; i < 13; i++) { const y = -60 + i * 78; v += `M-20 ${y}q160 ${rnd(30, 110)} 300 ${rnd(-10, 50)}t340 ${rnd(-60, 60)}`; w += `M-20 ${y + 26}q200 ${rnd(20, 90)} 320 ${rnd(-10, 60)}t320 ${rnd(-40, 60)}`; }
      z += l(v, '#a8ecc8', 15, 'opacity=".13"') + l(w, '#0c3c40', 22, 'opacity=".17"') + l(v, '#d8ffe8', 1.6, 'opacity=".22"') + inn(34, 18, '#0f464c', 0, 'opacity=".7"') + light(.16, '#d8ffe0');
      z += line(12, 14, K, 9) + line(12, 14, '#e8bc5a', 5) + line(34, 18, K, 6) + line(34, 18, '#e8bc5a', 2.6);
      z += four(p('M34 34h64q-6 22 -30 20q8 22 -14 20q2 22 -20 26Z', two('#ffd98a', '#b8803a', 40, .55), 3.4) + l('M46 46q22 0 24 14M46 60q12 0 14 12', '#6b4420', 2.6)); let lk = ''; for (const y of [23, 797]) for (let x = 130; x <= 470; x += 85) lk += `M${x - 16} ${y}q8 -8 16 0t16 0q-8 8 -16 0t-16 0Z`; for (const x of [23, 577]) for (let y = 155; y <= 670; y += 85) lk += `M${x} ${y - 16}q8 8 0 16t0 16q-8 -8 0 -16t0 -16Z`; z += l(lk, '#ffd98a', 2.6) + p('M0 0h210L0 330Z', '#fff', 0, 'opacity=".08"');
    },
    ink() { // 夜墨宣紙：遠山、朱印
      z = full('#20222e') + full(lin([[0, '#3a3e50'], [1, '#1c1e2a']])) + inn(20, 2, '#363b4c', 0); const m = (y, h, c, o) => { let d = `M20 ${y}`; for (let x = 20; x <= 580; x += 40) d += `Q${x + 14} ${y - rnd(h)} ${x + 40} ${y - rnd(h * .6)}`; return p(d + 'V800H20Z', c, 0, `opacity="${o}"`); };
      z += a.g(c(462, 150, 46, '#e8dcc0', 0) + m(330, 80, '#5a6278', .3) + m(560, 100, '#1c2030', .3) + m(700, 120, '#141722', .5) + l('M60 250q120 -22 240 0t240 -8M40 480q140 20 280 0t240 8', '#aeb6c8', 9, 'opacity=".07"'), a.clip('M20 20H580V800H20Z') + ' opacity=".62"') + light(.1);
      z += full(pat(53, 47, Array.from({ length: 9 }, () => `<path d="M${rnd(50).toFixed(0)} ${rnd(44).toFixed(0)}q${rnd(-6, 6).toFixed(0)} 3 ${rnd(-9, 9).toFixed(0)} ${rnd(6).toFixed(0)}" fill="none" stroke="#c8ccd8" stroke-width="1" opacity=".16"/>`).join(''))) ;
      z += l('M70 800q-6 -120 24 -210M86 700q30 -16 44 -50M80 740q-24 -14 -34 -40M90 640q-20 -10 -26 -30', '#0f111a', 6, 'opacity=".75"') + p('M130 650q24 -26 44 -22q-8 24 -44 22ZM122 664q34 0 42 16q-24 8 -42 -16ZM46 700q-20 -22 -14 -36q18 8 14 36ZM64 610q-22 -18 -18 -34q20 6 18 34ZM94 590q-4 -34 12 -46q12 22 -12 46Z', '#0f111a', 0, 'opacity=".75"');
      z += line(8, 0, '#0e1018', 14) + line(20, 0, '#c8b88a', 3, .8) + line(28, 0, '#c8b88a', 1.2, .5) + p('M524 736l34 -2 2 38 -36 2Z', '#c8323f', 0) + l('M532 744h18M541 744v22M532 755h18M532 766h18', '#ffe9dc', 3) + inset(20, .3).replace(/<rect[^>]*>/, '');
    },
  };
  (S[id] || S.classic)(); z += vig(.42);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="table-skin" viewBox="0 0 600 820" preserveAspectRatio="none" aria-hidden="true"><defs>${a.defs}</defs><g stroke="${K}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${z}</g></svg>`;
}
