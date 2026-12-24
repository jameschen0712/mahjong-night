// 《聽牌夜》場景美術：scene / thumb / titleArt / logo / tableSkin，全部回傳 SVG 字串。
// 每次呼叫 id 前綴都不同，同一頁可重複放。SVG 內不含動畫，由外部 CSS 控制（只用 opacity / transform）。
//
// 建議 CSS：
//   .scene{position:absolute;inset:0;width:100%;height:100%;display:block}
//   /* 橫式：預設置中會切到桌面，改露出燈與窗的上段 */
//   @media (min-aspect-ratio:1/1){.scene:not(.title-art){height:178vw;top:-13vw}}            /* 外層需 overflow:hidden */
//   .scene .lamp{animation:lamp 5s ease-in-out infinite}
//   .scene .lamp:nth-of-type(2n){animation-duration:7s;animation-delay:-2s}
//   .scene .neon,.logo .neon{animation:neon 6s steps(1) infinite}
//   .scene .drift{animation:drift 9s ease-in-out infinite alternate}
//   .scene .strap{animation:sway 2.4s ease-in-out infinite alternate}          /* 夜車拉環 */
//   .scene .fan{transform-box:fill-box;transform-origin:center;animation:spin 1.1s linear infinite}  /* 客廳電扇 */
//   @keyframes lamp{0%,100%{opacity:1}50%{opacity:.9}}
//   @keyframes neon{0%,90%,94%,100%{opacity:1}92%,96%{opacity:.55}}
//   @keyframes drift{from{transform:translateX(-7px)}to{transform:translateX(7px)}}
//   @keyframes sway{from{transform:translateX(-2px)}to{transform:translateX(2px)}}
//   @keyframes spin{to{transform:rotate(360deg)}}
//   @media (prefers-reduced-motion:reduce){.scene *,.logo *{animation:none!important}}
import { pen, wrap, K } from './scenes-lib.js';
import yard from './scenes-yard.js';
import market from './scenes-market.js';
import temple from './scenes-temple.js';
import train from './scenes-train.js';
import tower from './scenes-tower.js';
import title from './scenes-title.js';
import logoArt from './scenes-logo.js';
import skinArt from './scenes-skins.js';

// 每個場景：[畫法, 縮圖取景的上緣 y]
const V = { yard: [yard, 96], market: [market, 90], temple: [temple, 150], train: [train, 110], tower: [tower, 120] };
const pick = id => V[id] || V.yard;

export const scene = id => { const a = pen(3), b = pick(id)[0](a).map(x => x[0]).join(''); return wrap(a, b, undefined, undefined, `scene scene-${id}`); };

// 縮圖：取場景焦點（略去前景層），加暗角
export const thumb = id => {
  const a = pen(3), [draw, y] = pick(id), b = draw(a).filter(x => x[1]).map(x => x[0]).join(''), s = 400 / 860;
  const v = a.lin([[0, '#0a0a18', 0], [.62, '#0a0a18', 0], [1, '#0a0a18', .6]]);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="scene-thumb thumb-${V[id] ? id : 'yard'}" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${a.defs}</defs><g stroke="${K}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" transform="scale(${s.toFixed(4)}) translate(-20 ${-y})">${b}</g><rect width="400" height="220" fill="${v}"/></svg>`;
};

export const titleArt = () => { const a = pen(9), b = title(a).map(x => x[0]).join(''); return wrap(a, b, undefined, undefined, 'scene title-art'); };
export const logo = () => logoArt();
export const tableSkin = id => skinArt(id);
