function readStoredAuth() {
  try {
    const stored = JSON.parse(localStorage.getItem("hul-auth") || "null");
    return stored?.token && stored?.user ? stored : null;
  } catch {
    return null;
  }
}

const appState = { auth: readStoredAuth() };
const main = document.querySelector("#main-content");
const modal = document.querySelector("#modal-backdrop");
const modalContent = document.querySelector("#modal-content");

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[char]));
}

function t(key, vars) {
  return window.HULI18n?.t(key, vars) || key;
}

function translateValue(type, value) {
  if (!value) return "";
  const key = `value.${type}.${String(value).toLowerCase().replace(/[^a-z0-9]+/g,".")}`;
  const translated = t(key);
  return translated === key ? value : translated;
}

function translateMetadata(resource) {
  const collectionPath = [
    resource.collection_root_name,
    resource.collection_parent_name,
    resource.collection_name
  ].filter(Boolean).map((name) => translateValue("collection", name)).join(" / ");
  return {
    ...resource,
    type: translateValue("type", resource.type),
    subject: translateValue("subject", resource.subject),
    department: translateValue("department", resource.department),
    language: translateValue("language", resource.language),
    collection_name: collectionPath || translateValue("collection", resource.collection_name),
    access_level: translateValue("access", resource.access_level)
  };
}

function translateCollectionDescription(collection) {
  const slug = String(collection.name).toLowerCase().replace(/[^a-z0-9]+/g,".");
  const key = `value.collection.description.${slug}`;
  const translated = t(key);
  return translated === key ? collection.description : translated;
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.querySelectorAll("[data-i18n-alt]").forEach((element) => {
    element.alt = t(element.dataset.i18nAlt);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
    element.setAttribute("aria-label", t(element.dataset.i18nAria));
  });
  const code = document.querySelector("#language-code");
  if (code) code.textContent = window.HULI18n.language.toUpperCase();
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.language === window.HULI18n.language);
  });
}

function showToast(message) {
  const region = document.querySelector("#toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  region.appendChild(toast);
  window.setTimeout(() => toast.remove(), 3200);
}

function initPremiumEffects() {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll(".reveal-section,.reveal-card").forEach((element) => observer.observe(element));
  } else {
    document.querySelectorAll(".reveal-section,.reveal-card").forEach((element) => element.classList.add("visible"));
  }

  const filterToggle = document.querySelector("#mobile-filter-toggle");
  const filterPanel = document.querySelector(".filter-panel");
  if (filterToggle && filterPanel) {
    filterToggle.onclick = () => {
      const open = filterPanel.classList.toggle("mobile-open");
      filterToggle.setAttribute("aria-expanded", String(open));
    };
  }
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (appState.auth?.token) headers.Authorization = `Bearer ${appState.auth.token}`;
  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: "Request failed" }));
    if (response.status === 401 && appState.auth) {
      appState.auth = null;
      localStorage.removeItem("hul-auth");
      updateAuthButton();
    }
    const apiKeys = {
      "Invalid email or password":"api.invalidLogin",
      "Authentication required":"api.authRequired",
      "Administrator access required":"api.adminRequired",
      "Resource not found":"api.resourceMissing",
      "Missing required fields":"api.requiredFields",
      "No valid preference supplied":"api.invalidPreference",
      "Name, valid email, and an 8-character password are required":"api.registerValidation",
      "An account already exists with this email":"api.emailExists",
      "Collection must be an assignable leaf category":"api.invalidCollection",
      "Collection name and description are required":"api.collectionRequired",
      "Choose an existing parent collection":"api.parentMissing",
      "A collection cannot be placed inside its own branch":"api.collectionCycle",
      "Choose a supported non-administrator account type":"api.invalidAccountRole",
      "The library root collection cannot be edited":"api.rootCollection",
      "The library root collection cannot be deleted":"api.rootCollection",
      "A collection must have no children or resources before deletion":"api.collectionNotEmpty",
      "Request failed":"api.requestFailed"
    };
    throw new Error(apiKeys[body.error] ? t(apiKeys[body.error]) : t("api.requestFailed"));
  }
  return response.status === 204 ? null : response.json();
}

function routePath() {
  const path = location.pathname;
  return path === "/" ? "/" : path.replace(/\/+$/, "");
}

function breadcrumbs(items) {
  return `<div class="breadcrumbs">${items.map((item, index) =>
    index === items.length - 1 ? escapeHtml(item.label) : `<button data-route="${item.route}">${escapeHtml(item.label)}</button> / `
  ).join("")}</div>`;
}

function pageBanner(title, subtitle) {
  return `<section class="page-banner"><div class="page-banner-inner"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div></section>`;
}

