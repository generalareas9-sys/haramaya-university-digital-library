# Haramaya University Digital Library

A responsive full-stack digital library prototype for an Information Architecture academic project. It demonstrates how academic resources can be organized, searched, filtered, and presented through clear information architecture.

> **Academic demonstration:** Resource records are sample data and are not verified Haramaya University publications. This prototype is not an official university service.

## Website Preview

![Haramaya University Digital Library homepage](public/docs/screenshots/homepage.png)

## Technology Stack

![Project technology stack diagram](public/docs/architecture/technology-stack.svg)

| Layer | Technology | Use |
|---|---|---|
| Runtime | Node.js 24+ | JavaScript runtime and built-in SQLite driver |
| Backend | Express 5 | Static website, JSON API, authentication and resource administration |
| Frontend | HTML, CSS, vanilla JavaScript | Responsive pages, interaction, search UI and translations |
| Database | SQLite (`node:sqlite`) | Users, academic resources and collections |
| Authentication | Node.js `crypto` (scrypt) | Salted password hashes and server-checked role permissions |
| Localization | Project translation dictionaries | English, Afaan Oromo and Amharic UI labels |

The only npm runtime dependency is Express. The frontend does not use a framework or external UI component library.

## Features

- Homepage, Browse Resources, Communities & Collections, Resource Details, About, Help and Administration pages
- Responsive layout, Haramaya-inspired blue-and-gold palette, supplied logo, subtle transitions and reduced-motion support
- Centralized English, Afaan Oromo and Amharic UI translations with language persistence
- Search across title, author, subject, keywords and abstract
- Combined subject, author, department, type, year and collection filters, plus sorting and pagination
- Resource metadata and related-resource discovery
- SQLite-backed resource and collection records
- Parent-child collection hierarchy with descendant browsing and preserved resource assignments
- Separate discovery-focused guest, personalized member, and administrator home experiences
- Student registration, administrator-provisioned lecturer/researcher accounts, login, profile and server-side logout
- Private, persistent bookmarks and recently viewed resources for each signed-in account
- Administrator resource, collection, and account management with server-enforced role checks
- Persistent skip navigation, accessible labels, keyboard focus treatment and mobile navigation

## Information Architecture

The prototype applies a hybrid organization strategy:

- **Hierarchical:** Communities, collections and resource categories
- **Subject-based:** Discipline browsing and subject filters
- **Chronological:** Publication-year filtering and sorting
- **Alphabetical:** Title sorting
- **Task-based:** Search, browse, open a record and manage resources

### Main content groups

- Academic publications and articles
- Theses and dissertations
- Books and book chapters
- Conferences and seminars
- Other academic resources
- Institutional repository

Resource metadata includes title, author, abstract, year, subject, department, document type, language, collection, keywords, identifier and access level.

## Architecture

```text
Browser (HTML / CSS / JavaScript)
  ├─ Localized UI dictionaries (en / om / am)
  ├─ Search, filters and page navigation
  ├─ Personal bookmarks and recent views (authenticated)
  └─ JSON requests
        ↓
Express server (server.js)
  ├─ Public resources and collections API
  ├─ Authentication and session checks
  ├─ User-owned account-library endpoints
  └─ Administrator-only resource, collection and account management
        ↓
SQLite (digital-library.sqlite)
  ├─ users
  ├─ resources
  ├─ collections (self-referencing parent_id hierarchy)
  ├─ bookmarks (user_id, resource_id)
  └─ recent_views (user_id, resource_id, viewed_at)
```

### API overview

| Route | Purpose |
|---|---|
| `GET /api/stats` | Resource, collection, subject and author totals |
| `GET /api/collections` | Existing collection records with direct and descendant counts plus hierarchy metadata |
| `GET /api/collections/tree` | Nested collection hierarchy with descendant resource counts |
| `GET /api/resources` | Search, filtering, sorting and pagination |
| `GET /api/resources/:id` | Resource detail record |
| `POST /api/auth/register` | Register an ordinary student account |
| `POST /api/auth/login` | Sign in and create a server-managed session |
| `GET /api/auth/me` | Read the current authenticated session |
| `POST /api/auth/logout` | Invalidate the current server session |
| `PUT /api/account/preferences` | Save an authenticated user's language preference |
| `GET /api/account/library` | Read only the current user's bookmarks and recent views |
| `PUT /api/account/bookmarks/:resourceId` | Save a resource to the current user's library |
| `DELETE /api/account/bookmarks/:resourceId` | Remove the current user's bookmark |
| `POST /api/account/recent/:resourceId` | Record a resource opened by the current user |
| `GET /api/admin/users` | List accounts for an administrator |
| `POST /api/admin/users` | Create a student, staff, or researcher account (never an administrator) |
| `POST /api/admin/collections` | Create a collection |
| `PUT /api/admin/collections/:id` | Rename, describe, or re-parent a collection |
| `DELETE /api/admin/collections/:id` | Delete an empty collection with no children or resources |
| `POST /api/resources` | Create a resource (administrator only) |
| `PUT /api/resources/:id` | Edit a resource (administrator only) |
| `DELETE /api/resources/:id` | Delete a resource (administrator only) |

## Run Locally

Requirements: Node.js 24 or later.

```powershell
npm install
$env:HUL_ADMIN_EMAIL = "admin@example.test"
$env:HUL_ADMIN_PASSWORD = "replace-with-a-private-password-of-12-or-more-characters"
npm start
```

Open [http://localhost:3000](http://localhost:3000). The SQLite database is created and seeded with clearly identified demonstration records on first launch. On a fresh database, an administrator is seeded only when both environment variables are set; the password must be at least 12 characters. Keep the password private and do not commit it.

For development with automatic server restarts:

```powershell
npm run dev
```

## Project Documentation

- [Project plan and IA evidence](public/docs/project-plan.txt)
- [Requirements traceability matrix](public/docs/requirements-traceability.csv)
- [User testing tasks](public/docs/testing-tasks.txt)
- [Usability testing guide for five or more participants](public/docs/USABILITY_TESTING_GUIDE.md)
- [User testing record template](public/docs/testing-record.csv)
- [Translation coverage report](public/docs/translation-coverage.txt)
- [Translation proofreading report](public/docs/TRANSLATION_PROOFREADING_REPORT.md)
- [Complete translation report](public/docs/COMPLETE_TRANSLATION_REPORT.txt)
- [Feature implementation report](public/docs/FEATURE_IMPLEMENTATION_REPORT.txt)
- [Final project evaluation report](public/docs/FINAL_PROJECT_EVALUATION_REPORT.md)
- [Homepage wireframe](public/docs/wireframes/homepage.svg)
- [Communities and collections wireframe](public/docs/wireframes/collections.svg)
- [Search results wireframe](public/docs/wireframes/search-results.svg)
- [Website screenshot](public/docs/screenshots/homepage.png)
- [Technology stack diagram](public/docs/architecture/technology-stack.svg)

## Demo and Security Notes

Existing local database copies may contain demonstration accounts; rotate or remove them before public deployment. Sessions are held in server memory and expire; restarting the server invalidates existing sessions. There is no production deployment hardening, email verification, password reset, rate limiting, file upload, or real document download integration. Configure administrator credentials through environment variables rather than source code.

Administrators can provision student, lecturer/staff, and researcher accounts; public registration creates student accounts. Personal bookmarks and recently viewed items are stored in SQLite and are returned only to their authenticated owner. Recently added resources use the persisted resource creation timestamp; this is separate from publication year.

Do not use real personal data or production credentials with this academic prototype.
