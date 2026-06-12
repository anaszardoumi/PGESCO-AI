// ─────────────────────────────────────────────────────────────────────────────
// Domain model — mirrors PGESCO's real submittal-review workflow.
//
//   Project (a contract)
//     └─ Specification (one, reused for every machine)
//     └─ Submittal[]  (the "machines" — cable, transformer, switchgear, IPB…)
//          └─ Revision[]  (Rev 0 → Rev 1 → Rev 2 … each with its own status code)
//
// PDF bytes are NOT stored here — only a StoredFileRef. The actual files live in
// IndexedDB (lib/fileStore.ts) so the spec and data sheets genuinely persist
// across sessions without a backend.
// ─────────────────────────────────────────────────────────────────────────────

/** Pointer to a PDF held in IndexedDB. `id` is the IndexedDB key. */
export interface StoredFileRef {
  id: string;
  name: string;
  size: number;
  uploadedAt: string;
}

export type Discipline = 'Electrical' | 'Civil' | 'Mechanical' | 'I&C';

export const DISCIPLINES: Discipline[] = ['Electrical', 'Civil', 'Mechanical', 'I&C'];

export type EquipmentType =
  | 'Power Cable'
  | 'Power Transformer'
  | 'Switchgear'
  | 'Isolated Phase Bus Duct'
  | 'UPS & Battery'
  | 'Protection System'
  | 'Motor'
  | 'Other';

export const EQUIPMENT_TYPES: EquipmentType[] = [
  'Power Cable',
  'Power Transformer',
  'Switchgear',
  'Isolated Phase Bus Duct',
  'UPS & Battery',
  'Protection System',
  'Motor',
  'Other',
];

// ─── Top-level entities ───────────────────────────────────────────────────────
export interface Project {
  id: string;
  name: string;
  contractNumber: string;
  ownerName: string;
  contractorName: string;
  createdAt: string;
  submittals: Submittal[];
}

/** One equipment package / "machine" tracked across its full revision lifecycle. */
export interface Submittal {
  id: string;
  documentNumber: string;        // e.g. 10083A-9-V1G-EBB3-00003
  equipmentType: EquipmentType;
  discipline: Discipline;
  vendor: string;
  tag?: string;                  // equipment tag, optional
  responsibleEngineer: string;   // same engineer owns all revisions (per the workflow)
  createdAt: string;
  /**
   * This machine's specification extract — the equipment's requirements pulled
   * from the contract / Material Requisition (the full contract is thousands of
   * pages, so the engineer extracts the relevant section per machine). Uploaded
   * once per machine and reused across all its revisions.
   */
  specFile?: StoredFileRef;
  revisions: Revision[];
}

export interface Revision {
  id: string;
  /** Human label, e.g. "Rev 0", "Rev 1". */
  revisionLabel: string;
  dataSheetFile: StoredFileRef;
  result: MultiAgentReviewResult;
  createdAt: string;
}

// ─── Agent 1: Standards Agent ─────────────────────────────────────
export interface StandardsFinding {
  parameter: string;
  submitted_value: string;
  standard_requirement: string;
  standard_reference: string;
  severity: 'Critical' | 'Major' | 'Minor';
  comment: string;
}

export interface StandardsAgentResult {
  agent: 'Standards Agent';
  contributed: boolean;
  no_contribution_reason?: string;
  applicable_standards: string[];
  findings: StandardsFinding[];
  standards_summary: string;
}

// ─── Agent 2: PGESCO Knowledge Agent ─────────────────────────────
export interface PGESCOFinding {
  parameter: string;
  issue: string;
  pgesco_requirement: string;
  severity: 'Critical' | 'Major' | 'Minor';
  comment: string;
}

export interface PGESCOAgentResult {
  agent: 'PGESCO Knowledge Agent';
  contributed: boolean;
  no_contribution_reason?: string;
  findings: PGESCOFinding[];
  pgesco_summary: string;
}