function navigate(path) {
  history.pushState({}, "", path);
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resourceCard(resource, saved = false) {
  resource = translateMetadata(resource);
  return `<article class="resource-card reveal-card">
    <div class="resource-card-top">
      <span class="tag">${escapeHtml(resource.type)}</span>
      <span class="resource-year">${escapeHtml(resource.year)}</span>
    </div>
    <h3><button class="text-button" data-resource="${resource.id}">${escapeHtml(resource.title)}</button></h3>
    <p class="resource-author"><span aria-hidden="true">◉</span> ${escapeHtml(resource.author)}</p>
    <p>${escapeHtml(resource.abstract.slice(0, 118))}${resource.abstract.length > 118 ? "…" : ""}</p>
    <div class="resource-card-actions">
      <button class="card-action" data-resource="${resource.id}">${t("resource.open")} <span aria-hidden="true">→</span></button>
      ${appState.auth ? `<button class="bookmark-action" data-bookmark="${resource.id}" data-saved="${saved}" aria-label="${t(saved ? "library.remove" : "library.save")}">${saved ? "★" : "☆"} ${t(saved ? "library.remove" : "library.save")}</button>` : ""}
    </div>
  </article>`;
}

async function renderHome() {
  if (appState.auth?.user?.role === "admin") return renderAdmin();
  if (appState.auth) return renderPersonalHome();
  const [stats, collections, result] = await Promise.all([
    api("/api/stats"),
    api("/api/collections"),
    api("/api/resources?sort=added&limit=3")
  ]);
  main.innerHTML = `
    <section class="hero">
      <div class="hero-orb hero-orb-one"></div>
      <div class="hero-orb hero-orb-two"></div>
      <div class="hero-inner">
        <div class="hero-kicker"><span></span> ${t("hero.kicker")}</div>
        <h1>${t("hero.title")}</h1>
        <p>${t("hero.description")}</p>
        <form class="search-box" id="home-search">
          <span class="search-symbol" aria-hidden="true">⌕</span>
          <input name="q" aria-label="${t("nav.search")}" placeholder="${t("search.placeholder")}">
          <button type="submit"><span>${t("search.submit")}</span><span aria-hidden="true">→</span></button>
        </form>
        <div class="hero-actions">
          <button class="hero-primary" data-route="/browse">${t("hero.primary")} <span>→</span></button>
          <button class="hero-secondary" data-route="/collections">${t("hero.secondary")}</button>
          <button class="hero-secondary" id="home-register">${t("auth.register")}</button>
        </div>
      </div>
    </section>
    <div class="container">
      <section class="home-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">${t("common.viewAll")}</span><h2>${t("sections.featured")}</h2></div>
          <button class="text-button" data-route="/collections">${t("common.viewAllCollections")} <span>→</span></button>
        </div>
        <div class="collection-grid">
          ${collections.slice(0,6).map((collection, index) => `<article class="collection-card">
            <div class="icon">${["🏛️","📰","🎓","📚","🎤","🔬"][index]}</div>
            <h3>${escapeHtml(translateValue("collection",collection.name))}</h3>
            <p>${escapeHtml(translateValue("collection", collection.parent_name))} / ${escapeHtml(translateCollectionDescription(collection))}</p>
            <button class="collection-link" data-collection="${collection.id}">${collection.total_resource_count} ${t("common.resources")} <span>→</span></button>
          </article>`).join("")}
        </div>
      </section>
      <section class="home-section subject-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">${t("common.browse")}</span><h2>${t("sections.subject")}</h2></div>
        </div>
        <div class="subject-grid">
          ${[
            ["🌾","Agriculture","subject.agriculture"],["📖","Education","subject.education"],["📈","Business & Economics","subject.business"],["💻","Computer Science","subject.computer"],["🩺","Health Sciences","subject.health"]
          ].map(([icon,subject,key]) =>
            `<button class="subject-card" data-route="/browse?subject=${encodeURIComponent(subject)}"><span>${icon}</span><strong>${t(key)}</strong><em>${t("subject.explore")} →</em></button>`).join("")}
        </div>
      </section>
      <section class="home-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">${t("common.browse")}</span><h2>${t("sections.recent")}</h2></div>
          <button class="text-button" data-route="/browse">${t("common.viewAll")} <span>→</span></button>
        </div>
        <div class="resource-grid">${result.rows.map(resourceCard).join("")}</div>
      </section>
      <section class="about-banner reveal-section">
        <div>
          <span class="eyebrow">${t("nav.about")}</span>
          <h2>${t("sections.about")}</h2>
        </div>
        <p>${t("sections.aboutText")}</p>
        <button class="hero-primary" data-route="/about">${t("sections.learn")} <span>→</span></button>
      </section>
    </div>
    <section class="stats"><div class="stats-inner">
      <div><strong>${stats.resources}</strong><span>${t("admin.resources")}</span></div>
      <div><strong>${stats.collections}</strong><span>${t("admin.collections")}</span></div>
      <div><strong>${stats.subjects}</strong><span>${t("browse.subject")}</span></div>
      <div><strong>${stats.authors}</strong><span>${t("browse.author")}</span></div>
    </div></section>`;
  bindPageEvents();
  document.querySelector("#home-search").addEventListener("submit", (event) => {
    event.preventDefault();
    navigate(`/browse?q=${encodeURIComponent(new FormData(event.currentTarget).get("q"))}`);
  });
  document.querySelector("#home-register").onclick = () => openModal(t("auth.register"), registerFormHtml());
}

function quickAction(icon, labelKey, route) {
  return `<button class="portal-action" data-route="${route}"><span aria-hidden="true">${icon}</span><strong>${t(labelKey)}</strong><em aria-hidden="true">→</em></button>`;
}

async function renderPersonalHome() {
  const [library, stats, collections, recent] = await Promise.all([
    api("/api/account/library"),
    api("/api/stats"),
    api("/api/collections"),
    api("/api/resources?sort=added&limit=3")
  ]);
  const user = appState.auth.user;
  const savedIds = new Set(library.bookmarks.map((resource) => resource.id));
  main.innerHTML = `
    <section class="portal-welcome">
      <div class="portal-welcome-inner">
        <span class="eyebrow">${t("library.portal")}</span>
        <h1>${t("library.welcome", { name: escapeHtml(user.name) })}</h1>
        <p>${t("library.welcomeText")}</p>
        <form class="search-box" id="home-search">
          <span class="search-symbol" aria-hidden="true">⌕</span>
          <input name="q" aria-label="${t("nav.search")}" placeholder="${t("search.placeholder")}">
          <button type="submit"><span>${t("search.submit")}</span><span aria-hidden="true">→</span></button>
        </form>
      </div>
    </section>
    <div class="container portal-container">
      <section class="portal-actions" aria-label="${t("library.quickActions")}">
        ${quickAction("⌕", "library.search", "/browse")}
        ${quickAction("▤", "library.browseCollections", "/collections")}
        ${quickAction("🎓", "library.exploreTheses", "/browse?type=Thesis")}
        ${quickAction("⚙", "account.settings", "/profile")}
      </section>
      <section class="portal-summary">
        <div><strong>${library.bookmarks.length}</strong><span>${t("library.saved")}</span></div>
        <div><strong>${library.recently_viewed.length}</strong><span>${t("library.recentlyViewed")}</span></div>
        <div><strong>${stats.resources}</strong><span>${t("admin.resources")}</span></div>
        <div><strong>${stats.collections}</strong><span>${t("admin.collections")}</span></div>
      </section>
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.personal")}</span><h2>${t("library.saved")}</h2></div><button class="text-button" data-route="/library">${t("common.viewAll")} →</button></div>
        ${library.bookmarks.length
          ? `<div class="resource-grid">${library.bookmarks.slice(0,3).map((resource) => resourceCard(resource, true)).join("")}</div>`
          : `<div class="portal-empty"><h3>${t("library.emptySavedTitle")}</h3><p>${t("library.emptySavedText")}</p><button class="primary-button" data-route="/browse">${t("library.discover")} →</button></div>`}
      </section>
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.personal")}</span><h2>${t("library.recentlyViewed")}</h2></div><button class="text-button" data-route="/library">${t("common.viewAll")} →</button></div>
        ${library.recently_viewed.length
          ? `<div class="resource-grid">${library.recently_viewed.slice(0,3).map((resource) => resourceCard(resource, savedIds.has(resource.id))).join("")}</div>`
          : `<div class="portal-empty"><h3>${t("library.emptyRecentTitle")}</h3><p>${t("library.emptyRecentText")}</p><button class="primary-button" data-route="/browse">${t("library.discover")} →</button></div>`}
      </section>
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.discover")}</span><h2>${t("sections.recent")}</h2></div><button class="text-button" data-route="/browse">${t("common.viewAll")} →</button></div>
        <div class="resource-grid">${recent.rows.map((resource) => resourceCard(resource, savedIds.has(resource.id))).join("")}</div>
      </section>
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.discover")}</span><h2>${t("library.browsePopularCollections")}</h2></div><button class="text-button" data-route="/collections">${t("common.viewAll")} →</button></div>
        <div class="collection-grid">${collections.slice().sort((a,b) => b.total_resource_count - a.total_resource_count).slice(0,3).map((collection) => `<article class="collection-card"><div class="icon">▤</div><h3>${escapeHtml(translateValue("collection", collection.name))}</h3><p>${collection.total_resource_count} ${t("common.resources")}</p><button class="collection-link" data-collection="${collection.id}">${t("common.browse")} →</button></article>`).join("")}</div>
      </section>
    </div>`;
  bindPageEvents();
  document.querySelector("#home-search").onsubmit = (event) => {
    event.preventDefault();
    navigate(`/browse?q=${encodeURIComponent(new FormData(event.currentTarget).get("q"))}`);
  };
}

async function renderLibrary() {
  if (!appState.auth) {
    main.innerHTML = `<div class="container empty-state"><h2>${t("library.signInTitle")}</h2><p>${t("library.signInText")}</p><button class="primary-button" id="library-login">${t("auth.login")}</button></div>`;
    document.querySelector("#library-login").onclick = () => openModal(t("auth.login"), loginFormHtml());
    return;
  }
  const library = await api("/api/account/library");
  const savedIds = new Set(library.bookmarks.map((resource) => resource.id));
  main.innerHTML = `
    ${pageBanner(t("library.title"), t("library.description"))}
    <div class="container">
      ${breadcrumbs([{label:t("nav.home"),route:"/"},{label:t("library.title"),route:"/library"}])}
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.personal")}</span><h2>${t("library.saved")}</h2></div></div>
        ${library.bookmarks.length
          ? `<div class="resource-grid">${library.bookmarks.map((resource) => resourceCard(resource, true)).join("")}</div>`
          : `<div class="portal-empty"><h3>${t("library.emptySavedTitle")}</h3><p>${t("library.emptySavedText")}</p><button class="primary-button" data-route="/browse">${t("library.discover")} →</button></div>`}
      </section>
      <section class="home-section">
        <div class="section-heading"><div><span class="eyebrow">${t("library.personal")}</span><h2>${t("library.recentlyViewed")}</h2></div></div>
        ${library.recently_viewed.length
          ? `<div class="resource-grid">${library.recently_viewed.map((resource) => resourceCard(resource, savedIds.has(resource.id))).join("")}</div>`
          : `<div class="portal-empty"><h3>${t("library.emptyRecentTitle")}</h3><p>${t("library.emptyRecentText")}</p><button class="primary-button" data-route="/browse">${t("library.discover")} →</button></div>`}
      </section>
    </div>`;
  bindPageEvents();
}

function renderProfile() {
  if (!appState.auth) {
    main.innerHTML = `<div class="container empty-state"><h2>${t("library.signInTitle")}</h2><p>${t("library.signInText")}</p><button class="primary-button" id="profile-login">${t("auth.login")}</button></div>`;
    document.querySelector("#profile-login").onclick = () => openModal(t("auth.login"), loginFormHtml());
    return;
  }
  const user = appState.auth.user;
  main.innerHTML = `
    ${pageBanner(t("account.profile"), t("account.profileDescription"))}
    <div class="container">
      ${breadcrumbs([{label:t("nav.home"),route:"/"},{label:t("account.profile"),route:"/profile"}])}
      <section class="profile-card">
        <div class="profile-avatar" aria-hidden="true">${escapeHtml(user.name.charAt(0).toUpperCase())}</div>
        <div><span class="eyebrow">${t("account.information")}</span><h2>${escapeHtml(user.name)}</h2><p>${escapeHtml(user.email)}</p></div>
        <dl class="metadata-grid">
          <dt>${t("account.role")}</dt><dd>${t(`account.role.${user.role}`)}</dd>
          <dt>${t("account.language")}</dt><dd>${t(`language.${window.HULI18n.language}`)}</dd>
        </dl>
        <p class="profile-note">${t("account.languageHelp")}</p>
        <div class="hero-actions"><button class="primary-button" data-route="/library">${t("library.title")}</button><button class="secondary-button" id="profile-logout">${t("auth.logout")}</button></div>
      </section>
    </div>`;
  bindPageEvents();
  document.querySelector("#profile-logout").onclick = () => confirmLogout();
}

async function toggleBookmark(resourceId, saved) {
  try {
    await api(`/api/account/bookmarks/${resourceId}`, { method: saved ? "DELETE" : "PUT" });
    showToast(t(saved ? "library.removed" : "library.savedSuccess"));
    await render();
  } catch (error) {
    showToast(error.message);
  }
}

function renderCollectionTree(nodes, level = 0) {
  return nodes.map((node, index) => `
    <section class="taxonomy-node taxonomy-level-${Math.min(level, 2)}">
      <article class="collection-row">
        <div class="icon">${["🏛️","🔬","📰","🎓","📚","🎤","🗂️"][(level + index) % 7]}</div>
        <div>
          <h3>${escapeHtml(translateValue("collection", node.name))}</h3>
          <p>${escapeHtml(translateCollectionDescription(node))} · ${node.resource_count} ${t("common.resources")}</p>
        </div>
        <button class="primary-button" data-collection="${node.id}">${t("common.browse")} →</button>
      </article>
      ${node.children.length ? `<div class="taxonomy-children">${renderCollectionTree(node.children, level + 1)}</div>` : ""}
    </section>`).join("");
}

async function renderCollections() {
  const collections = await api("/api/collections/tree");
  main.innerHTML = `
    ${pageBanner(t("collections.title"), t("collections.description"))}
    <div class="container">
      ${breadcrumbs([{label:t("nav.home"),route:"/"},{label:t("collections.title"),route:"/collections"}])}
      <div class="section-heading"><h2>${t("collections.title")}</h2></div>
      <div class="collection-tree">${renderCollectionTree(collections)}</div>
    </div>`;
  bindPageEvents();
}

async function renderBrowse() {
  const params = new URLSearchParams(location.search);
  const q = params.get("q") || "";
  const subject = params.get("subject") || "";
  const type = params.get("type") || "";
  const year = params.get("year") || "";
  const collection = params.get("collection") || "";
  const author = params.get("author") || "";
  const department = params.get("department") || "";
  const language = params.get("language") || "";
  const sort = params.get("sort") || "newest";
  const page = params.get("page") || "1";
  const pageSize = 6;
  const query = new URLSearchParams({ q, subject, author, department, type, year, collection, language, sort, page, limit: String(pageSize) });
  const [result, collections] = await Promise.all([
    api(`/api/resources?${query}`),
    api("/api/collections")
  ]);
  const currentQuery = new URLSearchParams(location.search);
  main.innerHTML = `
    ${pageBanner(t("browse.title"), t("browse.description"))}
    <div class="container">
      ${breadcrumbs([{label:t("nav.home"),route:"/"},{label:t("browse.title"),route:"/browse"}])}
      <div class="browse-layout">
        <button class="mobile-filter-toggle" id="mobile-filter-toggle" type="button" aria-expanded="false">⚙ ${t("status.filters")}</button>
        <aside class="filter-panel">
          <h2 class="filter-title">${t("browse.filter")}</h2>
          <form id="browse-filter">
            <div class="filter-group"><label for="q">${t("browse.search")}</label><input id="q" name="q" value="${escapeHtml(q)}" placeholder="${t("search.placeholder")}"></div>
            <div class="filter-group"><label for="author">${t("browse.author")}</label><input id="author" name="author" value="${escapeHtml(author)}" placeholder="${t("browse.author")}"></div>
            <div class="filter-group"><label for="subject">${t("browse.subject")}</label><select id="subject" name="subject">
              ${["","Agriculture","Education","Business & Economics","Computer Science","Health Sciences"].map(v => `<option value="${v}" ${subject===v?"selected":""}>${v?translateValue("subject",v):t("browse.allSubjects")}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="type">${t("browse.type")}</label><select id="type" name="type">
              ${["","Article","Thesis","Conference Paper","Book Chapter","Research Paper","Research Report"].map(v => `<option value="${v}" ${type===v?"selected":""}>${v?translateValue("type",v):t("browse.allTypes")}</option>`).join("")}
            </select></div>
              <div class="filter-group"><label for="year">${t("browse.year")}</label><select id="year" name="year">
                ${["","2024","2023","2022","2021","2020"].map(v => `<option value="${v}" ${year===v?"selected":""}>${v||(t("browse.allYears"))}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="collection">${t("browse.collection")}</label><select id="collection" name="collection">
              <option value="">${t("browse.allCollections")}</option>
              ${collections.map(item => {
                const name = translateValue("collection", item.name);
                const parent = item.parent_name ? translateValue("collection", item.parent_name) : "";
                const label = parent ? `${parent} / ${name}` : name;
                return `<option value="${item.id}" ${collection===String(item.id)?"selected":""}>${escapeHtml(label)}</option>`;
              }).join("")}
            </select></div>
              <div class="filter-group"><label for="language">${t("browse.language")}</label><select id="language" name="language">
                ${["","English","Amharic","Oromo","Other"].map(v => `<option value="${v}" ${language===v?"selected":""}>${v?translateValue("language",v):t("browse.allLanguages")}</option>`).join("")}
              </select></div>
            <div class="filter-group"><label for="department">${t("browse.department")}</label><input id="department" name="department" value="${escapeHtml(department)}" placeholder="${t("browse.department")}"></div>
            <div class="filter-actions"><button class="primary-button" type="submit">${t("common.apply")}</button><button class="secondary-button" type="button" id="reset-filter">${t("common.reset")}</button></div>
          </form>
        </aside>
        <section>
          <div class="results-toolbar"><strong>${t("search.results",{start:result.total?(result.page-1)*pageSize+1:0,end:Math.min(result.page*pageSize,result.total),total:result.total})}</strong>
            <label>${t("search.sort")} <select id="sort">
              <option value="newest" ${sort==="newest"?"selected":""}>${t("search.newest")}</option>
              <option value="oldest" ${sort==="oldest"?"selected":""}>${t("search.oldest")}</option>
              <option value="title" ${sort==="title"?"selected":""}>${t("search.title")}</option>
            </select></label>
          </div>
          ${result.rows.length ? `<div class="resource-list">${result.rows.map(resourceRow).join("")}</div>` : `<div class="empty-state"><h3>${t("search.empty")}</h3><p>${t("search.emptyHelp")}</p></div>`}
          ${renderPagination(result.page,result.pages,currentQuery)}
        </section>
      </div>
    </div>`;
  bindPageEvents();
  document.querySelector("#browse-filter").addEventListener("submit",(event)=>{
    event.preventEvent?.();
  });
  document.querySelector("#browse-filter").onsubmit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const next = new URLSearchParams(Object.entries(values).filter(([,value]) => value));
    navigate(`/browse?${next}`);
  };
  document.querySelector("#reset-filter").onclick = () => navigate("/browse");
  document.querySelector("#sort").onchange = (event) => {
    currentQuery.set("sort", event.target.value);
    currentQuery.set("page","1");
    navigate(`/browse?${currentQuery}`);
  };
}

function resourceRow(resource) {
  resource = translateMetadata(resource);
  return `<article class="resource-row">
    <span class="tag">${escapeHtml(resource.type)}</span>
    <h3><button class="text-button" data-resource="${resource.id}">${escapeHtml(resource.title)}</button></h3>
    <div class="resource-meta"><span>${escapeHtml(resource.author)}</span><span>${escapeHtml(resource.year)}</span><span>${escapeHtml(resource.subject)}</span><span>${escapeHtml(resource.language)}</span></div>
  </article>`;
}

function renderPagination(page,pages,currentQuery) {
  if (pages <= 1) return "";
  let html = `<div class="pagination">`;
  for (let index=1; index<=pages; index++) {
    const query = new URLSearchParams(currentQuery);
    query.set("page",String(index));
    html += `<button class="${index===page?"active":""}" data-query="${escapeHtml(query.toString())}">${index}</button>`;
  }
  return html + "</div>";
}

async function renderResource(id) {
  const rawResource = await api(`/api/resources/${id}`);
  const resource = translateMetadata(rawResource);
  const relatedResult = await api(`/api/resources?subject=${encodeURIComponent(rawResource.subject)}&limit=24`);
  const related = relatedResult.rows.filter((item) => item.id !== resource.id).slice(0,3);
  let saved = false;
  if (appState.auth) {
    try {
      await api(`/api/account/recent/${rawResource.id}`, { method: "POST", body: "{}" });
      const library = await api("/api/account/library");
      saved = library.bookmarks.some((item) => item.id === rawResource.id);
    } catch (error) {
      showToast(error.message);
    }
  }
  main.innerHTML = `
    <div class="container">
      ${breadcrumbs([{label:t("nav.home"),route:"/"},{label:t("browse.title"),route:"/browse"},{label:t("resource.resource"),route:"/resource/"+id}])}
      <div class="detail-layout">
        <article class="detail-card">
          <span class="tag">${escapeHtml(resource.type)}</span>
          <h1>${escapeHtml(resource.title)}</h1>
          <p><strong>${t("detail.author")}:</strong> ${escapeHtml(resource.author)}</p>
          <h2>${t("detail.abstract")}</h2>
          <p>${escapeHtml(resource.abstract)}</p>
          <dl class="metadata-grid">
            <dt>${t("detail.year")}</dt><dd>${resource.year}</dd>
            <dt>${t("detail.subject")}</dt><dd>${escapeHtml(resource.subject)}</dd>
            <dt>${t("detail.department")}</dt><dd>${escapeHtml(resource.department)}</dd>
            <dt>${t("detail.type")}</dt><dd>${escapeHtml(resource.type)}</dd>
            <dt>${t("detail.language")}</dt><dd>${escapeHtml(resource.language)}</dd>
            <dt>${t("detail.collection")}</dt><dd>${escapeHtml(resource.collection_name)}</dd>
            <dt>${t("detail.keywords")}</dt><dd>${escapeHtml(resource.keywords)}</dd>
            <dt>${t("detail.identifier")}</dt><dd>${escapeHtml(resource.identifier || t("detail.notAssigned"))}</dd>
            <dt>${t("detail.access")}</dt><dd>${escapeHtml(resource.access_level)}</dd>
          </dl>
          ${appState.auth ? `<button class="bookmark-action detail-bookmark" data-bookmark="${resource.id}" data-saved="${saved}" aria-label="${t(saved ? "library.remove" : "library.save")}">${saved ? "★" : "☆"} ${t(saved ? "library.remove" : "library.save")}</button>` : ""}
        </article>
        <aside class="side-card">
          <h3>${t("detail.access")}</h3>
          <p>${rawResource.access_level === "Open" ? t("detail.openText") : t("detail.restricted")}</p>
          ${rawResource.access_level === "Open" ? `<button class="primary-button" id="download-resource">${t("detail.open")}</button>` : `<button class="secondary-button" id="request-resource">${t("detail.request")}</button>`}
        </aside>
      </div>
      ${related.length ? `<section class="home-section reveal-section" style="margin-top:38px"><div class="section-heading"><div><span class="eyebrow">${t("home.continue")}</span><h2>${t("detail.related")}</h2></div></div><div class="resource-grid">${related.map(resourceCard).join("")}</div></section>` : ""}
    </div>`;
  bindPageEvents();
  document.querySelector("#download-resource")?.addEventListener("click",()=>showToast(t("alert.download")));
  document.querySelector("#request-resource")?.addEventListener("click",()=>openModal(t("detail.request"),`<p>${t("alert.requestAccess")}</p>`));
}

function renderAbout() {
  main.innerHTML = `
    ${pageBanner(t("about.title"),t("about.description"))}
    <div class="container doc-layout">
      <aside class="doc-menu"><button data-doc="about">${t("nav.about")}</button><button data-doc="ia">${t("about.ia")}</button><button data-doc="docs">${t("about.documents")}</button><button data-doc="testing">${t("help.title")}</button></aside>
      <article class="doc-content" id="doc-content"></article>
    </div>`;
  renderDoc("about");
  bindPageEvents();
}

function renderDoc(section) {
  const content = document.querySelector("#doc-content");
  if (!content) return;
  const docs = {
    about:`<h2>${t("about.project")}</h2><p>${t("about.projectText")}</p><h2>${t("about.mission")}</h2><p>${t("about.missionText")}</p><h2>${t("about.vision")}</h2><p>${t("about.visionText")}</p><h2>${t("about.objectives")}</h2><ul><li>${t("about.objective1")}</li><li>${t("about.objective2")}</li><li>${t("about.objective3")}</li><li>${t("about.objective4")}</li></ul><p><strong>${t("about.note")}</strong> ${t("about.noteText")}</p>`,
    ia:`<h2>${t("about.ia")}</h2><h3>${t("about.org")}</h3><p>${t("about.orgText")}</p><h3>${t("about.nav")}</h3><p>${t("about.navText")}</p><h3>${t("about.metadata")}</h3><p>${t("about.metadataText")}</p><h3>${t("about.maintenance")}</h3><p>${t("about.maintenanceText")}</p><h3>${t("about.accessibility")}</h3><p>${t("about.accessibilityText")}</p>`,
    docs:`<h2>${t("about.documents")}</h2><p>${t("about.documentsText")}</p><ul><li>${t("about.doc1")}</li><li>${t("about.doc2")}</li><li>${t("about.doc3")}</li><li>${t("about.doc4")}</li><li>${t("about.doc5")}</li><li>${t("about.doc6")}</li><li>${t("about.doc7")}</li><li>${t("about.doc8")}</li><li>${t("about.doc9")}</li><li>${t("about.doc10")}</li></ul><p><a href="/docs/project-plan.txt" download>${t("about.downloadPlan")}</a></p>`,
    testing:`<h2>${t("testing.title")}</h2><p><strong>${t("testing.planned")}</strong> ${t("testing.plannedText")}</p><h3>${t("testing.tasks")}</h3><ol><li>${t("testing.task1")}</li><li>${t("testing.task2")}</li><li>${t("testing.task3")}</li><li>${t("testing.task4")}</li><li>${t("testing.task5")}</li><li>${t("testing.task6")}</li></ol><h3>${t("testing.template")}</h3><table><thead><tr><th>${t("testing.tester")}</th><th>${t("testing.group")}</th><th>${t("testing.task")}</th><th>${t("testing.completed")}</th><th>${t("testing.feedback")}</th></tr></thead><tbody></tbody></table><p><a href="/docs/testing-tasks.txt" download>${t("testing.downloadTasks")}</a><br><a href="/docs/testing-record.csv" download>${t("testing.downloadRecord")}</a><br><a href="/docs/requirements-traceability.csv" download>${t("testing.downloadMatrix")}</a></p>`
  };
  content.innerHTML = docs[section] || docs.about;
}

function renderHelp() {
  main.innerHTML = `
    ${pageBanner(t("help.title"),t("help.description"))}
    <div class="container"><div class="doc-layout">
      <aside class="doc-menu"><button data-help="search">${t("nav.search")}</button><button data-help="filters">${t("status.filters")}</button><button data-help="access">${t("detail.access")}</button></aside>
      <article class="doc-content" id="help-content"></article>
    </div></div>`;
  renderHelpContent("search");
  bindPageEvents();
}

function renderHelpContent(section) {
  const content = document.querySelector("#help-content");
  if (!content) return;
  content.innerHTML = {
    search:`<h2>${t("help.search")}</h2><p>${t("help.searchText")}</p>`,
    filters:`<h2>${t("help.filters")}</h2><p>${t("help.filtersText")}</p>`,
    access:`<h2>${t("help.access")}</h2><p>${t("help.accessText")}</p>`
  }[section];
}

async function renderAdmin() {
  if (!appState.auth || appState.auth.user?.role !== "admin") {
    openModal(t("admin.signIn"), loginFormHtml());
    return renderHome();
  }
  const [stats,resources,collections,tree,users] = await Promise.all([
    api("/api/stats"), api("/api/resources?limit=24"), api("/api/collections"), api("/api/collections/tree"), api("/api/admin/users")
  ]);
  const allCollections = flattenCollections(tree);
  main.innerHTML = `
    <section class="admin-welcome"><div class="container"><span class="eyebrow">${t("admin.management")}</span><h1>${t("admin.welcome", { name: escapeHtml(appState.auth.user.name) })}</h1><p>${t("admin.welcomeText")}</p></div></section>
    <div class="container admin-container">
      <div class="admin-layout">
        <aside class="admin-nav"><strong>${t("admin.shortcuts")}</strong><button data-admin-target="#resources">${t("admin.manage")}</button><button data-admin-target="#collections">${t("admin.collections")}</button><button data-admin-target="#users">${t("admin.users")}</button><button id="add-resource">${t("admin.addResource")}</button><button data-route="/">${t("admin.viewWebsite")}</button></aside>
        <section>
          <div class="admin-summary"><div><strong>${stats.resources}</strong><span>${t("admin.resources")}</span></div><div><strong>${stats.collections}</strong><span>${t("admin.collections")}</span></div><div><strong>${users.length}</strong><span>${t("admin.users")}</span></div><div><strong>${stats.subjects}</strong><span>${t("browse.subject")}</span></div></div>
          <section class="admin-section" id="resources"><div class="section-heading"><h2>${t("admin.manage")}</h2><button class="primary-button" id="add-resource">${t("admin.addResource")}</button></div>
          <div style="overflow:auto"><table class="admin-table"><thead><tr><th>${t("admin.titleField")}</th><th>${t("admin.authorField")}</th><th>${t("admin.yearField")}</th><th>${t("admin.actions")}</th></tr></thead><tbody>
            ${resources.rows.map(r=>`<tr><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.author)}</td><td>${r.year}</td><td><button class="text-button" data-edit-resource="${r.id}">${t("common.edit")}</button> <button class="text-button" data-delete-resource="${r.id}">${t("common.delete")}</button></td></tr>`).join("")}
          </tbody></table></div>
          </section>
          <section class="admin-section" id="collections"><div class="section-heading"><div><h2>${t("admin.manageCollections")}</h2><p>${t("admin.collectionHelp")}</p></div><button class="primary-button" id="add-collection">${t("admin.addCollection")}</button></div>
            <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>${t("admin.collection")}</th><th>${t("admin.parentCollection")}</th><th>${t("admin.resources")}</th><th>${t("admin.actions")}</th></tr></thead><tbody>
              ${collections.map((collection) => `<tr><td>${escapeHtml(translateValue("collection", collection.name))}</td><td>${escapeHtml(collection.parent_name ? translateValue("collection", collection.parent_name) : t("admin.topLevel"))}</td><td>${collection.total_resource_count}</td><td><button class="text-button" data-edit-collection="${collection.id}">${t("common.edit")}</button> <button class="text-button" data-delete-collection="${collection.id}">${t("common.delete")}</button></td></tr>`).join("")}
            </tbody></table></div>
          </section>
          <section class="admin-section" id="users"><div class="section-heading"><div><h2>${t("admin.users")}</h2><p>${t("admin.userDirectory")}</p></div><button class="primary-button" id="add-user">${t("admin.addUser")}</button></div>
            <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>${t("auth.name")}</th><th>${t("auth.email")}</th><th>${t("account.role")}</th></tr></thead><tbody>
              ${users.map((user) => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td>${t(`account.role.${user.role}`)}</td></tr>`).join("")}
            </tbody></table></div>
          </section>
        </section>
      </div>
    </div>`;
  bindPageEvents();
  document.querySelector("#add-resource").onclick = () => openResourceForm(collections);
  document.querySelectorAll("[data-edit-resource]").forEach(button => button.onclick=async()=>{
    const resource = await api(`/api/resources/${button.dataset.editResource}`);
    openResourceForm(collections,resource);
  });
  document.querySelectorAll("[data-delete-resource]").forEach(button => button.onclick=async()=>{
    if (!confirm(t("admin.deleteConfirm"))) return;
    try {
      await api(`/api/resources/${button.dataset.deleteResource}`,{method:"DELETE"});
      showToast(t("admin.deleteSuccess"));
      render();
    } catch (error) { showToast(error.message); }
  });
  document.querySelector("#add-collection").onclick = () => openCollectionForm(allCollections);
  document.querySelectorAll("[data-edit-collection]").forEach((button) => {
    button.onclick = () => openCollectionForm(allCollections, collections.find((item) => item.id === Number(button.dataset.editCollection)));
  });
  document.querySelectorAll("[data-delete-collection]").forEach((button) => {
    button.onclick = async () => {
      if (!confirm(t("admin.deleteCollectionConfirm"))) return;
      try {
        await api(`/api/admin/collections/${button.dataset.deleteCollection}`, { method: "DELETE" });
        showToast(t("admin.collectionDeleted"));
        render();
      } catch (error) { showToast(error.message); }
    };
  });
  document.querySelector("#add-user").onclick = openUserForm;
  document.querySelectorAll("[data-admin-target]").forEach((button) => {
    button.onclick = () => document.querySelector(button.dataset.adminTarget)?.scrollIntoView({ behavior: "smooth" });
  });
}

function flattenCollections(nodes, result = []) {
  for (const node of nodes) {
    result.push(node);
    flattenCollections(node.children || [], result);
  }
  return result;
}

function openCollectionForm(collections, collection = null) {
  const title = collection ? t("admin.editCollection") : t("admin.addCollection");
  const parents = collections.filter((item) => item.id !== collection?.id);
  modalContent.innerHTML = `<h2 id="modal-title">${title}</h2><form class="auth-form" id="collection-form">
    <label>${t("admin.collectionName")}<input name="name" required value="${escapeHtml(collection?.name || "")}"></label>
    <label>${t("admin.collectionDescription")}<textarea name="description" rows="3" required>${escapeHtml(collection?.description || "")}</textarea></label>
    <label>${t("admin.parentCollection")}<select name="parent_id"><option value="">${t("admin.topLevel")}</option>${parents.map((parent) => `<option value="${parent.id}" ${collection?.parent_id === parent.id ? "selected" : ""}>${escapeHtml(translateValue("collection", parent.name))}</option>`).join("")}</select></label>
    <button class="primary-button" type="submit">${t("common.save")}</button>
  </form>`;
  modal.hidden = false;
  document.querySelector("#collection-form").onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.parent_id = data.parent_id ? Number(data.parent_id) : null;
    try {
      await api(collection ? `/api/admin/collections/${collection.id}` : "/api/admin/collections", {
        method: collection ? "PUT" : "POST",
        body: JSON.stringify(data)
      });
      modal.hidden = true;
      showToast(t(collection ? "admin.collectionUpdated" : "admin.collectionCreated"));
      render();
    } catch (error) { showToast(error.message); }
  };
}

const passwordEyeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
const passwordEyeOffIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 3l18 18"></path><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"></path><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.4 0 9.4 4.1 10 7a11.8 11.8 0 0 1-3.1 4.4"></path><path d="M6.6 6.6C4.2 7.9 2.5 10 2 12c.6 2.5 4.6 7 10 7a10.8 10.8 0 0 0 4-.8"></path></svg>`;

