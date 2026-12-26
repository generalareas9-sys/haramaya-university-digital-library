# Haramaya University Digital Library
## Final Information Architecture Project Evaluation

**Evaluation date:** 2026-12-26  
**Project type:** Information Architecture academic prototype  
**Overall status:** Functional prototype with an implemented and regression-tested collection hierarchy. Requirement 13 remains pending real participant sessions, and fluent proofreading of Afaan Oromo and Amharic remains pending.

> This is a student project prototype, not an official Haramaya University service. The database contains demonstration records, not verified institutional publications.

## 1. Introduction and objectives

The project demonstrates how academic resources can be organized, labeled, navigated, searched, filtered, and presented through a responsive digital-library interface. Its objectives are to improve sample-resource discovery, standardize displayed metadata, provide understandable browse paths, support three interface languages, and enable administrator maintenance of sample records.

## 2. Information problems and implemented responses

| Information problem | Prototype response | Evidence |
|---|---|---|
| Users may not know where a resource is | Homepage search, subject shortcuts, browse page, and collections | `public/app.js`; `GET /api/resources`; `GET /api/collections` |
| Inconsistent resource grouping complicates browsing | Nested parent/child collections, descendant-aware browse actions, and document-type labels | `server.js`; `GET /api/collections/tree`; `public/app.js` |
| Users can lose context while navigating | Persistent header, collection actions, and breadcrumbs on browse, collection, and detail pages | `public/index.html`; `public/app.js` |
| Broad keyword searches can return too much or too little | Metadata search and combined filters | `server.js`; `public/app.js` |
| Resource metadata may be fragmented | Consistent resource rows and detail-page metadata | `public/app.js` |
| Sample records need authorized maintenance | Administrator create, edit, and delete endpoints with server-side role checks | `server.js`; API verification below |

These are implemented design responses. Their effect on real users has not yet been measured.

## 3. User groups and common tasks

**Primary user groups**
- **Students:** find course and research materials, theses, and subject-specific records.
- **Lecturers/academic staff:** locate teaching or research materials and search by author, year, or department.
- **Researchers:** discover related studies and inspect abstracts, identifiers, publication years, and access status.

Administrators are also supported as maintainers through role-protected resource-management tools.

**Common tasks** include searching by keyword or author, browsing a subject or collection, filtering by publication year or language, sorting and paginating results, opening a record to identify metadata, and (for administrators) maintaining resource records.

## 4. Content organization and classification

Resource metadata includes title, author, abstract, year, subject, department, type, language, collection, keywords, identifier, and access level. Academic titles, names, abstracts, identifiers, and other source metadata remain in their stored language.

The database stores a self-referencing `collections.parent_id` hierarchy:

```text
Haramaya University Digital Library
└── Haramaya University Institutional Repository
    ├── Research Publications & Articles
    ├── Theses and Dissertations
    ├── Books and Book Chapters
    ├── Conferences and Seminars
    └── Other Academic Resources
```

The existing six collection IDs and all resource-to-collection IDs are preserved by the migration. The added Digital Library node is a browseable container; the Institutional Repository is a parent grouping. Parent browse actions include descendant resources. New resource assignments are restricted to leaf collections, while editing a legacy resource can retain its existing parent assignment. `GET /api/collections` keeps the six existing collection records and adds hierarchy metadata; `GET /api/collections/tree` returns the nested form. Document types remain resource labels, and subjects remain separate facets. This is a prototype taxonomy, not an asserted official Haramaya University classification.

## 5. Organization schemes

- **Subject-based:** subject shortcuts and filters.
- **Chronological:** publication-year filter and newest/oldest sort.
- **Alphabetical:** title A–Z sort.
- **Task-based:** search, browse, open a record, and maintain resources.
- **Hierarchical:** stored in SQLite and presented as a navigable three-level collection tree.

## 6. Navigation and search

The main header contains Home, Browse, Communities & Collections, About, Help, language selection, and a sign-in/profile action. Administrators open the dashboard from the profile menu. The collection directory shows parent and child relationships; selecting a parent browses its descendants. Collection filter options include the parent path. The sitemap and route descriptions are in `public/docs/project-plan.txt`.

The API searches title, author, subject, keywords, and abstract. The browse interface combines author, subject, department, document type, year, collection, and resource-language filters. Sorting and pagination are supported. Empty results show guidance. Resource detail pages display metadata and related records; the “open” action is a demonstration notice because real document files are not included.

## 7. IA strategy and wireframes

The strategy documents project goals, user groups, content/metadata, organization schemes, labeling, navigation, search, maintenance, accessibility, and evaluation in `public/docs/project-plan.txt`.

