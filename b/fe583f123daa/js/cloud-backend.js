// Firebase 連線：登入與讀寫。與撲克練習室共用同一個專案，登入狀態也共用。
// 這組設定是公開的（網頁一定看得到），資料由安全規則保護：每個人只能讀寫自己的 users/{uid}。
// 麻將只能用 users/{uid}/mahjong/progress 與 users/{uid}/mahjongHands/{批次}；data 與 hands 是撲克的紀錄，絕對不可以碰。
import * as F from './vendor/firebase.js';
const app = F.initializeApp({ apiKey: 'AIzaSyDzJCM-K8KSMmz1qbocRBXvS6yTt_dx3Ng', authDomain: 'poker-trainer-2723a.firebaseapp.com', projectId: 'poker-trainer-2723a', appId: '1:760731330010:web:3dbb4f31aa59dbf42ecce3' });
const auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence], popupRedirectResolver: F.browserPopupRedirectResolver }); auth.languageCode = 'zh-TW';
const db = F.getFirestore(app), PROGRESS = uid => F.doc(db, 'users', uid, 'mahjong', 'progress'), BATCHES = uid => F.collection(db, 'users', uid, 'mahjongHands'), BATCH = (uid, id) => F.doc(db, 'users', uid, 'mahjongHands', id);
const who = u => u && { uid: u.uid, name: u.displayName || u.email || '玩家', email: u.email || '' };
export const onUser = f => F.onAuthStateChanged(auth, u => f(who(u)));
export const login = async () => { const p = new F.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return who((await F.signInWithPopup(auth, p)).user); };
export const logout = () => F.signOut(auth);
export const getProgress = async uid => { const s = await F.getDoc(PROGRESS(uid)); return s.exists() ? s.data() : null; };
export const updateProgress = (uid, f) => F.runTransaction(db, async t => { const s = await t.get(PROGRESS(uid)), next = f(s.exists() ? s.data() : null); if (next) t.set(PROGRESS(uid), next); return next; });
export const getChunk = async (uid, id) => { const s = await F.getDoc(BATCH(uid, id)); return s.exists() ? s.data() : null; };
// 先讀再寫：同一批會越補越滿，斷線後晚到的舊內容不可以蓋掉新的（讀過之後有人寫過，這次寫入就會作廢重來）
export const putChunk = (uid, id, data) => F.runTransaction(db, async t => { await t.get(BATCH(uid, id)); t.set(BATCH(uid, id), data); });
export const dropChunk = (uid, id) => F.deleteDoc(BATCH(uid, id));
export const sweep = async (uid, bad) => { const all = await F.getDocs(BATCHES(uid)); for (const d of all.docs) if (bad(d.data())) await F.deleteDoc(d.ref); };
