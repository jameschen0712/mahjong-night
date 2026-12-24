// 牌的編號（全專案共用，不可更改）
// 實體牌 id：0..135 = kind*4+第幾張；136..143 = 花牌
// kind：0-8 一~九萬、9-17 一~九筒、18-26 一~九條、27-30 東南西北、31-33 中發白、34-41 春夏秋冬梅蘭竹菊
export const kindOf = id => id < 136 ? id >> 2 : id - 102;
export const isFlower = id => id >= 136;
export const suitOf = k => k < 27 ? Math.floor(k / 9) : k < 31 ? 3 : k < 34 ? 4 : 5; // 0萬 1筒 2條 3風 4三元 5花
export const numOf = k => k < 27 ? k % 9 + 1 : 0;
const N = '一二三四五六七八九';
export const NAMES = [
  ...[...N].map(n => n + '萬'), ...[...N].map(n => n + '筒'), ...[...N].map(n => n + '條'),
  '東風', '南風', '西風', '北風', '紅中', '青發', '白板', '春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];
export const nameOf = k => NAMES[k];
export const WINDS = ['東', '南', '西', '北'];
export const ALL = Array.from({ length: 144 }, (_, i) => i);
export const sortIds = ids => [...ids].sort((a, b) => a - b);
export const counts = ids => { const c = new Array(34).fill(0); for (const i of ids) if (i < 136) c[i >> 2]++; return c; };
// 可重現亂數
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