Three wireframes reflect the implemented homepage, nested collection directory, and browse/search layout:
- `public/docs/wireframes/homepage.svg`
- `public/docs/wireframes/collections.svg`
- `public/docs/wireframes/search-results.svg`

The existing homepage screenshot is `public/docs/screenshots/homepage.png`. No additional page screenshots were added in this evaluation.

## 8. Multilingual support

The interface uses centralized English, Afaan Oromo, and Amharic dictionaries. Each dictionary contains **364 unique, non-empty keys**, with **0 missing keys** relative to the English key set. Automated tests also verify duplicate declarations and literal translation references. New user-library and administrator experiences are translated; the collection hierarchy and parent-assignment validation have translated labels.

Browser checks covered Home, Browse, About, Help, Resource Details, and the Administrator Dashboard in all three languages. Switching, refresh/navigation persistence, authenticated preference persistence, profile labeling, and retaining language after logout were checked. Academic metadata remains in its source language.

The 364/364 measure is dictionary-key coverage, **not proof that every possible dynamic or hardcoded string has been audited**. The language proofreading report lists high-priority keys, but the complete Afaan Oromo and Amharic dictionaries still need fluent-speaker review. No native-speaker approval is claimed. See `public/docs/TRANSLATION_PROOFREADING_REPORT.md`.

## 9. Functionality and actual verification results

| Verification | Actual result |
|---|---|
| `npm test` | 5 tests passed, 0 failed, including hierarchy migration and account-library ownership/admin authorization tests |
| JavaScript syntax (`server.js`, `public/app.js`, `public/js/language.js`, all three dictionaries) | Passed `node --check` |
| Legacy-database migration test on disposable SQLite database | Passed: original collection/resource IDs retained; tree, aggregate counts, parent filters, detail paths, parent-assignment denial, leaf CRUD, and restart stability checked |
| Earlier API integration baseline | 28 checks passed before hierarchy work; the same 28-check script was not rerun in this task |
| Existing keyword, combined filters, result details, sorting/pagination, auth and logout behavior | Covered by the earlier API/browser baseline; hierarchy test specifically rechecked parent-aware category paths and browse behavior |
| Prior browser language/persistence checks | Passed on Home, Browse, About, Help, Details, and Admin in en/om/am before this hierarchy change |
| Current hierarchy browser review | Passed at desktop and 390px mobile: root and child categories are visible; parent and leaf browse paths work; category labels switch in Afaan Oromo and Amharic; Amharic detail collection path was checked; no page errors were observed |
| `git diff --check` and `git diff --cached --check` | Passed after final code and documentation edits |

All hierarchy integration writes used a disposable temporary database. The project's `digital-library.sqlite` was not modified. A complete current browser-console scan, tablet matrix, contrast audit, and screen-reader evaluation were not performed.

## 10. Usability evaluation status

**PENDING USER TESTING.** No real participant sessions have been conducted or reported. A moderator guide now includes the five-or-more participant recruitment plan, consent/instructions, six tasks, success criteria, and recording method in `public/docs/USABILITY_TESTING_GUIDE.md`. Use it with `public/docs/testing-tasks.txt` and the blank `public/docs/testing-record.csv`. Do not fill the record with planned or invented participants.

## 11. Requirements traceability

| # | Requirement | Status | Notes |
|---:|---|---|---|
| 1 | Solve at least five information problems | SATISFIED | Six problems, responses, and evidence are documented; user impact remains unmeasured. |
| 2 | Identify at least three user groups | SATISFIED | Students, lecturers/academic staff, and researchers. |
| 3 | Identify common user tasks | SATISFIED | Search, browse, filter, inspect, and maintain tasks documented. |
| 4 | Group information into categories and subcategories | SATISFIED | Six existing collections are grouped in a live parent-child hierarchy; document types remain resource labels. |
| 5 | Develop a hierarchical classification structure | SATISFIED | Three-level SQLite tree drives the collection directory and descendant browse; legacy resource links are preserved. |
| 6 | Select an organization scheme | SATISFIED | Subject, date, title, and task-based schemes are implemented. |
| 7 | Design the main navigation menu | SATISFIED | Header, language, account/profile, and administrator path are present. |
| 8 | Develop the navigation structure | SATISFIED | Sitemap and main routes are documented and exercised. |
| 9 | Design a keyword search interface | SATISFIED | Search, result presentation, sorting, pagination, and empty state checked. |
| 10 | Include appropriate search filters | SATISFIED | Includes resource language plus subject, author, department, type, year, and collection. |
| 11 | Prepare an IA strategy | SATISFIED | Strategy sections are documented in the project plan. |
| 12 | Design homepage and two additional wireframes | SATISFIED | Three updated SVG wireframes are included. |
| 13 | Evaluate with at least five users | PENDING USER TESTING | Real participants and genuine results are still required; no results are claimed. |
| 14 | Prepare at least five practical tasks | SATISFIED | Six tasks, start pages, success criteria, and a moderator guide are prepared. |