function passwordFieldHtml(attributes) {
  const label = escapeHtml(t("auth.showPassword"));
  return `<span class="password-input"><input type="password" ${attributes}><button class="password-toggle" type="button" data-password-toggle aria-label="${label}" title="${label}" aria-pressed="false">${passwordEyeIcon}</button></span>`;
}

function bindPasswordToggles(root = modalContent) {
  root.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.onclick = () => {
      const input = button.parentElement.querySelector("input");
      const visible = input.type === "password";
      const label = t(visible ? "auth.hidePassword" : "auth.showPassword");
      input.type = visible ? "text" : "password";
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(visible));
      button.title = label;
      button.innerHTML = visible ? passwordEyeOffIcon : passwordEyeIcon;
    };
  });
}

function openUserForm() {
  modalContent.innerHTML = `<h2 id="modal-title">${t("admin.createUser")}</h2><form class="auth-form" id="user-form">
    <label>${t("auth.name")}<input name="name" minlength="2" required></label>
    <label>${t("auth.email")}<input name="email" type="email" required></label>
    <div class="password-field-group"><label for="user-account-password">${t("auth.password")}</label>${passwordFieldHtml('id="user-account-password" name="password" minlength="8" required')}</div>
    <label>${t("account.role")}<select name="role"><option value="student">${t("account.role.student")}</option><option value="staff">${t("account.role.staff")}</option><option value="researcher">${t("account.role.researcher")}</option></select></label>
    <button class="primary-button" type="submit">${t("admin.createUser")}</button>
  </form>`;
  modal.hidden = false;
  bindPasswordToggles();
  document.querySelector("#user-form").onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("/api/admin/users", { method: "POST", body: JSON.stringify(data) });
      modal.hidden = true;
      showToast(t("admin.userCreated"));
      render();
    } catch (error) { showToast(error.message); }
  };
}

