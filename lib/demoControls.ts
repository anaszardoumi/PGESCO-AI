import { saveProjects, getProjects } from './storage';
import { deleteFile } from './fileStore';
import { buildDemoProjects } from './seedData';

// Seeds the demo portfolio into localStorage. Existing projects are replaced so
// the stage always starts from a known, pristine state. PDF bytes are NOT seeded
// (the seeded revisions are history/display); the live hero review uses real
// uploads during the walkthrough.
export function loadDemoData(): void {
  saveProjects(buildDemoProjects());
}

// Clears the portfolio and best-effort removes any seeded IndexedDB file ids so a
// reset returns a clean slate. Real user uploads keyed by other ids are untouched.
export async function resetDemoData(): Promise<void> {
  const projects = getProjects();
  for (const p of projects) {
    for (const s of p.submittals) {
      if (s.specFile) { try { await deleteFile(s.specFile.id); } catch { /* ignore */ } }
      for (const r of s.revisions) { try { await deleteFile(r.dataSheetFile.id); } catch { /* ignore */ } }
    }
  }
  saveProjects([]);
}
