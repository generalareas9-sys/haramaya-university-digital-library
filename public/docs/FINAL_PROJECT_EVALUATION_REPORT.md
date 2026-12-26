# Haramaya University Digital Library
## Final Information Architecture Project Evaluation

**Evaluation date:** 2026-12-26  
**Project type:** Information Architecture academic prototype  
**Overall status:** Functional prototype; not yet ready for final submission until user testing and remaining limitations below are addressed.

> This is a student project prototype, not an official Haramaya University service. The database contains demonstration records, not verified institutional publications.

## 1. Introduction and objectives

The project demonstrates how academic resources can be organized, labeled, navigated, searched, filtered, and presented through a responsive digital-library interface. Its objectives are to improve sample-resource discovery, standardize displayed metadata, provide understandable browse paths, support three interface languages, and enable administrator maintenance of sample records.

## 2. Information problems and implemented responses

| Information problem | Prototype response | Evidence |
|---|---|---|
| Users may not know where a resource is | Homepage search, subject shortcuts, browse page, and collections | `public/app.js`; `GET /api/resources`; `GET /api/collections` |
| Inconsistent resource grouping complicates browsing | Six named collections plus document-type labels | `server.js`; `GET /api/collections` |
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

The sample repository contains six collections:
- Haramaya University Institutional Repository
- Research Publications & Articles
- Theses and Dissertations
- Books and Book Chapters
- Conferences and Seminars
- Other Academic Resources

The documented classification maps document types under relevant collection labels. **The database itself stores flat collections rather than nested categories.** Subject is a separate facet. Therefore, Requirements 4 and 5 are marked partially satisfied pending either nested taxonomy implementation or instructor approval of the collection/type model.

## 5. Organization schemes

- **Subject-based:** subject shortcuts and filters.
- **Chronological:** publication-year filter and newest/oldest sort.
- **Alphabetical:** title A–Z sort.
- **Task-based:** search, browse, open a record, and maintain resources.
- **Hierarchical:** represented conceptually in documentation, but nested collection levels are not stored in the database.

## 6. Navigation and search

The main header contains Home, Browse, Communities & Collections, About, Help, language selection, and a sign-in/profile action. Administrators open the dashboard from the profile menu. The sitemap and route descriptions are in `public/docs/project-plan.txt`.

The API searches title, author, subject, keywords, and abstract. The browse interface combines author, subject, department, document type, year, collection, and resource-language filters. Sorting and pagination are supported. Empty results show guidance. Resource detail pages display metadata and related records; the “open” action is a demonstration notice because real document files are not included.

## 7. IA strategy and wireframes

The strategy documents project goals, user groups, content/metadata, organization schemes, labeling, navigation, search, maintenance, accessibility, and evaluation in `public/docs/project-plan.txt`.

Three wireframes reflect the implemented homepage, collection directory, and browse/search layout:
- `public/docs/wireframes/homepage.svg`
- `public/docs/wireframes/collections.svg`
- `public/docs/wireframes/search-results.svg`

The existing homepage screenshot is `public/docs/screenshots/homepage.png`. No additional page screenshots were added in this evaluation.

## 8. Multilingual support

The interface uses centralized English, Afaan Oromo, and Amharic dictionaries. Each dictionary contains **299 unique, non-empty keys**, with **0 missing keys** relative to the English key set. Automated tests also verify duplicate declarations and literal translation references.

Browser checks covered Home, Browse, About, Help, Resource Details, and the Administrator Dashboard in all three languages. Switching, refresh/navigation persistence, authenticated preference persistence, profile labeling, and retaining language after logout were checked. Academic metadata remains in its source language.

The 299/299 measure is dictionary-key coverage, **not proof that every possible dynamic or hardcoded string has been audited**. Native Afaan Oromo and Amharic reviewers should check grammar and academic terminology. The language report is `public/docs/COMPLETE_TRANSLATION_REPORT.txt`.

## 9. Functionality and actual verification results

