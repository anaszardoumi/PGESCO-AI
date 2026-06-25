import { Project, Submittal, Revision, StatusOverride, EquipmentType, EQUIPMENT_TYPES } from './types';

// Project/submittal/revision metadata lives in localStorage (small JSON). The
// PDF bytes live in IndexedDB (lib/fileStore.ts). v2 introduced the
// Submittal/Revision model; v1 data is migrated forward once on first read.
const V2_KEY = 'pgesco_projects_v2';
const V1_KEY = 'pgesco_projects';

export function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

/** @deprecated use uid('proj'). Kept for compatibility with older call sites. */
export function generateId(): string {
  return uid('proj');
}

// ─── Read / write whole project list ──────────────────────────────────────────
export function getProjects(): Project[] {
  if (typeof window === 'undefined') return [];
  try {
    const v2 = localStorage.getItem(V2_KEY);
    if (v2) return JSON.parse(v2) as Project[];

    // One-time migration from the old flat "reviews[]" shape.
    const v1 = localStorage.getItem(V1_KEY);
    if (v1) {
      const migrated = migrateFromV1(JSON.parse(v1));
      saveProjects(migrated);
      return migrated;
    }
    return [];
  } catch {
    return [];
  }
}

export function saveProjects(projects: Project[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(V2_KEY, JSON.stringify(projects));
}

export function getProject(id: string): Project | null {
  return getProjects().find(p => p.id === id) ?? null;
}

export function saveProject(project: Project): void {
  const projects = getProjects();
  const index = projects.findIndex(p => p.id === project.id);
  if (index >= 0) projects[index] = project;
  else projects.push(project);
  saveProjects(projects);
}

export function deleteProject(id: string): void {
  saveProjects(getProjects().filter(p => p.id !== id));
}

// ─── Submittal helpers (operate on a project, return the updated project) ──────
export function getSubmittal(project: Project, submittalId: string): Submittal | null {
  return project.submittals.find(s => s.id === submittalId) ?? null;
}

export function upsertSubmittal(project: Project, submittal: Submittal): Project {
  const submittals = [...project.submittals];
  const index = submittals.findIndex(s => s.id === submittal.id);
  if (index >= 0) submittals[index] = submittal;
  else submittals.push(submittal);
  return { ...project, submittals };
}

export function deleteSubmittal(project: Project, submittalId: string): Project {
  return { ...project, submittals: project.submittals.filter(s => s.id !== submittalId) };
}

export function addRevision(project: Project, submittalId: string, revision: Revision): Project {
  const submittals = project.submittals.map(s =>
    s.id === submittalId ? { ...s, revisions: [...s.revisions, revision] } : s
  );
  return { ...project, submittals };
}

/**
 * Set (or clear, when `override` is null) the human status-code override on a
 * single revision. The AI result is left untouched. Returns the updated project.
 */
export function setRevisionOverride(
  project: Project,
  submittalId: string,
  revisionId: string,
  override: StatusOverride | null,
): Project {
  const submittals = project.submittals.map(s => {
    if (s.id !== submittalId) return s;
    const revisions = s.revisions.map(r => {
      if (r.id !== revisionId) return r;
      if (override === null) {
        // Drop the override field entirely (revert to the AI decision).
        const { override: _omit, ...rest } = r;
        void _omit;
        return rest;
      }
      return { ...r, override };
    });
    return { ...s, revisions };
  });
  return { ...project, submittals };
}

// ─── v1 → v2 migration ────────────────────────────────────────────────────────
interface V1Review {
  id: string;
  dataSheetFile?: { name?: string; size?: number; uploadedAt?: string };
  result?: { seniorEngineerResult?: { document_info?: Record<string, string> } } & Record<string, unknown>;
  createdAt: string;
}
interface V1Project {
  id: string;
  name: string;
  contractNumber: string;
  ownerName: string;
  contractorName: string;
  createdAt: string;
  reviews?: V1Review[];
}

function coerceEquipment(value?: string): EquipmentType {
  return (EQUIPMENT_TYPES as string[]).includes(value ?? '') ? (value as EquipmentType) : 'Other';
}

// Best-effort: preserve project + history display data. Legacy PDFs were never
// persisted (only filenames), so migrated revisions reference files that are not
// in IndexedDB — they display fine; re-running just needs a fresh upload.
function migrateFromV1(old: V1Project[]): Project[] {
  return old.map(p => ({
    id: p.id,
    name: p.name,
    contractNumber: p.contractNumber,
    ownerName: p.ownerName,
    contractorName: p.contractorName,
    createdAt: p.createdAt,
    submittals: (p.reviews ?? []).map(r => {
      const di = r.result?.seniorEngineerResult?.document_info ?? {};
      return {
        id: uid('sub'),
        documentNumber: di.document_number || r.dataSheetFile?.name || 'Legacy Submittal',
        equipmentType: coerceEquipment(di.equipment_type),
        discipline: 'Electrical' as const,
        vendor: di.vendor || '—',
        responsibleEngineer: '—',
        createdAt: r.createdAt,
        revisions: [
          {
            id: r.id,
            revisionLabel: di.revision || 'Rev 0',
            dataSheetFile: {
              id: `legacy_${r.id}`,
              name: r.dataSheetFile?.name || 'datasheet.pdf',
              size: r.dataSheetFile?.size || 0,
              uploadedAt: r.dataSheetFile?.uploadedAt || r.createdAt,
            },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            result: r.result as any,
            createdAt: r.createdAt,
          },
        ],
      };
    }),
  }));
}
