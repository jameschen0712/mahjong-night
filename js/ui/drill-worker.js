// 在背景出題，避免防守題（要先模擬一局）卡住畫面。
import { next } from '../drills.js';
onmessage = ({ data: { n, kind, level, leaks } }) => { try { postMessage({ n, q: next(kind, { level, leaks }) }); } catch (e) { postMessage({ n, err: String(e) }); } };