| Verification | Actual result |
|---|---|
| `npm test` | 3 tests passed, 0 failed |
| JavaScript syntax (`server.js`, `public/app.js`, `public/js/language.js`) | Passed `node --check` |
| API integration on disposable SQLite database | 28 checks passed |
| Keyword, combined subject/year/language filters, empty results, sorting, pagination | Passed |
| Resource detail and collection endpoints | Passed |
| Registration and language preference API | Passed |
| Unauthenticated and ordinary-user administrator denials | Passed |
| Administrator create/update/delete and persistence | Passed on disposable database |
| Logout invalidation and denial after logout | Passed on disposable database |
| Browser language changes, persistence, and translated pages | Passed for the tested pages in en/om/am |
| Administrator profile/dashboard translation and logout | Passed in en/om/am on disposable database |
| Collections browse action and mobile navigation/filter panel at 390px | Passed |
| `prefers-reduced-motion` behavior | Passed |
| Light-only visual mode | Passed; no active theme switcher/controller loaded |
| `git diff --check` and `git diff --cached --check` | Passed after final documentation edits |

Mutating API and browser tests used temporary databases. The project database was not changed during verification. A complete browser-console scan, tablet matrix, contrast audit, and screen-reader evaluation were not performed.

## 10. Usability evaluation status

**PENDING USER TESTING.** No real participant sessions have been conducted or reported. Recruit at least five people representing students, lecturers/academic staff, and researchers. Use `public/docs/testing-tasks.txt` and record observed outcomes in the blank `public/docs/testing-record.csv`. Do not fill the record with planned or invented participants.

## 11. Requirements traceability

| # | Requirement | Status | Notes |
|---:|---|---|---|
| 1 | Solve at least five information problems | SATISFIED | Six problems, responses, and evidence are documented; user impact remains unmeasured. |
| 2 | Identify at least three user groups | SATISFIED | Students, lecturers/academic staff, and researchers. |
| 3 | Identify common user tasks | SATISFIED | Search, browse, filter, inspect, and maintain tasks documented. |
| 4 | Group information into categories and subcategories | PARTIALLY SATISFIED | Collections and types exist, but the live collection model is flat. |
| 5 | Develop a hierarchical classification structure | PARTIALLY SATISFIED | A documented tree exists; nested levels are not implemented in SQLite. |
| 6 | Select an organization scheme | SATISFIED | Subject, date, title, and task-based schemes are implemented. |
| 7 | Design the main navigation menu | SATISFIED | Header, language, account/profile, and administrator path are present. |
| 8 | Develop the navigation structure | SATISFIED | Sitemap and main routes are documented and exercised. |
| 9 | Design a keyword search interface | SATISFIED | Search, result presentation, sorting, pagination, and empty state checked. |
| 10 | Include appropriate search filters | SATISFIED | Includes resource language plus subject, author, department, type, year, and collection. |
| 11 | Prepare an IA strategy | SATISFIED | Strategy sections are documented in the project plan. |
| 12 | Design homepage and two additional wireframes | SATISFIED | Three updated SVG wireframes are included. |
| 13 | Evaluate with at least five users | PENDING USER TESTING | Real participants and genuine results are still required. |
| 14 | Prepare at least five practical tasks | SATISFIED | Six tasks include instructions and success criteria. |

The machine-readable matrix is `public/docs/requirements-traceability.csv`.

## 12. Security and project limitations

- This is an academic prototype, not a production-ready library.
- Administrator bootstrap on a fresh database requires private `HUL_ADMIN_EMAIL` and `HUL_ADMIN_PASSWORD` environment variables. Existing database accounts are not rewritten.
- Sessions are held in server memory and expire; the browser stores the bearer token in localStorage. HTTPS, rate limiting, email verification, and password reset are not implemented.
- Resource validation is basic. There is no file upload or real document download.
- The database has sample records and a flat collection taxonomy.
- Translation wording needs fluent-speaker review; dictionary coverage is not semantic certification.
- At least five real user evaluations, fuller responsive/accessibility checks, and a final GitHub cleanup review remain outstanding.

## 13. Git and submission readiness

Changes are **uncommitted and unpushed**. No commit or push was made. The working tree includes source and documentation edits; `.gitignore` and index-only removals for the tracked database and `node_modules` are staged for review. The corresponding files remain on the developer's disk.

The remote GitHub `main` branch still reflects the previously published revision until changes are explicitly approved, committed, and pushed. That older public revision includes tracked local artifacts and earlier demo credential material. Rotate any credentials associated with that revision before deployment; repository history cleanup may require separate approval.

**Readiness assessment:** Suitable for a supervised classroom demonstration after checking local administrator setup. Not fully ready for final academic submission until five real user sessions are recorded, the instructor accepts or the implementation adds nested classification, the two language translations receive fluent review, and GitHub artifact/credential cleanup and remaining accessibility checks are addressed.
