/* ELTECH Personality - Aplicação (SPA)
 * Roteamento por hash, telas e lógica de UI. Depende de db.js, auth.js, excel.js.
 */
(function () {
  "use strict";

  // Versão do app — manter igual em version.json e sw.js (CACHE_VERSION).
  const APP_VERSION = "1.32.0";

  // ---- Estado ------------------------------------------------------------
  const state = {
    user: null,
    plan: null,
    logs: {}, // mapa id -> log, carregado por treino
    currentWeek: null,
    currentDay: null,
    activeWorkout: null, // { typeName, startMs } enquanto o cronômetro roda
    agendaMonth: null // { y, m } mês exibido no calendário
  };

  const WEIGHT_STEP = 2.5;
  let wkInterval = null; // intervalo do cronômetro de treino

  // ---- Helpers de DOM ----------------------------------------------------
  const app = () => document.getElementById("app");
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  let toastTimer = null;
  function toast(msg, type = "") {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.className = "show " + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = ""), 2600);
  }

  function modal(html, opts) {
    const root = document.getElementById("modal-root");
    root.innerHTML = `<div class="modal-back"><div class="modal">${html}</div></div>`;
    const back = qs(".modal-back", root);
    // persistent: só fecha pelos botões (X/Cancelar), não ao clicar fora.
    if (!opts || !opts.persistent) {
      back.addEventListener("click", (e) => { if (e.target === back) closeModal(); });
    }
    return root;
  }
  function closeModal() { document.getElementById("modal-root").innerHTML = ""; }

  function confirmModal(title, message, onYes, yesLabel = "Sim", danger = false) {
    modal(`
      <h2>${esc(title)}</h2>
      <p class="muted">${esc(message)}</p>
      <div class="stack" style="margin-top:18px">
        <button class="btn ${danger ? "danger" : ""}" id="cm-yes">${esc(yesLabel)}</button>
        <button class="btn secondary" id="cm-no">Cancelar</button>
      </div>`);
    qs("#cm-yes").addEventListener("click", () => { closeModal(); onYes(); });
    qs("#cm-no").addEventListener("click", closeModal);
  }

  // ---- Tema --------------------------------------------------------------
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = qs('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#E8EEF7" : "#0B1220");
    localStorage.setItem("personality.theme", theme);
  }
  function currentTheme() { return localStorage.getItem("personality.theme") || "light"; }

  // ---- Som / vibração ----------------------------------------------------
  let audioCtx = null;
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g); g.connect(audioCtx.destination);
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.001, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);
      o.start(); o.stop(audioCtx.currentTime + 0.5);
    } catch (e) { /* silêncio */ }
    if (navigator.vibrate) navigator.vibrate([200, 80, 200]);
  }

  // ---- Router ------------------------------------------------------------
  const PUBLIC_ROUTES = ["login", "register"];

  function parseHash() {
    const raw = (location.hash || "#/home").replace(/^#\/?/, "");
    const parts = raw.split("/").filter(Boolean);
    const decode = (p) => { try { return decodeURIComponent(p); } catch (e) { return p; } };
    return { name: parts[0] || "home", params: parts.slice(1).map(decode) };
  }

  function navigate(path) {
    if (location.hash === "#/" + path) route();
    else location.hash = "#/" + path;
  }

  async function route() {
    if (wkInterval) { clearInterval(wkInterval); wkInterval = null; }
    const { name, params } = parseHash();
    if (PUBLIC_ROUTES.includes(name)) removeInstallBanner();
    if (!state.user && !PUBLIC_ROUTES.includes(name)) {
      return navigate("login");
    }
    if (state.user && PUBLIC_ROUTES.includes(name)) {
      return navigate("home");
    }
    const view = VIEWS[name] || VIEWS.home;
    await view(params);
    window.scrollTo(0, 0);
    if (state.user && Auth.needsConsent(state.user)) askConsent();
  }

  // ---- Privacidade (LGPD) -------------------------------------------------
  function privacyHtml() {
    return `
      <h2>Aviso de Privacidade</h2>
      <div class="privacy-text">
        <p>O <b>Série Killer</b> é um app de treino desenvolvido e mantido por <b>Luiz Claudio Pires</b>, responsável pelo tratamento dos dados descritos aqui.</p>
        <h3>Quais dados usamos</h3>
        <ul>
          <li>Conta: nome, e-mail e, se você quiser, foto de perfil.</li>
          <li>Treinos: plano, exercícios, cargas, séries, datas e tempo de treino.</li>
          <li>Ficha do aluno: idade, sexo, contato, objetivos, medidas e composição corporal e informações de <b>saúde</b> (doenças, lesões, cirurgias, medicamentos, hábitos). Dados de saúde são <b>dados pessoais sensíveis</b> pela LGPD.</li>
        </ul>
        <h3>Para que usamos</h3>
        <p>Somente para criar sua conta, montar e acompanhar seus treinos e sua evolução. Não vendemos nem compartilhamos seus dados para publicidade, e o app não tem anúncios nem rastreamento.</p>
        <h3>Base legal</h3>
        <p>Seu <b>consentimento</b>, dado ao criar a conta (LGPD, art. 7º, I, e, para dados de saúde, art. 11, I). Você pode revogá-lo a qualquer momento excluindo a conta.</p>
        <h3>Onde ficam</h3>
        <p>No seu aparelho e na sua conta no <b>Google Firebase</b>, com servidores em <b>São Paulo (Brasil)</b>. O acesso exige login, e cada conta só consegue ver os próprios dados.</p>
        <h3>Alunos cadastrados por professores</h3>
        <p>Os dados de alunos cadastrados por um professor ficam na conta desse professor, que é responsável por obter a autorização do aluno (ou do responsável, no caso de menores).</p>
        <h3>Seus direitos</h3>
        <p>Você pode acessar, corrigir, baixar e excluir seus dados quando quiser, em <b>Perfil → Privacidade e dados</b>. Os dados ficam guardados até você excluir a conta.</p>
        <h3>Contato</h3>
        <p>Dúvidas ou pedidos sobre seus dados: fale com o responsável pelo app, Luiz Claudio Pires.</p>
        <p class="muted small">Versão ${Auth.PRIVACY_VERSION} · dezembro de 2026</p>
      </div>`;
  }
  function openPrivacy() {
    modal(`${privacyHtml()}<button class="btn" id="pv-ok" style="margin-top:12px">Fechar</button>`);
    qs("#pv-ok").addEventListener("click", closeModal);
  }
  let consentOpen = false;
  function askConsent() {
    if (consentOpen) return;
    consentOpen = true;
    modal(`
      ${privacyHtml()}
      <label class="checkbox-row consent-row" style="margin:14px 0 12px">
        <input type="checkbox" id="pv-check" />
        <span>Li e aceito o Aviso de Privacidade, inclusive o uso dos meus dados de saúde e medidas para acompanhar meus treinos.</span>
      </label>
      <div class="stack">
        <button class="btn" id="pv-accept" disabled>Aceitar e continuar</button>
        <button class="btn secondary" id="pv-decline">Não aceito (sair)</button>
        <button type="button" class="btn-link danger-link" id="pv-delete">Excluir minha conta e meus dados</button>
      </div>`, { persistent: true });
    qs("#pv-delete").addEventListener("click", () => { consentOpen = false; openDeleteAccount(); });
    qs("#pv-check").addEventListener("change", (e) => { qs("#pv-accept").disabled = !e.target.checked; });
    qs("#pv-accept").addEventListener("click", async () => {
      await Auth.acceptPrivacy(state.user.email);
      state.user.consentAt = new Date().toISOString();
      state.user.consentVersion = Auth.PRIVACY_VERSION;
      consentOpen = false;
      closeModal();
      toast("Obrigado!", "success");
    });
    qs("#pv-decline").addEventListener("click", () => {
      consentOpen = false;
      closeModal();
      Auth.logout();
      state.user = null;
      state.plan = null;
      toast("Sem o aceite não é possível usar a conta.");
      navigate("login");
    });
  }

  // Exclusão da conta: apaga tudo na nuvem e neste aparelho (pede a senha).
  function openDeleteAccount() {
    modal(`
      <h2>Excluir minha conta</h2>
      <p class="muted">Isso apaga <b>definitivamente</b> sua conta e todos os seus dados (treinos, pesos, ficha, alunos e treinos criados), na nuvem e neste aparelho. <b>Não dá para desfazer.</b></p>
      <p class="muted small">Se quiser guardar uma cópia, use antes "Baixar meus dados" no Perfil.</p>
      <div class="form-group" style="margin-top:12px"><label for="da-pass">Digite sua senha para confirmar</label>
        <div class="pass-wrap">
          <input class="form-input" id="da-pass" type="password" autocomplete="current-password" placeholder="Sua senha" />
          <button class="pass-toggle" data-target="da-pass" type="button">${EYE_SVG}</button>
        </div>
      </div>
      <div class="error-text" id="da-error"></div>
      <div class="stack" style="margin-top:10px">
        <button class="btn danger" id="da-go">Excluir definitivamente</button>
        <button class="btn secondary" id="da-cancel">Cancelar</button>
      </div>`, { persistent: true });
    bindPasswordToggles();
    qs("#da-cancel").addEventListener("click", () => {
      closeModal();
      if (state.user && Auth.needsConsent(state.user)) askConsent();
    });
    qs("#da-go").addEventListener("click", async () => {
      const btn = qs("#da-go");
      const err = qs("#da-error");
      err.textContent = "";
      const password = qs("#da-pass").value;
      if (!password) { err.textContent = "Digite sua senha."; return; }
      btn.disabled = true;
      btn.textContent = "Excluindo…";
      try {
        await Auth.deleteAccount({ email: state.user.email, password });
        closeModal();
        state.user = null;
        state.plan = null;
        toast("Conta e dados excluídos.", "success");
        navigate("login");
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = "Excluir definitivamente";
      }
    });
  }

  // Renderiza uma tela com barra superior (nome + ajuda) e, quando aplicável,
  // a barra de navegação inferior.
  function renderScreen(innerHtml, { nav = true, active = "", help = "" } = {}) {
    app().innerHTML =
      topBar() +
      `<div class="screen has-topbar ${nav ? "" : "no-nav"}">${innerHtml}</div>` +
      (nav ? navBar(active) : "");
    const hb = qs("#help-btn");
    if (hb) hb.addEventListener("click", () => openHelp(help || active || "home"));
  }

  function topBar() {
    return `<header class="top-bar glass">
      <span class="tb-spacer"></span>
      <div class="tb-brand"><span class="grad-text">SÉRIE KILLER</span><span class="tb-sub">by Luiz Pires</span></div>
      <button class="help-btn" id="help-btn" aria-label="Ajuda" title="Ajuda">?</button>
    </header>`;
  }

  // Ícones de linha (estilo Lucide) — herdam a cor via currentColor,
  // então ficam brancos no tema escuro e pretos no tema claro.
  const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h3v-6h6v6h3a1 1 0 0 0 1-1V9.5"/></svg>`,
    treinos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8v8M8 6v12M16 6v12M20 8v8M8 12h8"/></svg>`,
    evolucao: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4M4 20h16"/><polyline points="7 14 11 10 14 13 20 6.5"/><polyline points="20 10 20 6.5 16.5 6.5"/></svg>`,
    agenda: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3"/></svg>`,
    perfil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`,
    criar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 3.5V6h8V3.5"/><path d="M12 10.5v6M9 13.5h6"/></svg>`,
    alunos: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.6"/><path d="M17.5 20a5.5 5.5 0 0 0-3-4.9"/></svg>`
  };

  function navBar(active) {
    const prof = state.user && state.user.role === "professor";
    const items = prof
      ? [
          { key: "home", label: "Home" },
          { key: "alunos", label: "Alunos" },
          { key: "criar", label: "Criar treino" },
          { key: "evolucao", label: "Evolução" },
          { key: "perfil", label: "Perfil" }
        ]
      : [
          { key: "home", label: "Home" },
          { key: "treinos", label: "Treinos" },
          { key: "evolucao", label: "Evolução" },
          { key: "agenda", label: "Agenda" },
          { key: "perfil", label: "Perfil" }
        ];
    return `<nav class="bottom-nav">${items
      .map(
        (i) =>
          `<a href="#/${i.key}" class="${active === i.key ? "active" : ""}">
            <span class="nav-ico">${NAV_ICONS[i.key]}</span><span>${i.label}</span></a>`
      )
      .join("")}</nav>`;
  }

  function onlineBadge() {
    const off = !navigator.onLine;
    return `<span class="online-badge"><span class="dot ${off ? "off" : ""}"></span>${
      off ? "Offline: salva na conta ao reconectar" : "Dados salvos na sua conta"
    }</span>`;
  }

  // ======================================================================
  //  VIEWS
  // ======================================================================
  const VIEWS = {};

  // ---- Autenticação (login + cadastro com abas, estilo ELTECH) ----------
  const EYE_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const ROLE_ALUNO_ICON =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`;
  const ROLE_PROF_ICON =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v4.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V11"/><path d="M22 9v5"/></svg>`;

  function renderAuth(activeTab) {
    const rulesHtml = Auth.PASSWORD_RULES.map(
      (r) => `<li data-rule="${r.key}"><span class="mark">✖</span>${esc(r.label)}</li>`
    ).join("");
    const isReg = activeTab === "register";

    app().innerHTML = `
      <div class="auth-wrap">
        <div class="login-logo">
          <div class="login-atleta" role="img" aria-label="Atleta erguendo halteres"></div>
          <h1>SÉRIE KILLER</h1>
          <p>by Luiz Pires</p>
        </div>
        <div class="login-box glass">
          <div class="login-form ${isReg ? "" : "active"}" id="form-login">
            <div class="role-cards" id="role-toggle">
              <button type="button" class="role-card active" data-role="aluno">
                <span class="role-ic">${ROLE_ALUNO_ICON}</span>
                <span class="role-name">Aluno</span>
              </button>
              <button type="button" class="role-card" data-role="professor">
                <span class="role-ic">${ROLE_PROF_ICON}</span>
                <span class="role-name">Professor</span>
              </button>
            </div>
            <div class="form-group"><label>E-mail ou nome</label>
              <input class="form-input" id="l-email" type="text" autocomplete="username" placeholder="voce@email.com ou seu nome" /></div>
            <div class="form-group"><label>Senha</label>
              <div class="pass-wrap">
                <input class="form-input" id="l-pass" type="password" autocomplete="current-password" placeholder="Sua senha" />
                <button class="pass-toggle" data-target="l-pass" type="button">${EYE_SVG}</button>
              </div>
            </div>
            <p class="muted small" id="prof-hint" style="display:none;margin:-4px 0 12px">O acesso de professor é liberado pelo administrador do app para o seu e-mail.</p>
            <div class="row between" style="align-items:center; margin-bottom:14px">
              <label class="checkbox-row" style="margin:0"><input type="checkbox" id="l-keep" checked /> Manter conectado</label>
              <button type="button" class="btn-link" id="go-register">Cadastrar</button>
            </div>
            <div class="error-text" id="l-error"></div>
            <button class="btn" id="l-submit">Entrar</button>
          </div>

          <div class="login-form ${isReg ? "active" : ""}" id="form-register">
            <div class="form-group"><label>Nome completo</label>
              <input class="form-input" id="r-name" placeholder="Seu nome" /></div>
            <div class="form-group"><label>E-mail</label>
              <input class="form-input" id="r-email" type="email" placeholder="voce@email.com" /></div>
            <div class="form-group"><label>Senha</label>
              <div class="pass-wrap">
                <input class="form-input" id="r-pass" type="password" placeholder="Crie uma senha forte" />
                <button class="pass-toggle" data-target="r-pass" type="button">${EYE_SVG}</button>
              </div>
              <div class="pw-meter" id="pw-meter"><span></span></div>
              <div class="pw-strength-label muted" id="pw-label">Digite uma senha</div>
              <ul class="pw-checklist" id="pw-checklist">${rulesHtml}</ul>
            </div>
            <div class="form-group"><label>Confirmar senha</label>
              <div class="pass-wrap">
                <input class="form-input" id="r-pass2" type="password" placeholder="Repita a senha" />
                <button class="pass-toggle" data-target="r-pass2" type="button">${EYE_SVG}</button>
              </div>
              <div class="small" id="match-msg" style="margin-top:6px;min-height:1em"></div>
            </div>
            <label class="checkbox-row consent-row" style="margin-bottom:12px">
              <input type="checkbox" id="r-consent" />
              <span>Li e aceito o <button type="button" class="btn-link inline privacy-link">Aviso de Privacidade</button>, inclusive o uso dos meus dados de saúde e medidas para acompanhar meus treinos.</span>
            </label>
            <div class="row" style="justify-content:flex-end; margin-bottom:12px">
              <button type="button" class="btn-link" id="go-login">Entrar</button>
            </div>
            <div class="error-text" id="r-error"></div>
            <button class="btn" id="r-submit" disabled>Criar conta</button>
          </div>
        </div>
        <button type="button" class="btn-link privacy-link auth-privacy">Aviso de Privacidade</button>
      </div>`;

    bindPasswordToggles();
    qsa(".privacy-link").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); openPrivacy(); }));

    // Alternância Entrar/Cadastrar por um único link (sem recarregar)
    function showAuthTab(target) {
      qs("#form-login").classList.toggle("active", target === "login");
      qs("#form-register").classList.toggle("active", target === "register");
      if (location.hash !== "#/" + target) history.replaceState(null, "", "#/" + target);
    }
    qs("#go-register").addEventListener("click", () => showAuthTab("register"));
    qs("#go-login").addEventListener("click", () => showAuthTab("login"));

    bindLogin();
    bindRegister();
  }

  function bindLogin() {
    let loginRole = "aluno";
    qsa(".role-card").forEach((b) =>
      b.addEventListener("click", () => {
        loginRole = b.dataset.role;
        qsa(".role-card").forEach((o) => o.classList.toggle("active", o === b));
        qs("#prof-hint").style.display = loginRole === "professor" ? "" : "none";
      })
    );

    async function doLogin() {
      const email = qs("#l-email").value;
      const password = qs("#l-pass").value;
      const keep = qs("#l-keep").checked;
      const err = qs("#l-error");
      const btn = qs("#l-submit");
      err.textContent = "";
      btn.disabled = true;
      btn.textContent = "Entrando…";
      try {
        state.user = await Auth.login({ email, password, keep, role: loginRole });
        toast("Bem-vindo, " + state.user.name.split(" ")[0] + "!", "success");
        navigate("home");
        afterLoginSync();
        maybeShowInstall();
      } catch (e) {
        err.textContent = e.message;
      } finally {
        if (document.body.contains(btn)) { btn.disabled = false; btn.textContent = "Entrar"; }
      }
    }
    qs("#l-submit").addEventListener("click", doLogin);
  }

  function bindRegister() {
    const passEl = qs("#r-pass");
    const pass2El = qs("#r-pass2");
    const submit = qs("#r-submit");

    function refresh() {
      const val = passEl.value;
      const { results, valid } = Auth.checkPassword(val);
      results.forEach((r) => {
        const li = qs(`#pw-checklist li[data-rule="${r.key}"]`);
        if (li) {
          li.classList.toggle("ok", r.ok);
          qs(".mark", li).textContent = r.ok ? "✔" : "✖";
        }
      });
      const strength = Auth.passwordStrength(val);
      qs("#pw-meter").className = "pw-meter " + strength.className;
      qs("#pw-label").textContent = val ? "Força: " + strength.label : "Digite uma senha";

      const match = pass2El.value.length > 0 && pass2El.value === val;
      const matchMsg = qs("#match-msg");
      if (!pass2El.value) matchMsg.textContent = "";
      else {
        matchMsg.textContent = match ? "✔ As senhas coincidem" : "✖ As senhas são diferentes";
        matchMsg.style.color = match ? "var(--success)" : "var(--danger)";
      }
      submit.disabled = !(valid && match && qs("#r-name").value.trim() && Auth.isValidEmail(qs("#r-email").value) && qs("#r-consent").checked);
    }

    [passEl, pass2El, qs("#r-name"), qs("#r-email")].forEach((el) =>
      el.addEventListener("input", refresh)
    );
    qs("#r-consent").addEventListener("change", refresh);

    submit.addEventListener("click", async () => {
      const err = qs("#r-error");
      err.textContent = "";
      submit.disabled = true;
      submit.textContent = "Criando conta…";
      try {
        const user = await Auth.register({
          name: qs("#r-name").value,
          email: qs("#r-email").value,
          password: passEl.value,
          consent: qs("#r-consent").checked
        });
        Auth.setSession(user.email, true);
        state.user = user;
        toast("Conta criada com sucesso!", "success");
        navigate("home");
        afterLoginSync();
        maybeShowInstall();
      } catch (e) {
        err.textContent = e.message;
        if (document.body.contains(submit)) { submit.disabled = false; submit.textContent = "Criar conta"; }
      }
    });
  }

  VIEWS.login = async function () { renderAuth("login"); };
  VIEWS.register = async function () { renderAuth("register"); };

  // ---- Home (somente data/hora + saudação + nome) -----------------------
  VIEWS.home = async function () {
    const first = state.user.name;
    const bsb = localNow();
    const greet = bsb.hour < 12 ? "Bom dia" : bsb.hour < 18 ? "Boa tarde" : "Boa noite";
    const isProf = state.user && state.user.role === "professor";
    const panels = isProf ? await professorHomePanels() : "";
    renderScreen(
      `
      <div class="top-header">
        <div>
          <div class="muted small" id="home-clock">${bsb.dateStr}</div>
          <div class="home-greet">${greet},</div>
          <h1 class="home-name">${esc(first)}</h1>
        </div>
      </div>
      ${panels}`,
      { active: "home" }
    );
    startHomeClock();
    if (isProf) bindProfessorHome();
  };

  // Painéis informativos da home do professor (alunos + exercícios).
  async function professorHomePanels() {
    const email = state.user.email;
    const students = await DB.getAllByIndex("students", "owner", email);
    const workouts = await DB.getAllByIndex("workouts", "owner", email);
    const exlib = await loadExLib();

    const total = students.length;
    const male = students.filter((s) => (s.data && s.data.sexo) === "Masculino").length;
    const female = students.filter((s) => (s.data && s.data.sexo) === "Feminino").length;
    const withWorkout = new Set(workouts.map((w) => w.studentId).filter(Boolean)).size;

    const usersIco = NAV_ICONS.alunos;
    const dumbIco = NAV_ICONS.treinos;

    const alunosPanel = `
      <div class="card glass home-panel">
        <div class="hp-head">
          <div class="hp-title"><span class="hp-ico">${usersIco}</span>Alunos</div>
          <a class="hp-link" href="#/alunos">Ver todos ›</a>
        </div>
        <div class="stat-row">
          <div class="stat-big">
            <div class="sb-num">${total}</div>
            <div class="sb-lbl">Alunos</div>
          </div>
          <div class="stat-mini-grid">
            <div class="stat-mini"><div class="sm-num">${male}</div><div class="sm-lbl">Masculino</div></div>
            <div class="stat-mini"><div class="sm-num">${female}</div><div class="sm-lbl">Feminino</div></div>
            <div class="stat-mini"><div class="sm-num">${withWorkout}</div><div class="sm-lbl">Com treino</div></div>
          </div>
        </div>
        ${total === 0 ? `<p class="muted small" style="margin:12px 2px 0">Nenhum aluno cadastrado ainda. Toque em <b>Ver todos</b> para adicionar.</p>` : ""}
      </div>`;

    const exItems = exlib.length
      ? exlib
          .map((it, i) => {
            const has = !!(it.video && it.video.trim());
            return `
        <div class="mini-ex">
          <span class="me-name">${esc(it.name)}</span>
          ${has
            ? `<button class="me-play" data-vid="${i}" aria-label="Ver vídeo de ${esc(it.name)}">${PLAY_SVG}</button>`
            : `<span class="me-novid">sem vídeo</span>`}
        </div>`;
          })
          .join("")
      : `<p class="muted small" style="margin:4px 2px">Nenhum exercício cadastrado. Cadastre em <b>Perfil → Cadastrar exercício</b>.</p>`;

    const withVideo = exlib.filter((it) => it.video && it.video.trim()).length;
    const exPanel = `
      <div class="card glass home-panel">
        <div class="hp-head">
          <div class="hp-title"><span class="hp-ico">${dumbIco}</span>Exercícios</div>
          <a class="hp-link" href="#/exercicios">Cadastrar ›</a>
        </div>
        <div class="stat-row" style="margin-bottom:12px">
          <div class="stat-big">
            <div class="sb-num">${exlib.length}</div>
            <div class="sb-lbl">Cadastrados</div>
          </div>
          <div class="stat-mini-grid" style="grid-template-columns:repeat(2,1fr)">
            <div class="stat-mini"><div class="sm-num">${withVideo}</div><div class="sm-lbl">Com vídeo</div></div>
            <div class="stat-mini"><div class="sm-num">${exlib.length - withVideo}</div><div class="sm-lbl">Sem vídeo</div></div>
          </div>
        </div>
        <div class="mini-ex-list">${exItems}</div>
      </div>`;

    // Guarda a lista para o handler dos botões de vídeo.
    home_exlib = exlib;
    return alunosPanel + exPanel;
  }

  let home_exlib = [];
  function bindProfessorHome() {
    qsa(".me-play[data-vid]").forEach((b) =>
      b.addEventListener("click", () => {
        const it = home_exlib[parseInt(b.dataset.vid, 10)];
        if (it) openExerciseVideo(it.name, it.video);
      })
    );
  }

  // Converte um link do YouTube para o formato embed (para tocar dentro do app).
  function ytEmbed(url) {
    const m = (url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/))([\w-]{11})/);
    return m ? "https://www.youtube.com/embed/" + m[1] : null;
  }

  function openExerciseVideo(name, url) {
    const embed = ytEmbed(url);
    const body = embed
      ? `<div class="video-wrap"><iframe src="${embed}" title="${esc(name)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`
      : `<p class="muted">Não foi possível incorporar este vídeo aqui. Toque em <b>Abrir no navegador</b> abaixo.</p>`;
    const openBtn = url
      ? `<a class="btn secondary" href="${esc(url)}" target="_blank" rel="noopener">Abrir no navegador</a>`
      : "";
    modal(`
      <div class="row between" style="margin-bottom:10px"><h2 style="margin:0">${esc(name)}</h2><button class="modal-x" id="vid-x" aria-label="Fechar">×</button></div>
      ${body}
      <div class="stack" style="margin-top:12px">${openBtn}<button class="btn" id="vid-ok">Fechar</button></div>`);
    qs("#vid-x").addEventListener("click", closeModal);
    qs("#vid-ok").addEventListener("click", closeModal);
  }

  // ---- Treinos (um card por treino/tipo) --------------------------------
  VIEWS.treinos = async function () {
    await loadPlan();
    const types = (state.plan && state.plan.types) || [];
    if (!types.length) {
      renderScreen(
        `<h1>Treinos</h1>${emptyState("🏋️", "Sem treino ainda", "Seu personal ainda não importou o treino. Ele envia a planilha e você importa em Perfil → Área do Professor.")}`,
        { active: "treinos" }
      );
      return;
    }
    const cards = types
      .map(
        (tp, i) => `
        <div class="card tap prof-card" data-i="${i}">
          <div>
            <h3>${esc(tp.name)}</h3>
            <div class="muted small">${tp.exercises.length} exercícios</div>
          </div>
          <span class="chev">›</span>
        </div>`
      )
      .join("");
    renderScreen(`<h1>Treinos</h1>${cards}`, { active: "treinos" });
    qsa(".card[data-i]").forEach((c) =>
      c.addEventListener("click", () => navigate("workout/" + c.dataset.i))
    );
  };

  // ---- Execução do treino -----------------------------------------------
  VIEWS.workout = async function (params) {
    await loadPlan();
    const idx = parseInt(params[0], 10);
    const tp = state.plan && state.plan.types && state.plan.types[idx];
    if (!tp) return navigate("treinos");
    await loadLogs();

    const exCards = tp.exercises
      .map((ex) => {
        const w = getWeight(tp.name, ex.name);
        return `
        <div class="card ex-card">
          <div class="ex-head">
            <div>
              <h3>${esc(ex.name)}</h3>
              <div class="ex-meta">
                <span class="pill">${ex.sets} × ${esc(ex.reps)}</span>
                <span class="pill info">⏱ ${ex.rest}s</span>
              </div>
              ${ex.video ? `<button class="btn secondary xs play-btn" data-video="${esc(ex.video)}" data-title="${esc(ex.name)}">▶ Ver vídeo</button>` : ""}
            </div>
            <div class="weight-box">
              <label>Peso (kg)</label>
              <input class="w-input" type="number" inputmode="decimal" data-ex="${esc(ex.name)}" value="${w == null ? "" : w}" placeholder="0" />
            </div>
          </div>
          ${ex.obs ? `<p class="ex-obs">📝 ${esc(ex.obs)}</p>` : ""}
        </div>`;
      })
      .join("");

    renderScreen(
      `
      <div class="top-header">
        <button class="btn sm back-green" id="back">← Treinos</button>
      </div>
      <div class="wk-title">
        <h1>${esc(tp.name)}</h1>
        <div class="wk-timer">
          <span class="wk-time" id="wk-time">00:00</span>
          <button class="btn xs" id="wk-toggle">Começar</button>
        </div>
      </div>
      ${exCards}`,
      { nav: true, active: "treinos", help: "workout" }
    );

    qs("#back").addEventListener("click", () => navigate("treinos"));
    qsa(".w-input").forEach((inp) =>
      inp.addEventListener("change", () => saveWeight(tp.name, inp.dataset.ex, inp.value))
    );
    qsa(".play-btn").forEach((b) =>
      b.addEventListener("click", () => openVideo(b.dataset.video, b.dataset.title))
    );
    setupWorkoutTimer(tp);
  };

  function fmtDuration(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }
  function localDateISO(d) {
    d = d || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function setupWorkoutTimer(tp) {
    const timeEl = qs("#wk-time");
    const toggle = qs("#wk-toggle");
    if (!toggle) return;
    const isActive = () => state.activeWorkout && state.activeWorkout.typeName === tp.name;
    const tick = () => {
      if (!isActive()) return;
      const s = (Date.now() - state.activeWorkout.startMs) / 1000;
      if (timeEl) timeEl.textContent = fmtDuration(s);
    };
    const setRunning = () => {
      toggle.textContent = "Finalizar";
      toggle.classList.add("danger");
      tick();
      if (wkInterval) clearInterval(wkInterval);
      wkInterval = setInterval(tick, 1000);
    };
    if (isActive()) setRunning();
    else { timeEl.textContent = "00:00"; toggle.textContent = "Começar"; toggle.classList.remove("danger"); }

    toggle.addEventListener("click", () => {
      if (!isActive()) {
        state.activeWorkout = { typeName: tp.name, startMs: Date.now() };
        setRunning();
      } else {
        confirmModal(
          "Finalizar treino?",
          "Deseja finalizar e salvar o tempo deste treino?",
          async () => {
            const durationSec = Math.floor((Date.now() - state.activeWorkout.startMs) / 1000);
            if (wkInterval) { clearInterval(wkInterval); wkInterval = null; }
            state.activeWorkout = null;
            await saveSession(tp, durationSec);
            toast("Treino finalizado! ⏱ " + fmtDuration(durationSec), "success");
            navigate("agenda");
          },
          "Finalizar"
        );
      }
    });
  }

  async function saveSession(tp, durationSec) {
    await loadLogs();
    const date = localDateISO();
    const exercises = tp.exercises.map((ex) => ({
      name: ex.name, sets: ex.sets, reps: ex.reps, weight: getWeight(tp.name, ex.name)
    }));
    const rec = {
      id: `${state.user.email}|${date}|${tp.name}|${Date.now()}`,
      owner: state.user.email,
      date,
      type: tp.name,
      durationSec,
      exercises,
      finishedAt: new Date().toISOString()
    };
    await DB.put("history", rec);
  }

  // Vídeo do exercício (YouTube) — abre embutido num modal.
  function ytId(url) {
    const m = String(url || "").match(
      /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/))([A-Za-z0-9_-]{6,})/
    );
    return m ? m[1] : null;
  }
  function openVideo(url, title) {
    const id = ytId(url);
    if (!id) { window.open(url, "_blank", "noopener"); return; }
    modal(`
      <h2 style="margin-bottom:12px">${esc(title || "Vídeo")}</h2>
      <div class="video-wrap"><iframe src="https://www.youtube.com/embed/${id}" title="${esc(title || "")}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>
      <button class="btn" style="margin-top:14px" id="vid-ok">Fechar</button>`);
    qs("#vid-ok").addEventListener("click", closeModal);
  }

  function renderExercise(weekNum, dayKey, ex, exi) {
    let sets = "";
    for (let s = 0; s < ex.sets; s++) {
      const log = getLog(weekNum, dayKey, exi, s);
      const weight = log && log.weight != null ? log.weight : "";
      const reps = log && log.reps != null ? log.reps : ex.reps.replace(/\D/g, "") || "";
      const done = log && log.done;
      sets += `
        <div class="set-row" data-set="${s}">
          <span class="set-n">${s + 1}ª</span>
          <div class="field-mini">
            <label>Peso (kg)</label>
            <div class="stepper">
              <button data-act="w-" type="button">−</button>
              <input class="w-input" type="number" inputmode="decimal" value="${weight}" placeholder="0" />
              <button data-act="w+" type="button">+</button>
            </div>
          </div>
          <div class="field-mini">
            <label>Reps</label>
            <div class="stepper">
              <button data-act="r-" type="button">−</button>
              <input class="r-input" type="number" inputmode="numeric" value="${reps}" placeholder="${esc(ex.reps)}" />
              <button data-act="r+" type="button">+</button>
            </div>
          </div>
          <button class="check-btn ${done ? "done" : ""}" data-act="check" title="Concluir série">✔</button>
        </div>`;
    }
    return `
      <div class="card ex-card" data-exi="${exi}">
        <div class="ex-head">
          <div>
            <h3>${esc(ex.name)}</h3>
            <div class="ex-meta">
              <span class="pill">${ex.sets} × ${esc(ex.reps)}</span>
              <span class="pill info">⏱ ${ex.rest}s descanso</span>
            </div>
          </div>
        </div>
        ${ex.obs ? `<p class="muted small">📝 ${esc(ex.obs)}</p>` : ""}
        ${sets}
      </div>`;
  }

  function bindExerciseCard(card, weekNum, dayKey, day) {
    const exi = parseInt(card.dataset.exi, 10);
    const ex = day.exercises[exi];

    qsa(".set-row", card).forEach((row) => {
      const setIdx = parseInt(row.dataset.set, 10);
      const wInput = qs(".w-input", row);
      const rInput = qs(".r-input", row);
      const checkBtn = qs(".check-btn", row);

      function save(done) {
        saveLog(weekNum, dayKey, exi, setIdx, ex.name, {
          weight: wInput.value === "" ? null : parseFloat(wInput.value),
          reps: rInput.value === "" ? null : parseInt(rInput.value, 10),
          done: done != null ? done : checkBtn.classList.contains("done")
        });
      }

      qsa("[data-act]", row).forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.dataset.act;
          if (act === "w-") wInput.value = Math.max(0, (parseFloat(wInput.value) || 0) - WEIGHT_STEP);
          else if (act === "w+") wInput.value = (parseFloat(wInput.value) || 0) + WEIGHT_STEP;
          else if (act === "r-") rInput.value = Math.max(0, (parseInt(rInput.value, 10) || 0) - 1);
          else if (act === "r+") rInput.value = (parseInt(rInput.value, 10) || 0) + 1;
          else if (act === "check") {
            const nowDone = !checkBtn.classList.contains("done");
            checkBtn.classList.toggle("done", nowDone);
            save(nowDone);
            updateWorkoutProgress(weekNum, day);
            if (nowDone) startTimer(ex.rest);
            return;
          }
          save();
        });
      });

      wInput.addEventListener("change", () => save());
      rInput.addEventListener("change", () => save());
    });
  }

  function updateWorkoutProgress(weekNum, day) {
    const prog = dayProgress(weekNum, day);
    const bar = qs("#w-progress");
    const label = qs("#w-progress-label");
    if (bar) bar.style.width = prog + "%";
    if (label) label.textContent = prog + "% concluído";
  }

  // ---- Cronômetro --------------------------------------------------------
  let timerInterval = null;
  let timerRemaining = 0;
  function startTimer(seconds) {
    stopTimer();
    timerRemaining = seconds;
    renderTimer();
    timerInterval = setInterval(() => {
      timerRemaining--;
      renderTimer();
      if (timerRemaining <= 0) {
        stopTimer();
        beep();
        toast("Descanso concluído! Próxima série 💪");
      }
    }, 1000);
  }
  function stopTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    timerRemaining = 0;
    renderTimer();
  }
  function renderTimer() {
    const d = qs("#timer-display");
    if (!d) return;
    const m = String(Math.floor(Math.max(0, timerRemaining) / 60)).padStart(2, "0");
    const s = String(Math.max(0, timerRemaining) % 60).padStart(2, "0");
    d.textContent = `${m}:${s}`;
    d.style.color = timerRemaining > 0 && timerRemaining <= 5 ? "var(--warn)" : "var(--text)";
  }

  // ---- Evolução -----------------------------------------------------------
  // Aluno: aba "Resumo" (frequência, tempo, sequência, recordes) e aba "Cargas"
  // (carga de cada exercício ao longo do tempo). Tudo vem do histórico de treinos
  // finalizados (store "history"), que já guarda a carga usada em cada exercício.
  // Professor: em breve (acompanhar a evolução dos alunos).
  VIEWS.evolucao = async function () {
    if (state.user && state.user.role === "professor") {
      renderScreen(
        `<h1>Evolução</h1>${emptyState("📈", "Em breve", "Aqui você vai acompanhar a evolução dos seus alunos: frequência, cargas e recordes.")}`,
        { active: "evolucao", help: "evolucaoProf" }
      );
      return;
    }
    const tab = ["cargas", "corpo"].includes(state.evoTab) ? state.evoTab : "resumo";
    const chip = (key, label) =>
      `<button class="chip ${tab === key ? "active" : ""}" data-tab="${key}" role="tab" aria-selected="${tab === key}">${label}</button>`;
    const tabs = `<div class="day-chips" role="tablist">${chip("resumo", "Resumo")}${chip("cargas", "Cargas")}${chip("corpo", "Corpo")}</div>`;
    const bindTabs = () =>
      qsa("[data-tab]").forEach((b) =>
        b.addEventListener("click", () => { state.evoTab = b.dataset.tab; VIEWS.evolucao(); })
      );

    if (tab === "corpo") {
      const ms = await loadMeasures();
      renderScreen(`<h1>Evolução</h1>${tabs}${evoCorpoHTML(ms)}`, { active: "evolucao" });
      bindTabs();
      bindCorpo(ms);
      return;
    }

    const sessions = await DB.getAllByIndex("history", "owner", state.user.email);
    const a = analyzeHistory(sessions);
    const noData = emptyState("📈", "Sem treinos ainda", "Finalize seu primeiro treino para ver aqui sua frequência, suas cargas e seus recordes.");
    renderScreen(
      `<h1>Evolução</h1>${tabs}${!a.list.length ? noData : tab === "cargas" ? evoCargasHTML(a) : evoResumoHTML(a)}`,
      { active: "evolucao" }
    );
    bindTabs();
    if (!a.list.length) return;
    if (tab === "resumo") {
      drawBarChart(qs("#evo-weeks"), evoWeekData(a), "Treinos por semana nas últimas 12 semanas");
    } else {
      qsa("[data-ex]").forEach((c) =>
        c.addEventListener("click", () => openExerciseEvolution(a.exercises[+c.dataset.ex]))
      );
    }
  };

  const EVO_MILESTONES = [1, 5, 10, 25, 50, 75, 100, 150, 200, 300, 400, 500];

  function isoToDate(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); }
  function fmtBR(iso) { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; }
  function fmtShort(iso) { const [, m, d] = iso.split("-"); return `${d}/${m}`; }
  function fmtMonthYear(iso) { const [y, m] = iso.split("-"); return `${m}/${y}`; }
  function addDaysISO(iso, n) { const d = isoToDate(iso); d.setDate(d.getDate() + n); return localDateISO(d); }
  // Semana começando na segunda-feira.
  function weekStartISO(iso) { const d = isoToDate(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return localDateISO(d); }
  function fmtNum(n) { return (Math.round(n * 10) / 10).toLocaleString("pt-BR"); }
  function fmtKg(n) { return `${fmtNum(n)} kg`; }
  function fmtHoursMin(sec) {
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
  }
  // "10-12" -> 10 ; "4" -> 4 ; "" -> 0
  function firstNum(v) { const m = String(v == null ? "" : v).match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(",", ".")) : 0; }

  // Ordena o histórico e monta, por exercício, a série de cargas (um ponto por dia,
  // com a maior carga do dia) e a lista de recordes pessoais (carga acima da melhor anterior).
  function analyzeHistory(sessions) {
    const list = (sessions || [])
      .filter((s) => s && /^\d{4}-\d{2}-\d{2}$/.test(s.date || ""))
      .sort((p, q) =>
        p.date === q.date ? String(p.finishedAt || "").localeCompare(String(q.finishedAt || "")) : p.date < q.date ? -1 : 1
      );
    const byName = new Map();
    const prs = [];
    list.forEach((s) => {
      (s.exercises || []).forEach((ex) => {
        const w = typeof ex.weight === "number" && isFinite(ex.weight) && ex.weight > 0 ? ex.weight : null;
        const name = String(ex.name || "").trim();
        if (w == null || !name) return;
        const key = name.toLowerCase();
        let e = byName.get(key);
        if (!e) { e = { name, points: [], best: null }; byName.set(key, e); }
        const volume = firstNum(ex.sets) * firstNum(ex.reps) * w;
        let pt = e.points[e.points.length - 1];
        if (pt && pt.date === s.date) {
          pt.weight = Math.max(pt.weight, w);
          pt.volume = Math.max(pt.volume, volume);
        } else {
          pt = { date: s.date, weight: w, volume, pr: false };
          e.points.push(pt);
        }
        if (e.best != null && w > e.best) {
          prs.push({ date: s.date, name, weight: w, delta: w - e.best });
          pt.pr = true;
        }
        if (e.best == null || w > e.best) e.best = w;
      });
    });
    return { list, exercises: [...byName.values()], prs };
  }

  // Semanas seguidas com pelo menos 1 treino. A semana atual ainda sem treino não quebra a sequência.
  function evoWeekStreak(list, todayISO) {
    const weeks = new Set(list.map((s) => weekStartISO(s.date)));
    let cur = weekStartISO(todayISO);
    if (!weeks.has(cur)) cur = addDaysISO(cur, -7);
    let n = 0;
    while (weeks.has(cur)) { n++; cur = addDaysISO(cur, -7); }
    return n;
  }

  function evoWeekData(a) {
    const counts = {};
    a.list.forEach((s) => { const w = weekStartISO(s.date); counts[w] = (counts[w] || 0) + 1; });
    const cur = weekStartISO(localDateISO());
    const out = [];
    for (let i = 11; i >= 0; i--) {
      const w = addDaysISO(cur, -7 * i);
      const v = counts[w] || 0;
      out.push({
        label: i === 0 ? "Esta" : fmtShort(w),
        value: v,
        showLabel: i % 3 === 0,
        tip: `<b>${v} treino${v === 1 ? "" : "s"}</b><br>${fmtShort(w)} a ${fmtShort(addDaysISO(w, 6))}`
      });
    }
    return out;
  }

  function evoFeed(a) {
    const ev = a.prs.map((p) => ({
      date: p.date, ico: "🏆", title: `Novo recorde: ${esc(p.name)}`,
      val: `${fmtKg(p.weight)} <span class="muted">(+${fmtKg(p.delta)})</span>`
    }));
    a.list.forEach((s, i) => {
      if (EVO_MILESTONES.includes(i + 1))
        ev.push({ date: s.date, ico: "🎯", title: i === 0 ? "Primeiro treino concluído" : `${i + 1}º treino concluído`, val: "" });
    });
    ev.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
    return ev.slice(0, 6);
  }

  function evoResumoHTML(a) {
    const today = localDateISO();
    const ym = today.slice(0, 7);
    const month = a.list.filter((s) => s.date.startsWith(ym));
    const monthSec = month.reduce((t, s) => t + (s.durationSec || 0), 0);
    const totalSec = a.list.reduce((t, s) => t + (s.durationSec || 0), 0);
    const prsMonth = a.prs.filter((p) => p.date.startsWith(ym)).length;
    const streak = evoWeekStreak(a.list, today);
    const stat = (num, lbl, hero) =>
      `<div class="evo-stat${hero ? " hero" : ""}"><div class="es-num">${num}</div><div class="es-lbl">${lbl}</div></div>`;
    const feed = evoFeed(a)
      .map(
        (e) => `
        <div class="evo-feed-row">
          <span class="ef-ico" aria-hidden="true">${e.ico}</span>
          <div class="ef-main"><div class="ef-title">${e.title}</div><div class="ef-date">${fmtBR(e.date)}</div></div>
          ${e.val ? `<div class="ef-val">${e.val}</div>` : ""}
        </div>`
      )
      .join("");
    return `
      <div class="evo-stats">
        ${stat(month.length, "Treinos no mês", true)}
        ${stat(fmtHoursMin(monthSec), "Tempo no mês")}
        ${stat(`${streak} 🔥`, streak === 1 ? "Semana seguida" : "Semanas seguidas")}
        ${stat(prsMonth, prsMonth === 1 ? "Recorde no mês" : "Recordes no mês")}
      </div>
      <div class="card">
        <h3>Treinos por semana</h3>
        <p class="muted small" style="margin:2px 0 10px">Últimas 12 semanas · toque numa barra</p>
        <div class="chart" id="evo-weeks"></div>
      </div>
      <div class="card">
        <h3>Conquistas recentes</h3>
        ${feed || `<p class="muted small">Registre o peso dos exercícios para ganhar recordes.</p>`}
      </div>
      <p class="muted small center">${a.list.length} treino(s) no total · ${fmtHoursMin(totalSec)} treinando</p>`;
  }

  function evoSpark(points) {
    const W = 64, H = 26, p = 3;
    if (points.length < 2) return `<svg class="ee-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><circle cx="${W / 2}" cy="${H / 2}" r="3"/></svg>`;
    const ws = points.map((q) => q.weight);
    const lo = Math.min(...ws), hi = Math.max(...ws);
    const pts = points
      .map((q, i) => {
        const x = p + ((W - 2 * p) * i) / (points.length - 1);
        const y = hi === lo ? H / 2 : p + (H - 2 * p) * (1 - (q.weight - lo) / (hi - lo));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    return `<svg class="ee-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}"/></svg>`;
  }

  function evoCargasHTML(a) {
    if (!a.exercises.length)
      return emptyState("⚖️", "Sem cargas registradas", "Durante o treino, digite no campo Peso a carga usada em cada exercício. Ao finalizar, ela aparece aqui.");
    const order = a.exercises
      .map((e, i) => ({ e, i }))
      .sort((p, q) => {
        const dp = p.e.points[p.e.points.length - 1].date, dq = q.e.points[q.e.points.length - 1].date;
        return dp === dq ? p.e.name.localeCompare(q.e.name, "pt-BR") : dp < dq ? 1 : -1;
      });
    const rows = order
      .map(({ e, i }) => {
        const first = e.points[0], last = e.points[e.points.length - 1];
        const d = last.weight - first.weight;
        let sub;
        if (e.points.length === 1) sub = `1 registro · ${fmtShort(last.date)}`;
        else if (d > 0) sub = `<span class="ee-up"><span class="arr">▲</span> +${fmtKg(d)}</span> desde ${fmtMonthYear(first.date)}`;
        else if (d < 0) sub = `▼ −${fmtKg(-d)} desde ${fmtMonthYear(first.date)}`;
        else sub = `= mesma carga desde ${fmtMonthYear(first.date)}`;
        if (e.best > last.weight) sub += ` · recorde ${fmtKg(e.best)}`;
        return `
        <div class="card tap evo-ex" data-ex="${i}" role="button" tabindex="0">
          ${evoSpark(e.points)}
          <div class="ee-main"><div class="ee-name">${esc(e.name)}</div><div class="ee-sub">${sub}</div></div>
          <div class="ee-load">${fmtKg(last.weight)}</div>
        </div>`;
      })
      .join("");
    return `<p class="muted small" style="margin:0 0 12px">Carga atual de cada exercício. Toque para ver o gráfico.</p>${rows}`;
  }

  function openExerciseEvolution(e) {
    if (!e) return;
    const last = e.points[e.points.length - 1];
    const rows = e.points
      .slice()
      .reverse()
      .map(
        (p) => `<div class="evo-tr"><span>${fmtBR(p.date)}</span><span class="mono">${fmtKg(p.weight)}${p.pr ? " 🏆" : ""}</span><span class="mono">${p.volume ? fmtKg(p.volume) : "—"}</span></div>`
      )
      .join("");
    modal(`
      <div class="row between" style="margin-bottom:6px"><h2 style="margin:0">${esc(e.name)}</h2><button class="modal-x" id="ee-x" aria-label="Fechar">×</button></div>
      <p class="muted small">Atual <b>${fmtKg(last.weight)}</b> · Recorde <b>${fmtKg(e.best)}</b> · ${e.points.length} registro(s)</p>
      <div class="chart" id="ee-chart" style="margin:14px 0 4px"></div>
      <h3 style="margin:16px 0 4px">Histórico</h3>
      <div class="evo-table"><div class="evo-tr evo-th"><span>Data</span><span>Carga</span><span>Volume</span></div>${rows}</div>
      <p class="muted small" style="margin-top:8px">Volume = séries × repetições × carga.</p>
      <button class="btn" id="ee-ok" style="margin-top:12px">Fechar</button>`);
    qs("#ee-x").addEventListener("click", closeModal);
    qs("#ee-ok").addEventListener("click", closeModal);
    drawLineChart(qs("#ee-chart"), e.points, `Carga de ${e.name} ao longo do tempo`);
  }

  // ---- Evolução: Corpo (avaliações datadas) --------------------------------
  // Cada avaliação é um registro na store "measures" (já sincronizada com a nuvem):
  // { id, owner, date, values: { peso: 82.5, circ_cintura: 90, ... }, source: "ficha"|"manual" }.
  // Os campos são os mesmos da ficha (Excel.STUDENT_SCHEMA).
  let bodyFieldsCache = null;
  function bodyFields() {
    if (bodyFieldsCache) return bodyFieldsCache;
    const out = [{ key: "peso", label: "Peso", unit: "kg", group: "Peso" }];
    Excel.STUDENT_SCHEMA.forEach((sec) => {
      if (sec.subsections)
        sec.subsections.forEach((sub) =>
          sub.fields.forEach((f) => out.push({ key: f.key, label: f.label.replace(" (dobra)", ""), unit: sub.unit || "", group: sub.subtitle }))
        );
      else if (sec.title === "Composição corporal")
        sec.fields.forEach((f) => out.push({ key: f.key, label: f.label, unit: f.unit || "", group: sec.title }));
    });
    return (bodyFieldsCache = out);
  }
  const BODY_GROUPS = ["Circunferências", "Dobras cutâneas", "Composição corporal"];
  function parseMeasure(v) {
    const m = String(v == null ? "" : v).replace(",", ".").match(/\d+(?:\.\d+)?/);
    const n = m ? parseFloat(m[0]) : NaN;
    return isFinite(n) && n > 0 ? n : null;
  }
  function fmtMeasure(v, unit) { return unit ? `${fmtNum(v)} ${unit}` : fmtNum(v); }
  function fmtDelta(d, unit) {
    if (Math.abs(d) < 0.05) return "= sem mudança";
    return d > 0 ? `▲ +${fmtMeasure(d, unit)}` : `▼ −${fmtMeasure(-d, unit)}`;
  }

  // Guarda a avaliação física da ficha importada como uma avaliação datada.
  // O id vem da data de importação: importar de novo cria outra avaliação, e a mesma não duplica.
  async function saveFichaMeasure(fichaRec) {
    if (!fichaRec || !fichaRec.data || !fichaRec.importedAt) return false;
    const values = {};
    bodyFields().forEach((f) => { const n = parseMeasure(fichaRec.data[f.key]); if (n != null) values[f.key] = n; });
    if (!Object.keys(values).length) return false;
    const id = `${state.user.email}|ficha|${fichaRec.importedAt}`;
    if (await DB.get("measures", id)) return false;
    await DB.put("measures", {
      id, owner: state.user.email, date: localDateISO(new Date(fichaRec.importedAt)),
      values, source: "ficha", createdAt: new Date().toISOString()
    });
    return true;
  }

  async function loadMeasures() {
    const email = state.user.email;
    // Uma vez por conta: aproveita a ficha que já existia antes desta versão.
    const flagKey = "measuresSeeded:" + email;
    if (!(await DB.get("settings", flagKey))) {
      try { await saveFichaMeasure(await DB.get("settings", "ficha:" + email)); } catch (e) { console.warn(e); }
      await DB.put("settings", { key: flagKey, owner: email, at: new Date().toISOString() });
    }
    const ms = await DB.getAllByIndex("measures", "owner", email);
    return ms
      .filter((m) => m && /^\d{4}-\d{2}-\d{2}$/.test(m.date || "") && m.values)
      .sort((p, q) => (p.date === q.date ? String(p.createdAt || "").localeCompare(String(q.createdAt || "")) : p.date < q.date ? -1 : 1));
  }

  // Série de um campo: um ponto por avaliação que tem o campo.
  function bodySeries(ms, key) {
    return ms.filter((m) => m.values[key] != null).map((m) => ({ date: m.date, weight: m.values[key], pr: false }));
  }

  function evoCorpoHTML(ms) {
    const addBtn = `<button class="btn sm" id="m-add" style="white-space:nowrap;flex:none">+ Registrar medidas</button>`;
    if (!ms.length)
      return `${emptyState("📏", "Nenhuma avaliação ainda", "Registre seu peso e suas medidas para acompanhar a evolução do corpo. A avaliação da ficha importada do Excel também aparece aqui.")}
        <div class="center">${addBtn}</div>`;

    const fields = bodyFields();
    let pesoCard = "";
    const ps = bodySeries(ms, "peso");
    if (ps.length) {
      const first = ps[0], last = ps[ps.length - 1];
      const sub = ps.length > 1 ? `${fmtDelta(last.weight - first.weight, "kg")} desde ${fmtBR(first.date)}` : `Medido em ${fmtBR(last.date)}`;
      pesoCard = `
        <div class="card">
          <div class="row between"><h3>Peso</h3><span class="ee-load">${fmtMeasure(last.weight, "kg")}</span></div>
          <p class="muted small" style="margin:2px 0 10px">${sub}</p>
          <div class="chart" id="corpo-peso"></div>
        </div>`;
    }

    const groups = BODY_GROUPS.map((g) => {
      const rows = fields
        .filter((f) => f.group === g)
        .map((f) => ({ f, pts: bodySeries(ms, f.key) }))
        .filter((r) => r.pts.length)
        .map(({ f, pts }) => {
          const first = pts[0], last = pts[pts.length - 1];
          const sub = pts.length > 1 ? `${fmtDelta(last.weight - first.weight, f.unit)} desde ${fmtShort(first.date)}` : `1 registro · ${fmtShort(last.date)}`;
          return `
          <div class="body-row" data-field="${f.key}" role="button" tabindex="0">
            ${evoSpark(pts)}
            <div class="ee-main"><div class="ee-name">${esc(f.label)}</div><div class="ee-sub">${sub}</div></div>
            <div class="ee-load">${fmtMeasure(last.weight, f.unit)}</div>
          </div>`;
        })
        .join("");
      return rows ? `<div class="card"><h3>${esc(g)}</h3><div style="margin-top:6px">${rows}</div></div>` : "";
    }).join("");

    const list = ms
      .slice()
      .reverse()
      .map((m, i) => {
        const n = Object.keys(m.values).length;
        return `
        <div class="body-row" data-measure="${ms.length - 1 - i}" role="button" tabindex="0">
          <div class="ee-main"><div class="ee-name">${fmtBR(m.date)}</div><div class="ee-sub">${n} medida${n === 1 ? "" : "s"}${m.values.peso != null ? ` · ${fmtMeasure(m.values.peso, "kg")}` : ""}</div></div>
          <span class="pill">${m.source === "ficha" ? "Ficha" : "Manual"}</span>
          <span class="chev" aria-hidden="true">›</span>
        </div>`;
      })
      .join("");

    return `
      <div class="row between" style="margin:0 0 12px;align-items:center">
        <p class="muted small" style="margin:0">${ms.length} avaliação(ões) · primeira em ${fmtBR(ms[0].date)}</p>
        ${addBtn}
      </div>
      ${pesoCard}
      ${groups}
      <div class="card"><h3>Avaliações</h3><p class="muted small" style="margin:2px 0 6px">Toque para corrigir ou excluir.</p>${list}</div>`;
  }

  function bindCorpo(ms) {
    const add = qs("#m-add");
    if (add) add.addEventListener("click", () => openMeasureForm(null, ms));
    const ps = bodySeries(ms, "peso");
    if (ps.length) drawLineChart(qs("#corpo-peso"), ps, "Peso ao longo do tempo", { fmt: (v) => fmtMeasure(v, "kg"), best: false });
    const act = (el, fn) => {
      el.addEventListener("click", fn);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
    };
    qsa("[data-field]").forEach((r) => act(r, () => openBodyField(bodyFields().find((f) => f.key === r.dataset.field), ms)));
    qsa("[data-measure]").forEach((r) => act(r, () => openMeasureForm(ms[+r.dataset.measure], ms)));
  }

  function openBodyField(f, ms) {
    if (!f) return;
    const pts = bodySeries(ms, f.key);
    if (!pts.length) return;
    const first = pts[0], last = pts[pts.length - 1];
    const rows = pts
      .slice()
      .reverse()
      .map((p, i, arr) => {
        const prev = arr[i + 1];
        return `<div class="evo-tr"><span>${fmtBR(p.date)}</span><span class="mono">${fmtMeasure(p.weight, f.unit)}</span><span class="mono muted">${prev ? fmtDelta(p.weight - prev.weight, f.unit).replace("= sem mudança", "=") : "—"}</span></div>`;
      })
      .join("");
    modal(`
      <div class="row between" style="margin-bottom:6px"><h2 style="margin:0">${esc(f.label)}</h2><button class="modal-x" id="bf-x" aria-label="Fechar">×</button></div>
      <p class="muted small">Atual <b>${fmtMeasure(last.weight, f.unit)}</b>${pts.length > 1 ? ` · ${fmtDelta(last.weight - first.weight, f.unit)} desde ${fmtBR(first.date)}` : ""}</p>
      <div class="chart" id="bf-chart" style="margin:14px 0 4px"></div>
      <h3 style="margin:16px 0 4px">Histórico</h3>
      <div class="evo-table"><div class="evo-tr evo-th"><span>Data</span><span>Valor</span><span>Variação</span></div>${rows}</div>
      <button class="btn" id="bf-ok" style="margin-top:14px">Fechar</button>`);
    qs("#bf-x").addEventListener("click", closeModal);
    qs("#bf-ok").addEventListener("click", closeModal);
    drawLineChart(qs("#bf-chart"), pts, `${f.label} ao longo do tempo`, { fmt: (v) => fmtMeasure(v, f.unit), best: false });
  }

  // Formulário de avaliação: nova (rec = null) ou corrigir/excluir uma existente.
  function openMeasureForm(rec) {
    const today = localDateISO();
    const vals = (rec && rec.values) || {};
    const input = (f) => `
      <div class="form-group m-field"><label for="mf-${f.key}">${esc(f.label)}${f.unit ? ` (${f.unit})` : ""}</label>
        <input class="form-input" id="mf-${f.key}" data-key="${f.key}" type="text" inputmode="decimal" autocomplete="off"
          value="${vals[f.key] != null ? String(vals[f.key]).replace(".", ",") : ""}" placeholder="—" /></div>`;
    const fields = bodyFields();
    const group = (g, open) => {
      const fs = fields.filter((f) => f.group === g);
      const has = fs.some((f) => vals[f.key] != null);
      return `<details class="m-group" ${open || has ? "open" : ""}><summary>${esc(g)}</summary><div class="m-grid">${fs.map(input).join("")}</div></details>`;
    };
    modal(`
      <div class="row between" style="margin-bottom:6px"><h2 style="margin:0">${rec ? "Corrigir avaliação" : "Registrar medidas"}</h2><button class="modal-x" id="mf-x" aria-label="Fechar">×</button></div>
      <p class="muted small">Preencha só o que você mediu. Use vírgula ou ponto nos decimais.</p>
      <div class="m-grid" style="margin-top:12px">
        <div class="form-group m-field"><label for="mf-date">Data</label>
          <input class="form-input" id="mf-date" type="date" value="${esc((rec && rec.date) || today)}" max="${today}" /></div>
        ${input(fields[0])}
      </div>
      ${group("Circunferências", true)}
      ${group("Dobras cutâneas", false)}
      ${group("Composição corporal", false)}
      <div class="error-text" id="mf-error"></div>
      <div class="stack" style="margin-top:12px">
        <button class="btn" id="mf-save">Salvar</button>
        ${rec ? `<button class="btn outline" id="mf-del" style="color:var(--danger)">Excluir avaliação</button>` : ""}
      </div>`, { persistent: true });
    qs("#mf-x").addEventListener("click", closeModal);
    qs("#mf-save").addEventListener("click", async () => {
      const err = qs("#mf-error");
      const date = qs("#mf-date").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { err.textContent = "Escolha a data."; return; }
      if (date > today) { err.textContent = "A data não pode ser no futuro."; return; }
      const values = {};
      let bad = null;
      qsa("[data-key]").forEach((inp) => {
        const raw = inp.value.trim();
        if (!raw) return;
        const n = parseFloat(raw.replace(",", "."));
        if (!isFinite(n) || n <= 0 || !/^\d+([.,]\d+)?$/.test(raw)) { bad = bad || inp; return; }
        values[inp.dataset.key] = n;
      });
      if (bad) { err.textContent = "Confira o valor destacado: use só números (ex.: 82,5)."; bad.focus(); return; }
      if (!Object.keys(values).length) { err.textContent = "Preencha pelo menos uma medida."; return; }
      const now = new Date().toISOString();
      const out = rec
        ? { ...rec, date, values, updatedAt: now }
        : { id: `${state.user.email}|m|${Date.now()}`, owner: state.user.email, date, values, source: "manual", createdAt: now };
      try {
        await DB.put("measures", out);
        closeModal();
        toast(rec ? "Avaliação atualizada" : "Medidas registradas", "success");
        VIEWS.evolucao();
      } catch (e) {
        err.textContent = "Não foi possível salvar: " + e.message;
      }
    });
    const del = qs("#mf-del");
    if (del)
      del.addEventListener("click", () =>
        confirmModal(
          "Excluir avaliação?",
          `A avaliação de ${fmtBR(rec.date)} será apagada deste aparelho e da nuvem. Não dá para desfazer.`,
          async () => {
            await DB.delete("measures", rec.id);
            closeModal();
            toast("Avaliação excluída", "success");
            VIEWS.evolucao();
          },
          "Excluir",
          true
        )
      );
  }

  // ---- Gráficos em SVG (sem biblioteca, funcionam offline) ----------------
  function chartTip(el, html, x, y) {
    const tip = qs(".chart-tip", el);
    if (!tip) return;
    tip.innerHTML = html;
    tip.classList.add("show");
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(x, half), el.clientWidth - half)}px`;
    tip.style.top = `${y}px`;
  }
  function hideChartTip(el) { const t = qs(".chart-tip", el); if (t) t.classList.remove("show"); }

  function niceTicks(lo, hi, count) {
    if (lo === hi) { lo -= 5; hi += 5; }
    lo = Math.max(0, lo);
    const raw = (hi - lo) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const out = [];
    for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }

  function drawBarChart(el, data, label) {
    if (!el) return;
    const W = Math.max(260, Math.floor(el.clientWidth || 300)), H = 170;
    const pL = 26, pR = 6, pT = 12, pB = 24;
    const max = Math.max(0, ...data.map((d) => d.value));
    const yMax = max <= 4 ? Math.max(1, max) : Math.ceil(max / 2) * 2;
    const ticks = yMax <= 4 ? Array.from({ length: yMax + 1 }, (_, i) => i) : [0, yMax / 2, yMax];
    const iw = W - pL - pR, ih = H - pT - pB, cw = iw / data.length;
    const bw = Math.max(6, Math.min(22, cw - 4));
    const y = (v) => pT + ih * (1 - v / yMax);
    let g = ticks
      .map((t) => `<line class="grid" x1="${pL}" x2="${W - pR}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${pL - 7}" y="${y(t) + 4}" text-anchor="end">${t}</text>`)
      .join("");
    data.forEach((d, i) => {
      const cx = pL + cw * i + cw / 2, x = cx - bw / 2, base = y(0);
      if (d.value > 0) {
        const top = y(d.value), r = Math.min(4, base - top, bw / 2);
        g += `<path class="bar" d="M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${base}Z"/>`;
      }
      if (d.showLabel) g += `<text class="ax" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>`;
    });
    g += `<line class="base" x1="${pL}" x2="${W - pR}" y1="${y(0)}" y2="${y(0)}"/>`;
    g += data.map((d, i) => `<rect class="hit" data-i="${i}" x="${pL + cw * i}" y="${pT}" width="${cw}" height="${ih}"/>`).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${g}</svg><div class="chart-tip"></div>`;
    const svg = qs("svg", el);
    const show = (i) => {
      const s = svg.getBoundingClientRect().width / W;
      qsa(".bar-on", el).forEach((r) => r.classList.remove("bar-on"));
      qs(`.hit[data-i="${i}"]`, el).classList.add("bar-on");
      chartTip(el, data[i].tip, (pL + cw * i + cw / 2) * s, y(data[i].value) * s);
    };
    qsa(".hit", el).forEach((r) => {
      r.addEventListener("pointerenter", () => show(+r.dataset.i));
      r.addEventListener("click", () => show(+r.dataset.i));
    });
    svg.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse") { hideChartTip(el); qsa(".bar-on", el).forEach((r) => r.classList.remove("bar-on")); }
    });
  }

  // opts.fmt: formata o valor (padrão kg); opts.best: rótulo "Recorde" no maior valor (padrão sim).
  function drawLineChart(el, pts, label, opts = {}) {
    const fmt = opts.fmt || fmtKg;
    if (!el || !pts.length) return;
    const W = Math.max(260, Math.floor(el.clientWidth || 300)), H = 200;
    const pL = 40, pR = 14, pT = 26, pB = 26;
    const ws = pts.map((p) => p.weight);
    const ticks = niceTicks(Math.min(...ws), Math.max(...ws), 4);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const ts = pts.map((p) => isoToDate(p.date).getTime());
    const t0 = ts[0], t1 = ts[ts.length - 1];
    const iw = W - pL - pR, ih = H - pT - pB;
    const xs = ts.map((t) => (t1 === t0 ? pL + iw / 2 : pL + (iw * (t - t0)) / (t1 - t0)));
    const y = (v) => pT + ih * (1 - (v - lo) / (hi - lo));
    let g = ticks
      .map((t) => `<line class="grid" x1="${pL}" x2="${W - pR}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${pL - 7}" y="${y(t) + 4}" text-anchor="end">${fmtNum(t)}</text>`)
      .join("");
    if (pts.length === 1) {
      g += `<text class="ax" x="${xs[0]}" y="${H - 6}" text-anchor="middle">${fmtShort(pts[0].date)}</text>`;
    } else {
      g += `<text class="ax" x="${pL}" y="${H - 6}" text-anchor="start">${fmtShort(pts[0].date)}</text>`;
      g += `<text class="ax" x="${W - pR}" y="${H - 6}" text-anchor="end">${fmtShort(pts[pts.length - 1].date)}</text>`;
      g += `<polyline class="line" points="${pts.map((p, i) => `${xs[i].toFixed(1)},${y(p.weight).toFixed(1)}`).join(" ")}"/>`;
    }
    g += `<line class="xhair" x1="0" x2="0" y1="${pT}" y2="${pT + ih}" style="display:none"/>`;
    g += pts.map((p, i) => `<circle class="pt${p.pr ? " pr" : ""}" cx="${xs[i].toFixed(1)}" cy="${y(p.weight).toFixed(1)}" r="${p.pr ? 5 : 4}"/>`).join("");
    // Rótulo direto só no recorde (primeira vez que a carga máxima foi atingida).
    if (opts.best !== false) {
      const bi = ws.indexOf(Math.max(...ws));
      const anchor = xs[bi] < pL + 50 ? "start" : xs[bi] > W - pR - 50 ? "end" : "middle";
      g += `<text class="lbl" x="${xs[bi]}" y="${y(ws[bi]) - 11}" text-anchor="${anchor}">Recorde ${fmt(ws[bi])}</text>`;
    }
    g += `<rect class="hit" x="${pL - 10}" y="0" width="${iw + 20}" height="${H}"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${g}</svg><div class="chart-tip"></div>`;
    const svg = qs("svg", el);
    const xhair = qs(".xhair", el);
    const at = (ev) => {
      const r = svg.getBoundingClientRect();
      const s = r.width / W;
      const mx = (ev.clientX - r.left) / s;
      let k = 0;
      xs.forEach((x, i) => { if (Math.abs(x - mx) < Math.abs(xs[k] - mx)) k = i; });
      xhair.setAttribute("x1", xs[k]);
      xhair.setAttribute("x2", xs[k]);
      xhair.style.display = "";
      const p = pts[k];
      chartTip(el, `<b>${fmt(p.weight)}</b>${p.pr ? " 🏆" : ""}<br>${fmtBR(p.date)}`, xs[k] * s, y(p.weight) * s);
    };
    const hit = qs(".hit", el);
    hit.addEventListener("pointermove", at);
    hit.addEventListener("pointerdown", at);
    hit.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse") { hideChartTip(el); xhair.style.display = "none"; }
    });
  }

  // ---- Professor: Criar treino ------------------------------------------
  function normStr(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }

  const SEARCH_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>`;

  // Campo de busca padrão (ícone de lupa + input).
  function searchBox(id, placeholder) {
    return `<div class="search-box">
      <span class="search-ico">${SEARCH_SVG}</span>
      <input class="form-input" id="${id}" type="search" autocomplete="off" placeholder="${esc(placeholder)}" />
    </div>`;
  }

  // Liga um input de busca à filtragem de cards por nome (data-sname).
  // Mostra o elemento "vazio" quando nenhum card corresponde.
  function wireSearch(inputId, cardSelector, emptyId) {
    const input = qs("#" + inputId);
    if (!input) return;
    const empty = emptyId ? qs("#" + emptyId) : null;
    const apply = () => {
      const q = normStr(input.value.trim());
      let visible = 0;
      qsa(cardSelector).forEach((card) => {
        const match = !q || (card.dataset.sname || "").includes(q);
        card.classList.toggle("hidden", !match);
        if (match) visible++;
      });
      if (empty) empty.classList.toggle("hidden", visible !== 0);
    };
    input.addEventListener("input", apply);
  }

  VIEWS.criar = async function () {
    const workouts = await DB.getAllByIndex("workouts", "owner", state.user.email);
    workouts.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    const list = workouts.length
      ? workouts
          .map(
            (w) => `
        <div class="card tap prof-card" data-wid="${esc(w.id)}" data-sname="${esc(normStr(w.studentName || "Aluno"))}">
          <div class="student-info">
            <h3>${esc(w.studentName || "Aluno")}</h3>
            <div class="muted small">${w.modules.length} módulo(s) · ${w.modules.reduce((a, m) => a + m.exercises.length, 0)} exercício(s)</div>
          </div>
          <div class="student-actions">
            <button class="sa-btn edit" data-editw="${esc(w.id)}" aria-label="Editar treino">${EDIT_SVG}</button>
            <button class="sa-btn share" data-expw="${esc(w.id)}" aria-label="Exportar/Compartilhar">${SHARE_SVG}</button>
            <button class="sa-btn del" data-delw="${esc(w.id)}" aria-label="Excluir treino">${TRASH_SVG}</button>
          </div>
        </div>`
          )
          .join("")
      : emptyState("🏋️", "Nenhum treino criado", "Toque em Criar para montar um treino.");

    renderScreen(
      `
      <div class="top-header" style="margin:12px 0 22px">
        <h1 style="margin:0">Criar treino</h1>
        <button class="btn sm" id="add-treino">+ Criar</button>
      </div>
      ${workouts.length > 1 ? searchBox("busca-treino", "Buscar treino pelo nome do aluno…") : ""}
      <div id="treinos-list">${list}</div>
      <p class="muted small center hidden" id="treinos-empty" style="margin-top:14px">Nenhum treino encontrado.</p>`,
      { active: "criar", help: "criar" }
    );

    wireSearch("busca-treino", "#treinos-list [data-wid]", "treinos-empty");
    qs("#add-treino").addEventListener("click", openCreateWorkout);
    const byId = (id) => workouts.find((w) => w.id === id);
    qsa(".card[data-wid]").forEach((c) =>
      c.addEventListener("click", () => openWorkoutDetail(byId(c.dataset.wid)))
    );
    qsa("[data-editw]").forEach((b) =>
      b.addEventListener("click", (e) => { e.stopPropagation(); openEditWorkout(byId(b.dataset.editw)); })
    );
    qsa("[data-expw]").forEach((b) =>
      b.addEventListener("click", async (e) => {
        e.stopPropagation();
        const w = byId(b.dataset.expw);
        try {
          toast("Gerando Excel…");
          const student = w.studentId ? await DB.get("students", w.studentId) : null;
          const r = await Excel.exportWorkout(student, w);
          toast(r === "shared" ? "Treino compartilhado!" : "Excel baixado!", "success");
        } catch (err) {
          toast("Não foi possível exportar: " + err.message, "error");
        }
      })
    );
    qsa("[data-delw]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const w = byId(b.dataset.delw);
        confirmModal("Remover treino?", `Apagar o treino de ${w.studentName || "aluno"}?`, async () => {
          await DB.delete("workouts", w.id);
          toast("Treino removido.");
          VIEWS.criar();
        }, "Remover", true);
      })
    );
  };

  // Estado do construtor de treino (enquanto o modal está aberto).
  let builder = null;

  function openCreateWorkout() {
    builder = { studentId: null, studentName: "", modules: [] };
    renderCreateModal();
  }

  // Lê os valores digitados de volta para o estado (antes de re-renderizar).
  function syncBuilder() {
    if (!builder) return;
    builder.modules.forEach((mod, mi) => {
      const n = qs(`#mod-name-${mi}`);
      if (n) mod.name = n.value;
      mod.exercises.forEach((ex, ei) => {
        const s = qs(`#ex-sets-${mi}-${ei}`);
        const r = qs(`#ex-reps-${mi}-${ei}`);
        const d = qs(`#ex-rest-${mi}-${ei}`);
        if (s) ex.sets = s.value;
        if (r) ex.reps = r.value;
        if (d) ex.rest = d.value;
      });
    });
  }

  function renderCreateModal() {
    const modulesHtml = builder.modules
      .map((mod, mi) => {
        const exHtml = mod.exercises
          .map(
            (ex, ei) => `
        <div class="cw-ex">
          <div class="cw-ex-name">${esc(ex.name)}</div>
          <input class="form-input cw-num" id="ex-sets-${mi}-${ei}" type="number" inputmode="numeric" value="${esc(ex.sets)}" placeholder="Séries" />
          <input class="form-input cw-num" id="ex-reps-${mi}-${ei}" type="text" value="${esc(ex.reps)}" placeholder="Reps" />
          <input class="form-input cw-num" id="ex-rest-${mi}-${ei}" type="text" value="${esc(ex.rest)}" placeholder="Desc." />
          <button class="sa-btn del" data-rmex="${mi}-${ei}" aria-label="Remover exercício">${TRASH_SVG}</button>
        </div>`
          )
          .join("");
        return `
        <div class="cw-module">
          <div class="row" style="gap:8px;align-items:center">
            <input class="form-input" id="mod-name-${mi}" value="${esc(mod.name)}" placeholder="Nome do módulo (ex.: Treino A)" />
            <button class="sa-btn del" data-rmmod="${mi}" aria-label="Remover módulo">${TRASH_SVG}</button>
          </div>
          <div class="cw-ex-list">${exHtml || `<p class="muted small" style="margin:8px 0">Sem exercícios neste módulo.</p>`}</div>
          <button class="btn secondary xs" data-addex="${mi}">+ Adicionar exercício</button>
        </div>`;
      })
      .join("");

    modal(`
      <div class="row between" style="margin-bottom:12px">
        <h2 style="margin:0">${builder.editing ? "Editar treino" : "Criar treino"}</h2>
        <button class="modal-x" id="cw-x" aria-label="Fechar">×</button>
      </div>
      <div class="field">
        <label>Aluno</label>
        <button class="btn secondary" id="cw-pick-aluno" style="justify-content:space-between">
          <span>${builder.studentName ? esc(builder.studentName) : "Selecionar aluno"}</span><span>›</span>
        </button>
      </div>
      <div class="ficha-sub">Módulos</div>
      ${modulesHtml || `<p class="muted small">Nenhum módulo ainda. Adicione um abaixo.</p>`}
      <button class="btn secondary" id="cw-addmod" style="margin-top:8px">+ Adicionar módulo</button>
      <div class="error-text" id="cw-error"></div>
      <div class="stack" style="margin-top:10px">
        <button class="btn" id="cw-save">Salvar treino</button>
        <button class="btn secondary" id="cw-cancel">Cancelar</button>
      </div>`, { persistent: true });

    qs("#cw-x").addEventListener("click", closeModal);
    qs("#cw-cancel").addEventListener("click", closeModal);
    qs("#cw-pick-aluno").addEventListener("click", () => { syncBuilder(); openWorkoutStudentPicker(); });
    qs("#cw-addmod").addEventListener("click", () => { syncBuilder(); builder.modules.push({ name: "", exercises: [] }); renderCreateModal(); });
    qsa("[data-rmmod]").forEach((b) =>
      b.addEventListener("click", () => { syncBuilder(); builder.modules.splice(+b.dataset.rmmod, 1); renderCreateModal(); })
    );
    qsa("[data-addex]").forEach((b) =>
      b.addEventListener("click", () => { syncBuilder(); openWorkoutExercisePicker(+b.dataset.addex); })
    );
    qsa("[data-rmex]").forEach((b) =>
      b.addEventListener("click", () => {
        syncBuilder();
        const [mi, ei] = b.dataset.rmex.split("-").map(Number);
        builder.modules[mi].exercises.splice(ei, 1);
        renderCreateModal();
      })
    );
    qs("#cw-save").addEventListener("click", saveWorkout);
  }

  // Picker genérico com busca (reabre o construtor ao escolher/fechar).
  function openPicker(title, options, onPick) {
    modal(`
      <div class="row between" style="margin-bottom:10px"><h2 style="margin:0">${esc(title)}</h2><button class="modal-x" id="pk-x" aria-label="Voltar">×</button></div>
      <input class="form-input" id="pk-search" placeholder="Buscar…" autocomplete="off" />
      <div class="pk-list" id="pk-list">${
        options.length
          ? options.map((o, i) => `<button class="pk-item" data-i="${i}">${esc(o.label)}</button>`).join("")
          : `<p class="muted small">Nada cadastrado.</p>`
      }</div>`, { persistent: true });
    qs("#pk-x").addEventListener("click", () => renderCreateModal());
    qs("#pk-search").addEventListener("input", (e) => {
      const q = normStr(e.target.value);
      qsa("#pk-list .pk-item").forEach((it) => {
        it.style.display = normStr(options[+it.dataset.i].label).includes(q) ? "" : "none";
      });
    });
    qsa("#pk-list .pk-item").forEach((it) =>
      it.addEventListener("click", () => onPick(options[+it.dataset.i]))
    );
  }

  async function openWorkoutStudentPicker() {
    const students = await DB.getAllByIndex("students", "owner", state.user.email);
    students.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    if (!students.length) { renderCreateModal(); toast("Cadastre alunos primeiro (aba Alunos).", "error"); return; }
    openPicker("Selecionar aluno", students.map((s) => ({ label: s.name, value: s.id })), (item) => {
      builder.studentId = item.value;
      builder.studentName = item.label;
      renderCreateModal();
    });
  }

  async function openWorkoutExercisePicker(mi) {
    const lib = await loadExLib();
    if (!lib.length) { renderCreateModal(); toast("Cadastre exercícios no Perfil primeiro.", "error"); return; }
    openPicker("Escolher exercício", lib.map((e) => ({ label: e.name, value: e.name, video: e.video })), (item) => {
      builder.modules[mi].exercises.push({ name: item.value, video: item.video || "", sets: "", reps: "" });
      renderCreateModal();
    });
  }

  async function saveWorkout() {
    syncBuilder();
    const err = qs("#cw-error");
    if (!builder.studentId) { err.textContent = "Selecione o aluno."; return; }
    const modules = builder.modules
      .map((m) => ({
        name: (m.name || "").trim(),
        exercises: m.exercises.map((e) => ({
          name: e.name, video: e.video || "",
          sets: (e.sets || "").toString().trim(), reps: (e.reps || "").toString().trim(),
          rest: (e.rest || "").toString().trim()
        }))
      }))
      .filter((m) => m.exercises.length);
    if (!modules.length) { err.textContent = "Adicione ao menos um exercício em um módulo."; return; }
    if (builder.editing) {
      await DB.put("workouts", {
        ...builder.editing,
        studentId: builder.studentId,
        studentName: builder.studentName,
        modules,
        updatedAt: new Date().toISOString()
      });
      toast("Treino atualizado!", "success");
    } else {
      await DB.put("workouts", {
        id: `${state.user.email}|${Date.now()}`,
        owner: state.user.email,
        studentId: builder.studentId,
        studentName: builder.studentName,
        modules,
        createdAt: new Date().toISOString()
      });
      toast("Treino criado!", "success");
    }
    closeModal();
    VIEWS.criar();
  }

  function openEditWorkout(w) {
    if (!w) return;
    builder = {
      editing: w,
      studentId: w.studentId,
      studentName: w.studentName,
      modules: JSON.parse(JSON.stringify(w.modules || []))
    };
    renderCreateModal();
  }

  function openWorkoutDetail(w) {
    if (!w) return;
    const body = w.modules
      .map(
        (m) => `
      <div class="card" style="margin-bottom:10px">
        <h3>${esc(m.name || "Módulo")}</h3>
        <div style="margin-top:6px">${m.exercises
          .map((e) => `<div class="ficha-row"><span class="ficha-k">${esc(e.name)}</span><span class="ficha-v">${esc(e.sets || "—")} × ${esc(e.reps || "—")}${e.rest ? " · desc. " + esc(e.rest) : ""}</span></div>`)
          .join("")}</div>
      </div>`
      )
      .join("");
    modal(`
      <div class="row between" style="margin-bottom:12px"><h2 style="margin:0">${esc(w.studentName || "Treino")}</h2><button class="modal-x" id="wd-x" aria-label="Fechar">×</button></div>
      ${body}
      <button class="btn" id="wd-ok" style="margin-top:6px">Fechar</button>`);
    qs("#wd-x").addEventListener("click", closeModal);
    qs("#wd-ok").addEventListener("click", closeModal);
  }

  // ---- Professor: Cadastrar exercício (biblioteca de vídeos) ------------
  function exLibKey() { return "exlib:" + state.user.email; }
  async function loadExLib() {
    const rec = await DB.get("settings", exLibKey());
    return (rec && rec.items) || [];
  }
  async function saveExLib(items) {
    await DB.put("settings", { key: exLibKey(), owner: state.user.email, items, updatedAt: new Date().toISOString() });
  }

  VIEWS.exercicios = async function () {
    const items = await loadExLib();
    const list = items.length
      ? items
          .map(
            (it, i) => `
        <div class="card prof-card">
          <div class="student-info">
            <h3>${esc(it.name)}</h3>
            <div class="muted small ex-link">${it.video ? esc(it.video) : "sem vídeo"}</div>
          </div>
          <div class="student-actions">
            <button class="sa-btn edit" data-edit="${i}" aria-label="Editar exercício">${EDIT_SVG}</button>
            <button class="sa-btn del" data-del="${i}" aria-label="Excluir exercício">${TRASH_SVG}</button>
          </div>
        </div>`
          )
          .join("")
      : emptyState("🎬", "Nenhum exercício", "Cadastre seus exercícios no campo acima.");

    renderScreen(
      `
      <div class="top-header"><button class="btn sm back-green" id="back">← Perfil</button></div>
      <h1>Cadastrar exercício</h1>
      <div class="card">
        <div class="field"><label>Nome do exercício</label>
          <input class="form-input" id="ex-name" placeholder="Ex.: Agachamento" /></div>
        <div class="field"><label>Link do vídeo (YouTube)</label>
          <input class="form-input" id="ex-video" type="url" autocomplete="off" placeholder="https://youtu.be/..." /></div>
        <div class="error-text" id="ex-error"></div>
        <button class="btn" id="ex-add">Adicionar exercício</button>
      </div>
      <p class="muted small" style="margin:4px 2px 10px">${items.length} exercício(s) cadastrado(s)</p>
      ${list}`,
      { nav: true, active: "perfil", help: "exercicios" }
    );

    qs("#back").addEventListener("click", () => navigate("perfil"));
    qs("#ex-add").addEventListener("click", async () => {
      const name = qs("#ex-name").value.trim();
      const video = qs("#ex-video").value.trim();
      const err = qs("#ex-error");
      if (!name) { err.textContent = "Informe o nome do exercício."; return; }
      items.push({ name, video });
      await saveExLib(items);
      toast("Exercício cadastrado!", "success");
      VIEWS.exercicios();
    });
    qsa("[data-edit]").forEach((b) =>
      b.addEventListener("click", () => openExEdit(items, parseInt(b.dataset.edit, 10)))
    );
    qsa("[data-del]").forEach((b) =>
      b.addEventListener("click", () => {
        const i = parseInt(b.dataset.del, 10);
        const it = items[i];
        confirmModal("Remover exercício?", `Isso apaga "${it.name}" da sua lista.`, async () => {
          items.splice(i, 1);
          await saveExLib(items);
          toast("Exercício removido.");
          VIEWS.exercicios();
        }, "Remover", true);
      })
    );
  };

  function openExEdit(items, i) {
    const it = items[i];
    if (!it) return;
    modal(`
      <div class="row between" style="margin-bottom:12px">
        <h2 style="margin:0">Editar exercício</h2>
        <button class="modal-x" id="exe-x" aria-label="Fechar">×</button>
      </div>
      <div class="field"><label>Nome do exercício</label>
        <input class="form-input" id="exe-name" value="${esc(it.name)}" /></div>
      <div class="field"><label>Link do vídeo (YouTube)</label>
        <input class="form-input" id="exe-video" type="url" autocomplete="off" value="${esc(it.video || "")}" /></div>
      <div class="error-text" id="exe-error"></div>
      <div class="stack" style="margin-top:8px">
        <button class="btn" id="exe-save">Salvar alterações</button>
        <button class="btn secondary" id="exe-cancel">Cancelar</button>
      </div>`);
    qs("#exe-x").addEventListener("click", closeModal);
    qs("#exe-cancel").addEventListener("click", closeModal);
    qs("#exe-save").addEventListener("click", async () => {
      const name = qs("#exe-name").value.trim();
      const video = qs("#exe-video").value.trim();
      if (!name) { qs("#exe-error").textContent = "Informe o nome do exercício."; return; }
      items[i] = { name, video };
      await saveExLib(items);
      toast("Exercício atualizado!", "success");
      closeModal();
      VIEWS.exercicios();
    });
  }

  // ---- Professor: Alunos ------------------------------------------------
  const EDIT_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`;
  const TRASH_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14"/><path d="M10 11v6M14 11v6"/></svg>`;
  const SHARE_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>`;
  const PLAY_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;

  VIEWS.alunos = async function () {
    const students = await DB.getAllByIndex("students", "owner", state.user.email);
    students.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const list = students.length
      ? students
          .map(
            (s) => `
        <div class="card tap prof-card student-card" data-id="${esc(s.id)}" data-sname="${esc(normStr(s.name))}">
          <div class="student-info"><h3>${esc(s.name)}</h3><div class="muted small">Clique para visualizar os dados do aluno</div></div>
          <div class="student-actions">
            <button class="sa-btn edit" data-edit="${esc(s.id)}" aria-label="Editar ficha">${EDIT_SVG}</button>
            <button class="sa-btn del" data-del="${esc(s.id)}" aria-label="Excluir aluno">${TRASH_SVG}</button>
            <span class="chev">›</span>
          </div>
        </div>`
          )
          .join("")
      : emptyState("👥", "Nenhum aluno ainda", "Toque em Adicionar para cadastrar seu primeiro aluno.");

    renderScreen(
      `
      <div class="top-header" style="margin:12px 0 22px">
        <h1 style="margin:0">Alunos</h1>
        <button class="btn sm" id="add-aluno">+ Adicionar</button>
      </div>
      ${students.length > 1 ? searchBox("busca-aluno", "Buscar aluno pelo nome…") : ""}
      <div id="alunos-list">${list}</div>
      <p class="muted small center hidden" id="alunos-empty" style="margin-top:14px">Nenhum aluno encontrado.</p>`,
      { active: "alunos", help: "alunos" }
    );
    wireSearch("busca-aluno", "#alunos-list .student-card", "alunos-empty");

    const byId = (id) => students.find((s) => s.id === id);
    qs("#add-aluno").addEventListener("click", () => openStudentForm());
    qsa(".student-card").forEach((c) =>
      c.addEventListener("click", () => openStudentDetail(byId(c.dataset.id)))
    );
    qsa("[data-edit]").forEach((b) =>
      b.addEventListener("click", (e) => { e.stopPropagation(); openStudentForm(byId(b.dataset.edit)); })
    );
    qsa("[data-del]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const s = byId(b.dataset.del);
        confirmModal("Remover aluno?", `Isso apaga o aluno ${s.name} deste aparelho.`, async () => {
          await DB.delete("students", s.id);
          toast("Aluno removido.");
          VIEWS.alunos();
        }, "Remover", true);
      })
    );
  };

  function studentSubtitle(s) {
    const objSec = Excel.STUDENT_SCHEMA.find((x) => x.type === "objetivos") || { fields: [] };
    const objs = objSec.fields.filter((f) => isMarked(s.data[f.key])).map((f) => f.label);
    if (objs.length) return objs.join(" · ");
    if (s.data && s.data.idade) return s.data.idade + " anos";
    return "Toque para ver a ficha";
  }

  // Conversão de datas entre ISO (input type=date) e dd/mm/aaaa (armazenado/exibido).
  function isoToBr(v) {
    v = (v || "").trim();
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
  }
  function brToIso(v) {
    v = (v || "").trim();
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    return "";
  }

  // Gera o formulário de cadastro/edição a partir do schema da ficha (do Excel).
  function buildStudentFormHtml(data) {
    data = data || {};
    const val = (k) => esc(data[k] != null ? data[k] : "");
    const fieldHtml = (f, type) => {
      const id = "sf-" + f.key;
      if (f.key === "nascimento")
        return `<div class="field"><label>${esc(f.label)}</label><input class="form-input" type="date" id="${id}" value="${brToIso(data.nascimento)}" /></div>`;
      if (type === "objetivos")
        return `<label class="checkbox-row"><input type="checkbox" id="${id}" ${isMarked(data[f.key]) ? "checked" : ""}/> ${esc(f.label)}</label>`;
      if (type === "simnao") {
        const on = isMarked(data[f.key]);
        return `<div class="field">
          <label class="checkbox-row"><input type="checkbox" id="${id}" class="simnao-chk" data-target="${id}_desc" ${on ? "checked" : ""}/> ${esc(f.label)}</label>
          <input class="form-input" id="${id}_desc" placeholder="Descrição (opcional)" value="${val(f.key + "_desc")}" style="display:${on ? "block" : "none"};margin-top:6px" /></div>`;
      }
      if (f.key === "sexo") {
        const sx = data.sexo || "";
        const opt = (o) => `<option${sx === o ? " selected" : ""}>${o}</option>`;
        return `<div class="field"><label>Sexo</label>
          <select class="form-input" id="${id}"><option value=""${sx === "" ? " selected" : ""}>Selecione…</option>${opt("Masculino")}${opt("Feminino")}</select></div>`;
      }
      const unit = f.unit ? ` (${f.unit})` : "";
      return `<div class="field"><label>${esc(f.label)}${unit}</label><input class="form-input" id="${id}" value="${val(f.key)}" /></div>`;
    };
    return Excel.STUDENT_SCHEMA.map((sec) => {
      let inner = `<div class="ficha-sub">${esc(sec.title)}</div>`;
      if (sec.subsections) {
        sec.subsections.forEach((sub) => {
          inner += `<div class="ficha-sub" style="color:var(--text2)">${esc(sub.subtitle)}</div>`;
          sub.fields.forEach((f) => (inner += fieldHtml(f, "normal")));
        });
      } else {
        sec.fields.forEach((f) => (inner += fieldHtml(f, sec.type || "normal")));
      }
      return inner;
    }).join("");
  }

  // Mostra a "Descrição" do histórico de saúde só quando o item é marcado.
  function bindStudentForm() {
    qsa(".simnao-chk").forEach((chk) =>
      chk.addEventListener("change", () => {
        const d = document.getElementById(chk.dataset.target);
        if (d) d.style.display = chk.checked ? "block" : "none";
      })
    );
  }

  function readStudentForm() {
    const data = {};
    const handle = (f, type) => {
      const el = qs("#sf-" + f.key);
      if (!el) return;
      if (type === "objetivos") {
        if (el.checked) data[f.key] = "X";
      } else if (type === "simnao") {
        if (el.checked) {
          data[f.key] = "SIM";
          const d = qs("#sf-" + f.key + "_desc");
          if (d && d.value.trim()) data[f.key + "_desc"] = d.value.trim();
        }
      } else {
        let v = el.value.trim();
        if (v) {
          if (f.key === "nascimento") v = isoToBr(v);
          data[f.key] = v;
        }
      }
    };
    Excel.STUDENT_SCHEMA.forEach((sec) => {
      if (sec.subsections) sec.subsections.forEach((sub) => sub.fields.forEach((f) => handle(f, "normal")));
      else sec.fields.forEach((f) => handle(f, sec.type || "normal"));
    });
    return { name: data.nome || "", data };
  }

  function openStudentForm(existing) {
    const editing = !!existing;
    modal(`
      <div class="row between" style="margin-bottom:12px">
        <h2 style="margin:0">${editing ? "Editar aluno" : "Adicionar aluno"}</h2>
        <button class="modal-x" id="as-x" aria-label="Fechar">×</button>
      </div>
      <div class="student-form">${buildStudentFormHtml(editing ? existing.data : {})}</div>
      <label class="checkbox-row consent-row" style="margin:12px 0 6px">
        <input type="checkbox" id="as-consent" ${editing && existing.consentAt ? "checked" : ""} />
        <span>O aluno (ou o responsável, se for menor de idade) autorizou o registro destes dados, inclusive de saúde, conforme o <b>Aviso de Privacidade</b> do app.</span>
      </label>
      <div class="error-text" id="as-error"></div>
      <div class="stack" style="margin-top:8px">
        <button class="btn" id="as-save">${editing ? "Salvar alterações" : "Salvar aluno"}</button>
        <button class="btn secondary" id="as-cancel">Cancelar</button>
      </div>`);
    bindStudentForm();
    qs("#as-x").addEventListener("click", closeModal);
    qs("#as-cancel").addEventListener("click", closeModal);
    qs("#as-save").addEventListener("click", async () => {
      const { name, data } = readStudentForm();
      if (!name) { qs("#as-error").textContent = "Informe pelo menos o nome do aluno."; return; }
      if (!qs("#as-consent").checked) { qs("#as-error").textContent = "Confirme que o aluno autorizou o registro dos dados."; return; }
      const consentAt = (editing && existing.consentAt) || new Date().toISOString();
      const rec = editing
        ? { ...existing, name, data, consentAt, updatedAt: new Date().toISOString() }
        : { id: `${state.user.email}|${Date.now()}`, owner: state.user.email, name, data, consentAt, createdAt: new Date().toISOString() };
      await DB.put("students", rec);
      toast(editing ? "Aluno atualizado!" : "Aluno adicionado!", "success");
      closeModal();
      VIEWS.alunos();
    });
  }

  function openStudentDetail(s) {
    if (!s) return;
    const body = Excel.STUDENT_SCHEMA.map((sec) => renderFichaSection(sec, s.data || {})).join("");
    modal(`
      <h2 style="margin-bottom:12px">${esc(s.name)}</h2>
      ${body || `<p class="muted small">Sem dados preenchidos.</p>`}
      <button class="btn" id="sd-ok" style="margin-top:10px">Fechar</button>`);
    qs("#sd-ok").addEventListener("click", closeModal);
  }

  // ---- Agenda (placeholder) ---------------------------------------------
  VIEWS.agenda = async function () {
    const sessions = await DB.getAllByIndex("history", "owner", state.user.email);
    const byDate = {};
    sessions.forEach((s) => { (byDate[s.date] = byDate[s.date] || []).push(s); });

    if (!state.agendaMonth) {
      const n = new Date();
      state.agendaMonth = { y: n.getFullYear(), m: n.getMonth() };
    }
    const { y, m } = state.agendaMonth;
    const first = new Date(y, m, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(first);
    const todayISO = localDateISO();
    // Marca "sem treino" (vermelho) só a partir do dia em que a conta foi criada.
    const startISO = state.user.createdAt ? localDateISO(new Date(state.user.createdAt)) : todayISO;
    const dows = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

    let cells = "";
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const done = !!byDate[iso];
      const missed = !done && iso >= startISO && iso < todayISO;
      const st = done ? "done" : missed ? "missed" : "";
      const cls = ["cal-cell", st, iso === todayISO ? "today" : ""].filter(Boolean).join(" ");
      const style = day === 1 ? ` style="grid-column-start:${startDow + 1}"` : "";
      cells += `<button class="${cls}"${style} data-date="${iso}" ${done ? "" : "disabled"}>${day}</button>`;
    }

    const total = sessions.length;
    renderScreen(
      `
      <h1>Agenda</h1>
      <div class="card cal">
        <div class="cal-head">
          <button class="cal-nav" id="cal-prev" aria-label="Mês anterior">‹</button>
          <div class="cal-title">${monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}</div>
          <button class="cal-nav" id="cal-next" aria-label="Próximo mês">›</button>
        </div>
        <div class="cal-grid cal-dows">${dows.map((d) => `<span>${d}</span>`).join("")}</div>
        <div class="cal-grid cal-days">${cells}</div>
        <div class="cal-legend">
          <span class="leg"><span class="dot"></span> Treino feito</span>
          <span class="leg"><span class="dot red"></span> Sem treino</span>
        </div>
      </div>
      <p class="muted small center">${total} treino(s) finalizado(s) no total</p>`,
      { active: "agenda" }
    );

    qs("#cal-prev").addEventListener("click", () => {
      state.agendaMonth = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
      VIEWS.agenda();
    });
    qs("#cal-next").addEventListener("click", () => {
      state.agendaMonth = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 };
      VIEWS.agenda();
    });
    qsa(".cal-cell.done").forEach((c) =>
      c.addEventListener("click", () => showDayDetail(c.dataset.date, byDate[c.dataset.date]))
    );
  };

  function showDayDetail(iso, list) {
    const [yy, mm, dd] = iso.split("-");
    const dateLabel = `${dd}/${mm}/${yy}`;
    const body = (list || [])
      .map((s, i) => {
        const exs = (s.exercises || [])
          .map(
            (ex) =>
              `<div class="ficha-row"><span class="ficha-k">${esc(ex.name)}</span><span class="ficha-v">${ex.weight != null ? ex.weight + " kg" : "—"}</span></div>`
          )
          .join("");
        return `
        <div class="card" style="margin-bottom:12px">
          <div class="row between">
            <h3>${esc(s.type)}</h3>
            <span class="pill primary">⏱ ${fmtDuration(s.durationSec || 0)}</span>
          </div>
          <div style="margin-top:8px">${exs || '<span class="muted small">Sem exercícios.</span>'}</div>
          <button class="btn outline sm" data-move="${i}" style="margin-top:12px">${CAL_SVG} Alterar data</button>
        </div>`;
      })
      .join("");
    modal(`
      <h2 style="margin-bottom:12px">${dateLabel}</h2>
      ${body}
      <button class="btn" id="dd-ok">Fechar</button>`);
    qs("#dd-ok").addEventListener("click", closeModal);
    qsa("[data-move]").forEach((b) =>
      b.addEventListener("click", () => changeSessionDate((list || [])[+b.dataset.move]))
    );
  }

  const CAL_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3"/></svg>`;

  // Corrige a data de um treino já finalizado (ex.: treino de ontem salvo hoje).
  function changeSessionDate(sess) {
    if (!sess) return;
    const today = localDateISO();
    modal(`
      <h2>Alterar data do treino</h2>
      <p class="muted small">${esc(sess.type)} · ⏱ ${fmtDuration(sess.durationSec || 0)}</p>
      <div class="form-group" style="margin-top:14px"><label for="sd-date">Data em que o treino foi feito</label>
        <input class="form-input" id="sd-date" type="date" value="${esc(sess.date)}" max="${today}" /></div>
      <div class="error-text" id="sd-error"></div>
      <div class="stack" style="margin-top:10px">
        <button class="btn" id="sd-save">Salvar data</button>
        <button class="btn secondary" id="sd-cancel">Cancelar</button>
      </div>`, { persistent: true });
    qs("#sd-cancel").addEventListener("click", closeModal);
    qs("#sd-save").addEventListener("click", async () => {
      const val = qs("#sd-date").value;
      const err = qs("#sd-error");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) { err.textContent = "Escolha uma data."; return; }
      if (val > today) { err.textContent = "A data não pode ser no futuro."; return; }
      if (val === sess.date) { closeModal(); return; }
      try {
        await DB.put("history", { ...sess, date: val, dateEditedAt: new Date().toISOString() });
        closeModal();
        const [yy, mm, dd] = val.split("-");
        state.agendaMonth = { y: +yy, m: +mm - 1 }; // mostra o mês da nova data
        toast(`Treino movido para ${dd}/${mm}/${yy}`, "success");
        VIEWS.agenda();
      } catch (e) {
        err.textContent = "Não foi possível salvar: " + e.message;
      }
    });
  }

  // ---- Dados do aluno (ficha, só leitura) -------------------------------
  function isMarked(v) {
    const s = (v == null ? "" : String(v)).trim().toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "");
    return s !== "" && !["nao", "n", "0", "false", "-", "x nao"].includes(s);
  }

  function fichaRow(label, value) {
    return `<div class="ficha-row"><span class="ficha-k">${esc(label)}</span><span class="ficha-v">${esc(value)}</span></div>`;
  }

  function renderFichaSection(section, data) {
    // Objetivos: mostra só os marcados
    if (section.type === "objetivos") {
      const chosen = section.fields.filter((f) => isMarked(data[f.key]));
      if (!chosen.length) return "";
      const pills = chosen.map((f) => `<span class="pill primary">${esc(f.label)}</span>`).join("");
      return `<div class="card"><h3>${esc(section.title)}</h3><div class="ficha-objs" style="margin-top:10px">${pills}</div></div>`;
    }
    // SIM/NÃO com descrição (histórico de saúde, hábitos de vida)
    if (section.type === "simnao") {
      const rows = section.fields
        .filter((f) => isMarked(data[f.key]))
        .map((f) => fichaRow(f.label, data[f.key + "_desc"] || "Sim"));
      if (!rows.length) return "";
      return `<div class="card"><h3>${esc(section.title)}</h3><div style="margin-top:6px">${rows.join("")}</div></div>`;
    }
    // Seção com subseções (avaliação antropométrica) — unidade cm/mm
    if (section.subsections) {
      let inner = "";
      section.subsections.forEach((sub) => {
        const rows = sub.fields
          .filter((f) => (data[f.key] || "").toString().trim() !== "")
          .map((f) => fichaRow(f.label.replace(" (dobra)", ""), data[f.key] + (sub.unit ? " " + sub.unit : "")));
        if (rows.length) inner += `<div class="ficha-sub">${esc(sub.subtitle)}</div>${rows.join("")}`;
      });
      if (!inner) return "";
      return `<div class="card"><h3>${esc(section.title)}</h3>${inner}</div>`;
    }
    // Seção simples
    const rows = section.fields
      .filter((f) => (data[f.key] || "").toString().trim() !== "")
      .map((f) => fichaRow(f.label, data[f.key] + (f.unit ? " " + f.unit : "")));
    if (!rows.length) return "";
    return `<div class="card"><h3>${esc(section.title)}</h3><div style="margin-top:6px">${rows.join("")}</div></div>`;
  }

  VIEWS.aluno = async function () {
    const ficha = await DB.get("settings", "ficha:" + state.user.email);
    const data = (ficha && ficha.data) || null;

    let body = "";
    if (data) body = Excel.STUDENT_SCHEMA.map((s) => renderFichaSection(s, data)).join("");
    if (!body) {
      body = emptyState(
        "📋",
        "Ficha ainda não disponível",
        "Seu personal vai te enviar um arquivo Excel. Importe-o em Perfil → Área do Professor para ver sua ficha aqui."
      );
    }

    renderScreen(
      `
      <div class="top-header">
        <button class="btn sm back-green" id="back">← Perfil</button>
      </div>
      <h1>Dados do aluno</h1>
      ${body}`,
      { nav: true, active: "perfil", help: "aluno" }
    );
    qs("#back").addEventListener("click", () => navigate("perfil"));
  };

  // ---- Perfil ------------------------------------------------------------
  const DOOR_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`;
  const USER_ICON =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`;
  const SUN_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
  const MOON_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
  const SAVE_SVG =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;

  VIEWS.perfil = async function () {
    const u = state.user;
    const theme = currentTheme();
    const photo = (u.profile && u.profile.photo) || "";
    renderScreen(
      `
      <h1>Perfil</h1>
      <div class="card center">
        <div class="avatar-field" id="avatar-field" title="Toque para adicionar sua foto">
          ${photo ? `<img src="${photo}" alt="foto" />` : `<span class="avatar-ph">${USER_ICON}</span>`}
        </div>
        <input type="file" id="avatar-input" accept="image/*" hidden />
        <input class="name-edit" id="name-edit" value="${esc(u.name)}" maxlength="40" aria-label="Seu nome" />
      </div>

      <div class="card">
        <div class="row between">
          <div>
            <h3>Aparência do app</h3>
            <div class="muted small" id="theme-label">${theme === "dark" ? "Tema escuro" : "Tema claro"}</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="theme-toggle" ${theme === "dark" ? "checked" : ""}/>
            <span class="switch-track"><span class="switch-knob">
              <span class="ic-sun">${SUN_SVG}</span><span class="ic-moon">${MOON_SVG}</span>
            </span></span>
          </label>
        </div>
      </div>

      ${u.role === "professor" ? "" : `
      <div class="card tap prof-card" id="aluno-area">
        <div>
          <h3>Dados do aluno</h3>
          <div class="muted small">Sua ficha: dados, objetivos, avaliação física</div>
        </div>
        <span class="chev">›</span>
      </div>`}

      ${u.role === "professor" ? `
      <div class="card tap prof-card" id="ex-area">
        <div>
          <h3>Cadastrar exercício</h3>
          <div class="muted small">Seus exercícios e os vídeos do YouTube</div>
        </div>
        <span class="chev">›</span>
      </div>` : `
      <div class="card tap prof-card" id="prof-area">
        <div>
          <h3>Área do Professor</h3>
          <div class="muted small">Importar planilha de treino, gerenciar o plano</div>
        </div>
        <span class="chev">›</span>
      </div>`}

      <div class="card">
        <h3>Alterar senha</h3>
        <div class="field" style="margin-top:12px">
          <label>Senha atual</label>
          <div class="pass-wrap">
            <input class="form-input" id="cp-old" type="password" placeholder="Sua senha atual" autocomplete="new-password" autocapitalize="off" autocorrect="off" />
            <button class="pass-toggle" data-target="cp-old" type="button">${EYE_SVG}</button>
          </div>
        </div>
        <div class="field">
          <label>Nova senha</label>
          <div class="pass-wrap">
            <input class="form-input" id="cp-new" type="password" placeholder="Crie uma nova senha" autocomplete="new-password" autocapitalize="off" autocorrect="off" />
            <button class="pass-toggle" data-target="cp-new" type="button">${EYE_SVG}</button>
          </div>
          <div class="muted small" style="margin-top:6px">Mín. 8 caracteres, com maiúscula, minúscula, número e caractere especial.</div>
        </div>
        <div class="error-text" id="cp-error"></div>
        <button class="btn" id="cp-save">${SAVE_SVG} Salvar nova senha</button>
      </div>

      <div class="card tap prof-card hidden" id="admin-area">
        <div>
          <h3>Professores autorizados</h3>
          <div class="muted small">Administrador: libere ou remova o acesso de professor</div>
        </div>
        <span class="chev">›</span>
      </div>

      <div class="card">
        <h3>Privacidade e dados</h3>
        <div class="muted small" style="margin-bottom:12px">Seus dados ficam na sua conta. Você pode baixá-los ou excluí-los quando quiser.</div>
        <div class="stack">
          <button class="btn outline" id="pv-open">Ver Aviso de Privacidade</button>
          <button class="btn outline" id="pv-export">Baixar meus dados</button>
          <button type="button" class="btn-link danger-link" id="pv-del">Excluir minha conta e meus dados</button>
        </div>
      </div>

      <button class="btn danger" id="logout">${DOOR_SVG} Sair da conta</button>
      <p class="center muted small" style="margin-top:14px">Série Killer by Luiz Pires · v${APP_VERSION}</p>`,
      { active: "perfil" }
    );

    qs("#pv-open").addEventListener("click", openPrivacy);
    qs("#pv-export").addEventListener("click", exportBackup);
    qs("#pv-del").addEventListener("click", openDeleteAccount);
    const adminArea = qs("#admin-area");
    adminArea.addEventListener("click", () => navigate("professores"));
    if (window.Cloud) Cloud.isAdmin().then((ok) => { if (ok && document.body.contains(adminArea)) adminArea.classList.remove("hidden"); });

    // Foto (campo redondo)
    const field = qs("#avatar-field");
    const avInput = qs("#avatar-input");
    field.addEventListener("click", () => avInput.click());
    avInput.addEventListener("change", (e) => {
      if (e.target.files[0]) setUserPhoto(e.target.files[0]);
    });

    // Nome editável (atualiza em todo lugar e no login)
    const nameEl = qs("#name-edit");
    nameEl.addEventListener("change", () => saveUserName(nameEl.value));
    nameEl.addEventListener("keydown", (e) => { if (e.key === "Enter") nameEl.blur(); });

    // Tema (botão disjuntor com sol/lua)
    qs("#theme-toggle").addEventListener("change", (e) => {
      const dark = e.target.checked;
      applyTheme(dark ? "dark" : "light");
      qs("#theme-label").textContent = dark ? "Tema escuro" : "Tema claro";
    });

    const alunoArea = qs("#aluno-area");
    if (alunoArea) alunoArea.addEventListener("click", () => navigate("aluno"));
    const profArea = qs("#prof-area");
    if (profArea) profArea.addEventListener("click", () => navigate("professor"));
    const exArea = qs("#ex-area");
    if (exArea) exArea.addEventListener("click", () => navigate("exercicios"));

    // Alterar senha
    bindPasswordToggles();
    qs("#cp-old").value = "";
    qs("#cp-new").value = "";
    qs("#cp-save").addEventListener("click", async () => {
      const err = qs("#cp-error");
      err.textContent = "";
      const oldP = qs("#cp-old").value;
      const newP = qs("#cp-new").value;
      if (!oldP || !newP) { err.textContent = "Preencha os dois campos."; return; }
      try {
        await Auth.changePassword({ email: state.user.email, currentPassword: oldP, newPassword: newP });
        qs("#cp-old").value = "";
        qs("#cp-new").value = "";
        toast("Senha alterada com sucesso!", "success");
      } catch (e) {
        err.textContent = e.message;
      }
    });

    qs("#logout").addEventListener("click", () =>
      confirmModal("Sair?", "Você precisará entrar novamente. Seus dados continuam salvos.", () => {
        Auth.logout();
        state.user = null;
        state.plan = null;
        navigate("login");
      }, "Sair", true)
    );
  };

  // Salva o nome no banco e no estado (reflete em toda a interface e no login).
  async function saveUserName(name) {
    name = (name || "").trim();
    if (!name) { toast("Informe um nome.", "error"); return; }
    const full = await DB.get("users", state.user.email);
    if (!full) return;
    full.name = name;
    await DB.put("users", full);
    state.user.name = name;
    toast("Nome atualizado!", "success");
  }

  // Redimensiona e comprime a imagem, salvando como foto de perfil.
  async function setUserPhoto(file) {
    try {
      const dataUrl = await resizeImage(file, 320, 0.82);
      const full = await DB.get("users", state.user.email);
      if (!full) return;
      full.profile = full.profile || {};
      full.profile.photo = dataUrl;
      await DB.put("users", full);
      state.user.profile = state.user.profile || {};
      state.user.profile.photo = dataUrl;
      toast("Foto atualizada!", "success");
      VIEWS.perfil();
    } catch (e) {
      toast("Não foi possível carregar a imagem.", "error");
    }
  }

  function resizeImage(file, maxSize, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      const img = new Image();
      reader.onload = () => (img.src = reader.result);
      reader.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        if (width >= height && width > maxSize) { height = Math.round((height * maxSize) / width); width = maxSize; }
        else if (height > maxSize) { width = Math.round((width * maxSize) / height); height = maxSize; }
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ---- Área do Professor -------------------------------------------------
  // ---- Professores autorizados (só o administrador) ----------------------
  VIEWS.professores = async function () {
    renderScreen(`<h1>Professores autorizados</h1><div class="card"><p class="muted">Carregando…</p></div>`, { active: "perfil", nav: true });
    if (!(await Cloud.isAdmin())) {
      renderScreen(`<h1>Professores autorizados</h1>${emptyState("🔒", "Acesso restrito", "Somente o administrador do app pode ver esta página.")}`, { active: "perfil" });
      return;
    }
    let list = [];
    let loadError = "";
    try { list = await Cloud.listProfessors(); } catch (e) { loadError = "Não foi possível carregar (sem internet?)."; }
    renderScreen(
      `
      <div class="top-header"><h1 style="margin:0">Professores autorizados</h1>
        <button class="btn sm secondary" id="pf-back">Voltar</button></div>
      <div class="card">
        <h3>Liberar acesso de professor</h3>
        <div class="muted small" style="margin-bottom:12px">Digite o e-mail da conta do professor. Ele entra escolhendo <b>Professor</b> na tela de login. Não há mais token.</div>
        <div class="form-group"><input class="form-input" id="pf-email" type="email" placeholder="professor@email.com" autocomplete="off" autocapitalize="off" /></div>
        <div class="error-text" id="pf-error">${esc(loadError)}</div>
        <button class="btn" id="pf-add">Liberar acesso</button>
      </div>
      <div class="card">
        <h3>Com acesso (${list.length})</h3>
        ${list.length ? list.map((p) => `
          <div class="ficha-row" style="align-items:center">
            <span class="ficha-k" style="word-break:break-all">${esc(p.email)}</span>
            <button class="btn xs danger" data-rm="${esc(p.email)}">Remover</button>
          </div>`).join("") : `<p class="muted small">Nenhum professor liberado ainda.</p>`}
      </div>`,
      { active: "perfil" }
    );
    qs("#pf-back").addEventListener("click", () => navigate("perfil"));
    qs("#pf-add").addEventListener("click", async () => {
      const email = qs("#pf-email").value.trim().toLowerCase();
      const err = qs("#pf-error");
      err.textContent = "";
      if (!Auth.isValidEmail(email)) { err.textContent = "E-mail inválido."; return; }
      try {
        await Cloud.setProfessor(email, true);
        toast("Acesso de professor liberado.", "success");
        VIEWS.professores();
      } catch (e) {
        err.textContent = "Não foi possível salvar: " + (e.code || e.message);
      }
    });
    qsa("[data-rm]").forEach((b) =>
      b.addEventListener("click", () =>
        confirmModal("Remover acesso?", `${b.dataset.rm} não poderá mais entrar como professor.`, async () => {
          try {
            await Cloud.setProfessor(b.dataset.rm, false);
            toast("Acesso removido.", "success");
          } catch (e) {
            toast("Erro: " + (e.code || e.message), "error");
          }
          VIEWS.professores();
        }, "Remover", true)
      )
    );
  };

  VIEWS.professor = async function () {
    await loadPlan();
    const planSummary = state.plan
      ? `<div class="card">
          <div class="row between"><h3>Treino atual</h3><span class="pill primary">${state.plan.totalExercises} exercícios</span></div>
          <p class="muted small">Importado em ${new Date(state.plan.importedAt).toLocaleDateString("pt-BR")}</p>
        </div>`
      : `<div class="card muted">Nenhum treino importado ainda.</div>`;

    const fichaRec = await DB.get("settings", "ficha:" + state.user.email);
    const fichaSummary = fichaRec
      ? `<div class="card">
          <div class="row between"><h3>Ficha atual</h3><span class="pill primary">${fichaRec.count} campos</span></div>
          <p class="muted small">Importada em ${new Date(fichaRec.importedAt).toLocaleDateString("pt-BR")}</p>
        </div>`
      : `<div class="card muted">Nenhuma ficha importada ainda.</div>`;

    renderScreen(
      `
      <div class="top-header">
        <button class="btn sm back-green" id="back">← Perfil</button>
      </div>
      <h1>Área do Professor</h1>

      <div class="card">
        <h3>Importar dados</h3>
        <p class="muted small">Selecione a planilha (.xlsx) enviada pelo personal, com as abas
        <b>Treino</b> e <b>Ficha do Aluno</b>.</p>
        <div class="file-drop" id="drop">
          <div style="font-size:2rem">📄</div>
          <p>Toque para escolher o arquivo <b>.xlsx</b><br/><span class="small">ou arraste aqui</span></p>
        </div>
        <input type="file" id="xlsx-file" accept=".xlsx,.xls,.csv" hidden />
      </div>

      ${planSummary}
      ${fichaSummary}`,
      { nav: true, active: "perfil", help: "professor" }
    );

    qs("#back").addEventListener("click", () => navigate("perfil"));

    const drop = qs("#drop");
    const fileInput = qs("#xlsx-file");
    drop.addEventListener("click", () => fileInput.click());
    ["dragover", "dragenter"].forEach((ev) =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("drag"); })
    );
    ["dragleave", "drop"].forEach((ev) =>
      drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("drag"); })
    );
    drop.addEventListener("drop", (e) => {
      if (e.dataTransfer.files[0]) handleImport(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", (e) => {
      if (e.target.files[0]) handleImport(e.target.files[0]);
    });

    async function handleImport(file) {
      toast("Lendo planilha…");
      try {
        const { plan, ficha } = await Excel.parseWorkbook(file);
        if (!plan && !ficha)
          throw new Error("Nenhum dado reconhecido. Use o modelo (abas 'Treino' e 'Ficha do Aluno').");

        const doSave = async () => {
          const parts = [];
          if (plan) {
            const rec = { id: state.user.email, owner: state.user.email, ...plan, importedAt: new Date().toISOString() };
            await DB.put("plans", rec);
            state.plan = rec;
            parts.push(`treino: ${plan.totalExercises} exercícios`);
          }
          if (ficha) {
            const fichaNew = {
              key: "ficha:" + state.user.email,
              owner: state.user.email,
              data: ficha.data,
              count: ficha.count,
              importedAt: new Date().toISOString()
            };
            await DB.put("settings", fichaNew);
            parts.push(`ficha: ${ficha.count} campos`);
            // As medidas da ficha viram uma avaliação datada em Evolução → Corpo.
            try { if (await saveFichaMeasure(fichaNew)) parts.push("medidas em Evolução"); } catch (e) { console.warn(e); }
          }
          toast("Importado — " + parts.join(" · "), "success");
          VIEWS.professor();
        };

        if ((plan && state.plan) || (ficha && fichaRec)) {
          const msg = [
            plan ? `${plan.totalExercises} exercícios` : null,
            ficha ? `${ficha.count} campos de ficha` : null
          ].filter(Boolean).join(" e ");
          confirmModal("Substituir dados atuais?", `O arquivo traz ${msg}. Deseja substituir o que já existe?`, doSave, "Substituir");
        } else {
          await doSave();
        }
      } catch (e) {
        modal(`<h2>Erro ao importar</h2><p class="muted">${esc(e.message)}</p>
          <button class="btn" onclick="document.getElementById('modal-root').innerHTML=''">Ok</button>`);
      }
    }
  };

  // ======================================================================
  //  Dados / cálculos
  // ======================================================================
  async function loadPlan() {
    if (!state.user) return;
    state.plan = (await DB.get("plans", state.user.email)) || null;
  }

  function logId(week, day, exi, set) {
    return `${state.user.email}|${week}|${day}|${exi}|${set}`;
  }
  async function loadLogs() {
    const all = await DB.getAllByIndex("logs", "owner", state.user.email);
    state.logs = {};
    all.forEach((l) => (state.logs[l.id] = l));
  }

  // Peso por exercício (um valor por exercício de cada treino).
  function weightId(type, ex) { return `${state.user.email}|w|${type}|${ex}`; }
  function getWeight(type, ex) {
    const l = state.logs[weightId(type, ex)];
    return l && l.weight != null ? l.weight : null;
  }
  async function saveWeight(type, ex, val) {
    const id = weightId(type, ex);
    const weight = val === "" ? null : parseFloat(val);
    const log = { id, owner: state.user.email, type, exercise: ex, weight, updatedAt: new Date().toISOString() };
    state.logs[id] = log;
    await DB.put("logs", log);
    toast("Peso salvo", "success");
  }
  function getLog(week, day, exi, set) {
    return state.logs[logId(week, day, exi, set)];
  }
  async function saveLog(week, day, exi, set, exName, data) {
    const id = logId(week, day, exi, set);
    const log = {
      id,
      owner: state.user.email,
      exerciseKey: `${state.user.email}|${exName}`,
      week, day, exi, set,
      exercise: exName,
      weight: data.weight,
      reps: data.reps,
      done: !!data.done,
      updatedAt: new Date().toISOString()
    };
    state.logs[id] = log;
    await DB.put("logs", log);
  }

  function dayProgress(week, day) {
    const total = day.exercises.reduce((a, e) => a + e.sets, 0);
    if (!total) return 0;
    let done = 0;
    day.exercises.forEach((ex, exi) => {
      for (let s = 0; s < ex.sets; s++) {
        const l = getLog(week, day.day, exi, s);
        if (l && l.done) done++;
      }
    });
    return Math.round((done / total) * 100);
  }
  function weekProgress(week) {
    const totals = week.days.map((d) => dayProgress(week.week, d));
    if (!totals.length) return 0;
    return Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
  }
  function nextIncompleteDay(week) {
    return week.days.find((d) => dayProgress(week.week, d) < 100) || null;
  }

  async function computeStats() {
    const logs = await DB.getAllByIndex("logs", "owner", state.user.email);
    const done = logs.filter((l) => l.done);
    const volume = done.reduce((a, l) => a + (l.weight || 0) * (l.reps || 0), 0);
    // "Treinos concluídos" = sessões (week|day) com pelo menos uma série feita.
    const sessions = new Set(done.map((l) => `${l.week}|${l.day}`)).size;
    return {
      sessions,
      sets: done.length,
      volume: Math.round(volume).toLocaleString("pt-BR")
    };
  }

  // ======================================================================
  //  Backup
  // ======================================================================
  // "Baixar meus dados": só os dados da conta logada (nunca de outras contas do aparelho).
  async function exportBackup() {
    const me = (state.user.email || "").toLowerCase();
    const dump = { app: "ELTECH Personality", version: 1, exportedAt: new Date().toISOString(), account: me, data: {} };
    for (const store of DB.stores) {
      const all = await DB.getAll(store);
      dump.data[store] = store === "users"
        ? all.filter((u) => (u.email || "").toLowerCase() === me).map(({ passwordHash, salt, ...u }) => u)
        : all.filter((r) => (r.owner || "").toLowerCase() === me);
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `serie-killer-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup exportado!", "success");
  }

  async function importBackup(file) {
    confirmModal("Importar backup?", "Isso vai mesclar/sobrescrever os dados deste aparelho com os do arquivo.", async () => {
      try {
        const text = await file.text();
        const dump = JSON.parse(text);
        if (!dump.data) throw new Error("Arquivo de backup inválido.");
        for (const store of DB.stores) {
          if (Array.isArray(dump.data[store])) {
            for (const item of dump.data[store]) await DB.put(store, item);
          }
        }
        toast("Backup importado!", "success");
        state.user = await Auth.currentUser();
        route();
      } catch (e) {
        toast("Erro: " + e.message, "error");
      }
    }, "Importar");
  }

  // ======================================================================
  //  Utilitários de UI
  // ======================================================================
  function emptyState(icon, title, text) {
    return `<div class="empty"><div class="big">${icon}</div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
  }

  // Data e hora do próprio aparelho do usuário (dd/mm/aaaa, hh:mm) + hora p/ a saudação.
  function localNow() {
    const now = new Date();
    const d = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(now);
    const t = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
    return { dateStr: `${d}, ${t}`, hour: now.getHours() };
  }

  let homeClockTimer = null;
  function startHomeClock() {
    if (homeClockTimer) clearInterval(homeClockTimer);
    homeClockTimer = setInterval(() => {
      const el = document.getElementById("home-clock");
      if (!el) { clearInterval(homeClockTimer); homeClockTimer = null; return; }
      el.textContent = localNow().dateStr;
    }, 20000);
  }

  // ---- Ajuda por página (botão ? da barra superior) ---------------------
  const HELP = {
    home: {
      title: "Início",
      items: [
        ["👋", "Sua tela inicial, com a data, a hora e as boas-vindas."]
      ]
    },
    treinos: {
      title: "Treinos",
      items: [
        ["🏋️", "Cada card é um treino montado pelo seu personal. Toque para abrir."],
        ["📋", "A quantidade de treinos depende do que o personal definiu na planilha."]
      ]
    },
    workout: {
      title: "Treino",
      items: [
        ["⏱️", "Toque em <b>Começar</b> para cronometrar. Ao terminar, toque em <b>Finalizar</b> — o tempo vai para a Agenda e o dia fica azul."],
        ["🏋️", "Cada card é um exercício, com séries, repetições e descanso."],
        ["⚖️", "Digite no campo <b>Peso</b> (ao lado) a carga que você usou."],
        ["▶️", "Se o personal anexou um vídeo, toque em <b>Ver vídeo</b> (precisa de internet)."],
        ["📝", "As observações do personal aparecem abaixo do exercício."]
      ]
    },
    evolucao: {
      title: "Evolução",
      items: [
        ["📊", "Em <b>Resumo</b>: treinos e tempo no mês, semanas seguidas treinando 🔥 e recordes."],
        ["👆", "Toque numa barra do gráfico para ver quantos treinos você fez naquela semana."],
        ["⚖️", "Em <b>Cargas</b>: a carga atual de cada exercício e quanto ela subiu. Toque num exercício para ver o gráfico."],
        ["🏆", "Recorde = carga maior que a sua melhor anterior naquele exercício."],
        ["📏", "Em <b>Corpo</b>: toque em <b>+ Registrar medidas</b> para anotar peso, circunferências, dobras e composição corporal. Toque numa medida para ver o gráfico."],
        ["📋", "Ao importar a ficha do Excel, a avaliação física dela entra em Corpo com a data da importação. Toque numa avaliação para corrigir a data ou excluir."],
        ["✍️", "Os dados vêm dos treinos <b>finalizados</b>. Preencha o campo <b>Peso</b> durante o treino."]
      ]
    },
    evolucaoProf: {
      title: "Evolução",
      items: [["🚧", "Em breve: acompanhe a frequência, as cargas e os recordes dos seus alunos."]]
    },
    agenda: {
      title: "Agenda",
      items: [
        ["📅", "O calendário marca em <b>azul</b> os dias em que você finalizou um treino."],
        ["👆", "Toque num dia azul para ver o treino, os pesos usados e o tempo total."],
        ["🗓️", "Treino salvo no dia errado? Toque no dia e use <b>Alterar data</b> para movê-lo."],
        ["‹ ›", "Use as setas para navegar entre os meses."]
      ]
    },
    perfil: {
      title: "Perfil",
      items: [
        ["🎨", "Ative ou desative o <b>tema escuro</b>."],
        ["👨‍🏫", "Abra a <b>Área do Professor</b> para importar o treino em Excel."],
        ["💾", "Faça <b>backup</b> dos seus dados (exportar/importar) ao trocar de aparelho."],
        ["🚪", "Use <b>Sair da conta</b> para trocar de usuário — seus dados continuam salvos."]
      ]
    },
    criar: {
      title: "Criar treino",
      items: [
        ["➕", "Toque em <b>Criar</b>, escolha o <b>aluno</b> e monte o treino."],
        ["🧩", "Adicione <b>módulos</b> (dê nomes, ex.: Treino A) e, em cada um, <b>exercícios</b>."],
        ["🎬", "Os exercícios vêm da sua lista (Perfil → Cadastrar exercício); defina séries e repetições."]
      ]
    },
    exercicios: {
      title: "Cadastrar exercício",
      items: [
        ["🎬", "Cadastre cada exercício com o link do vídeo do YouTube."],
        ["🗑️", "Toque no ícone vermelho para remover um exercício da lista."]
      ]
    },
    alunos: {
      title: "Alunos",
      items: [
        ["➕", "Toque em <b>Adicionar</b> para cadastrar um aluno preenchendo a ficha."],
        ["👆", "Toque num aluno da lista para ver a ficha dele (ou removê-lo)."]
      ]
    },
    aluno: {
      title: "Dados do aluno",
      items: [
        ["📋", "Aqui aparece sua <b>ficha</b>: dados pessoais, objetivos, histórico, hábitos e avaliação física."],
        ["👨‍🏫", "Esses dados são preenchidos e enviados pelo seu personal (via Excel)."],
        ["👁️", "Só os campos preenchidos aparecem — o que estiver em branco fica oculto."]
      ]
    },
    professor: {
      title: "Área do Professor",
      items: [
        ["📄", "Toque em <b>Importar dados</b> e escolha a planilha <b>.xlsx</b> enviada pelo personal."],
        ["📊", "O mesmo arquivo abastece o <b>treino</b> (aba Treino) e a <b>ficha</b> (aba Ficha do Aluno)."],
        ["👁️", "Na ficha, só aparecem os campos preenchidos — o resto fica oculto."],
        ["🔁", "Ao importar de novo, o app pergunta antes de substituir os dados atuais."]
      ]
    }
  };

  function openHelp(key) {
    const h = HELP[key] || HELP.home;
    const list = h.items
      .map((it) => `<li><span class="hi">${it[0]}</span><span>${it[1]}</span></li>`)
      .join("");
    modal(`
      <div class="row between" style="margin-bottom:6px">
        <h2>Ajuda · ${esc(h.title)}</h2>
      </div>
      <ul class="help-list">${list}</ul>
      <button class="btn" style="margin-top:16px" id="help-ok">Entendi</button>`);
    qs("#help-ok").addEventListener("click", closeModal);
  }

  // Banner "Nova versão disponível" (acionado pelo service worker).
  function showUpdateBanner(onUpdate) {
    if (document.getElementById("update-banner")) return;
    const bar = document.createElement("div");
    bar.id = "update-banner";
    bar.className = "update-banner glass";
    bar.innerHTML = `<span class="bn-text">Série Killer</span>
      <button class="btn xs" id="ub-btn">Atualizar app</button>`;
    document.body.appendChild(bar);
    requestAnimationFrame(() => bar.classList.add("show"));
    document.getElementById("ub-btn").addEventListener("click", (e) => {
      e.currentTarget.textContent = "Atualizando…";
      e.currentTarget.disabled = true;
      onUpdate();
    });
  }
  window.PersonalityUpdate = showUpdateBanner;

  function bindPasswordToggles() {
    qsa(".pass-toggle, .toggle-pass").forEach((btn) =>
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        // Botões com ícone SVG mantêm o ícone; botões com emoji alternam.
        if (!btn.querySelector("svg")) btn.textContent = show ? "🙈" : "👁";
        btn.style.color = show ? "var(--primary)" : "var(--text3)";
      })
    );
  }

  // ======================================================================
  //  Instalação do app (PWA) — banner "Baixar app"
  // ======================================================================
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e; // guardado para o botão "Baixar app"
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    removeInstallBanner();
  });

  function isStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true
    );
  }

  function showInstallBanner() {
    if (isStandalone()) return; // já instalado: não mostra
    if (document.getElementById("install-banner")) return;
    const bar = document.createElement("div");
    bar.id = "install-banner";
    bar.className = "install-banner glass";
    bar.innerHTML = `<span class="bn-text">Série Killer</span>
      <button class="btn xs" id="ib-btn">Baixar app</button>
      <button class="ib-close" id="ib-close" aria-label="Fechar">×</button>`;
    document.body.appendChild(bar);
    requestAnimationFrame(() => bar.classList.add("show"));
    document.getElementById("ib-close").addEventListener("click", removeInstallBanner);
    document.getElementById("ib-btn").addEventListener("click", async () => {
      if (deferredInstall) {
        deferredInstall.prompt();
        await deferredInstall.userChoice;
        deferredInstall = null;
        removeInstallBanner();
      } else {
        showInstallHelp();
      }
    });
  }
  function removeInstallBanner() {
    const b = document.getElementById("install-banner");
    if (b) b.remove();
  }

  function isIOS() {
    const ua = navigator.userAgent || "";
    // iPhone/iPod/iPad (inclui iPad novo que se identifica como Mac com toque)
    return /iPad|iPhone|iPod/.test(ua) ||
      (/Macintosh/.test(ua) && "ontouchend" in document);
  }

  // Instruções de instalação por sistema (usado quando o navegador não oferece
  // o botão automático — caso do iPhone/iPad, onde é sempre manual).
  function showInstallHelp() {
    const ios = isIOS();
    const body = ios
      ? `<p class="muted" style="margin:0 0 10px">No iPhone/iPad a instalação é feita pelo próprio Safari:</p>
         <ol class="install-steps">
           <li>Abra este site no <b>Safari</b> (não funciona pelo Chrome no iPhone).</li>
           <li>Toque no botão <b>Compartilhar</b> <span class="ish-ico">⬆️</span> na barra de baixo.</li>
           <li>Role e toque em <b>Adicionar à Tela de Início</b>.</li>
           <li>Confirme em <b>Adicionar</b> — o app aparece na tela inicial.</li>
         </ol>`
      : `<p class="muted" style="margin:0 0 10px">Para instalar o app:</p>
         <ol class="install-steps">
           <li><b>Android (Chrome):</b> toque no menu <b>⋮</b> e escolha <b>Instalar app</b> / <b>Adicionar à tela inicial</b>.</li>
           <li><b>Computador (Chrome/Edge):</b> clique no ícone <b>⊕ Instalar</b> na barra de endereço, ou menu <b>⋮ → Instalar</b>.</li>
         </ol>`;
    modal(`
      <div class="row between" style="margin-bottom:10px"><h2 style="margin:0">Instalar o app</h2><button class="modal-x" id="ih-x" aria-label="Fechar">×</button></div>
      ${body}
      <button class="btn" id="ih-ok" style="margin-top:8px">Entendi</button>`);
    qs("#ih-x").addEventListener("click", closeModal);
    qs("#ih-ok").addEventListener("click", closeModal);
  }

  // ======================================================================
  //  Boot
  // ======================================================================
  async function boot() {
    applyTheme(currentTheme()); // mantém o tema salvo (padrão: claro) ao recarregar
    const hadSession = !!(localStorage.getItem("personality.session") || sessionStorage.getItem("personality.session"));
    try {
      state.user = await Auth.currentUser();
    } catch (e) {
      console.error("Erro ao ler sessão:", e);
    }
    window.addEventListener("hashchange", route);
    window.addEventListener("online", () => { syncFromCloud(); const b = qs(".online-badge"); if (b) route(); });
    window.addEventListener("offline", () => { const b = qs(".online-badge"); if (b) route(); });
    document.addEventListener("keydown", handleEnterKey);
    route();
    if (hadSession && !state.user) {
      // Sessão de antes da nuvem: precisa entrar de novo uma vez.
      toast("Entre novamente para salvar seus treinos na sua conta.");
    }
    syncFromCloud();
    // Convite para instalar só quando logado (nunca na tela de login).
    setTimeout(() => { if (state.user && !isStandalone()) showInstallBanner(); }, 800);
  }

  // Baixa as novidades da conta (ex.: treinos feitos em outro aparelho) e
  // redesenha a tela atual. Não atrapalha se estiver sem internet.
  let syncing = false;
  async function syncFromCloud() {
    if (syncing || !state.user || !window.Cloud) return false;
    syncing = true;
    let ok = false;
    try {
      const changed = await Cloud.refresh(state.user.email);
      ok = !!changed;
      if (changed && state.user) {
        const fresh = await Auth.currentUser();
        if (fresh) {
          state.user = fresh;
          if (!document.querySelector("#modal-root .modal") && !state.activeWorkout) route();
        }
      }
    } catch (e) {
      console.warn("Sincronização adiada:", e && e.message);
    } finally {
      syncing = false;
    }
    return ok;
  }

  // Se a nuvem demorou no login, entra assim mesmo e continua baixando.
  function afterLoginSync() {
    if (!state.user || !state.user.syncPending) return;
    delete state.user.syncPending;
    toast("Conexão lenta: seus dados da nuvem continuam sendo baixados…");
    syncFromCloud().then((ok) => {
      if (!state.user) return;
      if (ok) toast("Dados da nuvem atualizados.", "success");
      else toast("Não deu para baixar os dados agora. O app tenta de novo ao reabrir.");
    });
  }

  function maybeShowInstall() {
    setTimeout(() => { if (!isStandalone()) showInstallBanner(); }, 800);
  }

  // Enter (celular e PC) = confirmar / entrar / ok.
  function handleEnterKey(e) {
    if (e.key !== "Enter" || e.shiftKey) return;
    const ae = document.activeElement;
    if (ae && ae.tagName === "TEXTAREA") return; // textarea: quebra de linha normal

    // 1) Se há um modal aberto, aciona o botão principal (Sim/Ok/Entrar).
    const modalBtn = document.querySelector(
      "#modal-root .modal .btn:not(.secondary):not([disabled])"
    );
    if (modalBtn) { e.preventDefault(); modalBtn.click(); return; }

    // 2) Aciona o botão principal do bloco (card/formulário) onde está o cursor.
    if (!ae) return;
    const scope = ae.closest(".card, .login-form");
    if (!scope) return;
    const btn = scope.querySelector(".btn:not(.secondary):not(.ghost):not([disabled])");
    if (btn) { e.preventDefault(); btn.click(); }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
