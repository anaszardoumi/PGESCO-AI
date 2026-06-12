# CLAUDE.md — PGESCO-AI

Context for any Claude session working on this project. Read this first.

---

## 1. What this is

**PGESCO-AI** — an AI-assisted vendor **technical-submittal review** platform for
PGESCO (Power Generation Engineering & Services Co.), an electrical-engineering
consultancy. An engineer registers equipment, uploads that equipment's
specification extract + the vendor's data sheet, and a multi-agent Claude pipeline
produces a formal engineering review: a **status code (1–4)**, numbered comments,
and a downloadable PDF.

- **Stack:** Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS ·
  `@anthropic-ai/sdk`.
- **It is a single-user DEMO** intended to be shown to a company board / large
  audience. The bar is "wow, professional, perfect demo" — but **no backend**.
- App root is `pgesco-ai/` (this folder). Not a git repo. Windows / PowerShell env.

## 2. Product decisions (agreed with the user — do not relitigate without asking)

- **Polished demo only.** Keep client-side persistence; **no database, no auth, no
  server file storage.**
- **Max-quality AI.** Specialists on Haiku, Senior Engineer synthesis on Sonnet;
  forced tool-use for schema-valid JSON; prompt caching on the spec block.
- Audience is non-technical executives → clarity and visual polish matter as much
  as correctness. Pages should **fill the width** (no left-aligned max-width gaps).
- **Don't invent domain behavior.** The workflow is intricate; when unsure, ask.
  Ground decisions in the workflow doc (see §10), not assumptions.

## 3. The real workflow we model (key domain facts)

Source of truth: `C:\Users\anoosti\OneDrive\Documents\Desktop\PGESCO_Workflow_Analysis_Final.docx`
(Owner EPCM + Design Review model: Owner ↔ EPC Contractor ↔ Consulting Engineer = PGESCO).

- A **contractor** submits a vendor data sheet for **one piece of equipment**
  (cable, transformer, switchgear, isolated-phase bus duct, UPS/battery, protection…).
- PGESCO reviews it across three layers — **Completeness, Procedural, Technical** —
  using specs, IEEE/IEC standards, project-specific restrictions, and past experience.
- Output is a **status code** stamped on the cover sheet, plus comments.
- **It is iterative.** Each machine goes through revisions **Rev 0 → Rev 1 → Rev 2…**,
  each with its own code, until it reaches **Code 1**. The same Responsible Engineer
  owns a package across all revisions. Vendors only note "Revised as per customer
  comments", so the engineer must compare the new revision against the previous one
  to see what was actually addressed. (Real example: doc `10083A-9-V1G-EBB3-00003`,
  3 revisions over 116 days, Code 2 → Code 2 → Code 1.)
- **CRITICAL MODELLING POINT:** the "specification" is **NOT** one giant project
  spec. The full contract is thousands of pages. The engineer **extracts the
  requirement section for each specific machine** (its Material Requisition /
  technical-spec extract — e.g. `MR2-E00Z-00005.pdf`, 108 pages for ONE equipment
  type). So **each machine carries its own spec extract**, reused across its
  revisions. (This was corrected after an initial wrong design that put one spec at
  the project level.)

## 4. Data model (`lib/types.ts`)

```
Project (a contract)
  └─ Submittal[]            // one "machine"
       ├─ specFile?: StoredFileRef   // THIS machine's spec extract (per-machine!)
       └─ Revision[]                 // Rev 0, Rev 1, …
            ├─ dataSheetFile: StoredFileRef
            └─ result: MultiAgentReviewResult
```

- `StoredFileRef = { id, name, size, uploadedAt }` — `id` is the IndexedDB key; PDF
  bytes are NOT in localStorage.
- `Submittal = { documentNumber, equipmentType, discipline, vendor, tag?,
  responsibleEngineer, specFile?, revisions[] }`.
- `SeniorEngineerResult` includes optional `revision_comparison`
  (`{ compared_against, summary, resolutions[], new_issues_introduced }`) where each
  resolution is `Resolved | Partially Addressed | Outstanding`.
