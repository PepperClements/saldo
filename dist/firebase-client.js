import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, browserSessionPersistence, setPersistence, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, onValue, runTransaction } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

export async function connectSaldo(app) {
  const response = await fetch('/__/firebase/init.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Firebase Hosting configuration unavailable');
  const config = await response.json();
  if (!config.apiKey || !config.databaseURL || !config.projectId) throw new Error('Firebase project incomplete');
  const firebase = initializeApp(config);
  const auth = getAuth(firebase);
  const db = getDatabase(firebase);
  const status = document.getElementById('auth-status');
  const login = document.getElementById('sign-in');
  const leave = document.getElementById('leave-login');
  const logout = document.getElementById('sign-out');
  const workspaceLabel = document.querySelector('.workspace strong');
  const identity = document.querySelector('.workspace small');
  document.querySelector('.top > span').textContent = 'Saldo';
  document.querySelector('.top .sample').hidden = true;
  document.querySelector('.avatar').textContent = 'S';
  document.querySelector('footer').textContent = 'Saldo · Registro compartido del negocio';
  const retry = document.getElementById('retry-access');
  retry.onclick = () => location.reload();
  let accessTimer;
  function stopWaiting() {
    clearTimeout(accessTimer);
    retry.hidden = true;
  }
  function waitForConnection() {
    accessTimer = setTimeout(() => {
      status.textContent = 'La conexión con el taller está tardando. Comprueba tu conexión o vuelve a intentarlo.';
      retry.hidden = false;
    }, 12000);
  }

  let generation = 0;
  let stopMember, stopLedger, target;
  let online = false;
  onValue(ref(db, '.info/connected'), snapshot => { online = snapshot.val() === true; });

  function lock(message) {
    stopWaiting();
    target = null;
    app.lock();
    logout.hidden = true;
    identity.textContent = '';
    workspaceLabel.textContent = '';
    status.textContent = message;
  }
  function decode(record) {
    if (record === null) return app.initialize();
    const state = JSON.parse(record.payload);
    if (!['accounts','transactions','inventory','orders','bills'].every(key => Array.isArray(state[key]))) {
      throw new Error('El registro del negocio requiere revisión.');
    }
    return state;
  }

  await setPersistence(auth, browserSessionPersistence);
  login.onclick = async () => {
    login.disabled = true;
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (error) {
      status.textContent = ['auth/admin-restricted-operation', 'auth/user-disabled'].includes(error.code)
        ? 'Necesitas la aprobación del titular del taller para iniciar sesión.'
        : 'No se completó el acceso. Permite la ventana de Google y vuelve a intentarlo.';
    }
    finally { login.disabled = false; }
  };
  logout.onclick = leave.onclick = async () => {
    generation++;
    stopMember?.();
    stopLedger?.();
    lock('Cerrando sesión…');
    try { await signOut(auth); location.reload(); }
    catch { status.textContent = 'No se pudo cerrar la sesión. Vuelve a intentarlo.'; }
  };

  app.registerWriter(async (change, form) => {
    const ledger = target, user = auth.currentUser, session = generation;
    if (!ledger || !user || !online) throw new Error('Se necesita una sesión con conexión para guardar.');
    const result = await runTransaction(ledger, record => {
      if (session !== generation || target !== ledger || !form.isConnected || !form.closest('dialog[open]')) return;
      const current = decode(record);
      const next = app.transform(current, change);
      const payload = JSON.stringify(next);
      if (payload.length > 8000000) throw new Error('El registro supera la capacidad de esta versión.');
      return { payload, version: (record?.version ?? 0) + 1, author: user.uid };
    }, { applyLocally: false });
    return result.committed && session === generation && target === ledger;
  });

  onAuthStateChanged(auth, user => {
    const session = ++generation;
    stopMember?.(); stopLedger?.();
    lock(user ? 'Verificando acceso…' : 'Acceso por invitación. Inicia sesión con la cuenta de Google aprobada por el titular del taller.');
    login.hidden = Boolean(user);
    leave.hidden = !user;
    if (!user) return;
    if (!user.emailVerified) { lock('Se requiere una cuenta de Google con correo verificado.'); return; }
    waitForConnection();
    stopMember = onValue(ref(db, 'members/' + user.uid), membership => {
      if (session !== generation) return;
      stopLedger?.();
      lock('Abriendo el negocio…');
      const business = membership.val();
      if (typeof business !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(business)) {
        lock('Tu cuenta aún no tiene acceso. Solicita la aprobación del administrador.');
        return;
      }
      waitForConnection();
      const ledger = ref(db, 'businesses/' + business + '/ledger');
      target = ledger;
      stopLedger = onValue(ledger, snapshot => {
        if (session !== generation || ledger !== target) return;
        try {
          stopWaiting();
          app.ready(decode(snapshot.val()), user);
          identity.textContent = user.email;
          workspaceLabel.textContent = business;
          logout.hidden = false;
        } catch { lock('No se pudo abrir el registro del negocio.'); }
      }, () => { if (ledger === target) lock('El acceso al negocio no está disponible.'); });
    }, () => { if (session === generation) { stopLedger?.(); lock('No se pudo verificar la autorización.'); } });
  });
}
