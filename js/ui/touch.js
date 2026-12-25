// 觸控防呆：CSS 的 touch-action／user-select 管不到的地方，在這裡補。只擋瀏覽器自己的手勢，不碰遊戲的點擊。
const typing = e => !!e.target?.closest?.('input:not([type="range"]):not([type="checkbox"]), textarea, select, [contenteditable], .copy');
const off = { passive: false, capture: true };
// iPhone 的雙指縮放（touch-action 對行內文字無效，Safari 也會忽略 user-scalable=no）
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), off);
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, off);
// 點兩下放大：有些 iPhone 版本會漏掉 touch-action，擋掉 dblclick 就不會放大
document.addEventListener('dblclick', e => { if (!typing(e)) e.preventDefault(); }, off);
// 長按選單、把圖片拖走；輸入框與要複製的文字照常
document.addEventListener('contextmenu', e => { if (!typing(e) && matchMedia('(pointer: coarse)').matches) e.preventDefault(); }, off);
document.addEventListener('dragstart', e => { if (!typing(e)) e.preventDefault(); }, off);
// 鍵盤收起後 iOS 有時把整頁留在被推上去的位置：拉回來
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches?.('input, textarea')) scrollTo(0, 0); }, 60));