- A submittal's status = its latest revision's `status_code` (null = Not Submitted).

## 5. Persistence

- **localStorage** (`lib/storage.ts`) — project/submittal/revision **metadata** only.
  Key `pgesco_projects_v2`. There's a one-time migration from the old flat v1
  (`pgesco_projects`, `reviews[]`) shape. `uid(prefix)` mints ids; `generateId()` is
  a deprecated alias.
- **IndexedDB** (`lib/fileStore.ts`) — the actual **PDF bytes** (`putFile`/`getFile`/
  `hasFile`/`deleteFile`, DB `pgesco_files`). This is why specs/data sheets persist
  across sessions (fixes the old "re-upload the spec every session" bug). Deleting a
  submittal cleans up its spec + data-sheet bytes.

## 6. AI pipeline (`app/api/review/route.ts` + `lib/prompts.ts`)

- **Models:** `MODEL = 'claude-sonnet-4-6'` (Senior synthesis),
  `FAST_MODEL = 'claude-haiku-4-5'` (4 specialists, run in parallel).
- **Forced tool-use:** every agent returns via a dedicated tool schema with
  `tool_choice: { type:'tool', name }`; read `block.input` from the `tool_use` block.
  No regex JSON parsing. Each agent has a fallback builder for hard failures + the
  Senior gets one automatic retry; `buildFallbackSeniorEngineer` aggregates findings
  if synthesis fails.
- **Specialists:** Standards (IEEE/IEC) · PGESCO Knowledge · Specification Compliance
  · Past Experience (the last has the New Assiut / Alfa Standard history hardcoded in
  its prompt).
- **Prompt caching:** the spec block carries `cache_control: {type:'ephemeral'}`;
  it's the large, reused-across-revisions input. Spec block is labelled as the
  **per-equipment** extract.
- **Revision comparison:** the client (`lib/reviewClient.ts`) sends the previous
  revision's comments as `previousRevision`; the Senior prompt assesses which are
  resolved and fills `revision_comparison`.
- **Inputs (FormData):** project info + `specFile` + `dataSheetFile` +
  `documentNumber`/`equipmentType`/`vendor`/`revisionLabel` + optional
  `previousRevision` JSON. Server validates PDFs (type, non-empty, ≤25 MB) and
  rejects scanned/image-only PDFs (422).
- **Timeouts:** `AGENT_TIMEOUT_MS = 110_000`, SDK `timeout 120_000`,
  `maxDuration = 300`, client abort at 5 min.
- PDF text extraction: `lib/pdfParser.ts` uses `pdf-parse`'s `PDFParse` class.

## 7. Status codes (`lib/statusCodes.ts` — single source of truth)

| Code | Meaning | Color |
|---|---|---|
| 1 | Work May Proceed | emerald |
| 2 | Revise and Resubmit | amber |
| 3 | Rejected | red |
| 4 | Review Not Required | gray |

Render everywhere via `getStatusMeta(code)` / the `<StatusPill code>` component
(`code === null` ⇒ "Not Submitted"). Never hardcode status labels/colors elsewhere.

## 8. Pages & components

**Pages (`app/`):**
- `page.tsx` — Dashboard: project grid + portfolio stats + create-project modal.
- `projects/[id]/page.tsx` — Project workspace: details + **Equipment Register**
  (searchable/filterable table; "Spec" readiness column; Add Equipment).
- `projects/[id]/submittals/[sid]/page.tsx` — **Machine page**: left = Specification
  Extract + "Submit Rev N" + live run; right = always-visible **Revision History**;
  full-width selected-revision review below. This is the core revision loop.
- `analytics/page.tsx` — **LIVE** Reports & Analytics dashboard (computed from
  `getProjects()`; pure-CSS charts, no chart lib).
- `standards/`, `activity/`, `settings/` — polished **placeholder** pages (still
  `comingSoon` in the sidebar).
- `api/review/route.ts` — the pipeline.

