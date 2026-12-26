const appState = { auth: JSON.parse(localStorage.getItem("hul-auth") || "null") };
const main = document.querySelector("#main-content");
const modal = document.querySelector("#modal-backdrop");
const modalContent = document.querySelector("#modal-content");

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[char]));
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
  return `<article class="resource-card">
    <span class="tag">${escapeHtml(resource.type)}</span>
    <h3><button class="text-button" data-resource="${resource.id}">${escapeHtml(resource.title)}</button></h3>
    <p>${escapeHtml(resource.author)} · ${escapeHtml(resource.year)}</p>
    <p>${escapeHtml(resource.abstract.slice(0, 130))}${resource.abstract.length > 130 ? "…" : ""}</p>
  </article>`;
}

async function renderHome() {
  const [stats, collections, result] = await Promise.all([
    api("/api/stats"),
    api("/api/collections"),
    api("/api/resources?limit=3")
  ]);
  main.innerHTML = `
    <section class="hero">
      <div class="hero-inner">
        <h1>Welcome to <span>Haramaya University Digital Library</span></h1>
        <p>Knowledge • Access • Research — Discover and access academic and cultural digital content.</p>
        <form class="search-box" id="home-search">
          <input name="q" aria-label="Search resources" placeholder="Search for a title, author, subject, or keyword">
          <button type="submit">Search</button>
        </form>
      </div>
    </section>
    <div class="container">
      <div class="quick-links" aria-label="Quick access">
        ${[["📚","Browse resources","/browse"],["🏛️","Collections","/collections"],["🎓","Theses","/browse?type=Thesis"],["📰","Articles","/browse?type=Article"],["👤","Authors","/browse"],["ℹ️","About","/about"]].map(([icon,label,route]) =>
          `<button class="quick-link" data-route="${route}"><span>${icon}</span>${label}</button>`).join("")}
      </div>
      <section style="margin-top:38px">
        <div class="section-heading"><h2>Communities &amp; Collections</h2><button class="text-button" data-route="/collections">View all &gt;</button></div>
        <div class="collection-grid">
          ${collections.slice(0,6).map((collection, index) => `<article class="collection-card">
            <div class="icon">${["🏛️","📰","🎓","📚","🎤","🔬"][index]}</div>
            <h3>${escapeHtml(collection.name)}</h3>
            <p>${escapeHtml(collection.description)}</p>
            <button class="text-button" data-collection="${collection.id}">Browse ${collection.resource_count} resources &gt;</button>
          </article>`).join("")}
        </div>
      </section>
      <section style="margin-top:38px">
        <div class="section-heading"><h2>Featured Publications</h2><button class="text-button" data-route="/browse">Browse all &gt;</button></div>
        <div class="resource-grid">${result.rows.map(resourceCard).join("")}</div>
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
    ${pageBanner("Communities & Collections", "Explore academic communities and resource collections.")}
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Communities & Collections",route:"/collections"}])}
      <div class="section-heading"><h2>Communities &amp; Collections</h2></div>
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
  const sort = params.get("sort") || "newest";
  const page = params.get("page") || "1";
  const query = new URLSearchParams({ q, subject, type, year, collection, sort, page, limit: "6" });
  const [result, collections] = await Promise.all([
    api(`/api/resources?${query}`),
    api("/api/collections")
  ]);
  const currentQuery = new URLSearchParams(location.search);
  main.innerHTML = `
    ${pageBanner("Browse Resources", "Search and filter the university's academic materials.")}
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Browse Resources",route:"/browse"}])}
      <div class="browse-layout">
        <aside class="filter-panel">
          <h2 class="filter-title">Filter</h2>
          <form id="browse-filter">
            <div class="filter-group"><label for="q">Search</label><input id="q" name="q" value="${escapeHtml(q)}" placeholder="Keyword"></div>
            <div class="filter-group"><label for="subject">Subject</label><select id="subject" name="subject">
              ${["","Agriculture","Education","Business & Economics","Computer Science","Health Sciences"].map(v => `<option ${subject===v?"selected":""}>${v||"All subjects"}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="type">Document type</label><select id="type" name="type">
              ${["","Article","Thesis","Conference Paper","Book Chapter","Research Paper","Research Report"].map(v => `<option ${type===v?"selected":""}>${v||"All types"}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="year">Publication year</label><select id="year" name="year">
              ${["","2024","2023","2022","2021","2020"].map(v => `<option ${year===v?"selected":""}>${v||"All years"}</option>`).join("")}
            </select></div>
            <div class="filter-group"><label for="collection">Collection</label><select id="collection" name="collection">
              <option value="">All collections</option>
              ${collections.map(item => `<option value="${item.id}" ${collection===String(item.id)?"selected":""}>${escapeHtml(item.name)}</option>`).join("")}
            </select></div>
            <div class="filter-actions"><button class="primary-button" type="submit">Apply</button><button class="secondary-button" type="button" id="reset-filter">Reset</button></div>
          </form>
        </aside>
        <section>
          <div class="results-toolbar"><strong>Showing ${result.rows.length ? 1 : 0}–${result.rows.length} of ${result.total} resources</strong>
            <label>Sort by <select id="sort">
              <option value="newest" ${sort==="newest"?"selected":""}>Newest</option>
              <option value="oldest" ${sort==="oldest"?"selected":""}>Oldest</option>
              <option value="title" ${sort==="title"?"selected":""}>Title (A-Z)</option>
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
  main.innerHTML = `
    <div class="container">
      ${breadcrumbs([{label:"Home",route:"/"},{label:"Browse Resources",route:"/browse"},{"label":"Resource Details",route:`/resource/${id}`}])}
      <div class="detail-layout">
        <article class="detail-card">
          <span class="tag">${escapeHtml(resource.type)}</span>
          <h1>${escapeHtml(resource.title)}</h1>
          <p><strong>Author:</strong> ${escapeHtml(resource.author)}</p>
          <h2>Abstract</h2>
          <p>${escapeHtml(resource.abstract)}</p>
          <dl class="metadata-grid">
            <dt>Publication date</dt><dd>${resource.year}</dd>
            <dt>Subject</dt><dd>${escapeHtml(resource.subject)}</dd>
            <dt>Department</dt><dd>${escapeHtml(resource.department)}</dd>
            <dt>Document type</dt><dd>${escapeHtml(resource.type)}</dd>
            <dt>Language</dt><dd>${escapeHtml(resource.language)}</dd>
            <dt>Collection</dt><dd>${escapeHtml(resource.collection_name)}</dd>
            <dt>Keywords</dt><dd>${escapeHtml(resource.keywords)}</dd>
            <dt>Identifier</dt><dd>${escapeHtml(resource.identifier || "Not assigned")}</dd>
            <dt>Access</dt><dd>${escapeHtml(resource.access_level)}</dd>
          </dl>
        </article>
        <aside class="side-card">
          <h3>Access</h3>
          <p>${resource.access_level === "Open" ? "This demonstration record is available to open." : "This resource is marked restricted. Sign in or contact the library."}</p>
          ${resource.access_level === "Open" ? '<button class="primary-button" id="download-resource">View record</button>' : '<button class="secondary-button" id="request-resource">Request access</button>'}
        </aside>
      </div>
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
      modal.hidden=true; render();
    } catch(error) { alert(error.message); }
  };
}

function loginFormHtml() {
  return `<h2 id="modal-title">Sign in</h2><form class="auth-form" id="login-form">
    <label>Email<input name="email" type="email" required value="admin@haramaya.edu.et"></label>
    <label>Password<input name="password" type="password" required value="admin123"></label>
    <button class="primary-button" type="submit">Sign in</button><p class="muted">Demo administrator account: use the prefilled credentials.</p>
  </form>`;
}

function openModal(title,html) {
  modalContent.innerHTML = html.includes("id=\"modal-title\"") ? html : `<h2 id="modal-title">${escapeHtml(title)}</h2>${html}`;
  modal.hidden=false;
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
        if (result.user.role==="admin") navigate("/admin");
      } catch(error) { alert(error.message); }
    };
  }
}

function updateAuthButton() {
  const button=document.querySelector("#login-button");
  if (appState.auth) {
    button.textContent=appState.auth.user.role==="admin"?"Dashboard":"Profile";
    button.onclick=()=>navigate(appState.auth.user.role==="admin"?"/admin":"/");
  } else {
    button.textContent="Sign in";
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
}

document.querySelectorAll("[data-route]").forEach(button=>button.onclick=()=>navigate(button.dataset.route));
document.querySelector("#header-search").onclick=()=>navigate("/browse");
document.querySelector("#modal-close").onclick=()=>modal.hidden=true;
modal.onclick=(event)=>{ if(event.target===modal) modal.hidden=true; };
document.querySelector("#menu-button").onclick=(event)=>{
  const nav=document.querySelector(".main-nav");
  nav.classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded",nav.classList.contains("open"));
};
window.addEventListener("popstate",render);
updateAuthButton();
render();
