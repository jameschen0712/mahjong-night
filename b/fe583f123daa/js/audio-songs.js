// 《聽牌夜》八首配樂的樂譜與編曲（全部原創）。純資料＋編譯器，不碰 AudioContext。
// 旋律：每小節用 | 分開，「音名:長度」長度單位為 16 分音符，- 為休止。
import { zone, keyOf, isDrum, rng } from './audio-bank.js';

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], '7sus4': [0, 5, 7, 10], sus: [0, 5, 7], 5: [0, 7], m7b5: [0, 3, 6, 10], o7: [0, 3, 6, 9] };
const acc = s => s === '#' ? 1 : s === 'b' ? -1 : 0;
export function note(s) { const m = /^([A-G])([#b]?)(\d)$/.exec(s); if (!m) throw new Error('音名錯誤 ' + s); return 12 * (+m[3] + 1) + PC[m[1]] + acc(m[2]); }
export function chord(s) { const m = /^([A-G])([#b]?)(.*)$/.exec(s), q = m && QUAL[m[3]]; if (!q) throw new Error('和弦錯誤 ' + s); const r = (PC[m[1]] + acc(m[2]) + 12) % 12; return { name: s, root: r, pcs: q.map(x => (r + x) % 12), fifth: (r + (q.includes(7) ? 7 : 6)) % 12, third: (r + q[1]) % 12 }; }
export const parseMel = s => s.split('|').map(b => b.trim().split(/\s+/).map(t => { const [n, l] = t.split(':'); return [n === '-' ? null : note(n), +l]; }));
export const parseCh = s => s.split('|').map(b => b.trim().split(/\s+/).map(chord));

/* 圖層 k：mel 旋律、har 旋律下方和聲、ch 和弦節奏、ar 分解和弦、ba 貝斯、pad 鋪底、dr 打擊、hit 段落首拍
   p 節奏字串：每字一個 16 分音符，. 休止；數字 1-9 為力度；貝斯 R 根音 5 五音 3 三音 8 高八度 a 半音導向下個根音；分解和弦數字為和弦音序。
   v 音量，rv 殘響，pan 左右，o 八度位移，f 段落最後一小節的過門節奏 */
export const SONGS = {
  // 主選單：深夜霓虹，慵懶的電鋼琴與二胡
  title: {
    bpm: 88, key: 'A', scale: 'A B C D E F G G#', swing: 0.57, gain: 1, human: 9, orn: 0.18,
    sec: {
      A: ['Am9|Fmaj7|Dm9|E7sus4 E7|Am9|Fmaj7|Bm7b5 E7|Am9', '-:2 E4:2 A4:2 C5:2 B4:6 G4:2|A4:6 C5:2 E5:8|-:2 F5:2 E5:2 D5:2 C5:4 A4:4|B4:6 A4:2 G#4:8|-:2 E4:2 A4:2 C5:2 E5:6 D5:2|C5:4 A4:4 G4:2 A4:6|D5:4 F5:4 E5:4 G#4:4|A4:12 -:4'],
      B: ['Cmaj7|G6|Fmaj7|Em7 Am7|Dm7|G7|Cmaj7|E7', 'G5:6 E5:2 D5:4 C5:4|D5:6 B4:2 G4:8|A4:4 C5:4 E5:6 F5:2|G5:4 E5:4 C5:8|-:2 D5:2 F5:2 A5:2 G5:4 F5:4|E5:2 D5:6 B4:4 D5:4|E5:12 G4:4|G#4:4 B4:4 D5:4 E5:4'],
      C: ['Fmaj7|G6|Em7|Am7|Dm9|Bm7b5|E7sus4|E7', 'C5:8 A4:8|B4:8 D5:8|G4:8 B4:4 D5:4|C5:12 B4:4|A4:6 C5:2 F5:8|D5:8 F5:8|E5:12 D5:4|B4:8 G#4:8'],
    },
    lay: {
      ep: { k: 'ch', i: 'ep', p: '6.....4...5.....', n: 4, lo: 54, v: 0.2, len: 6, rv: 0.25, pan: -0.15 },
      ep2: { k: 'ch', i: 'ep', p: '6.......4.....3.', n: 4, lo: 55, v: 0.18, len: 7, rv: 0.3, pan: -0.15 },
      pad: { k: 'pad', i: 'pad', lo: 52, v: 0.065, rv: 0.3 },
      ba: { k: 'ba', i: 'ubass', p: 'R.....R.5...R.5.', v: 0.391 }, ba2: { k: 'ba', i: 'ubass', p: 'R.........5.....', v: 0.375 },
      ar: { k: 'ar', i: 'nylon', p: '..0.1.2...3.2.1.', lo: 62, v: 0.13, rv: 0.35, pan: 0.4 },
      kick: { k: 'dr', i: 'skick', p: '8.....5...7.....', f: '8.....5...7..5..', v: 0.315 },
      sn: { k: 'dr', i: 'rim', p: '....6.......6...', f: '....6.......6.45', v: 0.182, rv: 0.2, pan: 0.1 }, br: { k: 'dr', i: 'brush', p: '3.5.6.4.3.5.6.4.', v: 0.128, pan: 0.25 },
      vib: { k: 'mel', i: 'vib', v: 0.32, rv: 0.4, pan: 0.12 }, er: { k: 'mel', i: 'erhu', v: 0.22, rv: 0.4, pan: 0.1 }, ech: { k: 'har', i: 'bell', o: 1, v: 0.07, rv: 0.6, pan: -0.4 },
      cr: { k: 'hit', i: 'crash', v: 0.05, rv: 0.3 },
    },
    form: ['A ep pad ba2 vib br', 'A ep pad ba kick sn br ar vib ech', 'B ep pad ba kick sn br ar er', 'A ep2 pad ba kick sn br er ech', 'C ep2 pad ba2 ar vib ech', 'B ep pad ba kick sn br ar er ech cr'],
  },
  // 阿嬤家：老收音機裡的慢搖
  yard: {
    bpm: 72, key: 'F', scale: 'F G A Bb C D E F# C# Db B', swing: 0.655, gain: 1, human: 13, orn: 0.12, cents: 5, radio: true,
    sec: {
      A: ['F6|D7|Gm7|C7|Am7 D7|Gm7 C7|F6 Bb6|F6', 'A4:4 C5:4 A4:2 G4:2 F4:4|F#4:6 A4:2 C5:8|Bb4:4 D5:4 C5:2 Bb4:2 G4:4|E4:6 G4:2 C5:8|E5:4 C5:4 D5:2 C5:2 A4:4|Bb4:4 G4:4 E4:4 G4:4|A4:6 C5:2 D5:4 Bb4:4|F4:8 -:8'],
      B: ['Bb6|Bbm6|Am7|D7|Gm7|C7|F6|C7', 'D5:6 F5:2 D5:4 Bb4:4|Db5:6 Bb4:2 G4:8|C5:4 E5:4 C5:2 A4:6|D5:4 C5:4 A4:4 F#4:4|G4:2 A4:2 Bb4:4 D5:8|C5:4 Bb4:4 G4:4 E4:4|F4:4 A4:4 C5:8|Bb4:6 G4:2 C4:8'],
      C: ['Dm7|A7|Dm7|G7|Bb6|F6|G7|C7', '-:4 D4:4 F4:4 A4:4|G4:6 E4:2 C#4:8|D4:4 F4:4 A4:4 D5:4|B4:6 A4:2 G4:8|D5:4 D5:2 C5:2 Bb4:8|C5:4 C5:2 Bb4:2 A4:8|B4:4 D5:4 F5:4 D5:4|E5:6 D5:2 C5:8'],
    },
    lay: {
      gt: { k: 'ch', i: 'nylon', p: '....6.......6...', n: 4, lo: 52, v: 0.23, len: 3, rv: 0.15, pan: -0.3, strum: 0.018 }, gt2: { k: 'ch', i: 'nylon', p: '4...6.3.4...6.3.', n: 4, lo: 52, v: 0.207, len: 3, rv: 0.15, pan: -0.3, strum: 0.02 },
      ba: { k: 'ba', i: 'ubass', p: 'R.......5.......', v: 0.505 }, ba2: { k: 'ba', i: 'ubass', p: 'R...3...5...R.5.', v: 0.459 },
      ac: { k: 'pad', i: 'acc', lo: 55, v: 0.045, rv: 0.2, pan: 0.3 },
      br: { k: 'dr', i: 'brush', p: '3...6.3.3...6.3.', f: '3...6.3.4.4.6.46', v: 0.216, pan: 0.2 }, sw: { k: 'dr', i: 'sweep', p: '4.......4.......', v: 0.081, pan: 0.2 }, kick: { k: 'dr', i: 'skick', p: '6.......6.......', v: 0.27 },
      rd: { k: 'mel', i: 'reed', v: 0.2, rv: 0.25, pan: 0.05 }, pn: { k: 'mel', i: 'piano', v: 0.3, rv: 0.25, pan: -0.05 }, acm: { k: 'mel', i: 'acc', v: 0.13, rv: 0.25, pan: 0.15 }, har: { k: 'har', i: 'reed', v: 0.09, rv: 0.25, pan: 0.35 }, vb: { k: 'har', i: 'vib', o: 1, v: 0.09, rv: 0.4, pan: -0.35 },
      crk: { k: 'bar', i: 'crackle', v: 0.035 },
    },
    form: ['A gt ba sw crk rd', 'A gt2 ba2 br kick sw crk rd vb', 'B gt2 ba2 ac br kick crk pn har', 'A gt2 ba2 ac br kick crk acm vb', 'C gt ba sw crk pn', 'B gt2 ba2 ac br kick crk rd har vb'],
  },
  // 菜市場：收攤後的小編制
  market: {
    bpm: 126, key: 'G', scale: 'G A B C D E F# G# C#', swing: 0.53, gain: 1, human: 7, orn: 0.1,
    sec: {
      A: ['G6|Em7|Am7|D7|G6|E7|Am7 D7|G6', 'D5:2 B4:2 -:2 D5:2 E5:2 D5:2 B4:4|G4:2 B4:2 -:2 E5:2 D5:4 B4:4|C5:2 A4:2 -:2 C5:2 E5:2 D5:2 C5:4|A4:2 C5:2 F#5:2 E5:2 D5:4 -:4|D5:2 B4:2 -:2 D5:2 G5:2 F#5:2 D5:4|E5:2 G#4:2 -:2 B4:2 D5:4 B4:4|C5:2 E5:2 A5:2 G5:2 F#5:2 D5:2 A4:4|G4:4 B4:2 D5:2 G5:4 -:4'],
      B: ['C6|D7|Bm7|Em7|C6|A7|D7sus4|D7', 'E5:4 G5:4 A5:4 G5:4|F#5:4 D5:4 A4:8|D5:4 F#5:4 A5:2 F#5:2 D5:4|E5:2 D5:2 B4:4 G4:8|E5:4 G5:4 A5:2 G5:2 E5:4|C#5:4 E5:4 G5:4 E5:4|D5:2 D5:2 -:2 G5:2 A5:4 G5:4|F#5:2 E5:2 D5:2 C5:2 A4:4 -:4'],
      C: ['Em7|Bm7|C6|G6|Am7|Em7|A7|D7', 'E4:2 G4:2 B4:4 E5:8|D5:2 B4:2 F#4:4 A4:4 B4:4|C5:2 E5:2 G5:4 E5:8|D5:2 B4:2 G4:4 B4:8|A4:2 C5:2 E5:4 C5:4 A4:4|B4:2 G4:2 E4:4 G4:4 B4:4|C#5:2 E5:2 A5:4 G5:4 E5:4|F#5:4 D5:4 A4:4 D5:4'],
    },
    lay: {
      uk: { k: 'ch', i: 'uke', p: '..6..4..6..4..5.', n: 4, lo: 62, v: 0.15, len: 2, rv: 0.12, pan: -0.35, strum: 0.012 }, uk2: { k: 'ch', i: 'uke', p: '....6.......6.4.', n: 4, lo: 62, v: 0.16, len: 2, rv: 0.12, pan: -0.35, strum: 0.014 },
      ba: { k: 'ba', i: 'ubass', p: 'R.....5.R.....5.', v: 0.374 }, ba2: { k: 'ba', i: 'ubass', p: 'R...5..R..5.3.5.', v: 0.359 },
      ar: { k: 'ar', i: 'mar', p: '0.2.1.3.0.2.1.3.', lo: 57, v: 0.13, rv: 0.15, pan: 0.35 },
      sh: { k: 'dr', i: 'shaker', p: '6.3.5.346.3.5.34', v: 0.119, pan: 0.4 }, wb: { k: 'dr', i: 'wood', p: '6..5..6...5.4...', v: 0.117, rv: 0.15, pan: -0.2 },
      kick: { k: 'dr', i: 'skick', p: '7.......7.....4.', v: 0.27 }, cl: { k: 'dr', i: 'clap', p: '....5.......5...', f: '....5.......5.55', v: 0.104, rv: 0.25 },
      mar: { k: 'mel', i: 'mar', v: 0.36, rv: 0.2, pan: 0.1 }, fl: { k: 'mel', i: 'flute', v: 0.17, rv: 0.25, pan: 0.1 }, mh: { k: 'har', i: 'mar', v: 0.16, rv: 0.2, pan: -0.15 }, ac: { k: 'mel', i: 'acc', v: 0.12, rv: 0.2, pan: 0.05 }, rh: { k: 'har', i: 'reed', v: 0.07, rv: 0.2, pan: 0.3 },
    },
    form: ['A uk ba sh wb mar', 'A uk ba kick sh wb cl mar mh', 'B uk ba2 kick sh cl ar fl', 'A uk ba2 kick sh wb cl ar ac mh', 'C uk2 ba ar wb fl', 'B uk ba2 kick sh wb cl ar ac rh', 'A uk ba2 kick sh wb cl fl mh'],
  },
  // 廟口：D 徵調五聲，古箏、簫與鑼鼓點
  temple: {
    bpm: 78, key: 'D', scale: 'D E G A B', swing: 0.5, gain: 1, human: 12, orn: 0.3,
    sec: {
      A: ['Dsus|G|Em7|A7sus4|Dsus|G|Em7 A7sus4|D5', 'A4:6 B4:2 D5:4 A4:4|B4:4 G4:2 A4:2 B4:8|E5:4 D5:2 B4:2 G4:4 B4:4|A4:12 G4:2 E4:2|D4:4 G4:2 A4:2 D5:8|B4:2 D5:2 E5:4 D5:4 B4:4|G4:4 B4:4 A4:4 E4:4|D4:10 -:6'],
      B: ['G|Em7|A7sus4|Dsus|G|Em7|A7sus4|A7sus4', 'D5:6 E5:2 G5:8|E5:4 D5:2 E5:2 B4:8|A4:4 D5:4 E5:4 G5:4|A5:12 G5:4|B5:4 A5:2 G5:2 D5:8|E5:4 G5:4 E5:2 D5:2 B4:4|D5:6 B4:2 A4:8|E4:4 G4:4 A4:8'],
      C: ['Dsus|Dsus|G|G|Em7|A7sus4|Em7 A7sus4|D5', 'D5:2 A4:2 G4:2 A4:2 D5:4 -:4|D5:2 A4:2 G4:2 E4:2 D4:4 -:4|G4:2 B4:2 D5:2 B4:2 G4:4 D5:4|E5:2 D5:2 B4:2 D5:2 G5:8|E5:2 G5:2 E5:2 D5:2 B4:4 G4:4|A4:2 D5:2 E5:2 D5:2 A4:8|B4:2 E5:2 D5:2 B4:2 A4:4 G4:4|D5:12 -:4'],
    },
    lay: {
      dr: { k: 'pad', i: 'strs', lo: 50, v: 0.05, rv: 0.4 }, ar: { k: 'ar', i: 'zheng', p: '0.1.2.3.2.1.2.1.', lo: 50, v: 0.176, rv: 0.35, pan: -0.35 }, ar2: { k: 'ar', i: 'zheng', p: '0...1...2...1...', lo: 50, v: 0.203, rv: 0.4, pan: -0.35 },
      ba: { k: 'ba', i: 'nylon', p: 'R...........5...', o: 1, v: 0.343, rv: 0.2 }, ba2: { k: 'ba', i: 'nylon', p: 'R.....R.5...R...', o: 1, v: 0.343, rv: 0.2 },
      zh: { k: 'mel', i: 'zheng', v: 0.36, rv: 0.35, pan: 0.1 }, fl: { k: 'mel', i: 'flute', v: 0.19, rv: 0.5, pan: 0.15 }, zo: { k: 'mel', i: 'zheng', o: -1, v: 0.17, rv: 0.3, pan: -0.15 }, er: { k: 'mel', i: 'erhu', v: 0.14, rv: 0.45, pan: 0.2 },
      go: { k: 'hit', i: 'gong', v: 0.2, rv: 0.4, pan: -0.2 }, mu: { k: 'dr', i: 'fish', p: '5...3...5...3.3.', v: 0.16, rv: 0.25, pan: 0.3 },
      ta: { k: 'dr', i: 'taiko', p: '7.......4.......', f: '7...4...5.5.6666', v: 0.27, rv: 0.3 }, ta2: { k: 'dr', i: 'taiko', p: '8..45...6..46.4.', f: '8.4.6.4.66668.8.', v: 0.247, rv: 0.25 },
      xl: { k: 'dr', i: 'xluo', p: '....5.......5.3.', f: '....5...5.5.5...', v: 0.091, rv: 0.35, pan: 0.35 }, bo: { k: 'dr', i: 'bo', p: '6.......5.......', v: 0.07, rv: 0.3, pan: -0.3 }, wb: { k: 'dr', i: 'wood', p: '5.3.5.335.3.5.33', v: 0.096, rv: 0.2, pan: 0.2 },
    },
    form: ['A dr ar2 go zh', 'A dr ar ba mu ta zh fl', 'B dr ar ba mu ta fl go', 'C dr ba2 ta2 xl bo wb zh zo go', 'B dr ar ba2 mu ta er zo', 'A dr ar ba2 ta2 xl mu fl zh go'],
  },
  // 末班夜車：滾動的合成律動
  train: {
    bpm: 112, key: 'E', scale: 'E F# G A B C D', swing: 0.5, gain: 1, human: 3, orn: 0,
    sec: {
      A: ['Em9|Em9|Cmaj7|Cmaj7|Am7|Am7|Bm7|D6', 'E5:6 D5:2 B4:8|G4:4 A4:4 B4:8|C5:6 B4:2 G4:8|E4:4 G4:4 B4:8|A4:6 B4:2 C5:8|E5:6 D5:2 C5:8|D5:6 B4:2 F#4:8|A4:8 F#4:4 A4:4'],
      B: ['Cmaj7|D6|Em7|G6|Cmaj7|D6|Bm7|Em7', 'G5:6 E5:2 B4:4 E5:4|F#5:6 D5:2 A4:8|B4:4 E5:4 G5:4 E5:4|D5:12 B4:4|E5:6 G5:2 B5:8|A5:6 F#5:2 D5:8|D5:4 F#5:4 B4:8|E5:16'],
      C: ['Am7|Em7|Cmaj7|Bm7|Am7|Em7|Cmaj7|D6', 'C5:16|B4:16|G4:8 B4:8|A4:8 F#4:8|C5:8 E5:8|D5:8 B4:8|E5:16|F#5:8 A4:8'],
    },
    lay: {
      ar: { k: 'ar', i: 'arp', p: '0121302101213021', lo: 57, v: 0.15, rv: 0.25, pan: -0.3 }, ar2: { k: 'ar', i: 'arp', p: '..3...2...3...1.', lo: 69, v: 0.09, rv: 0.45, pan: 0.45 },
      ba: { k: 'ba', i: 'sbass', p: 'R.RR.RR.R.RR.R8.', v: 0.231 }, ba2: { k: 'ba', i: 'sbass', p: 'R.......R.......', v: 0.245 },
      pad: { k: 'pad', i: 'pad', lo: 55, v: 0.07, rv: 0.35 }, st: { k: 'pad', i: 'strs', lo: 62, v: 0.035, rv: 0.4, pan: 0.2 },
      kick: { k: 'dr', i: 'kick', p: '7...7...7...7...', v: 0.255 }, sn: { k: 'dr', i: 'snare', p: '....6.......6...', f: '....6.......6.56', v: 0.156, rv: 0.25 }, hat: { k: 'dr', i: 'hat', p: '3.6.3.6.3.6.3.65', v: 0.099, pan: 0.3 },
      rail: { k: 'dr', i: 'tom', p: '5.4.............', v: 0.12, rv: 0.3, pan: -0.4 }, rl2: { k: 'dr', i: 'shaker', p: '6434643464346434', v: 0.081, pan: -0.3 },
      ld: { k: 'mel', i: 'lead', v: 0.34, rv: 0.4, pan: 0.05 }, be: { k: 'mel', i: 'bell', v: 0.3, rv: 0.5, pan: 0.1 }, lh: { k: 'har', i: 'lead', v: 0.133, rv: 0.45, pan: -0.25 }, ep: { k: 'mel', i: 'ep', v: 0.351, rv: 0.4 },
      cr: { k: 'hit', i: 'crash', v: 0.06, rv: 0.3 },
    },
    form: ['A ar pad ba2 rail rl2 be', 'A ar pad ba kick hat rail rl2 ld', 'B ar ar2 pad st ba kick sn hat rl2 ld lh cr', 'A ar pad ba kick sn hat rail rl2 ep lh', 'C ar2 pad st ba2 rail rl2 be', 'B ar ar2 pad st ba kick sn hat rl2 ld lh cr'],
  },
  // 頂樓招待所：降 E 大調爵士圓舞曲
  tower: {
    bpm: 122, beats: 3, key: 'Eb', scale: 'Eb F G Ab Bb C D Db E Cb Gb A', swing: 0.63, gain: 1, human: 11, orn: 0.08,
    sec: {
      A: ['Ebmaj7|Cm7|Fm7|Bb7|Gm7|C7|Fm7|Bb7|Ebmaj7|Eb7|Abmaj7|Abm6|Gm7|C7|Fm7 Bb7|Eb6', 'G4:6 Bb4:2 D5:4|C5:8 Bb4:4|Ab4:6 C5:2 Eb5:4|D5:8 Bb4:4|D5:2 F5:6 D5:4|E5:4 C5:4 Bb4:4|Ab4:4 C5:4 Eb5:4|F5:8 -:4|G5:6 F5:2 D5:4|Db5:8 Bb4:4|C5:4 Eb5:4 G5:4|F5:6 Eb5:2 B4:4|Bb4:6 D5:2 F5:4|E5:6 C5:2 Bb4:4|Ab4:4 C5:2 D5:4 F5:2|Eb5:12'],
      B: ['Abmaj7|Bb7|Gm7|Cm7|Fm7|Bb7|Ebmaj7|Eb7|Abmaj7|Ao7|Ebmaj7|C7|F7|F7|Fm7|Bb7', 'C5:4 Eb5:4 G5:4|F5:8 D5:4|Bb4:4 D5:4 F5:4|Eb5:8 C5:4|Ab4:4 C5:4 Eb5:4|D5:6 C5:2 Ab4:4|G4:8 Bb4:4|Db5:8 G4:4|C5:6 Eb5:2 G5:4|Gb5:8 Eb5:4|Bb5:6 G5:2 D5:4|E5:8 C5:4|A4:4 C5:4 Eb5:4|F5:4 Eb5:4 C5:4|Ab5:6 F5:2 C5:4|D5:8 Bb4:4'],
    },
    lay: {
      wb: { k: 'ba', i: 'ubass', p: 'R...3...5.a.', v: 0.408 }, hb: { k: 'ba', i: 'ubass', p: 'R.......5...', v: 0.408 },
      pn: { k: 'ch', i: 'piano', p: '......5...4.', q: '....5.....5.', n: 4, lo: 53, v: 0.196, len: 3, rv: 0.25, pan: -0.25 }, pn2: { k: 'ch', i: 'piano', p: '5.....4.....', n: 4, lo: 53, v: 0.172, len: 7, rv: 0.3, pan: -0.25 },
      rd: { k: 'dr', i: 'ride', p: '6...4.4.4.4.', v: 0.1, rv: 0.15, pan: 0.35 }, br: { k: 'dr', i: 'brush', p: '3...5...5.3.', f: '3...5.4.5.45', v: 0.144, pan: -0.1 }, sw: { k: 'dr', i: 'sweep', p: '5...........', v: 0.072, pan: -0.1 }, kick: { k: 'dr', i: 'skick', p: '6...........', v: 0.18 },
      vb: { k: 'mel', i: 'vib', v: 0.33, rv: 0.35, pan: 0.12 }, pm: { k: 'mel', i: 'piano', v: 0.31, rv: 0.3, pan: 0 }, cl: { k: 'mel', i: 'reed', v: 0.17, rv: 0.4, pan: 0.1 }, st: { k: 'pad', i: 'strs', lo: 58, v: 0.03, rv: 0.45, pan: 0.15 }, vh: { k: 'har', i: 'vib', v: 0.12, rv: 0.4, pan: -0.3 },
    },
    form: ['A pn2 hb sw vb', 'A pn wb rd br kick vb vh', 'B pn wb rd br kick st cl', 'A pn wb rd br kick st pm vh'],
  },
  // 魔王桌：C 小調，緊張驅動
  boss: {
    bpm: 140, key: 'C', scale: 'C D Eb F G Ab Bb B Db', swing: 0.5, gain: 1, human: 3, orn: 0.1,
    sec: {
      A: ['Cm|Cm|Ab|G7|Cm|Fm|Ab|G7', 'C5:4 -:2 C5:2 Eb5:2 D5:2 C5:4|G4:8 -:4 G4:2 Bb4:2|C5:4 -:2 C5:2 Eb5:2 F5:2 Eb5:4|D5:8 B4:8|G5:4 -:2 G5:2 F5:2 Eb5:2 C5:4|Ab5:6 G5:2 F5:8|Eb5:4 C5:4 Ab4:4 C5:4|B4:4 D5:4 G5:8'],
      B: ['Fm|Cm|Db|G7|Fm|Cm|Ab|G7sus4 G7', 'F5:3 Ab5:3 G5:2 F5:8|Eb5:3 G5:3 F5:2 Eb5:8|Db5:3 F5:3 Ab5:2 F5:8|D5:3 F5:3 G5:2 B4:8|C5:4 F5:4 Ab5:8|G5:4 Eb5:4 C5:8|C5:4 Eb5:4 Ab5:4 C5:4|G5:8 B4:8'],
      C: ['Cm|Db|Cm|Bo7|Cm|Db|Ab|G7', 'C4:2 G4:2 C5:4 -:8|Db5:12 F4:4|Eb5:2 D5:2 C5:4 -:8|B4:12 D5:4|C5:4 Eb5:4 G5:8|F5:8 Db5:8|Eb5:4 C5:4 Ab4:8|G4:4 B4:4 D5:4 F5:4'],
    },
    lay: {
      os: { k: 'ar', i: 'stac', p: '0.0010.02.0010.1', lo: 48, v: 0.24, rv: 0.15, pan: -0.25 }, os2: { k: 'ar', i: 'stac', p: '0.1.2.1.0.1.2.1.', lo: 60, v: 0.156, rv: 0.2, pan: 0.3 },
      ba: { k: 'ba', i: 'sbass', p: 'R.R.R.R.R.R.R.5.', v: 0.218 }, ba2: { k: 'ba', i: 'sbass', p: 'R...........R.R.', v: 0.245 },
      ta: { k: 'dr', i: 'taiko', p: '9..5..7...5.7...', f: '9..5..7.6.6.8888', v: 0.27, rv: 0.2 }, ta2: { k: 'dr', i: 'taiko', p: '9...........5.5.', v: 0.285, rv: 0.35 }, tm: { k: 'dr', i: 'tom', p: '..45..45..45.556', v: 0.12, rv: 0.2, pan: 0.3 },
      sn: { k: 'dr', i: 'snare', p: '....7.......7..3', f: '....7...7.7.7777', v: 0.156, rv: 0.2 }, hat: { k: 'dr', i: 'hat', p: '6.4.6.4.6.4.6.44', v: 0.09, pan: 0.25 }, wb: { k: 'dr', i: 'wood', p: '5.....5.....5...', v: 0.098, rv: 0.3, pan: -0.35 },
      er: { k: 'mel', i: 'erhu', v: 0.2, rv: 0.3, pan: 0.08 }, sl: { k: 'mel', i: 'stac', v: 0.24, rv: 0.3, pan: -0.1 }, ld: { k: 'mel', i: 'lead', o: -1, v: 0.13, rv: 0.25, pan: 0 }, ha: { k: 'har', i: 'strs', v: 0.07, rv: 0.35, pan: -0.25 },
      st: { k: 'pad', i: 'strs', lo: 55, v: 0.054, rv: 0.35 }, cr: { k: 'hit', i: 'crash', v: 0.09, rv: 0.3 }, go: { k: 'hit', i: 'gong', v: 0.2, rv: 0.3 },
    },
    form: ['A os ba2 ta2 wb sl go', 'A os ba ta hat er ld cr', 'B os os2 ba ta sn hat st er ha cr', 'A os os2 ba ta tm sn hat sl er cr', 'C os ba2 ta2 wb st er go', 'B os os2 ba ta tm sn hat st er ld ha cr'],
  },
  // 特訓場：降 B 大調，留白多、好專心
  drill: {
    bpm: 100, key: 'Bb', scale: 'Bb C D Eb F G A', swing: 0.5, gain: 1, human: 6, orn: 0,
    sec: {
      A: ['Bbmaj7|Gm7|Ebmaj7|F6|Bbmaj7|Dm7|Ebmaj7|Fsus', 'D5:4 -:4 F5:4 -:4|Bb4:4 D5:4 -:8|G4:4 Bb4:4 D5:4 -:4|C5:12 -:4|D5:4 -:4 A5:4 F5:4|F5:4 D5:4 A4:4 -:4|Bb4:4 G4:4 Eb5:4 D5:4|C5:8 F4:4 -:4'],
      B: ['Gm7|Ebmaj7|Bbmaj7|F6|Gm7|Ebmaj7|Cm7|F7sus4', 'Bb4:6 D5:2 F5:8|Eb5:4 D5:4 Bb4:8|F5:6 D5:2 A4:8|C5:4 D5:4 A4:4 F4:4|G4:4 Bb4:4 D5:4 F5:4|G5:8 D5:8|Eb5:4 C5:4 G4:4 Bb4:4|C5:12 -:4'],
      C: ['Ebmaj7|Dm7|Cm7|Bbmaj7|Ebmaj7|Dm7|Cm7|F7sus4', 'G5:8 Bb4:8|F5:8 A4:8|Eb5:8 G4:8|D5:12 F5:4|G5:4 F5:4 D5:8|F5:4 D5:4 C5:8|Eb5:4 D5:4 C5:4 Bb4:4|C5:8 F4:8'],
    },
    lay: {
      ma: { k: 'ar', i: 'mar', p: '0..2..1.3..2..1.', lo: 58, v: 0.17, rv: 0.25, pan: -0.3 }, mb: { k: 'ar', i: 'mar', p: '..1...3...2...3.', lo: 65, v: 0.12, rv: 0.3, pan: 0.35 },
      pad: { k: 'pad', i: 'pad', lo: 53, v: 0.0806, rv: 0.35 }, ba: { k: 'ba', i: 'ubass', p: 'R.......5.....R.', v: 0.34 }, ba2: { k: 'ba', i: 'ubass', p: 'R...............', v: 0.357 },
      kick: { k: 'dr', i: 'skick', p: '6.......6.......', v: 0.195 }, sh: { k: 'dr', i: 'shaker', p: '4.6.4.6.4.6.4.64', v: 0.07, pan: 0.25 }, rm: { k: 'dr', i: 'rim', p: '....4.......4...', v: 0.096, rv: 0.3, pan: -0.15 },
      be: { k: 'mel', i: 'bell', v: 0.295, rv: 0.45, pan: 0.1 }, ep: { k: 'mel', i: 'ep', v: 0.365, rv: 0.35, pan: 0.05 }, eh: { k: 'har', i: 'ep', v: 0.144, rv: 0.35, pan: -0.2 }, fl: { k: 'mel', i: 'flute', v: 0.19, rv: 0.45, pan: 0.1 },
    },
    form: ['A ma pad ba2 be', 'A ma pad ba kick sh be eh', 'B ma mb pad ba kick sh rm ep', 'A ma mb pad ba kick sh rm ep eh', 'C mb pad ba2 fl', 'B ma mb pad ba kick sh rm be fl'],
  },
};

// 在 lo 以上排出和弦轉位，挑離上一個和弦最近的，讓聲部進行平順
function voice(pcs, lo, n, prev) {
  let set = pcs.length > n ? pcs.slice(1) : pcs.slice(); set = [...new Set(set)];
  const asc = r => { const o = []; let m = lo - 3; for (let i = 0; i < set.length; i++) { const pc = set[(i + r) % set.length]; while (m % 12 !== pc) m++; o.push(m++); } return o; };
  const base = [...set].sort((a, b) => a - b); set = base;
  let best = null, bc = 1e9;
  for (let r = 0; r < set.length; r++) for (const up of [0, 12]) {
    const v = asc(r).map(x => x + up); if (v[0] < lo - 3 || v[0] > lo + 10) continue;
    const c = prev ? v.reduce((s, x) => s + Math.min(...prev.map(p => Math.abs(p - x))), 0) + Math.abs(v[0] - lo) * 0.15 : Math.abs(v[0] - lo);
    if (c < bc) { bc = c; best = v; }
  }
  return best;
}
const near = (pc, lo) => { let m = lo; while (m % 12 !== pc) m++; return m; };

const cache = {};
// 編譯成 {bpm, beats, bars, steps:[每個 16 分音符的事件]}；事件 {ch, i, m, v, d(長度，步), off(秒)}
export function compile(id) {
  if (cache[id]) return cache[id];
  const s = SONGS[id], spb = (s.beats || 4) * 4, R = rng(id.length * 977 + s.bpm), steps = [], keys = new Set(), mels = [];
  const scale = s.scale.split(' ').map(x => (PC[x[0]] + acc(x[1]) + 12) % 12);
  const secs = {}; for (const k in s.sec) secs[k] = { ch: parseCh(s.sec[k][0]), mel: parseMel(s.sec[k][1]) };
  const add = (st, ch, i, m, v, d, off = 0) => { (steps[st] ||= []).push({ ch, i, m, v, d, off }); keys.add(keyOf(i, m)); };
  const lv = c => (+c) / 9;
  let bar0 = 0; const last = {};
  for (let fi = 0; fi < s.form.length; fi++) {
    const [name, ...ls] = s.form[fi].split(' '), S = secs[name], nb = S.ch.length;
    const nextSec = secs[s.form[(fi + 1) % s.form.length].split(' ')[0]];
    for (let b = 0; b < nb; b++) {
      const at = (bar0 + b) * spb, cs = S.ch[b], half = spb / cs.length, chAt = x => cs[Math.min(cs.length - 1, Math.floor(x / half))], nextCh = b + 1 < nb ? S.ch[b + 1][0] : nextSec.ch[0][0];
      for (const ln of ls) {
        const L = s.lay[ln]; if (!L) throw new Error(`${id} 沒有圖層 ${ln}`);
        const V = (w = 1) => L.v * w * (0.92 + R() * 0.16), oct = 12 * (L.o || 0);
        if (L.k === 'mel' || L.k === 'har') {
          let x = 0;
          for (const [n, d] of S.mel[b]) {
            if (n !== null) {
              const strong = x % 8 === 0 ? 1 : x % 4 === 0 ? 0.92 : 0.84;
              if (L.k === 'mel') {
                add(at + x, ln, L.i, n + oct, V(strong), d * 0.94);
                mels.push([bar0 + b, x, n, d, chAt(x).pcs]);
                if (d >= 4 && s.orn && R() < s.orn) { let g = n + (R() < 0.6 ? -1 : 1), k = 0; const dir = g < n ? -1 : 1; while (!scale.includes(((g % 12) + 12) % 12) && k++ < 4) g += dir; if (Math.abs(g - n) < 4) add(at + x, ln, L.i, g + oct, V(0.45), 0.6, -0.075); }
              } else if (d >= 4) { // 和聲：旋律下方至少小三度的和弦音
                let h = n - 3; const pcs = chAt(x).pcs; while (!pcs.includes(h % 12)) h--; add(at + x, ln, L.i, h + oct, V(strong), d * 0.9);
              }
            }
            x += d;
          }
        } else if (L.k === 'pad') cs.forEach((c, i) => { last[ln] = voice(c.pcs, L.lo, 4, last[ln]); for (const m of last[ln]) add(at + i * half, ln, L.i, m, V(), half); });
        else if (L.k === 'hit') { if (b === 0) add(at, ln, L.i, 0, V(), 0); }
        else if (L.k === 'bar') add(at, ln, L.i, 0, V(), 0);
        else {
          const p = L.f && b === nb - 1 ? L.f : L.q && b % 2 ? L.q : L.p;
          for (let x = 0; x < spb; x++) {
            const c = p[x % p.length]; if (c === '.') continue;
            const ch = chAt(x);
            if (L.k === 'dr') add(at + x, ln, L.i, 0, V(lv(c) / 0.7), 0);
            else if (L.k === 'ch') { const v = last[ln] = voice(ch.pcs, L.lo, L.n, last[ln]); v.forEach((m, j) => add(at + x, ln, L.i, m, V(lv(c) / 0.6), Math.min(L.len, half), (L.strum || 0.004) * j)); }
            else if (L.k === 'ar') { const v = voice(ch.pcs, L.lo, 4, null), j = +c; add(at + x, ln, L.i, v[j % v.length] + 12 * Math.floor(j / v.length), V(x % 4 ? 0.82 : 1), 2.5); }
            else { // 貝斯：E1 以上，小喇叭也聽得到泛音
              const rt = near(ch.root, 31), nx = near(nextCh.root, 31), up = pc => { const m = near(pc, rt); return m > 50 ? m - 12 : m; };
              const m = c === 'R' ? rt : c === '5' ? up(ch.fifth) : c === '3' ? up(ch.third) : c === '8' ? rt + 12 : nx + (nx > rt ? -1 : 1);
              let e = 1; while (x + e < spb && p[(x + e) % p.length] === '.') e++;
              add(at + x, ln, L.i, m + oct, V(x === 0 ? 1 : 0.86), Math.min(e, 9) * 0.92);
            }
          }
        }
      }
    }
    bar0 += nb;
  }
  const n = bar0 * spb; for (let i = 0; i < n; i++) steps[i] ||= [];
  return cache[id] = { id, bpm: s.bpm, beats: s.beats || 4, swing: s.swing, gain: s.gain, human: s.human, cents: s.cents || 2, radio: !!s.radio, bars: bar0, steps, lay: s.lay, scale, tonic: (PC[s.key[0]] + acc(s.key[1]) + 12) % 12, keys: [...keys], mels };
}
