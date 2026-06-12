# PGESCO-AI — Vendor Submittal Review Platform

AI-assisted review of vendor technical submittals for electrical-engineering
consulting (PGESCO — Power Generation Engineering & Services Co.). The platform
models PGESCO's real workflow: a **project** (contract) holds **one specification**
and **many equipment submittals** (the "machines" — cables, transformers,
switchgear, bus ducts, UPS, protection), and each machine is tracked through its
full **revision lifecycle** (Rev 0 → Rev 1 → Rev 2 …) until it reaches Code 1.

## How it works

1. **Create a project** (contract, owner, contractor) and upload the **project
   specification PDF once**. It is persisted in the browser (IndexedDB) and reused
   for every machine — no re-uploading each session.
2. **Register equipment** in the project's **Equipment Register** — a searchable,
   filterable table of every machine with its document number, type, vendor,
   discipline, responsible engineer, latest revision and status.
3. **Submit a revision** for any machine by uploading the vendor data sheet. A
   multi-agent Claude pipeline reviews it against the spec and standards:
   - **Four specialist agents run in parallel** (Claude Haiku), each returning
     findings through a forced **tool call** so the JSON is always schema-valid:
     Standards (IEEE/IEC) · PGESCO Knowledge · Specification Compliance ·
     Past Experience.
   - **Senior Engineer synthesis** (Claude Sonnet) consolidates them into a formal
     review: status code (1–4), numbered comments (Completeness / Procedural /
     Technical), and a justification.
4. **Revision comparison** — from Rev 1 onward, the Senior Engineer receives the
   previous revision's comments and assesses which are **Resolved**, **Partially
   Addressed**, or **Outstanding**, and counts any new issues introduced. This is
   the workflow's biggest manual pain point, automated.

If any agent fails, a deterministic fallback keeps the review complete.

**Prompt caching:** the (large, reused) specification text carries a `cache_control`
breakpoint, so reviewing many data sheets against the **same spec** only pays full
price for the spec once.

### Status codes

Defined once in `lib/statusCodes.ts` and reused everywhere (register, timeline,
formal review, PDF export):

| Code | Meaning |
|------|---------|
| 1 | Work May Proceed |
| 2 | Revise and Resubmit |
| 3 | Rejected |
| 4 | Review Not Required |

## Tech stack

- **Next.js 14** (App Router) + **React 18** + **TypeScript**
- **Tailwind CSS**
- **@anthropic-ai/sdk** (Claude) — tool-use + prompt caching
- **pdf-parse** for text extraction, **jsPDF** for the text-based review export
- **Persistence (client-only):** project/submittal/revision metadata in
  **localStorage** (`lib/storage.ts`); PDF bytes in **IndexedDB**
  (`lib/fileStore.ts`). This is a single-user demo — see *Limitations*.

## Getting started

1. Install dependencies: `npm install`
2. Create `.env.local` (see `.env.example`) with your Anthropic API key:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. Run the dev server: `npm run dev` → open <http://localhost:3000>

Build / lint: `npm run build` · `npm run lint`

## Project structure

```
app/
  page.tsx                              Dashboard — projects + portfolio stats
  projects/[id]/page.tsx                Project — spec management + Equipment Register
  projects/[id]/submittals/[sid]/page.tsx  Submittal — revision timeline + run review
  standards | analytics | activity | settings/   Roadmap pages
  api/review/route.ts                   Multi-agent review pipeline (server)
components/
  AppShell, ProjectCard, AddSubmittalModal, EquipmentIcon, StatusPill,
  FileUpload, AgentStatusPanel, ReviewOutput, PlaceholderPage
lib/
  types.ts        Domain model (Project → Submittal → Revision)
  storage.ts      localStorage persistence + v1→v2 migration
  fileStore.ts    IndexedDB PDF persistence
  reviewClient.ts Client orchestration of a review run
  equipment.ts    Equipment catalogue + status derivation
  statusCodes.ts  Single source of truth for status codes / colours
  prompts.ts      Agent system prompts + tool schemas + content builders
  pdfParser.ts    PDF text extraction
```

## Security

- **Never commit `.env.local`** — it is gitignored. If a key has ever been
  exposed, rotate it at <https://console.anthropic.com>.
- Uploads are validated server-side (PDF type, non-empty, ≤ 25 MB) before any
  model call.

## Limitations / future work

- **Persistence is browser-only** (localStorage + IndexedDB) — data is not shared
  across users/devices. A production deployment would add a database + object
  storage and the multi-user roles from the workflow (Responsible Engineer,
  Main Responsible Engineer, multi-discipline routing).
- **The Past Experience Agent's knowledge is hardcoded** in its prompt. A
  production version would back it with retrieval (RAG) over PGESCO's archive.
- The progress indicator during a review is an animation, not true per-agent
  streaming (SSE) — noted as a future enhancement.