// ─── Agent 3: Specification Compliance Agent ──────────────────────
export interface SpecFinding {
  parameter: string;
  spec_requirement: string;
  submitted_value: string;
  compliant: boolean;
  severity: 'Critical' | 'Major' | 'Minor';
  comment: string;
}

export interface SpecAgentResult {
  agent: 'Specification Compliance Agent';
  contributed: boolean;
  no_contribution_reason?: string;
  spec_document_identified: string;
  findings: SpecFinding[];
  spec_summary: string;
}

// ─── Agent 4: Past Experience Agent ──────────────────────────────
export interface PastExperienceFinding {
  parameter: string;
  past_approved_value: string;
  submitted_value: string;
  deviation: string;
  severity: 'Critical' | 'Major' | 'Minor';
  comment: string;
}

export interface PastExperienceAgentResult {
  agent: 'Past Experience Agent';
  contributed: boolean;
  no_contribution_reason?: string;
  reference_documents: string[];
  findings: PastExperienceFinding[];
  experience_summary: string;
}

// ─── Senior Engineer synthesis ────────────────────────────────────
export interface FormalComment {
  comment_number: number;
  category: 'Completeness' | 'Procedural' | 'Technical';
  severity: 'Critical' | 'Major' | 'Minor';
  location: string;
  comment_text: string;
  action_required: string;
}

export interface AgentContribution {
  agent_name: string;
  contributed: boolean;
  reason?: string;
}

/** Assessment of whether a previous revision's comments were addressed. */
export interface CommentResolution {
  previous_comment: string;
  status: 'Resolved' | 'Partially Addressed' | 'Outstanding';
  remark: string;
}

export interface RevisionComparison {
  compared_against: string;            // e.g. "Rev 0"
  summary: string;
  resolutions: CommentResolution[];
  new_issues_introduced: number;
}

export interface SeniorEngineerResult {
  document_info: {
    equipment_type: string;
    vendor: string;
    document_number: string;
    revision: string;
    date: string;
    project: string;
    contract_number: string;
  };
  executive_summary: string;
  agents_contributed: AgentContribution[];
  formal_comments: FormalComment[];
  /** Present only when this revision was compared against a previous one. */
  revision_comparison?: RevisionComparison;
  status_code: string;
  status_code_text: string;
  status_code_justification: string;
  total_findings: {
    critical: number;
    major: number;
    minor: number;
  };
}

// ─── Combined multi-agent result ──────────────────────────────────
export interface AgentStatus {
  name: string;
  contributed: boolean;
  reason?: string;
}

/** Timing + token accounting for one model call (specialist or senior). */
export interface AgentMeta {
  durationMs?: number;
  tokensIn?: number;
  tokensOut?: number;
}

/** One specialist finding, normalised for display in the pipeline view. */
export interface AgentFinding {
  label: string;                               // the parameter / location it concerns
  severity: 'Critical' | 'Major' | 'Minor';
  text: string;                                // the specialist's comment
  detail?: string;                             // the requirement / reference / deviation line
}

/**
 * A specialist's own report — what it looked at, what it found, and how long it
 * took. Surfaced under each collapsible agent row so the multi-agent reasoning
 * is visible before the Senior Engineer consolidates it.
 */
export interface AgentReport extends AgentMeta {
  name: string;
  contributed: boolean;
  reason?: string;
  summary: string;
  findings: AgentFinding[];
}

export interface MultiAgentReviewResult {
  seniorEngineerResult: SeniorEngineerResult;
  agentStatuses: AgentStatus[];
  /** Per-specialist reports (findings + timing/tokens). Optional for back-compat with pre-existing data. */
  agentReports?: AgentReport[];
  /** Timing + tokens for the Senior Engineer synthesis call. */
  seniorMeta?: AgentMeta;
}

// ─── Previous-revision context passed to the API for comparison ───
export interface PreviousRevisionContext {
  revisionLabel: string;
  statusCode: string;
  comments: { category: string; severity: string; comment_text: string }[];
}
