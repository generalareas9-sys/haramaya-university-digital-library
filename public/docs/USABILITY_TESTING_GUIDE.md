# Digital Library Usability Test Guide

## Status

This is a preparation guide only. No participants have been recruited or tested, and no results are claimed. Use only real volunteers and record only what is observed.

## Participants

Run sessions with **at least five real participants**. Include students, lecturers/academic staff, and researchers. A suggested five-person mix is two students, two academic staff, and one researcher; adjust to local availability while ensuring all three groups are represented.

Use anonymized IDs such as `P01` through `P05`. Do not record names, email addresses, student IDs, or other unnecessary personal information. Ask permission before any audio or screen recording; recording is optional.

## Materials and setup

- Start the website locally and confirm the sample database is available.
- Use the same device, browser, viewport, and starting page for comparable sessions when practical.
- Keep the six task cards and the blank `testing-record.csv` template available.
- Tell participants that all catalog records are demonstrations, not verified university publications.
- Have one moderator read each task verbatim and one observer take notes if staffing permits.

## Participant instructions

Read this introduction before the first task:

> Thank you for helping evaluate this digital-library prototype. The records shown are sample data. Please try each task as you normally would and say what you are looking for as you go. I am testing the website, not you. I will not guide you unless you ask for help; if I provide a hint, I will record it. You may stop at any time. Please do not enter personal information.

For each task:

1. Start at the listed page and read the instruction without paraphrasing it.
2. Let the participant work independently. Do not point at controls or suggest search terms.
3. If the participant asks for help, first ask, “What would you try next?” If a hint becomes necessary, record the hint and continue.
4. Stop the task when the participant says they are done, reaches the time limit set by the moderator (suggested: 3 minutes), or asks to stop.
5. Ask the participant to rate ease from **1 (very difficult) to 5 (very easy)** and invite a brief comment.
6. Record task outcome, time, hints, navigation errors, observed behavior, and feedback in the CSV. Use anonymized quotes only.

Do not treat a successful task as proof that the interface is universally usable. Record issues and positive observations alike.

## Six practical tasks

### Task 1 — Find an Agriculture resource

- **Start:** Home page.
- **Read to participant:** “Find a resource about Agriculture and tell me its title.”
- **Success:** Participant reaches a resource whose subject is Agriculture and identifies its displayed title.

### Task 2 — Browse theses and dissertations

- **Start:** Home page.
- **Read to participant:** “Browse to Theses and Dissertations and open one of its resources.”
- **Success:** Participant follows the collection hierarchy to the Theses and Dissertations collection, opens a result, and identifies the record title.

### Task 3 — Find a resource by author

- **Start:** Browse Resources.
- **Read to participant:** “Find a resource written by Abebe Kebede.”
- **Success:** A matching result authored by Abebe Kebede is displayed and identified.

### Task 4 — Filter by publication year

- **Start:** Browse Resources with no filters selected.
- **Read to participant:** “Show only resources published in 2024. Then clear the filters.”
- **Success:** Every displayed result has year 2024; after reset, the unfiltered results return.

### Task 5 — Identify resource metadata

- **Start:** Any resource result.
- **Read to participant:** “Open a resource and tell me its author, subject, publication year, and document type.”
- **Success:** Participant finds all four values on the resource detail page.

### Task 6 — Navigate the classification hierarchy

- **Start:** Communities & Collections.
- **Read to participant:** “Open the Institutional Repository, browse into one of its child collections, and then return to the collection directory.”
- **Success:** Participant reaches a child collection's results and returns to the collection directory without restarting the website.

## Recording and analysis

Use `testing-record.csv` with **one row per participant per task** (at least 30 rows after five complete sessions). Leave it as a header-only template until sessions actually occur.

After sessions, summarize:

- Number of participants and their user groups (IDs only).
- Task completion counts (complete / partial / not complete).
- Median ease rating and completion time for each task.
- Hints, repeated navigation errors, and participant feedback.
- Prioritized changes linked to observed evidence.

Do not infer causes from a single participant, invent missing values, or replace a missed session with a planned participant.
