import {
  Project, Submittal, Revision, MultiAgentReviewResult, SeniorEngineerResult,
  FormalComment, AgentStatus, AgentReport, AgentFinding, AgentMeta,
  EquipmentType, Discipline, StoredFileRef,
} from './types';

// Schema-valid demo data generators. Produces a realistic portfolio (many
// contractors/vendors, all equipment types, varied statuses) plus one full
// Rev 0 -> Rev 1 -> Rev 2 -> Code 1 hero arc. Pure logic, no API calls — the
// seeded reviews are believable history so the register/analytics populate
// instantly. Live reviews during the demo use real uploads.

const STATUS_TEXT: Record<string, string> = {
  '1': 'Work May Proceed',
  '2': 'Revise and Resubmit',
  '3': 'Rejected',
  '4': 'Review Not Required',
};

const ALL_AGENTS = [
  'Standards Agent',
  'PGESCO Knowledge Agent',
  'Specification Compliance Agent',
  'Past Experience Agent',
] as const;

type SeedComment = Omit<FormalComment, 'comment_number'>;

// Which specialist primarily owns each comment category — so each agent's
// expandable section shows the findings it would realistically have raised.
const CATEGORY_AGENT: Record<string, string> = {
  Completeness: 'Specification Compliance Agent',
  Procedural: 'PGESCO Knowledge Agent',
  Technical: 'Standards Agent',
};
const AGENT_DOMAIN: Record<string, string> = {
  'Standards Agent': 'applicable IEEE/IEC standards',
  'PGESCO Knowledge Agent': 'PGESCO review rules',
  'Specification Compliance Agent': 'the specification extract',
  'Past Experience Agent': 'previously approved submittals',
};

// Deterministic (no Math.random / Date.now) so seeded data is stable across runs
// and tests. Numbers are believable specialist timings/token counts.
function buildAgentReports(formal_comments: FormalComment[], statuses: AgentStatus[]): AgentReport[] {
  return statuses.map((s, idx) => {
    const assigned = s.contributed
      ? formal_comments.filter(c => CATEGORY_AGENT[c.category] === s.name)
      : [];
    const findings: AgentFinding[] = assigned.map(c => ({
      label: c.location,
      severity: c.severity,
      text: c.comment_text,
      detail: c.reference ?? c.action_required,
    }));
    const domain = AGENT_DOMAIN[s.name] ?? 'the submittal';
    const summary = !s.contributed
      ? (s.reason ?? 'No findings for this equipment type.')
      : findings.length
        ? `Identified ${findings.length} deviation${findings.length !== 1 ? 's' : ''} in the ${domain} review.`
        : `Reviewed the data sheet against ${domain}; no deviations identified.`;
    return {
      name: s.name,
      contributed: s.contributed,
      reason: s.reason,
      summary,
      findings,
      durationMs: 12_400 + idx * 2_300 + findings.length * 1_150,
      tokensIn: 8_200 + idx * 720 + findings.length * 240,
      tokensOut: 320 + idx * 40 + findings.length * 150,
    };
  });
}

export interface ReviewSeed {
  statusCode: string;
  equipmentType: string;
  vendor: string;
  documentNumber: string;
  revisionLabel: string;
  projectName: string;
  contractNumber: string;
  date?: string;
  comments: SeedComment[];
  revisionComparison?: SeniorEngineerResult['revision_comparison'];
  nonContributing?: string[];
}