function openResourceForm(collections,resource=null) {
  const title = resource ? t("admin.editResourceTitle") : t("admin.addResourceTitle");
  const assignableCollections = collections.filter((collection) =>
    Number(collection.child_count) === 0 || collection.id === resource?.collection_id
  );
  modalContent.innerHTML = `<h2 id="modal-title">${title}</h2><form class="auth-form" id="resource-form">
    ${["title","author","abstract","subject","department","keywords","identifier"].map(field=>{
      const labelMap={title:"admin.titleField",author:"admin.authorField",abstract:"admin.abstract",subject:"browse.subject",department:"browse.department",keywords:"admin.keywords",identifier:"admin.identifier"};
      const label=t(labelMap[field]);
      if (field==="abstract") return `<label>${label}<textarea name="${field}" rows="4" required>${resource?.[field]?escapeHtml(resource[field]):""}</textarea></label>`;
      return `<label>${label}<input name="${field}" ${field==="identifier"?"":"required"} value="${escapeHtml(resource?.[field]||"")}"></label>`;
    }).join("")}
    <label>${t("admin.publicationYear")}<input name="year" type="number" min="1900" max="2100" required value="${resource?.year||2026}"></label>
    <label>${t("admin.documentType")}<select name="type">${["Article","Thesis","Conference Paper","Book Chapter","Research Paper","Research Report"].map(v=>`<option value="${v}" ${resource?.type===v?"selected":""}>${translateValue("type",v)}</option>`).join("")}</select></label>
    <label>${t("admin.language")}<select name="language">${["English","Amharic","Oromo","Other"].map(v=>`<option value="${v}" ${resource?.language===v?"selected":""}>${translateValue("language",v)}</option>`).join("")}</select></label>
    <label>${t("admin.collection")}<select name="collection_id">${assignableCollections.map(c=>`<option value="${c.id}" ${resource?.collection_id===c.id?"selected":""}>${escapeHtml(translateValue("collection",c.name))}</option>`).join("")}</select></label>
    <label>${t("admin.access")}<select name="access_level">${["Open","Restricted"].map(v=>`<option value="${v}" ${resource?.access_level===v?"selected":""}>${translateValue("access",v)}</option>`).join("")}</select></label>
    <button class="primary-button" type="submit">${resource?t("admin.saveChanges"):t("admin.addResource")}</button>
  </form>`;
  modal.hidden=false;
  document.querySelector("#resource-form").onsubmit=async(event)=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(event.currentTarget));
    data.year=Number(data.year); data.collection_id=Number(data.collection_id);
    try {
      await api(resource?`/api/resources/${resource.id}`:"/api/resources",{method:resource?"PUT":"POST",body:JSON.stringify(data)});
      modal.hidden=true;
      showToast(resource?t("admin.updateSuccess"):t("admin.addSuccess"));
      render();
    } catch(error) { showToast(error.message); }
  };
}