The machine-readable matrix is `public/docs/requirements-traceability.csv`.

## 12. Security and project limitations

- This is an academic prototype, not a production-ready library.
- Administrator bootstrap on a fresh database requires private `HUL_ADMIN_EMAIL` and `HUL_ADMIN_PASSWORD` environment variables. Existing database accounts are not rewritten.
- Sessions are held in server memory and expire; the browser stores the bearer token in localStorage. HTTPS, rate limiting, email verification, and password reset are not implemented.
- Resource validation is basic. There is no file upload or real document download.
- The database has sample records and a prototype hierarchy; the labels/groupings require review by the instructor or library stakeholders before being treated as an official taxonomy.
- Afaan Oromo and Amharic proofreading remains pending; dictionary coverage is not semantic certification.
- At least five real user evaluations, broader responsive/accessibility checks, and GitHub history/credential review remain outstanding.

## 13. Git and submission readiness

At the time of this evaluation, `.gitignore` and index-only removals for the tracked database and `node_modules` were staged; implementation and documentation edits were unstaged. The local database and dependency directory remained on disk. The user subsequently approved publication; the release commit and push are recorded in the repository history.

The cleanup removes the SQLite database and `node_modules` from the published snapshot, and no tracked `.env`, private-upload, credential-directory, or key-file paths were found in the reviewed index. `.gitignore` covers those patterns. The new release commit does not erase older Git history; prior published commits may still contain artifacts or demo credentials. Review and rotate any credentials from that history before deployment. No history rewrite was performed.

**Readiness assessment:** The hierarchy and user-testing preparation are implemented. Requirement 13 remains pending until five real sessions are completed, and fluent Afaan Oromo/Amharic review, current visual/accessibility checks, and GitHub history/credential cleanup remain open before final submission/deployment.

## 14. Role-based homepage and account library update

The homepage now has three distinct states: guest discovery, personalized signed-in member portal, and administrator management dashboard. The guest page has discovery/search/browse and register/sign-in actions. The member portal displays actual saved resources and recently viewed items, plus quick actions and recently added resources. Recently added uses a persisted `resources.created_at` timestamp; “popular collections” is ordered by the number of resources assigned under each collection. No recommendation engine or fabricated user activity is used.

New SQLite tables `bookmarks` and `recent_views` use `(user_id, resource_id)` ownership keys and cascading foreign keys. `GET /api/account/library`, bookmark save/remove routes, and recent-view recording require an active session and scope writes/reads to `req.user.id`. Existing databases are migrated without replacing resource or user rows. Startup validates the stored session through `/api/auth/me`; logout continues to invalidate the server session.

Administrators can manage resource records, create/edit collections, delete only empty leaf collections, list registered accounts, and provision student, staff/lecturer, or researcher accounts. Administrator creation is not exposed through that form. The collection root is protected against deletion/editing and re-parenting checks prevent cycles. All administrator endpoints require the server-side administrator role.

API additions: `GET /api/account/library`; `PUT`/`DELETE /api/account/bookmarks/:resourceId`; `POST /api/account/recent/:resourceId`; `POST /api/admin/users`; and `POST`/`PUT`/`DELETE /api/admin/collections` (with `:id` on update/delete). The README contains route details.

Automated verification for this update: `npm test` passed **5 tests, 0 failed**. The account integration test uses a disposable SQLite database and checks private ownership across two students, student/staff denial of administrator routes, staff login, admin-provisioned roles, bookmark idempotency/removal, view recording, recently-added ordering, collection-cycle and deletion safeguards, and logout invalidation. The three dictionaries have **364/364 non-empty keys each**. This confirms structural translation coverage, not linguistic quality.

Browser verification used a separate disposable preview database. Guest discovery and sign-in/register entry points were inspected; a student saved a resource and retained it after refresh, opened a resource and saw it in recent activity after navigation, and viewed their personalized portal. An administrator dashboard rendered resource, collection, and user-management sections; admin UI successfully provisioned a lecturer account. The lecturer signed in to the member portal, and a direct `/admin` attempt returned to the member homepage without displaying management controls. Authenticated library labels were switched to Afaan Oromo and Amharic and survived refresh; the administrator interface was also checked in both languages and after refresh. A 375px viewport had no horizontal overflow and its mobile menu opened. Guest, member, and administrator screenshots were captured in chat; none were added as project files. A complete browser-console, tablet, contrast, screen-reader, and native-language audit was not performed. Fluent proofreading and real user testing remain pending.
