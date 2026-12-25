// 備份檔怎麼交到玩家手上。iPhone 的網頁下載不可靠（加到主畫面時甚至沒反應），優先開系統的分享選單，下載與複製文字當後備。
// 用法（要在 click 裡直接呼叫，前面不可以先 await 別的東西，否則 iPhone 不讓開分享選單）：
//   const r = await giveBackup(text, '聽牌夜備份-2026-12-25.json')   → 'shared' | 'cancelled' | 'downloaded' | 'failed'
//   await copyText(text)                                             → true／false
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** 能不能用分享選單送檔案；回傳可用的 File，不行就 null。部分手機不收 .json，改用 .txt（讀備份時兩種都要收） */
export function shareable(text, name) {
  if (!navigator.share || !navigator.canShare || typeof File === 'undefined') return null;
  const base = name.replace(/\.json$/, '');
  for (const [n, type] of [[base + '.json', 'application/json'], [base + '.txt', 'text/plain']]) try { const f = new File([text], n, { type }); if (navigator.canShare({ files: [f] })) return f; } catch { /* 不收這種檔 */ }
  return null;
}
export function download(text, name) {
  try {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
  } catch { return false; }
}
export async function giveBackup(text, name) {
  const phone = isIOS() || matchMedia('(pointer: coarse)').matches, f = phone && shareable(text, name);
  if (f) try { await navigator.share({ files: [f], title: '聽牌夜備份' }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; /* 開不了就改下載 */ }
  return download(text, name) ? 'downloaded' : 'failed';
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 舊版或沒有權限 */ }
  const t = document.createElement('textarea'); t.value = text; t.readOnly = true; t.className = 'copy'; t.style.cssText = 'position:fixed;left:0;top:0;opacity:0;font-size:16px';
  document.body.append(t); t.focus({ preventScroll: true }); t.setSelectionRange(0, text.length); let ok = false; try { ok = document.execCommand('copy'); } catch { /* 沒救 */ } t.remove(); return ok;
}
