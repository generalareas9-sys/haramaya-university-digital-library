const appState = { auth: JSON.parse(localStorage.getItem("hul-auth") || "null") };
const main = document.querySelector("#main-content");
const modal = document.querySelector("#modal-backdrop");
const modalContent = document.querySelector("#modal-content");

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[char]));
}

function t(key, vars) {
  return window.HULI18n?.t(key, vars) || key;
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
    element.setAttribute("aria-label", t(element.dataset.i18nAria));
  });
  const code = document.querySelector("#language-code");
  if (code) code.textContent = window.HULI18n.language.toUpperCase();
  const themeIcon = document.querySelector("#theme-icon");
  if (themeIcon) {
    const mode = window.HULTheme.get();
    themeIcon.textContent = mode === "light" ? "☀" : mode === "dark" ? "☾" : "◐";
  }
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.language === window.HULI18n.language);
  });
  document.querySelectorAll("[data-theme]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.theme === window.HULTheme.get());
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
    throw new Error(body.error || "Request failed");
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

function resourceCard(resource) {
  return `<article class="resource-card reveal-card">
    <div class="resource-card-top">
      <span class="tag">${escapeHtml(resource.type)}</span>
      <span class="resource-year">${escapeHtml(resource.year)}</span>
    </div>
    <h3><button class="text-button" data-resource="${resource.id}">${escapeHtml(resource.title)}</button></h3>
    <p class="resource-author"><span aria-hidden="true">◉</span> ${escapeHtml(resource.author)}</p>
    <p>${escapeHtml(resource.abstract.slice(0, 118))}${resource.abstract.length > 118 ? "…" : ""}</p>
    <button class="card-action" data-resource="${resource.id}">View resource <span aria-hidden="true">→</span></button>
  </article>`;
}

async function renderHome() {
  const [stats, collections, result, popular] = await Promise.all([
    api("/api/stats"),
    api("/api/collections"),
    api("/api/resources?limit=3"),
    api("/api/resources?sort=newest&limit=6")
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
        </div>
      </div>
    </section>
    <div class="container">
      <section class="home-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">Repository</span><h2>${t("sections.featured")}</h2></div>
          <button class="text-button" data-route="/collections">View all collections <span>→</span></button>
        </div>
        <div class="collection-grid">
          ${collections.slice(0,6).map((collection, index) => `<article class="collection-card">
            <div class="icon">${["🏛️","📰","🎓","📚","🎤","🔬"][index]}</div>
            <h3>${escapeHtml(collection.name)}</h3>
            <p>${escapeHtml(collection.description)}</p>
            <button class="collection-link" data-collection="${collection.id}">${collection.resource_count} resources <span>→</span></button>
          </article>`).join("")}
        </div>
      </section>
      <section class="home-section subject-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">Explore</span><h2>Browse by subject</h2></div>
        </div>
        <div class="subject-grid">
          ${[["🌾","Agriculture"],["📖","Education"],["📈","Business & Economics"],["💻","Computer Science"],["🩺","Health Sciences"]].map(([icon,subject]) =>
            `<button class="subject-card" data-route="/browse?subject=${encodeURIComponent(subject)}"><span>${icon}</span><strong>${subject}</strong><em>Explore subject →</em></button>`).join("")}
        </div>
      </section>
      <section class="home-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">Latest knowledge</span><h2>Recently added resources</h2></div>
          <button class="text-button" data-route="/browse">Browse all <span>→</span></button>
        </div>
        <div class="resource-grid">${result.rows.map(resourceCard).join("")}</div>
      </section>
      <section class="home-section popular-section reveal-section">
        <div class="section-heading">
          <div><span class="eyebrow">Discover</span><h2>Popular academic resources</h2></div>
        </div>
        <div class="resource-list popular-list">${popular.rows.map(resourceRow).join("")}</div>
      </section>
      <section class="about-banner reveal-section">
        <div>
          <span class="eyebrow">About the library</span>
          <h2>Preserving knowledge.<br>Advancing learning.</h2>
        </div>
        <p>The Digital Library provides a structured gateway to university research and academic resources through clear classification, accessible navigation and meaningful metadata.</p>
        <button class="hero-primary" data-route="/about">Learn about us <span>→</span></button>
      </section>
    </div>
    <section class="stats"><div class="stats-inner">
      <div><strong>${stats.resources}</strong><span>Resources</span></div>
      <div><strong>${stats.collections}</strong><span>Collections</span></div>
      <div><strong>${stats.subjects}</strong><span>Subjects</span></div>
      <div><strong>${stats.authors}</strong><span>Authors</span></div>
    </div></section>`;
  bindPageEvents();
  document.querySelector("#home-search").addEventListener("submit", (event) => {
    event.preventDefault();
    navigate(`/browse?q=${encodeURIComponent(new FormData(event.currentTarget).get("q"))}`);
  });
}

async function renderCollections() {
  const collections = await api("/api/collections");
  main.innerHTML = `
    ${pageBanner(t("collections.title"), t("collections.description"))}
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Communities & Collections",route:"/collections"}])}
      <div class="section-heading"><h2>${t("collections.title")}</h2></div>
      <div class="collections-layout" style="grid-template-columns:1fr">
        ${collections.map((collection,index) => `<article class="collection-row">
          <div class="icon">${["🏛️","📰","🎓","📚","🎤","🔬"][index]}</div>
          <div><h3>${escapeHtml(collection.name)}</h3><p>${escapeHtml(collection.description)} · ${collection.resource_count} resources</p></div>
          <button class="primary-button" data-collection="${collection.id}">Browse →</button>
        </article>`).join("")}
      </div>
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
  const sort = params.get("sort") || "newest";
  const page = params.get("page") || "1";
  const query = new URLSearchParams({ q, subject, author, department, type, year, collection, sort, page, limit: "6" });
  const [result, collections] = await Promise.all([
    api(`/api/resources?${query}`),
    api("/api/collections")
  ]);
  const currentQuery = new URLSearchParams(location.search);
  main.innerHTML = `
    ${pageBanner(t("browse.title"), t("browse.description"))}
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Browse Resources",route:"/browse"}])}
      <div class="browse-layout">
        <button class="mobile-filter-toggle" id="mobile-filter-toggle" type="button" aria-expanded="false">⚙ Filters</button>
        <aside class="filter-panel">
          <h2 class="filter-title">${t("browse.filter")}</h2>
          <form id="browse-filter">
            <div class="filter-group"><label for="q">${t("browse.search")}</label><input id="q" name="q" value="${escapeHtml(q)}" placeholder="${t("search.placeholder")}"></div>
            <div class="filter-group"><label for="author">${t("browse.author")}</label><input id="author" name="author" value="${escapeHtml(author)}" placeholder="${t("browse.author")}"></div>
            <div class="filter-group"><label for="subject">${t("browse.subject")}</label><select id="subject" name="subject">
              ${["","Agriculture","Education","Business & Economics","Computer Science","Health Sciences"].map(v => `<option ${subject===v?"selected":""}>${v||(t("browse.allSubjects"))}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="type">${t("browse.type")}</label><select id="type" name="type">
              ${["","Article","Thesis","Conference Paper","Book Chapter","Research Paper","Research Report"].map(v => `<option ${type===v?"selected":""}>${v||(t("browse.allTypes"))}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="year">${t("browse.year")}</label><select id="year" name="year">
              ${["","2024","2023","2022","2021","2020"].map(v => `<option ${year===v?"selected":""}>${v||(t("browse.allYears"))}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="collection">${t("browse.collection")}</label><select id="collection" name="collection">
              <option value="">${t("browse.allCollections")}</option>
              ${collections.map(item => `<option value="${item.id}" ${collection===String(item.id)?"selected":""}>${escapeHtml(item.name)}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="department">${t("browse.department")}</label><input id="department" name="department" value="${escapeHtml(department)}" placeholder="${t("browse.department")}"></div>
            <div class="filter-actions"><button class="primary-button" type="submit">${t("common.apply")}</button><button class="secondary-button" type="button" id="reset-filter">${t("common.reset")}</button></div>
          </form>
        </aside>
        <section>
          <div class="results-toolbar"><strong>${t("search.results",{start:result.rows.length?1:0,end:result.rows.length,total:result.total})}</strong>
            <label>${t("search.sort")} <select id="sort">
              <option value="newest" ${sort==="newest"?"selected":""}>${t("search.newest")}</option>
              <option value="oldest" ${sort==="oldest"?"selected":""}>${t("search.oldest")}</option>
              <option value="title" ${sort==="title"?"selected":""}>${t("search.title")}</option>
            </select></label>
          </div>
          ${result.rows.length ? `<div class="resource-list">${result.rows.map(resourceRow).join("")}</div>` : `<div class="empty-state"><h3>No resources found</h3><p>Try a broader keyword or reset the filters.</p></div>`}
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
  const resource = await api(`/api/resources/${id}`);
  const relatedResult = await api(`/api/resources?subject=${encodeURIComponent(resource.subject)}&limit=24`);
  const related = relatedResult.rows.filter((item) => item.id !== resource.id).slice(0,3);
  main.innerHTML = `
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Browse Resources",route:"/browse"},{"label":"Resource Details",route:`/resource/${id}`}])}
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
        </article>
        <aside class="side-card">
          <h3>${t("detail.access")}</h3>
          <p>${resource.access_level === "Open" ? t("detail.openText") : t("detail.restricted")}</p>
          ${resource.access_level === "Open" ? `<button class="primary-button" id="download-resource">${t("detail.open")}</button>` : `<button class="secondary-button" id="request-resource">${t("detail.request")}</button>`}
        </aside>
      </div>
      ${related.length ? `<section class="home-section reveal-section" style="margin-top:38px"><div class="section-heading"><div><span class="eyebrow">Continue exploring</span><h2>Related resources</h2></div></div><div class="resource-grid">${related.map(resourceCard).join("")}</div></section>` : ""}
    </div>`;
  bindPageEvents();
  document.querySelector("#download-resource")?.addEventListener("click",()=>alert("Demonstration record: no external document file is attached."));
  document.querySelector("#request-resource")?.addEventListener("click",()=>openModal("Request access",`<p>This is a demonstration access request. No official university service is invoked.</p>`));
}

function renderAbout() {
  main.innerHTML = `
    ${pageBanner("About the Digital Library","A practical Information Architecture academic project")}
    <div class="container doc-layout">
      <aside class="doc-menu"><button data-doc="about">About</button><button data-doc="ia">IA Strategy</button><button data-doc="docs">Project Documentation</button><button data-doc="testing">Testing Plan</button></aside>
      <article class="doc-content" id="doc-content"></article>
    </div>`;
  renderDoc("about");
  bindPageEvents();
}

function renderDoc(section) {
  const content = document.querySelector("#doc-content");
  if (!content) return;
  const docs = {
    about:`<h2>About this project</h2><p>The Haramaya University Digital Library is a demonstration platform designed to make academic information easier to organize, discover, access, and maintain.</p><h2>Mission</h2><p>Provide a clear, usable, and well-structured gateway to university-related academic resources.</p><h2>Vision</h2><p>A sustainable digital information environment that supports learning, research, and knowledge sharing.</p><h2>Objectives</h2><ul><li>Improve resource discovery</li><li>Apply consistent metadata and classifications</li><li>Support search and filtering</li><li>Provide accessible navigation</li></ul><p><strong>Note:</strong> Demo records are clearly separated from verified institutional publications.</p>`,
    ia:`<h2>Information Architecture Strategy</h2><h3>Organization schemes</h3><p>The system uses hierarchical collections, subject-based browsing, chronological sorting, alphabetical titles, and task-based shortcuts.</p><h3>Navigation</h3><p>Persistent header navigation, breadcrumbs, clear collections, and contextual search support orientation.</p><h3>Metadata</h3><p>Each record includes title, author, abstract, publication year, subject, department, type, language, keywords, collection, identifier, and access level.</p><h3>Maintenance</h3><p>An administrator can manage resources; the relational database preserves collections and resource relationships.</p><h3>Accessibility</h3><p>The interface uses keyboard-operable controls, semantic structure, visible focus, labels, contrast, and responsive layouts.</p>`,
    docs:`<h2>Academic deliverables</h2><p>This project includes the functional website and the following documentation evidence:</p><ul><li>14-requirement traceability checklist</li><li>Problem–solution table</li><li>User groups and personas</li><li>User tasks</li><li>Classification hierarchy</li><li>Organization scheme analysis</li><li>Navigation and sitemap</li><li>Three wireframes</li><li>User-testing plan</li><li>Evaluation report template</li></ul><p><a href="/docs/project-plan.txt" download>Download project plan</a></p>`,
    testing:`<h2>User Evaluation Plan</h2><p><strong>Planned participation:</strong> Select at least five people across three groups. Actual dates and results must be recorded only after testing.</p><h3>Representative tasks</h3><ol><li>Find an Agriculture publication.</li><li>Browse Theses and Dissertations.</li><li>Find a resource by author.</li><li>Filter results by publication year.</li><li>Open a record and identify its metadata.</li><li>Use the collection navigation.</li></ol><h3>Record template</h3><table><thead><tr><th>Tester</th><th>Group</th><th>Task</th><th>Completed</th><th>Difficulty / Feedback</th></tr></thead><tbody><tr><td>PLANNED-01</td><td>Student</td><td>Find 2024 publication</td><td>Pending real test</td><td>Record after testing</td></tr></tbody></table><p><a href="/docs/testing-tasks.txt" download>Download testing tasks</a><br><a href="/docs/testing-record.csv" download>Download testing record template</a><br><a href="/docs/requirements-traceability.csv" download>Download requirements traceability matrix</a></p>`
  };
  content.innerHTML = docs[section] || docs.about;
}

function renderHelp() {
  main.innerHTML = `
    ${pageBanner("Help","Get oriented and complete common library tasks")}
    <div class="container"><div class="doc-layout">
      <aside class="doc-menu"><button data-help="search">Search</button><button data-help="filters">Filters</button><button data-help="access">Access</button></aside>
      <article class="doc-content" id="help-content"></article>
    </div></div>`;
  renderHelpContent("search");
  bindPageEvents();
}

function renderHelpContent(section) {
  const content = document.querySelector("#help-content");
  if (!content) return;
  content.innerHTML = {
    search:"<h2>How to search</h2><p>Enter a title, author, subject, keyword, or abstract term on the homepage or browse page. Press Enter or select Search.</p>",
    filters:"<h2>Using filters</h2><p>Select one or more subject, document type, and year filters. Select Apply. Use Reset to clear all filters.</p>",
    access:"<h2>Accessing resources</h2><p>Open any result to review metadata. Open demonstrations are clearly labeled. Restricted records are not represented as downloadable university materials."
  }[section];
}

async function renderAdmin() {
  if (!appState.auth || appState.auth.user?.role !== "admin") {
    openModal("Administrator sign in", loginFormHtml());
    return renderHome();
  }
  const [stats,resources,collections,users] = await Promise.all([
    api("/api/stats"), api("/api/resources?limit=24"), api("/api/collections"), api("/api/admin/users")
  ]);
  main.innerHTML = `
    <div class="container"><h1>Administration Dashboard</h1>
      <div class="admin-layout">
        <aside class="admin-nav"><button class="active">Overview</button><button id="add-resource">Add Resource</button><button data-route="/">View Website</button></aside>
        <section>
          <div class="stats" style="border-radius:10px;margin-bottom:16px"><div class="stats-inner" style="padding:18px"><div><strong>${stats.resources}</strong><span>Resources</span></div><div><strong>${collections.length}</strong><span>Collections</span></div><div><strong>${users.length}</strong><span>Users</span></div></div></div>
          <h2>Manage Resources</h2>
          <div style="overflow:auto"><table class="admin-table"><thead><tr><th>Title</th><th>Author</th><th>Year</th><th>Actions</th></tr></thead><tbody>
            ${resources.rows.map(r=>`<tr><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.author)}</td><td>${r.year}</td><td><button class="text-button" data-edit-resource="${r.id}">Edit</button> <button class="text-button" data-delete-resource="${r.id}">Delete</button></td></tr>`).join("")}
          </tbody></table></div>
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
    if (!confirm("Delete this demonstration resource?")) return;
    await api(`/api/resources/${button.dataset.deleteResource}`,{method:"DELETE"});
    showToast("Resource deleted successfully");
    render();
  });
}

function openResourceForm(collections,resource=null) {
  const title = resource ? "Edit resource" : "Add resource";
  modalContent.innerHTML = `<h2 id="modal-title">${title}</h2><form class="auth-form" id="resource-form">
    ${["title","author","abstract","subject","department","keywords","identifier"].map(field=>{
      const label=field[0].toUpperCase()+field.slice(1);
      if (field==="abstract") return `<label>${label}<textarea name="${field}" rows="4" required>${resource?.[field]?escapeHtml(resource[field]):""}</textarea></label>`;
      return `<label>${label}<input name="${field}" ${field==="identifier"?"":"required"} value="${escapeHtml(resource?.[field]||"")}"></label>`;
    }).join("")}
    <label>Publication year<input name="year" type="number" min="1900" max="2100" required value="${resource?.year||2026}"></label>
    <label>Document type<select name="type">${["Article","Thesis","Conference Paper","Book Chapter","Research Paper","Research Report"].map(v=>`<option ${resource?.type===v?"selected":""}>${v}</option>`).join("")}</select></label>
    <label>Language<select name="language">${["English","Amharic","Oromo","Other"].map(v=>`<option ${resource?.language===v?"selected":""}>${v}</option>`).join("")}</select></label>
    <label>Collection<select name="collection_id">${collections.map(c=>`<option value="${c.id}" ${resource?.collection_id===c.id?"selected":""}>${escapeHtml(c.name)}</option>`).join("")}</select></label>
    <label>Access<select name="access_level">${["Open","Restricted"].map(v=>`<option ${resource?.access_level===v?"selected":""}>${v}</option>`).join("")}</select></label>
    <button class="primary-button" type="submit">${resource?"Save changes":"Add resource"}</button>
  </form>`;
  modal.hidden=false;
  document.querySelector("#resource-form").onsubmit=async(event)=>{
    event.preventDefault();
    const data=Object.fromEntries(new FormData(event.currentTarget));
    data.year=Number(data.year); data.collection_id=Number(data.collection_id);
    try {
      await api(resource?`/api/resources/${resource.id}`:"/api/resources",{method:resource?"PUT":"POST",body:JSON.stringify(data)});
      modal.hidden=true;
      showToast(resource?"Resource updated successfully":"Resource created successfully");
      render();
    } catch(error) { alert(error.message); }
  };
}

function loginFormHtml() {
  return `<h2 id="modal-title">Sign in</h2><form class="auth-form" id="login-form">
    <label>${t("auth.email")}<input name="email" type="email" required value="admin@haramaya.edu.et"></label>
    <label>${t("auth.password")}<input name="password" type="password" required value="admin123"></label>
    <button class="primary-button" type="submit">${t("auth.login")}</button>
    <button class="secondary-button" type="button" id="open-register">${t("auth.register")}</button>
    <p class="muted">${t("auth.demo")}</p>
  </form>`;
}

function registerFormHtml() {
  return `<h2 id="modal-title">${t("auth.register")}</h2><form class="auth-form" id="register-form">
    <label>${t("auth.name")}<input name="name" minlength="2" required></label>
    <label>${t("auth.email")}<input name="email" type="email" required></label>
    <label>${t("auth.password")}<input name="password" type="password" minlength="8" required></label>
    <button class="primary-button" type="submit">${t("auth.register")}</button>
  </form>`;
}

function openModal(title,html) {
  modalContent.innerHTML = html.includes("id=\"modal-title\"") ? html : `<h2 id="modal-title">${escapeHtml(title)}</h2>${html}`;
  modal.hidden=false;
  document.querySelector("#open-register")?.addEventListener("click",()=>openModal(t("auth.register"),registerFormHtml()));
  if (document.querySelector("#login-form")) {
    document.querySelector("#login-form").onsubmit=async(event)=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(event.currentTarget));
      try {
        const result=await api("/api/auth/login",{method:"POST",body:JSON.stringify(data)});
        appState.auth={token:result.token,user:result.user};
        localStorage.setItem("hul-auth",JSON.stringify(appState.auth));
        modal.hidden=true;
        updateAuthButton();
        showToast("Signed in successfully");
        if (result.user.role==="admin") navigate("/admin");
      } catch(error) { alert(error.message); }
    };
  }
  if (document.querySelector("#register-form")) {
    document.querySelector("#register-form").onsubmit=async(event)=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(event.currentTarget));
      data.language=window.HULI18n.language;
      data.theme=window.HULTheme.get();
      try {
        const result=await api("/api/auth/register",{method:"POST",body:JSON.stringify(data)});
        appState.auth={token:result.token,user:result.user};
        localStorage.setItem("hul-auth",JSON.stringify(appState.auth));
        modal.hidden=true;
        updateAuthButton();
        showToast(t("auth.registerSuccess"));
      } catch(error) { alert(error.message); }
    };
  }
}

function updateAuthButton() {
  const button=document.querySelector("#login-button");
  if (appState.auth) {
    button.textContent=appState.auth.user.role==="admin"?t("nav.dashboard"):appState.auth.user.name;
    button.onclick=()=>openModal(appState.auth.user.name,`
      <p><strong>${t("nav.profile")}</strong><br>${escapeHtml(appState.auth.user.name)}<br>${escapeHtml(appState.auth.user.email)}</p>
      ${appState.auth.user.role==="admin"?`<button class="primary-button" id="account-dashboard">${t("nav.dashboard")}</button>`:""}
      <button class="secondary-button" id="account-logout">${t("auth.logout")}</button>
    `);
    document.addEventListener("click", (event) => {
      if (event.target?.id==="account-dashboard") navigate("/admin");
      if (event.target?.id==="account-logout") {
        modal.hidden=true;
        openModal(t("auth.logout"),`<p>${t("auth.logoutConfirm")}</p><button class="primary-button" id="confirm-logout">${t("auth.logout")}</button>`);
        document.querySelector("#confirm-logout").onclick=async()=>{
          try {
            await api("/api/auth/logout",{method:"POST",body:"{}"});
          } catch {}
          appState.auth=null;
          localStorage.removeItem("hul-auth");
          modal.hidden=true;
          updateAuthButton();
          showToast(t("auth.logoutSuccess"));
          navigate("/");
        };
      }
    });
  } else {
    button.textContent=t("nav.login");
    button.onclick=()=>openModal("Sign in",loginFormHtml());
  }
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
}

async function render() {
  const path=routePath();
  document.querySelectorAll(".nav-link").forEach(link=>link.classList.toggle("active",
    (path==="/"&&link.dataset.route==="/")||(path!=="/"&&link.dataset.route!=="/"&&path.startsWith(link.dataset.route))));
  try {
    if(path==="/") await renderHome();
    else if(path==="/collections") await renderCollections();
    else if(path==="/browse") await renderBrowse();
    else if(path.startsWith("/resource/")) await renderResource(path.split("/")[2]);
    else if(path==="/about") renderAbout();
    else if(path==="/help") renderHelp();
    else if(path==="/admin") await renderAdmin();
    else { main.innerHTML=`<div class="container empty-state"><h1>Page not found</h1><button class="primary-button" data-route="/">Go home</button></div>`; bindPageEvents(); }
  } catch(error) {
    main.innerHTML=`<div class="container empty-state"><h2>Unable to load this page</h2><p>${escapeHtml(error.message)}</p></div>`;
  }
  initPremiumEffects();
  applyTranslations();
}

document.querySelectorAll("[data-route]").forEach(button=>button.onclick=()=>navigate(button.dataset.route));
document.querySelector("#header-search").onclick=()=>navigate("/browse");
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
const themeButton=document.querySelector("#theme-button");
const themeMenu=document.querySelector("#theme-menu");
themeButton?.addEventListener("click",(event)=>{
  event.stopPropagation();
  themeMenu.classList.toggle("open");
  themeButton.setAttribute("aria-expanded",String(themeMenu.classList.contains("open")));
});
document.querySelectorAll("[data-theme]").forEach((button)=>{
  button.onclick=async()=>{
    window.HULTheme.set(button.dataset.theme);
    applyTranslations();
    themeMenu.classList.remove("open");
    if (appState.auth) {
      try { await api("/api/account/preferences",{method:"PUT",body:JSON.stringify({theme:button.dataset.theme})}); } catch {}
    }
  };
});
document.addEventListener("click",(event)=>{
  if (!event.target.closest(".header-preference")) {
    languageMenu?.classList.remove("open");
    themeMenu?.classList.remove("open");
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
updateAuthButton();
applyTranslations();
render();