function loginFormHtml() {
  return `<h2 id="modal-title">${t("auth.login")}</h2><form class="auth-form" id="login-form">
    <label>${t("auth.email")}<input name="email" type="email" autocomplete="username" required></label>
    <div class="password-field-group"><label for="login-password">${t("auth.password")}</label>${passwordFieldHtml('id="login-password" name="password" autocomplete="current-password" required')}</div>
    <button class="primary-button" type="submit">${t("auth.login")}</button>
    <button class="secondary-button" type="button" id="open-register">${t("auth.register")}</button>
    <p class="muted">${t("auth.demo")}</p>
  </form>`;
}

function registerFormHtml() {
  return `<h2 id="modal-title">${t("auth.register")}</h2><form class="auth-form" id="register-form">
    <label>${t("auth.name")}<input name="name" minlength="2" required></label>
    <label>${t("auth.email")}<input name="email" type="email" required></label>
    <div class="password-field-group"><label for="register-password">${t("auth.password")}</label>${passwordFieldHtml('id="register-password" name="password" minlength="8" required')}</div>
    <button class="primary-button" type="submit">${t("auth.register")}</button>
  </form>`;
}

function openModal(title,html) {
  modalContent.innerHTML = html.includes("id=\"modal-title\"") ? html : `<h2 id="modal-title">${escapeHtml(title)}</h2>${html}`;
  modal.hidden=false;
  bindPasswordToggles();
  document.querySelector("#open-register")?.addEventListener("click",()=>openModal(t("auth.register"),registerFormHtml()));
  if (document.querySelector("#login-form")) {
    document.querySelector("#login-form").onsubmit=async(event)=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(event.currentTarget));
      try {
        const result=await api("/api/auth/login",{method:"POST",body:JSON.stringify(data)});
        appState.auth={token:result.token,user:result.user};
        localStorage.setItem("hul-auth",JSON.stringify(appState.auth));
        if (result.user.language) window.HULI18n.setLanguage(result.user.language);
        applyTranslations();
        modal.hidden=true;
        updateAuthButton();
        showToast(t("auth.loginSuccess"));
        if (result.user.role === "admin") navigate("/admin");
        else navigate("/");
      } catch(error) { showToast(error.message); }
    };
  }
  if (document.querySelector("#register-form")) {
    document.querySelector("#register-form").onsubmit=async(event)=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(event.currentTarget));
      data.language=window.HULI18n.language;
      try {
        const result=await api("/api/auth/register",{method:"POST",body:JSON.stringify(data)});
        appState.auth={token:result.token,user:result.user};
        localStorage.setItem("hul-auth",JSON.stringify(appState.auth));
        modal.hidden=true;
        updateAuthButton();
        showToast(t("auth.registerSuccess"));
        navigate("/");
      } catch(error) { showToast(error.message); }
    };
  }
}

