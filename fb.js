// Einzige Stelle, die mit Firebase spricht. Der Rest der App kennt nur diese kleine Schnittstelle.
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, createUserWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, onValue, get, set, update, push } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

export const FB = {
  onAuth(cb) { return onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null)); },
  signIn(email, pw) { return signInWithEmailAndPassword(auth, email, pw); },
  signOut() { return signOut(auth); },
  resetPassword(email) { return sendPasswordResetEmail(auth, email); },
  // Legt ein Konto an, ohne den aktuellen Lead-Coach abzumelden (zweite App-Instanz).
  async createAccount(email, pw) {
    const sec = initializeApp(firebaseConfig, 'sec' + Date.now());
    try {
      const a = getAuth(sec);
      const cred = await createUserWithEmailAndPassword(a, email, pw);
      const uid = cred.user.uid;
      await signOut(a);
      return uid;
    } finally { await deleteApp(sec); }
  },
  watch(path, cb, errCb) { return onValue(ref(db, path), s => cb(s.val()), e => { if (errCb) errCb(e); }); },
  get(path) { return get(ref(db, path)).then(s => s.val()); },
  set(path, val) { return set(ref(db, path), val); },
  update(obj) { return update(ref(db), obj); },
  key(path) { return push(ref(db, path)).key; },
  now() { return Date.now(); }
};
