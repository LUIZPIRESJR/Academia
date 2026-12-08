/* Série Killer - Nuvem (Firebase Auth + Cloud Firestore)
 *
 * O app continua salvando primeiro no aparelho (IndexedDB, via db.js), o que
 * mantém tudo rápido e funcionando offline. Esta camada:
 *   - faz o login/cadastro na conta (Firebase Authentication, e-mail e senha);
 *   - espelha cada gravação/exclusão do usuário logado na nuvem
 *     (users/{uid} e users/{uid}/{store}/{id}); sem internet, o Firestore guarda
 *     a gravação e envia quando a conexão voltar;
 *   - ao entrar, junta o que está no aparelho com a nuvem e baixa tudo,
 *     para a conta ficar igual em qualquer aparelho.
 *
 * Regras do Firestore (console): cada conta só lê/grava em users/{seu uid};
 * roles/{email} (acesso de professor) só o administrador grava.
 * A configuração abaixo NÃO é secreta: ela identifica o projeto; a proteção
 * dos dados vem das regras e do login.
 */
(function (global) {
  "use strict";

  const firebaseConfig = {
    apiKey: "AIzaSyDfnL84MhgzZi2T-hNaYk34jy3J4rG6seQ",
    authDomain: "serie-killer.firebaseapp.com",
    projectId: "serie-killer",
    storageBucket: "serie-killer.firebasestorage.app",
    messagingSenderId: "697443688646",
    appId: "1:697443688646:web:4facc301c952bc4d85f7c7"
  };

  // Stores sincronizados (todos os dados do usuário). "users" vira o documento
  // users/{uid}; os demais viram subcoleções users/{uid}/{store}.
  const SYNC_STORES = ["plans", "logs", "settings", "students", "workouts", "measures", "history", "notifications"];
  const KEY_PATH = { users: "email", settings: "key" }; // demais: "id"
  const SYNCED_FLAG = "sk.cloudMerged:"; // + e-mail: este aparelho já juntou os dados locais

  let auth = null;
  let fs = null;
  let available = false;
  let authReady = null;

  try {
    if (global.firebase && firebase.initializeApp) {
      firebase.initializeApp(firebaseConfig);
      auth = firebase.auth();
      fs = firebase.firestore();
      // iPhone/iPad (todos os navegadores usam WebKit): a conexão em tempo real
      // do Firestore pode travar. "Long polling" é mais lento, porém confiável.
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (isIOS) {
        try { fs.settings({ experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false, merge: true }); }
        catch (e) { console.warn("Firestore: long polling não aplicado:", e && e.message); }
      }
      // Cache offline do Firestore: gravações feitas sem internet ficam na fila
      // e são enviadas depois, mesmo que o app seja fechado.
      fs.enablePersistence({ synchronizeTabs: true }).catch((e) =>
        console.warn("Firestore offline indisponível:", e && e.code)
      );
      available = true;
      authReady = new Promise((resolve) => {
        const off = auth.onAuthStateChanged((u) => { off(); resolve(u); });
      });
    }
  } catch (e) {
    console.warn("Firebase não carregou (offline?):", e);
    available = false;
  }

  // ---- Utilidades ---------------------------------------------------------
  function keyOf(store, value) {
    return value[KEY_PATH[store] || "id"];
  }
  function docId(key) {
    return encodeURIComponent(String(key)); // "/" não é permitido em IDs do Firestore
  }
  function currentEmail() {
    const u = auth && auth.currentUser;
    return u && u.email ? u.email.toLowerCase() : null;
  }
  function belongsToMe(store, value) {
    const me = currentEmail();
    if (!me || !value) return false;
    if (store === "users") return (value.email || "").toLowerCase() === me;
    return (value.owner || "").toLowerCase() === me;
  }
  // O registro é guardado como JSON: aceita qualquer formato (listas dentro de
  // listas, campos vazios), que o Firestore não aceitaria como campos diretos.
  function pack(store, value) {
    const clean = { ...value };
    if (store === "users") { delete clean.passwordHash; delete clean.salt; }
    return {
      data: JSON.stringify(clean),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }
  function unpack(doc) {
    try { return JSON.parse(doc.data().data); } catch (e) { return null; }
  }
  function userDoc() {
    return fs.collection("users").doc(auth.currentUser.uid);
  }
  function storeCol(store) {
    return userDoc().collection(store);
  }
  function withTimeout(promise, ms, msg) {
    return Promise.race([
      promise,
      new Promise((_, rej) => setTimeout(() => rej(new Error(msg || "Tempo esgotado")), ms))
    ]);
  }

  // Mensagens em português para os erros do Firebase Auth.
  function friendly(e) {
    const code = (e && e.code) || "";
    const map = {
      "auth/email-already-in-use": "Este e-mail já está cadastrado.",
      "auth/invalid-email": "E-mail inválido.",
      "auth/weak-password": "Senha muito fraca.",
      "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
      "auth/network-request-failed": "Sem conexão com a internet. Conecte-se e tente de novo.",
      "auth/user-disabled": "Esta conta foi desativada.",
      "auth/requires-recent-login": "Por segurança, saia e entre de novo antes de trocar a senha."
    };
    const err = new Error(map[code] || (e && e.message) || "Erro ao acessar a conta.");
    err.code = code;
    return err;
  }
  const BAD_CREDENTIALS = ["auth/invalid-credential", "auth/invalid-login-credentials", "auth/user-not-found", "auth/wrong-password"];

  // ---- Conta --------------------------------------------------------------
  async function signIn(email, password) {
    try { return await auth.signInWithEmailAndPassword(email, password); }
    catch (e) { throw friendly(e); }
  }
  async function signUp(email, password) {
    try { return await auth.createUserWithEmailAndPassword(email, password); }
    catch (e) { throw friendly(e); }
  }
  async function signOut() {
    if (auth) { try { await auth.signOut(); } catch (e) { /* ignora */ } }
  }
  async function setPersistence(keep) {
    if (!auth) return;
    const P = firebase.auth.Auth.Persistence;
    try { await auth.setPersistence(keep ? P.LOCAL : P.SESSION); } catch (e) { /* ignora */ }
  }
  async function changePassword(currentPassword, newPassword) {
    const u = auth && auth.currentUser;
    if (!u) throw new Error("Entre novamente para trocar a senha.");
    try {
      const cred = firebase.auth.EmailAuthProvider.credential(u.email, currentPassword);
      await u.reauthenticateWithCredential(cred);
      await u.updatePassword(newPassword);
    } catch (e) {
      if (BAD_CREDENTIALS.includes(e.code)) throw new Error("Senha atual incorreta.");
      throw friendly(e);
    }
  }

  // ---- Espelho das gravações locais (chamado pelo db.js) -------------------
  function afterPut(store, value) {
    if (!available || !belongsToMe(store, value)) return;
    if (store !== "users" && !SYNC_STORES.includes(store)) return;
    const ref = store === "users" ? userDoc() : storeCol(store).doc(docId(keyOf(store, value)));
    ref.set(pack(store, value)).catch((e) => console.warn("Nuvem: falha ao salvar", store, e && e.code));
  }
  function afterDelete(store, key, previous) {
    if (!available || !previous || !belongsToMe(store, previous)) return;
    if (!SYNC_STORES.includes(store)) return;
    storeCol(store).doc(docId(key)).delete().catch((e) => console.warn("Nuvem: falha ao excluir", store, e && e.code));
  }

  // ---- Sincronização completa ---------------------------------------------
  async function localOwned(store, email) {
    const all = await DB.getAll(store);
    return all.filter((r) => (r.owner || "").toLowerCase() === email);
  }

  // Envia para a nuvem o que existe só neste aparelho (não sobrescreve a nuvem).
  async function mergeUp(email) {
    const me = await DB.get("users", email);
    const cloudMe = await userDoc().get({ source: "server" });
    if (me && !cloudMe.exists) await userDoc().set(pack("users", me));
    for (const store of SYNC_STORES) {
      const local = await localOwned(store, email);
      if (!local.length) continue;
      const snap = await storeCol(store).get({ source: "server" });
      const have = new Set(snap.docs.map((d) => d.id));
      const missing = local.filter((r) => !have.has(docId(keyOf(store, r))));
      for (let i = 0; i < missing.length; i += 400) {
        const batch = fs.batch();
        missing.slice(i, i + 400).forEach((r) => batch.set(storeCol(store).doc(docId(keyOf(store, r))), pack(store, r)));
        await batch.commit();
      }
    }
  }

  // Deixa o aparelho igual à nuvem (a nuvem é a fonte da verdade).
  async function pullDown(email) {
    // Baixa tudo em paralelo (bem mais rápido em rede de celular) e só depois grava no aparelho.
    const [cloudMe, ...snaps] = await Promise.all([
      userDoc().get({ source: "server" }),
      ...SYNC_STORES.map((store) => storeCol(store).get({ source: "server" }))
    ]);
    if (cloudMe.exists) {
      const u = unpack(cloudMe);
      if (u) {
        const local = (await DB.get("users", email)) || {};
        await DB.putLocal("users", { ...local, ...u, email });
      }
    }
    for (let s = 0; s < SYNC_STORES.length; s++) {
      const store = SYNC_STORES[s];
      const cloud = snaps[s].docs.map(unpack).filter(Boolean);
      const cloudKeys = new Set(cloud.map((r) => String(keyOf(store, r))));
      for (const r of await localOwned(store, email)) {
        const k = keyOf(store, r);
        if (!cloudKeys.has(String(k))) await DB.deleteLocal(store, k);
      }
      for (const r of cloud) await DB.putLocal(store, r);
    }
  }

  // Chamado depois do login: junta (1ª vez neste aparelho) e baixa tudo.
  async function syncAfterLogin(email) {
    if (!available || !auth.currentUser) return;
    email = email.toLowerCase();
    const flag = SYNCED_FLAG + email;
    if (!localStorage.getItem(flag)) {
      await withTimeout(mergeUp(email), 60000, "Tempo esgotado ao enviar dados para a nuvem.");
      localStorage.setItem(flag, "1");
    }
    await withTimeout(pullDown(email), 60000, "Tempo esgotado ao baixar dados da nuvem.");
  }

  // Na abertura do app: termina de enviar o que ficou pendente e baixa as
  // novidades de outros aparelhos. Sem internet, não faz nada.
  async function refresh(email) {
    if (!available || !auth.currentUser || !navigator.onLine) return false;
    email = email.toLowerCase();
    if (!localStorage.getItem(SYNCED_FLAG + email)) {
      await withTimeout(mergeUp(email), 60000);
      localStorage.setItem(SYNCED_FLAG + email, "1");
    }
    await withTimeout(fs.waitForPendingWrites(), 15000);
    await withTimeout(pullDown(email), 60000);
    return true;
  }

  // ---- Professores (permissão guardada na nuvem) ---------------------------
  // roles/{email} = { professor: true }. Pelas regras do Firestore, cada conta só
  // lê a própria permissão e só o administrador lê/grava a lista. Assim não há
  // senha/token de professor no código do app.
  function roleKey(email) { return String(email || "").trim().toLowerCase(); }

  async function isAdmin() {
    if (!available || !auth.currentUser) return false;
    try {
      await fs.collection("admin").doc("check").get({ source: "server" });
      return true; // só o administrador tem permissão de ler admin/*
    } catch (e) {
      return false;
    }
  }
  async function hasProfessorAccess() {
    if (!available || !auth.currentUser) return false;
    try {
      const snap = await fs.collection("roles").doc(roleKey(auth.currentUser.email)).get({ source: "server" });
      if (snap.exists && snap.data().professor === true) return true;
    } catch (e) { /* sem permissão ou offline */ }
    return isAdmin();
  }
  async function listProfessors() {
    const snap = await fs.collection("roles").get({ source: "server" });
    return snap.docs
      .filter((d) => d.data().professor === true)
      .map((d) => ({ email: d.id, grantedAt: d.data().grantedAt || null }))
      .sort((a, b) => a.email.localeCompare(b.email));
  }
  async function setProfessor(email, allow) {
    const ref = fs.collection("roles").doc(roleKey(email));
    if (allow) await ref.set({ professor: true, grantedAt: new Date().toISOString() });
    else await ref.delete();
  }

  // ---- Exclusão da conta (LGPD) --------------------------------------------
  // Apaga todos os dados da conta na nuvem e depois a própria conta.
  async function deleteAccount(password) {
    const u = auth && auth.currentUser;
    if (!u) throw new Error("Entre novamente para excluir a conta.");
    try {
      const cred = firebase.auth.EmailAuthProvider.credential(u.email, password);
      await u.reauthenticateWithCredential(cred);
    } catch (e) {
      if (BAD_CREDENTIALS.includes(e.code)) throw new Error("Senha incorreta.");
      throw friendly(e);
    }
    for (const store of SYNC_STORES) {
      const snap = await storeCol(store).get({ source: "server" });
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = fs.batch();
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await userDoc().delete();
    try { await u.delete(); } catch (e) { throw friendly(e); }
  }

  global.Cloud = {
    get available() { return available; },
    ready: () => (authReady || Promise.resolve(null)),
    currentEmail,
    signIn,
    signUp,
    signOut,
    setPersistence,
    changePassword,
    afterPut,
    afterDelete,
    syncAfterLogin,
    refresh,
    isAdmin,
    hasProfessorAccess,
    listProfessors,
    setProfessor,
    deleteAccount,
    BAD_CREDENTIALS
  };
})(window);
