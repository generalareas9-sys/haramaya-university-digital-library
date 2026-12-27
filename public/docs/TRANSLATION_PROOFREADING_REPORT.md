# Translation Proofreading Report

**Status: PENDING FLUENT REVIEW.** No native-speaker review has been performed or represented here.

## Scope and method

The English, Afaan Oromo, and Amharic dictionaries were inspected for key parity, empty values, terminology consistency, likely meaning mismatches, and the new classification and account-experience labels. Automated checks confirm the same **366 unique, non-empty keys** in each dictionary. Structural coverage does not demonstrate translation quality.

The English dictionary is the source interface. Afaan Oromo and Amharic strings still require fluent-speaker proofreading across all 366 keys. The keys below are the highest-priority items noticed during this non-native review; they are not an exhaustive list of every phrase that might need editing.

## Priority review list

| Language | Keys to review | Reason for review |
|---|---|---|
| Afaan Oromo | `hero.description`, `search.results`, `search.emptyHelp`, `browse.description`, `collections.description` | Check natural sentence structure, register, and accurate academic-library terminology. |
| Afaan Oromo | `detail.year`, `detail.identifier`, `detail.access`, `detail.demo`, `detail.requestText` | Check metadata vocabulary and ensure identifier, access status, and demonstration disclaimers retain their intended meaning. |
| Afaan Oromo | `dropdown.articles`, `dropdown.theses`, `dropdown.conferences`, `value.type.thesis`, `value.collection.theses.and.dissertations` | Check that article, thesis/dissertation, and conference-paper terms are distinct and academically appropriate. |
| Afaan Oromo | `subject.health`, `value.subject.health.sciences`, `about.projectText`, `about.visionText`, `about.orgText`, `about.accessibilityText` | Check subject terminology and several long descriptions for natural, accurate phrasing. |
| Afaan Oromo | `about.doc1`–`about.doc10`, `about.downloadPlan`, `testing.task1`–`testing.task6`, `testing.plannedText` | These are task and documentation instructions; check clarity and consistency for actual participants. |
| Afaan Oromo | `api.invalidCollection`, `value.collection.haramaya.university.digital.library`, `value.collection.description.haramaya.university.digital.library` | Newly added category/error wording needs review; confirm the local equivalent for parent and child category. |
| Amharic | `about.description`, `about.ia`, `about.orgText`, `home.continue` | The current wording appears to drift from “Information Architecture” and “continue exploring”; verify intended meaning and natural usage. |
| Amharic | `about.visionText`, `about.objective2`, `about.metadata`, `about.accessibility`, `about.accessibilityText` | Check for semantic accuracy, natural wording, and correct accessibility/metadata terminology. |
| Amharic | `about.documents`, `about.documentsText`, `about.doc1`–`about.doc10`, `about.downloadPlan` | Check academic-document labels and participant-facing instructions; several phrases appear awkward or unclear. |
| Amharic | `value.collection.description.books.and.book.chapters`, `value.collection.description.conferences.and.seminars`, `value.collection.description.theses.and.dissertations`, `value.type.thesis`, `value.collection.theses.and.dissertations` | Verify whether the descriptions correctly mean authored/contributed books, proceedings, theses, and dissertations. |
| Amharic | `testing.task2`, `testing.task3`, `testing.task5`, `testing.task6`, `testing.plannedText` | Confirm that task instructions are actionable and that degree, author, record, and collection terms are unambiguous. |
| Amharic | `api.invalidCollection`, `value.collection.haramaya.university.digital.library`, `value.collection.description.haramaya.university.digital.library` | New category/error labels require review for the correct hierarchy terminology and polite form. |
| English (source) | `detail.year`, `about.orgText`, `about.documents`, `testing.task2`, `testing.task6` | The detail label was corrected to “Publication year”; confirm source terminology and in-app task wording stay consistent with the guide and current hierarchy. |

## Terminology consistency checks for reviewers

- Confirm consistent equivalents for **resource**, **collection**, **parent category**, **child collection**, **thesis**, **dissertation**, **abstract**, **identifier**, and **access**.
- Confirm that the institution's proper name, “Haramaya University,” is spelled consistently rather than transliterated differently across labels.
- Check that `browse.year` and `detail.year` both identify a publication year, not a full publication date.
- Review every validation, error, success, accessibility, and administrator string, not only public page headings.

## Review record

| Locale | Dictionary key coverage | Fluent review | Reviewer/date |
|---|---:|---|---|
| English (`en`) | 366/366 non-empty keys | Source copy review still recommended | Not recorded |
| Afaan Oromo (`om`) | 366/366 non-empty keys | **Pending** | Not recorded |
| Amharic (`am`) | 366/366 non-empty keys | **Pending** | Not recorded |

Do not mark a locale approved until a fluent reviewer has checked the complete interface dictionary in context and any corrections have been re-tested in the application.
