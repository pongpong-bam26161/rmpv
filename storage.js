// Storage: Firebase Firestore when configured and signed in, otherwise this browser's localStorage.
// Firestore layout (private per user, see firestore.rules):
//   users/{uid}/master/std     { rows:[...] }   standard cost (all months)
//   users/{uid}/master/uom     { rows:[...] }   UoM conversions (all months)
//   users/{uid}/months/{YYYY-MM}  { month, fx, threshold, plan, pos, stock, files, summary, carryOut, savedAt }
(function (root) {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const clean = v => JSON.parse(JSON.stringify(v ?? null)); // drops undefined, Dates -> strings

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }

  // ---------- local ----------
  const local = {
    mode: 'local',
    _get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    _set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { throw new Error('This browser blocked saving (' + e.message + ')'); } },
    async getMaster(name) { return this._get('rmpv:master:' + name); },
    async setMaster(name, data) { this._set('rmpv:master:' + name, clean(data)); },
    async getMonth(m) { return this._get('rmpv:month:' + m); },
    async setMonth(m, data) { this._set('rmpv:month:' + m, clean(data)); },
    async deleteMonth(m) { try { localStorage.removeItem('rmpv:month:' + m); } catch {} },
    async listMonths() {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('rmpv:month:')) { const d = this._get(k); if (d) out.push(d); }
        }
      } catch {}
      return out.sort((a, b) => (a.month < b.month ? -1 : 1));
    },
  };

  // ---------- cloud ----------
  function cloud(fb, uid) {
    const db = fb.firestore();
    const base = db.collection('users').doc(uid);
    return {
      mode: 'cloud',
      async getMaster(name) { const s = await base.collection('master').doc(name).get(); return s.exists ? s.data() : null; },
      async setMaster(name, data) { await base.collection('master').doc(name).set(clean(data)); },
      async getMonth(m) { const s = await base.collection('months').doc(m).get(); return s.exists ? s.data() : null; },
      async setMonth(m, data) { await base.collection('months').doc(m).set(clean(data)); },
      async deleteMonth(m) { await base.collection('months').doc(m).delete(); },
      async listMonths() {
        const q = await base.collection('months').get();
        return q.docs.map(d => d.data()).sort((a, b) => (a.month < b.month ? -1 : 1));
      },
    };
  }

  // Serialize writes per key so two quick saves never race.
  function queued(store) {
    const chains = {};
    const q = (k, fn) => (chains[k] = (chains[k] || Promise.resolve()).catch(() => {}).then(fn));
    return {
      ...store,
      setMaster: (n, d) => q('m:' + n, () => store.setMaster(n, d)),
      setMonth: (m, d) => q('d:' + m, () => store.setMonth(m, d)),
    };
  }

  let fb = null;
  const api = {
    configured: () => !!root.RMPV_FIREBASE,
    // Resolves { store, user } ; user null in local mode.
    async start(onAuthChange) {
      if (!root.RMPV_FIREBASE) { onAuthChange({ store: queued(local), user: null }); return; }
      try {
        await loadScript(SDK + 'firebase-app-compat.js');
        await loadScript(SDK + 'firebase-auth-compat.js');
        await loadScript(SDK + 'firebase-firestore-compat.js');
        fb = root.firebase;
        if (!fb.apps.length) fb.initializeApp(root.RMPV_FIREBASE);
        try { fb.firestore().enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch {}
        fb.auth().onAuthStateChanged(u => {
          if (u) onAuthChange({ store: queued(cloud(fb, u.uid)), user: { name: u.displayName || u.email || 'Signed in', email: u.email || '' } });
          else onAuthChange({ store: null, user: null, needSignIn: true });
        });
      } catch (e) {
        onAuthChange({ store: queued(local), user: null, error: e.message });
      }
    },
    async signIn() {
      const provider = new fb.auth.GoogleAuthProvider();
      try { await fb.auth().signInWithPopup(provider); }
      catch (e) {
        if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return fb.auth().signInWithRedirect(provider);
        throw e;
      }
    },
    async signOut() { if (fb) await fb.auth().signOut(); },
    local: () => queued(local),
  };
  root.RMPV_STORE = api;
})(window);