function updateAuthButton() {
  const login = document.querySelector("#login-button");
  const register = document.querySelector("#register-button");
  const menuWrap = document.querySelector("#account-menu-wrap");
  const accountButton = document.querySelector("#account-button");
  if (!login || !register || !menuWrap || !accountButton) return;
  const authenticated = Boolean(appState.auth);
  login.hidden = authenticated;
  register.hidden = authenticated;
  menuWrap.hidden = !authenticated;
  if (!authenticated) return;
  const user = appState.auth.user;
  accountButton.textContent = user.name;
  document.querySelector("#account-menu-name").textContent = user.name;
  document.querySelector("#account-menu-email").textContent = user.email;
  document.querySelector("#account-dashboard").hidden = user.role !== "admin";
}

function confirmLogout() {
  openModal(t("auth.logout"), `<p>${t("auth.logoutConfirm")}</p><button class="primary-button" id="confirm-logout">${t("auth.logout")}</button>`);
  document.querySelector("#confirm-logout").onclick = async () => {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch (error) {
      showToast(error.message);
      if (appState.auth) return;
    }
    appState.auth = null;
    localStorage.removeItem("hul-auth");
    modal.hidden = true;
    document.querySelector("#account-menu").classList.remove("open");
    updateAuthButton();
    showToast(t("auth.logoutSuccess"));
    navigate("/");
  };
}