export function makeReviewResult(seed: ReviewSeed): MultiAgentReviewResult {
  const formal_comments: FormalComment[] = seed.comments.map((c, i) => ({
    comment_number: i + 1,
    ...c,
  }));
  const count = (sev: string) => formal_comments.filter(c => c.severity === sev).length;
  const total_findings = {
    critical: count('Critical'),
    major: count('Major'),
    minor: count('Minor'),
  };
  const agentStatuses: AgentStatus[] = ALL_AGENTS.map(name => {
    const contributed = !(seed.nonContributing ?? []).includes(name);
    return contributed
      ? { name, contributed: true }
      : { name, contributed: false, reason: 'No findings for this equipment type.' };
  });
  const seniorEngineerResult: SeniorEngineerResult = {
    document_info: {
      equipment_type: seed.equipmentType,
      vendor: seed.vendor,
      document_number: seed.documentNumber,
      revision: seed.revisionLabel,
      date: seed.date ?? '2026-05-01',
      project: seed.projectName,
      contract_number: seed.contractNumber,
    },
    executive_summary:
      total_findings.critical + total_findings.major + total_findings.minor === 0
        ? 'The submittal is fully compliant with the applicable specification and standards.'
        : `The submittal requires revision: ${total_findings.critical} critical, ${total_findings.major} major and ${total_findings.minor} minor findings were identified across the review layers.`,
    agents_contributed: agentStatuses.map(a => ({
      agent_name: a.name, contributed: a.contributed, reason: a.reason,
    })),
    formal_comments,
    revision_comparison: seed.revisionComparison,
    status_code: seed.statusCode,
    status_code_text: STATUS_TEXT[seed.statusCode] ?? `Code ${seed.statusCode}`,
    status_code_justification:
      seed.statusCode === '1'
        ? 'All previous comments are resolved and no new findings remain; the document may proceed.'
        : `Assigned Code ${seed.statusCode} based on ${total_findings.critical} critical, ${total_findings.major} major and ${total_findings.minor} minor findings.`,
    total_findings,
  };
  const agentReports = buildAgentReports(formal_comments, agentStatuses);
  const seniorMeta: AgentMeta = {
    durationMs: 16_800 + formal_comments.length * 900,
    tokensIn: 11_200 + formal_comments.length * 180,
    tokensOut: 520 + formal_comments.length * 130,
  };
  return { seniorEngineerResult, agentStatuses, agentReports, seniorMeta };
}

let seq = 0;
function seedId(prefix: string, idSeed: string): string {
  seq += 1;
  return `${prefix}_seed_${idSeed}_${seq}`;
}

function fileRef(idSeed: string, name: string): StoredFileRef {
  return { id: seedId('file', idSeed), name, size: 0, uploadedAt: '2026-05-01T00:00:00.000Z' };
}

function genericComments(equipmentType: string): SeedComment[] {
  return [
    { category: 'Procedural', section: 'General', severity: 'Major', location: 'Cover sheet',
      comment_text: `Use the PGESCO standard cover sheet; the vendor cover sheet for the ${equipmentType} submittal is not acceptable.` },
    { category: 'Technical', section: 'Design Data', severity: 'Minor', location: 'Guaranteed data',
      comment_text: 'Remove the ±5% tolerance band; state all guaranteed values as firm figures.' },
    { category: 'Technical', section: 'Design Data', severity: 'Minor', location: 'Ratings',
      comment_text: 'Confirm the equipment ratings meet the project specification requirements.' },
    { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Supporting documents',
      comment_text: 'Provide the type-test certificates and the general arrangement drawing.' },
  ];
}

// A Code 3 (Rejected) review must carry a genuine Critical defect — a submitted
// value that violates a hard limit — to be consistent with the status-code rule.
function criticalComments(equipmentType: string): SeedComment[] {
  return [
    { category: 'Technical', section: 'Design Data', severity: 'Critical', location: 'Rated capacity',
      comment_text: `The submitted ${equipmentType} rating is below the specified minimum; the equipment as offered cannot meet the project duty.` },
    ...genericComments(equipmentType),
  ];
}

export interface SubmittalSeed {
  idSeed: string;
  documentNumber: string;
  equipmentType: string;
  discipline: Discipline;
  vendor: string;
  tag?: string;
  responsibleEngineer: string;
  projectName: string;
  contractNumber: string;
  /** One status code per revision, in order (Rev 0, Rev 1, ...). Empty = pending. */
  revisionStatuses: string[];
}

