/* Série Killer - Autenticação
 * As contas ficam na nuvem (Firebase Authentication, via cloud.js), então a
 * mesma conta funciona em qualquer aparelho. As senhas nunca são salvas pelo app.
 * O PBKDF2 abaixo só é usado para reconhecer contas antigas (de antes da nuvem,
 * que existiam só no aparelho) e migrá-las no primeiro login.
 */
(function (global) {
  "use strict";

  const SESSION_KEY = "personality.session";
  const ROLE_KEY = "personality.role";
  const PBKDF2_ITERATIONS = 150000;

  // Versão do aviso de privacidade aceito no cadastro (LGPD). Ao mudar o texto
  // do aviso de forma relevante, aumente o número para pedir novo aceite.
  const PRIVACY_VERSION = 1;

  // ---- Validação de senha ------------------------------------------------
  const PASSWORD_RULES = [
    { key: "length", label: "Pelo menos 8 caracteres", test: (v) => v.length >= 8 },
    { key: "upper", label: "Uma letra maiúscula", test: (v) => /[A-Z]/.test(v) },
    { key: "lower", label: "Uma letra minúscula", test: (v) => /[a-z]/.test(v) },
    { key: "number", label: "Um número", test: (v) => /\d/.test(v) },
    {
      key: "special",
      label: "Um caractere especial",
      test: (v) => /[@$!%*?&.#_\-+=(){}\[\]:;<>,/\\|~^]/.test(v)
    }
  ];

  function checkPassword(value) {
    const results = PASSWORD_RULES.map((r) => ({
      key: r.key,
      label: r.label,
      ok: r.test(value || "")
    }));
    const passed = results.filter((r) => r.ok).length;
    return { results, passed, total: PASSWORD_RULES.length, valid: passed === PASSWORD_RULES.length };
  }

  // Força 0..4 para o medidor visual.
  function passwordStrength(value) {
    if (!value) return { score: 0, label: "—", className: "s0" };
    const { passed } = checkPassword(value);
    let score = passed;
    if (value.length >= 12) score = Math.min(5, score + 1);
    const map = [
      { label: "Muito fraca", className: "s0" },
      { label: "Muito fraca", className: "s1" },
      { label: "Fraca", className: "s2" },
      { label: "Boa", className: "s3" },
      { label: "Forte", className: "s4" },
      { label: "Excelente", className: "s5" }
    ];
    const m = map[Math.min(score, 5)];
    return { score, label: m.label, className: m.className };
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((email || "").trim());
  }

  // ---- Hash de senha -----------------------------------------------------
  function bufToHex(buf) {
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  function hexToBuf(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
    return bytes;
  }

  async function deriveHash(password, saltBytes) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
      keyMaterial, 256
    );
    return bufToHex(bits);
  }

  async function hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await deriveHash(password, salt);
    return { hash, salt: bufToHex(salt) };
  }

  async function verifyPassword(password, saltHex, expectedHash) {
    const hash = await deriveHash(password, hexToBuf(saltHex));
    // Comparação simples (offline, sem risco de timing relevante).
    return hash === expectedHash;
  }

  // ---- Contas (na nuvem: Firebase Authentication) ------------------------
  function requireCloud() {
    if (!global.Cloud || !Cloud.available)
      throw new Error("Sem conexão com o servidor. Conecte-se à internet e tente de novo.");
  }

  async function register({ name, email, password, consent }) {
    email = (email || "").trim().toLowerCase();
    name = (name || "").trim();
    if (!name) throw new Error("Informe seu nome.");
    if (!isValidEmail(email)) throw new Error("E-mail inválido.");
    if (!checkPassword(password).valid) throw new Error("A senha não atende aos requisitos.");
    if (!consent) throw new Error("É preciso aceitar o Aviso de Privacidade para criar a conta.");
    requireCloud();

    await Cloud.setPersistence(true);
    await Cloud.signUp(email, password); // falha se o e-mail já tiver conta
    const existing = await DB.get("users", email);
    const user = {
      ...(existing || {}),
      email,
      name,
      role: "aluno",
      createdAt: (existing && existing.createdAt) || new Date().toISOString(),
      profile: (existing && existing.profile) || {},
      consentAt: new Date().toISOString(),
      consentVersion: PRIVACY_VERSION
    };
    delete user.passwordHash;
    delete user.salt;
    await DB.put("users", user); // também cria o perfil na nuvem
    const synced = await trySync(email);
    const out = sanitize((await DB.get("users", email)) || user);
    if (!synced) out.syncPending = true;
    return out;
  }

  // Sincroniza depois de entrar. Se a rede estiver lenta (comum no celular),
  // não impede a entrada: o app termina de baixar em segundo plano.
  async function trySync(email) {
    try { await Cloud.syncAfterLogin(email); return true; }
    catch (e) { console.warn("Sincronização adiada:", e && e.message); return false; }
  }

  // Aceita e-mail OU nome. O nome só funciona se a conta já foi usada neste aparelho.
  async function resolveEmail(identifier) {
    const id = (identifier || "").trim().toLowerCase();
    if (!id) throw new Error("Informe seu e-mail.");
    if (id.includes("@")) return id;
    const all = await DB.getAll("users");
    const u = all.find((x) => (x.name || "").trim().toLowerCase() === id);
    if (!u) throw new Error("Use o seu e-mail para entrar neste aparelho.");
    return u.email;
  }

  async function login({ email: identifier, password, keep = true, role = "aluno" }) {
    const email = await resolveEmail(identifier);
    const sessionRole = role === "professor" ? "professor" : "aluno";
    requireCloud();
    await Cloud.setPersistence(keep);

    try {
      await Cloud.signIn(email, password);
    } catch (e) {
      if (!Cloud.BAD_CREDENTIALS.includes(e.code)) throw e;
      // Conta antiga (criada antes da nuvem, só neste aparelho): se a senha
      // confere com a do aparelho, cria a conta na nuvem com a mesma senha.
      const legacy = await DB.get("users", email);
      const legacyOk = legacy && legacy.passwordHash && legacy.salt &&
        (await verifyPassword(password, legacy.salt, legacy.passwordHash));
      if (!legacyOk) throw new Error("E-mail ou senha incorretos.");
      try {
        await Cloud.signUp(email, password);
      } catch (e2) {
        if (e2.code === "auth/email-already-in-use") throw new Error("E-mail ou senha incorretos.");
        throw e2;
      }
    }

    // Acesso de professor: liberado pelo administrador na nuvem (sem token no app).
    if (sessionRole === "professor" && !(await Cloud.hasProfessorAccess())) {
      await Cloud.signOut();
      throw new Error("Esta conta ainda não tem acesso de professor. Peça ao administrador do app para liberar o seu e-mail.");
    }

    // Garante o registro do usuário no aparelho (ex.: primeiro acesso neste aparelho).
    if (!(await DB.get("users", email))) {
      await DB.putLocal("users", { email, name: email.split("@")[0], role: "aluno", createdAt: new Date().toISOString(), profile: {} });
    }
    const synced = await trySync(email);

    const user = await DB.get("users", email);
    setSession(email, keep, sessionRole);
    const safe = sanitize(user);
    safe.role = sessionRole;
    if (!synced) safe.syncPending = true; // o app continua baixando em segundo plano
    return safe;
  }

  async function changePassword({ currentPassword, newPassword }) {
    if (!checkPassword(newPassword).valid) throw new Error("A nova senha não atende aos requisitos.");
    requireCloud();
    await Cloud.changePassword(currentPassword, newPassword);
    return true;
  }

  // Registra o aceite do Aviso de Privacidade (contas criadas antes do aviso).
  async function acceptPrivacy(email) {
    const user = await DB.get("users", email);
    if (!user) return;
    user.consentAt = new Date().toISOString();
    user.consentVersion = PRIVACY_VERSION;
    await DB.put("users", user);
  }
  function needsConsent(user) {
    return !user || !user.consentAt || (user.consentVersion || 0) < PRIVACY_VERSION;
  }

  // Exclui a conta e TODOS os dados dela (nuvem e este aparelho). LGPD.
  async function deleteAccount({ email, password }) {
    requireCloud();
    email = (email || "").trim().toLowerCase();
    await Cloud.deleteAccount(password);
    for (const store of DB.stores) {
      if (store === "users") continue;
      const all = await DB.getAll(store);
      for (const r of all) {
        if ((r.owner || "").toLowerCase() === email) {
          await DB.deleteLocal(store, r.id != null ? r.id : r.key);
        }
      }
    }
    await DB.deleteLocal("users", email);
    localStorage.removeItem("sk.cloudMerged:" + email);
    clearSession();
  }

  // keep=true  -> sessão persiste entre aberturas (localStorage)
  // keep=false -> sessão só até fechar o app (sessionStorage)
  function setSession(email, keep = true, role = "aluno") {
    clearSession();
    const store = keep ? localStorage : sessionStorage;
    store.setItem(SESSION_KEY, email);
    store.setItem(ROLE_KEY, role);
  }
  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(ROLE_KEY);
    sessionStorage.removeItem(ROLE_KEY);
  }
  function logout() {
    clearSession();
    if (global.Cloud) Cloud.signOut();
  }
  async function currentUser() {
    const email = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!email) return null;
    // Com a nuvem disponível, a sessão só vale se a conta da nuvem também estiver
    // logada (sessões antigas, de antes da nuvem, precisam entrar de novo).
    if (global.Cloud && Cloud.available) {
      await Cloud.ready();
      if ((Cloud.currentEmail() || "") !== email.toLowerCase()) {
        clearSession();
        return null;
      }
    }
    const user = await DB.get("users", email);
    if (!user) return null;
    const role = localStorage.getItem(ROLE_KEY) || sessionStorage.getItem(ROLE_KEY) || "aluno";
    const safe = sanitize(user);
    safe.role = role;
    return safe;
  }

  function sanitize(user) {
    const { passwordHash, salt, ...safe } = user;
    return safe;
  }

  global.Auth = {
    checkPassword,
    passwordStrength,
    isValidEmail,
    register,
    login,
    logout,
    currentUser,
    setSession,
    changePassword,
    acceptPrivacy,
    needsConsent,
    deleteAccount,
    PRIVACY_VERSION,
    PASSWORD_RULES
  };
})(window);