function bindPageEvents() {
  document.querySelectorAll("[data-route]").forEach(button=>{
    button.onclick=()=>navigate(button.dataset.route);
  });
  document.querySelectorAll("[data-resource]").forEach(button=>{
    button.onclick=()=>navigate(`/resource/${button.dataset.resource}`);
  });
  document.querySelectorAll("[data-collection]").forEach(button=>{
    const id=button.dataset.collection;
    button.onclick=()=>navigate(`/browse?collection=${encodeURIComponent(id)}&page=1`);
  });
  document.querySelectorAll("[data-doc]").forEach(button=>button.onclick=()=>renderDoc(button.dataset.doc));
  document.querySelectorAll("[data-help]").forEach(button=>button.onclick=()=>renderHelpContent(button.dataset.help));
  document.querySelectorAll("[data-query]").forEach(button=>button.onclick=()=>{
    navigate(`/browse?${button.dataset.query}`);
  });
  document.querySelectorAll("[data-bookmark]").forEach((button) => {
    button.onclick = () => toggleBookmark(button.dataset.bookmark, button.dataset.saved === "true");
  });
}

async function render() {
  const path=routePath();
  document.querySelectorAll(".nav-link").forEach(link=>link.classList.toggle("active",
    (path==="/"&&link.dataset.route==="/")||(path!=="/"&&link.dataset.route!=="/"&&path.startsWith(link.dataset.route))));
  try {
    if(path==="/") await renderHome();
    else if(path==="/library") await renderLibrary();
    else if(path==="/profile") renderProfile();
    else if(path==="/collections") await renderCollections();
    else if(path==="/browse") await renderBrowse();
    else if(path.startsWith("/resource/")) await renderResource(path.split("/")[2]);
    else if(path==="/about") renderAbout();
    else if(path==="/help") renderHelp();
    else if(path==="/admin") {
      if (appState.auth?.user?.role === "admin") await renderAdmin();
      else {
        history.replaceState({}, "", "/");
        if (appState.auth) showToast(t("admin.denied"));
        await renderHome();
      }
    }
    else { main.innerHTML=`<div class="container empty-state"><h1>${t("error.page")}</h1><button class="primary-button" data-route="/">${t("error.home")}</button></div>`; bindPageEvents(); }
  } catch(error) {
    if (!appState.auth && ["/admin", "/library", "/profile"].includes(path)) {
      history.replaceState({}, "", "/");
      showToast(t("auth.required"));
      await renderHome();
    } else {
      main.innerHTML=`<div class="container empty-state"><h2>${t("error.load")}</h2><p>${escapeHtml(error.message)}</p></div>`;
    }
  }
  initPremiumEffects();
  applyTranslations();
  updateAuthButton();
}