export function makeSubmittal(seed: SubmittalSeed): Submittal {
  const revisions: Revision[] = seed.revisionStatuses.map((code, i) => {
    const revisionLabel = `Rev ${i}`;
    const comments = code === '1' ? [] : code === '3' ? criticalComments(seed.equipmentType) : genericComments(seed.equipmentType);
    const result = makeReviewResult({
      statusCode: code,
      equipmentType: seed.equipmentType,
      vendor: seed.vendor,
      documentNumber: seed.documentNumber,
      revisionLabel,
      projectName: seed.projectName,
      contractNumber: seed.contractNumber,
      date: `2026-0${Math.min(5, 1 + i)}-15`,
      comments,
    });
    return {
      id: seedId('rev', seed.idSeed),
      revisionLabel,
      dataSheetFile: fileRef(seed.idSeed, `${seed.documentNumber}-${revisionLabel}.pdf`),
      result,
      createdAt: `2026-0${Math.min(5, 1 + i)}-15T09:00:00.000Z`,
    };
  });
  return {
    id: seedId('sub', seed.idSeed),
    documentNumber: seed.documentNumber,
    equipmentType: seed.equipmentType as EquipmentType,
    discipline: seed.discipline,
    vendor: seed.vendor,
    tag: seed.tag,
    responsibleEngineer: seed.responsibleEngineer,
    createdAt: '2026-04-01T09:00:00.000Z',
    specFile: fileRef(seed.idSeed, `${seed.documentNumber}-SPEC.pdf`),
    revisions,
  };
}

// The hero machine: a full Rev 0 -> Rev 1 -> Rev 2 -> Code 1 arc, with revision
// comparisons, to tell the lifecycle story on stage.
function heroSubmittal(projectName: string, contractNumber: string): Submittal {
  const documentNumber = '10083A-9-V1G-EBB3-00003';
  const equipmentType = 'Isolated Phase Bus Duct';
  const vendor = 'Alfa Standard S.p.A.';

  const rev0 = makeReviewResult({
    statusCode: '2', equipmentType, vendor, documentNumber, revisionLabel: 'Rev 0',
    projectName, contractNumber, date: '2016-07-07',
    comments: [
      { category: 'Procedural', section: 'General', severity: 'Major', location: 'Cover sheet',
        comment_text: 'Use the PGESCO standard cover sheet; the proprietary vendor cover sheet is not acceptable.' },
      { category: 'Completeness', section: 'Material List', severity: 'Major', location: 'Main Bus Duct data',
        reference: 'Appendix B1', comment_text: 'Provide complete technical data for the Main Bus Duct; it is not included.' },
      { category: 'Technical', section: 'Design Data', severity: 'Major', location: 'Guaranteed data, sheet 3 of 3',
        comment_text: 'Remove the ±5% variation tolerance; state guaranteed temperatures and losses as firm maxima.' },
      { category: 'Technical', section: 'Design Data', severity: 'Minor', location: 'Losses at rated load',
        reference: 'Appendix B1, Item 1.2.4', comment_text: 'Provide guaranteed losses in kW/m/phase using the illustrated units.' },
      { category: 'Technical', section: 'Tests & Inspections', severity: 'Minor', location: 'Site testing',
        reference: 'IEEE C37.23, §6.4.1', comment_text: 'Confirm performing the weather-resistance test at site.' },
      { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Installation drawings',
        reference: 'Appendix A', comment_text: 'Provide installation layout drawings with interface connections, supports and clearances.' },
    ],
  });

  const rev1 = makeReviewResult({
    statusCode: '2', equipmentType, vendor, documentNumber, revisionLabel: 'Rev 1',
    projectName, contractNumber, date: '2016-09-12',
    comments: [
      { category: 'Technical', section: 'Design Data', severity: 'Major', location: 'Enclosure data',
        comment_text: 'Revise the enclosure thickness; the value introduced in this revision is below the specified minimum.' },
    ],
    revisionComparison: {
      compared_against: 'Rev 0',
      summary: 'The vendor corrected the cover sheet and added Main Bus Duct data, but introduced a new enclosure issue.',
      resolutions: [
        { previous_comment: 'Vendor cover sheet instead of PGESCO format', status: 'Resolved', remark: 'Now on the PGESCO standard cover sheet.' },
        { previous_comment: 'Missing Main Bus Duct technical data', status: 'Resolved', remark: 'Complete Main Bus Duct data now provided.' },
        { previous_comment: 'Plus/minus 5 percent variation tolerance on guaranteed values', status: 'Resolved', remark: 'Tolerances removed; values now absolute.' },
      ],
      new_issues_introduced: 1,
    },
  });

  const rev2 = makeReviewResult({
    statusCode: '1', equipmentType, vendor, documentNumber, revisionLabel: 'Rev 2',
    projectName, contractNumber, date: '2016-10-31',
    comments: [],
    revisionComparison: {
      compared_against: 'Rev 1',
      summary: 'The enclosure thickness now meets the specification. No outstanding or new findings.',
      resolutions: [
        { previous_comment: 'Enclosure thickness below specified minimum', status: 'Resolved', remark: 'Enclosure thickness corrected to meet the specification.' },
      ],
      new_issues_introduced: 0,
    },
  });

  const mkRev = (label: string, result: MultiAgentReviewResult, date: string): Revision => ({
    id: seedId('rev', 'hero'),
    revisionLabel: label,
    dataSheetFile: fileRef('hero', `${documentNumber}-${label}.pdf`),
    result,
    createdAt: date,
  });

  return {
    id: seedId('sub', 'hero'),
    documentNumber,
    equipmentType: equipmentType as EquipmentType,
    discipline: 'Electrical',
    vendor,
    tag: 'EBB3',
    responsibleEngineer: 'M. Hassan',
    createdAt: '2016-07-01T09:00:00.000Z',
    specFile: fileRef('hero', `${documentNumber}-SPEC.pdf`),
    revisions: [
      mkRev('Rev 0', rev0, '2016-07-07T09:00:00.000Z'),
      mkRev('Rev 1', rev1, '2016-09-12T09:00:00.000Z'),
      mkRev('Rev 2', rev2, '2016-10-31T09:00:00.000Z'),
    ],
  };
}