**Components (`components/`):** `AppShell` (sidebar nav + layout; `NavKey` controls
active item + `comingSoon` badges), `ProjectCard`, `AddSubmittalModal`,
`EquipmentIcon`, `StatusPill`, `FileUpload`, `ReviewPipeline` (collapsible
per-agent rows with each specialist's findings + timing/tokens, and the expanded
Senior Engineer row hosting the coded review — used for both the live stream and
saved revisions), `ReviewOutput` (the on-screen review body + **jsPDF** text
export, incl. revision comparison; renders `embedded` inside the Senior row),
`PlaceholderPage`.

**Libs (`lib/`):** `types`, `storage`, `fileStore`, `reviewClient`, `equipment`
(catalogue + `latestRevision`/`submittalStatusCode`/`nextRevisionLabel`/
`statusBreakdown`), `statusCodes`, `prompts`, `pdfParser`.

## 9. Conventions

- Brand navy `#1F4E79`, hover/accent `#2E75B6`; page bg `#F4F6FA`. Cards are
  `rounded-2xl border border-gray-200 shadow-sm`. Inline SVG icons (no icon lib).
- Every page wraps in `<AppShell active=...>`; content uses `p-8` and **fills width**
  (don't reintroduce left-aligned `max-w-*` that leaves dead space on the right).
- Escape unescaped apostrophes in JSX (`&rsquo;`) — ESLint `react/no-unescaped-entities`
  fails the build otherwise. Remove unused imports (ESLint fails the build).
- TS is strict; build runs lint + type-check.

## 10. Commands

```
npm run dev      # http://localhost:3000
npm run build    # MUST pass clean (lint + types) before claiming done
npm run lint
```
On Windows the user can run interactive/login commands by typing `! <command>`.

## 11. Out of scope / known limitations (future work, not bugs)

- No DB/auth/server storage; data is per-browser.
- Multi-discipline routing + Main Responsible Engineer consolidation (from the doc)
  not built — needs the multi-user backend.
- Past Experience knowledge is hardcoded in the prompt (would be RAG in production).
- Review progress is an animation, not true SSE per-agent streaming.
- Analytics day-level cycle-time + deviation clustering deferred to the backend.

## 12. Security (IMPORTANT)

- The real `ANTHROPIC_API_KEY` in `.env.local` was exposed earlier and **must be
  rotated** at console.anthropic.com. Treat it as compromised until confirmed.
- `.env*.local` stays gitignored; never commit it. `.env.example` documents setup.

## 13. Reference files on disk (user's Desktop)

- `PGESCO_Workflow_Analysis_Final.docx` — the authoritative workflow description.
- `10083A-9-MR2-E00Z-00005.pdf` — example Material Requisition (one machine's spec
  extract; 108 pages). Confirms the per-machine spec model.

---

### Recent direction (most recent first)
0. **"Best demo" build (2026-06-02, autonomous; `npm test` 16/16, build clean):** one-click demo
   seed portfolio + Load/Reset (`lib/seedData.ts`, `lib/demoControls.ts`, dashboard buttons); **real
   per-agent SSE streaming** from `/api/review` via `lib/sse.ts` (timer animation removed — cards
   light up from live events; `reviewClient.runReview` now streams via `onEvent` and returns
   `RunReviewOutcome`); an invisible cached hero fallback (`lib/demoFallback.ts`, opt-in
   `allowFallback`); entrance-animation polish (`globals.css`). **Vitest** added (`npm test`,
   `lib/*.test.ts`). Obsidian vault `../PGESCO-Demo-Vault/`; spec + 5 plans `../docs/superpowers/`.
   STILL TODO (user-only): rotate the API key; Pencil UI design in `../ka.pen`; live end-to-end QA.
1. Built **live Analytics** dashboard (was a placeholder).
2. Reworked the **machine page** to a single workspace (history always visible) and
   removed width caps that left empty space on the right.
3. Moved the **specification to per-machine** (was wrongly project-level).
4. Full restructure to **Project → Submittal → Revision** with IndexedDB persistence,
   app shell + placeholder pages, equipment register, revision timeline, and
   **revision comparison** in the AI.