document.querySelectorAll("[data-route]").forEach(button=>button.onclick=()=>navigate(button.dataset.route));
document.querySelector("#header-search").onclick=()=>navigate("/browse");
document.querySelector("#login-button").onclick=()=>openModal(t("auth.login"),loginFormHtml());
document.querySelector("#register-button").onclick=()=>openModal(t("auth.register"),registerFormHtml());
document.querySelector("#account-button").onclick=(event)=>{
  event.stopPropagation();
  const menu=document.querySelector("#account-menu");
  const open=menu.classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded",String(open));
};
document.querySelectorAll("[data-account-route]").forEach((button)=>button.onclick=()=>navigate(button.dataset.accountRoute));
document.querySelector("#account-logout").onclick=confirmLogout;
document.addEventListener("click",(event)=>{
  if (!event.target.closest("#account-menu-wrap")) {
    document.querySelector("#account-menu")?.classList.remove("open");
    document.querySelector("#account-button")?.setAttribute("aria-expanded","false");
  }
});
const languageButton=document.querySelector("#language-button");
const languageMenu=document.querySelector("#language-menu");
languageButton?.addEventListener("click",(event)=>{
  event.stopPropagation();
  languageMenu.classList.toggle("open");
  languageButton.setAttribute("aria-expanded",String(languageMenu.classList.contains("open")));
});
document.querySelectorAll("[data-language]").forEach((button)=>{
  button.onclick=async()=>{
    window.HULI18n.setLanguage(button.dataset.language);
    applyTranslations();
    render();
    languageMenu.classList.remove("open");
    if (appState.auth) {
      try { await api("/api/account/preferences",{method:"PUT",body:JSON.stringify({language:button.dataset.language})}); } catch {}
    }
  };
});
document.addEventListener("click",(event)=>{
  if (!event.target.closest(".header-preference")) {
    languageMenu?.classList.remove("open");
  }
});
document.querySelector("#modal-close").onclick=()=>modal.hidden=true;
modal.onclick=(event)=>{ if(event.target===modal) modal.hidden=true; };
document.querySelector("#menu-button").onclick=(event)=>{
  const nav=document.querySelector(".main-nav");
  nav.classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded",nav.classList.contains("open"));
};
document.querySelectorAll(".dropdown-toggle").forEach((button) => {
  button.onclick = (event) => {
    event.stopPropagation();
    const dropdown = button.closest(".nav-dropdown");
    const open = dropdown.classList.toggle("open");
    button.setAttribute("aria-expanded", String(open));
  };
});
document.addEventListener("click", () => {
  document.querySelectorAll(".nav-dropdown.open").forEach((dropdown) => {
    dropdown.classList.remove("open");
    dropdown.querySelector(".dropdown-toggle")?.setAttribute("aria-expanded","false");
  });
});
const backToTop = document.querySelector("#back-to-top");
window.addEventListener("scroll", () => {
  backToTop?.classList.toggle("visible", window.scrollY > 420);
}, { passive:true });
backToTop?.addEventListener("click", () => window.scrollTo({ top:0, behavior:"smooth" }));
window.addEventListener("popstate",render);

async function initializeApplication() {
  if (appState.auth) {
    try {
      const { user } = await api("/api/auth/me");
      appState.auth.user = user;
      localStorage.setItem("hul-auth", JSON.stringify(appState.auth));
      if (user.language) window.HULI18n.setLanguage(user.language);
    } catch {
      appState.auth = null;
      localStorage.removeItem("hul-auth");
    }
  }
  updateAuthButton();
  applyTranslations();
  await render();
}

initializeApplication();