export function buildDemoProjects(): Project[] {
  const p1Name = 'New Assiut Combined Cycle Add-On Power Plant';
  const p1Contract = '10083A';

  const project1: Project = {
    id: seedId('proj', 'p1'),
    name: p1Name,
    contractNumber: p1Contract,
    ownerName: 'Egyptian Electricity Holding Co.',
    contractorName: 'Orascom Construction',
    createdAt: '2026-03-01T09:00:00.000Z',
    submittals: [
      heroSubmittal(p1Name, p1Contract),
      makeSubmittal({ idSeed: 'p1a', documentNumber: '10083A-9-TR-01', equipmentType: 'Power Transformer', discipline: 'Electrical', vendor: 'Hyundai Electric', tag: 'GT1', responsibleEngineer: 'M. Hassan', projectName: p1Name, contractNumber: p1Contract, revisionStatuses: ['2'] }),
      makeSubmittal({ idSeed: 'p1b', documentNumber: '10083A-9-SWG-04', equipmentType: 'Switchgear', discipline: 'Electrical', vendor: 'Siemens Energy', tag: 'MV-04', responsibleEngineer: 'A. Said', projectName: p1Name, contractNumber: p1Contract, revisionStatuses: ['1'] }),
      makeSubmittal({ idSeed: 'p1c', documentNumber: '10083A-9-CBL-09', equipmentType: 'Power Cable', discipline: 'Electrical', vendor: 'Nexans', responsibleEngineer: 'A. Said', projectName: p1Name, contractNumber: p1Contract, revisionStatuses: [] }),
      makeSubmittal({ idSeed: 'p1d', documentNumber: '10083A-9-UPS-02', equipmentType: 'UPS & Battery', discipline: 'Electrical', vendor: 'ABB', tag: 'UPS-2', responsibleEngineer: 'N. Fawzy', projectName: p1Name, contractNumber: p1Contract, revisionStatuses: ['3'] }),
      makeSubmittal({ idSeed: 'p1e', documentNumber: '10083A-9-PRT-11', equipmentType: 'Protection System', discipline: 'Electrical', vendor: 'Schneider Electric', responsibleEngineer: 'N. Fawzy', projectName: p1Name, contractNumber: p1Contract, revisionStatuses: ['2', '1'] }),
    ],
  };

  const p2Name = 'West Damietta Gas Turbine Upgrade';
  const p2Contract = '11204B';
  const project2: Project = {
    id: seedId('proj', 'p2'),
    name: p2Name,
    contractNumber: p2Contract,
    ownerName: 'West Delta Electricity Production Co.',
    contractorName: 'Elsewedy Electric',
    createdAt: '2026-03-20T09:00:00.000Z',
    submittals: [
      makeSubmittal({ idSeed: 'p2a', documentNumber: '11204B-2-TR-03', equipmentType: 'Power Transformer', discipline: 'Electrical', vendor: 'Hitachi Energy', tag: 'GT2', responsibleEngineer: 'H. Kamal', projectName: p2Name, contractNumber: p2Contract, revisionStatuses: ['1'] }),
      makeSubmittal({ idSeed: 'p2b', documentNumber: '11204B-2-MOT-07', equipmentType: 'Motor', discipline: 'Mechanical', vendor: 'WEG', responsibleEngineer: 'H. Kamal', projectName: p2Name, contractNumber: p2Contract, revisionStatuses: ['2'] }),
      makeSubmittal({ idSeed: 'p2c', documentNumber: '11204B-2-SWG-01', equipmentType: 'Switchgear', discipline: 'Electrical', vendor: 'Schneider Electric', responsibleEngineer: 'S. Adel', projectName: p2Name, contractNumber: p2Contract, revisionStatuses: [] }),
      makeSubmittal({ idSeed: 'p2d', documentNumber: '11204B-2-CBL-05', equipmentType: 'Power Cable', discipline: 'Electrical', vendor: 'Prysmian Group', responsibleEngineer: 'S. Adel', projectName: p2Name, contractNumber: p2Contract, revisionStatuses: ['2', '1'] }),
      makeSubmittal({ idSeed: 'p2e', documentNumber: '11204B-2-IPB-02', equipmentType: 'Isolated Phase Bus Duct', discipline: 'Electrical', vendor: 'Zaporozhtransformator', responsibleEngineer: 'S. Adel', projectName: p2Name, contractNumber: p2Contract, revisionStatuses: ['2'] }),
    ],
  };

  const p3Name = 'Beni Suef Substation Reinforcement';
  const p3Contract = '11530C';
  const project3: Project = {
    id: seedId('proj', 'p3'),
    name: p3Name,
    contractNumber: p3Contract,
    ownerName: 'Egyptian Electricity Transmission Co.',
    contractorName: 'Hassan Allam Construction',
    createdAt: '2026-04-10T09:00:00.000Z',
    submittals: [
      makeSubmittal({ idSeed: 'p3a', documentNumber: '11530C-1-SWG-02', equipmentType: 'Switchgear', discipline: 'Electrical', vendor: 'Siemens Energy', responsibleEngineer: 'R. Magdy', projectName: p3Name, contractNumber: p3Contract, revisionStatuses: ['1'] }),
      makeSubmittal({ idSeed: 'p3b', documentNumber: '11530C-1-PRT-06', equipmentType: 'Protection System', discipline: 'Electrical', vendor: 'GE Vernova', responsibleEngineer: 'R. Magdy', projectName: p3Name, contractNumber: p3Contract, revisionStatuses: ['2'] }),
      makeSubmittal({ idSeed: 'p3c', documentNumber: '11530C-1-TR-01', equipmentType: 'Power Transformer', discipline: 'Electrical', vendor: 'Hyundai Electric', responsibleEngineer: 'T. Nabil', projectName: p3Name, contractNumber: p3Contract, revisionStatuses: [] }),
      makeSubmittal({ idSeed: 'p3d', documentNumber: '11530C-1-CBL-03', equipmentType: 'Power Cable', discipline: 'Electrical', vendor: 'Nexans', responsibleEngineer: 'T. Nabil', projectName: p3Name, contractNumber: p3Contract, revisionStatuses: ['1'] }),
    ],
  };

  return [project1, project2, project3];
}
