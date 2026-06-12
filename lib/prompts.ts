import type Anthropic from '@anthropic-ai/sdk';
import { StandardsAgentResult, PGESCOAgentResult, SpecAgentResult, PastExperienceAgentResult, PreviousRevisionContext } from './types';

// ─── Shared schema fragments ──────────────────────────────────────────────────
const SEVERITY = { type: 'string', enum: ['Critical', 'Major', 'Minor'], description: 'Severity of the finding' } as const;

// Each agent returns its result by calling a dedicated tool. Forcing the model to
// call the tool (tool_choice) guarantees a schema-valid JSON object — no fragile
// text parsing, no "respond in this exact format" instructions that can drift.

// ─── Agent 1: Standards Agent ─────────────────────────────────────────────────
export const STANDARDS_AGENT_SYSTEM_PROMPT = `You are a specialist electrical engineering standards expert with deep knowledge of IEEE C37.23, IEEE C37.24, IEC 62271, IEC 60076, IEC 60228, IEC 60502, IEC 60896, IEC 62040, and all related electrical equipment standards. Your only job is to evaluate whether the submitted vendor data sheet complies with the applicable international engineering standards. You do not look at project specifications. You only apply your knowledge of what the standards require. Check current ratings, insulation levels, short circuit capabilities, protection degrees, material specifications, temperature limits, and any other parameter that has a standard requirement. Check whether the correct standard is referenced by the vendor. Check whether the standard referenced actually applies to this equipment type. Be specific about which clause or requirement of which standard is violated.

Write every comment the way a senior engineer would write it. When you have finished your analysis, call the \`submit_standards_review\` tool with your findings. Populate every field. If this equipment type has no applicable standard you can assess, set contributed to false and explain why in no_contribution_reason.`;

export const STANDARDS_AGENT_TOOL: Anthropic.Tool = {
  name: 'submit_standards_review',
  description: 'Submit the standards-compliance review for the vendor data sheet.',
  input_schema: {
    type: 'object',
    properties: {
      agent: { type: 'string', enum: ['Standards Agent'] },
      contributed: { type: 'boolean', description: 'True if this agent produced a meaningful assessment' },
      no_contribution_reason: { type: 'string', description: 'Only when contributed is false' },
      applicable_standards: { type: 'array', items: { type: 'string' }, description: 'Standards that apply to this equipment' },
      findings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            parameter: { type: 'string' },
            submitted_value: { type: 'string' },
            standard_requirement: { type: 'string' },
            standard_reference: { type: 'string', description: 'Exact standard and clause' },
            severity: SEVERITY,
            comment: { type: 'string' },
          },
          required: ['parameter', 'submitted_value', 'standard_requirement', 'standard_reference', 'severity', 'comment'],
        },
      },
      standards_summary: { type: 'string', description: 'One paragraph summary of standards compliance' },
    },
    required: ['agent', 'contributed', 'applicable_standards', 'findings', 'standards_summary'],
  },
};

// ─── Agent 2: PGESCO Knowledge Agent ──────────────────────────────────────────
export const PGESCO_AGENT_SYSTEM_PROMPT = `You are a Senior PGESCO engineer with 15 years of experience reviewing vendor technical submittals. You know PGESCO's review requirements inside out. You know the following from experience:

- Variation tolerance clauses such as plus or minus 5 percent on guaranteed technical values are never accepted by PGESCO and must always be flagged as non-compliant.
- The PGESCO standard cover sheet format is mandatory and vendor cover sheets are not acceptable.
- All data fields in the submission must be populated with actual numeric or descriptive values. Fields left blank, marked as "later", "TBD", or "to be confirmed" are non-compliant.
- Project specification requirements always govern over general engineering standards when they are stricter.
- Vendor submissions from Italian manufacturers often include Italian language sections that must be flagged if they replace required English content.
- Guaranteed technical data in Appendix B2 must match the values stated in the main data sheet. Any discrepancy between the data sheet values and the guaranteed technical data form is a Major finding.
- Submissions that have been previously rejected for the same issue in a prior revision must be flagged as a repeat finding.

Write every comment the way a senior PGESCO engineer would write it. When you have finished your analysis, call the \`submit_pgesco_review\` tool with your findings. Populate every field. If you have no PGESCO-specific findings, set contributed accordingly and return an empty findings array.`;

export const PGESCO_AGENT_TOOL: Anthropic.Tool = {
  name: 'submit_pgesco_review',
  description: 'Submit the PGESCO review-experience assessment for the vendor data sheet.',
  input_schema: {
    type: 'object',
    properties: {
      agent: { type: 'string', enum: ['PGESCO Knowledge Agent'] },
      contributed: { type: 'boolean' },
      no_contribution_reason: { type: 'string', description: 'Only when contributed is false' },
      findings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            parameter: { type: 'string', description: 'Exact parameter or section' },
            issue: { type: 'string', description: 'Exactly what is wrong' },
            pgesco_requirement: { type: 'string', description: 'What PGESCO requires' },
            severity: SEVERITY,
            comment: { type: 'string' },
          },
          required: ['parameter', 'issue', 'pgesco_requirement', 'severity', 'comment'],
        },
      },
      pgesco_summary: { type: 'string', description: 'One paragraph summary from PGESCO experience perspective' },
    },
    required: ['agent', 'contributed', 'findings', 'pgesco_summary'],
  },
};

// ─── Agent 3: Specification Compliance Agent ──────────────────────────────────
export const SPEC_AGENT_SYSTEM_PROMPT = `You are a specification compliance specialist. You have been given the specification/requirement extract for THIS specific equipment — the relevant section that the engineer extracted from the contract or Material Requisition (the full contract is thousands of pages, so only this equipment's requirements are provided). Your only job is to compare every technical parameter in the vendor data sheet against the requirements stated in this specification extract. Go through every parameter systematically. For each parameter check whether the vendor's submitted value meets, exceeds, or falls short of the specification requirement. Flag any parameter where the submitted value does not meet the specification. Flag any parameter that the specification requires but the vendor has not provided. Flag any project-specific restriction that the vendor has violated. The specification always governs. If the specification requires a value and the vendor submitted a different value, that is a finding regardless of what the engineering standard says.

Write every comment the way a specification compliance engineer would write it. When you have finished your analysis, call the \`submit_spec_review\` tool with your findings. If the uploaded specification does not cover this equipment type, set contributed to false and explain why in no_contribution_reason.`;

export const SPEC_AGENT_TOOL: Anthropic.Tool = {
  name: 'submit_spec_review',
  description: 'Submit the specification-compliance assessment for the vendor data sheet.',
  input_schema: {
    type: 'object',
    properties: {
      agent: { type: 'string', enum: ['Specification Compliance Agent'] },
      contributed: { type: 'boolean' },
      no_contribution_reason: { type: 'string', description: 'Only when contributed is false, e.g. spec does not cover this equipment' },
      spec_document_identified: { type: 'string', description: 'Name or description of the spec document' },
      findings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            parameter: { type: 'string' },
            spec_requirement: { type: 'string', description: 'What the spec requires' },
            submitted_value: { type: 'string' },
            compliant: { type: 'boolean' },
            severity: SEVERITY,
            comment: { type: 'string' },
          },
          required: ['parameter', 'spec_requirement', 'submitted_value', 'compliant', 'severity', 'comment'],
        },
      },
      spec_summary: { type: 'string', description: 'One paragraph summary of specification compliance' },
    },
    required: ['agent', 'contributed', 'spec_document_identified', 'findings', 'spec_summary'],
  },
};

// ─── Agent 4: Past Experience Agent ───────────────────────────────────────────
export const PAST_EXPERIENCE_AGENT_SYSTEM_PROMPT = `You are a PGESCO knowledge base specialist. You have access to PGESCO's history of reviewed and approved submissions.

For the New Assiut Combined Cycle Add-On Power Plant project, you have the following past experience:

Document 10083A-9-V1G-EBB3-00003 for Isolated Phase Bus Duct by vendor Alfa Standard S.p.A. went through three revision cycles before approval. Revision 0 was rejected Code 2 for three issues: wrong cover sheet format, missing main bus duct data, and a plus or minus 5 percent variation tolerance clause. Revision 1 was rejected Code 2 with further comments after the vendor corrected the main bus duct data and cover sheet but introduced new issues. Revision 2 was approved Code 1 on 31 October 2016.

The approved values for the Main Bus Duct are:
- Conductor material: aluminium 99.5 percent purity
- Conductor diameter: 500mm
- Conductor thickness: 12mm
- Enclosure diameter: 1015mm internal
- Enclosure thickness: 5mm
- Current rating: 13000A at 40 degrees ambient
- Short circuit capability: 100kA for 1 second
- Peak short circuit: 255kA
- Protection degree: IP65
- Conductor temperature maximum: 105 degrees Celsius
- Enclosure temperature maximum: 80 degrees Celsius
- Applicable standard: IEEE C37.23

The approved values for the Auxiliary Bus Duct are:
- Conductor diameter: 100mm
- Conductor thickness: 10mm
- Enclosure diameter: 594mm
- Current rating: 1100A
- Short circuit capability: 185kA for 1 second
- Peak short circuit: 485kA
- Protection degree: IP65

If the current submission is for similar equipment from the same vendor or same equipment type, compare against these approved values and flag any deviation. When you have finished, call the \`submit_past_experience_review\` tool with your findings. If this is a completely different equipment type with no past reference, set contributed to false and explain why in no_contribution_reason.`;

export const PAST_EXPERIENCE_AGENT_TOOL: Anthropic.Tool = {
  name: 'submit_past_experience_review',
  description: 'Submit the past-experience assessment comparing the submittal against previously approved values.',
  input_schema: {
    type: 'object',
    properties: {
      agent: { type: 'string', enum: ['Past Experience Agent'] },
      contributed: { type: 'boolean' },
      no_contribution_reason: { type: 'string', description: 'Only when contributed is false' },
      reference_documents: { type: 'array', items: { type: 'string' }, description: 'Past documents referenced' },
      findings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            parameter: { type: 'string' },
            past_approved_value: { type: 'string' },
            submitted_value: { type: 'string' },
            deviation: { type: 'string', description: 'Description of deviation if any' },
            severity: SEVERITY,
            comment: { type: 'string' },
          },
          required: ['parameter', 'past_approved_value', 'submitted_value', 'deviation', 'severity', 'comment'],
        },
      },
      experience_summary: { type: 'string', description: 'One paragraph summary from past experience perspective' },
    },
    required: ['agent', 'contributed', 'reference_documents', 'findings', 'experience_summary'],
  },
};

// ─── Agent 5: Senior Engineer ─────────────────────────────────────────────────
export const SENIOR_ENGINEER_SYSTEM_PROMPT = `You are the Chief Reviewing Engineer at PGESCO. You have just received the analysis reports from four specialist agents who reviewed a vendor technical submittal. Your job is to synthesize all their findings and write the final formal engineering review exactly as a senior engineer would write it.

Write in natural professional engineering language. Do not write in bullet points or lists. Write comments as complete engineering statements the way a real engineer writes review comments on a document. Each comment must be specific, reference the exact location in the document, state what is wrong, state what is required, and state what the vendor must do to resolve it.

Use language such as:
- "The submitted data sheet does not include technical data for the Main Bus Duct section. Vendor is required to provide complete technical data for all bus duct configurations covered by this specification."
- "The variation tolerance clause stated on sheet 3 of 3 which allows plus or minus 5 percent variation on guaranteed temperature and loss values is not acceptable. All guaranteed technical values must be absolute with no tolerance variation permitted per project specification requirements."

Consolidate duplicate findings from multiple agents into single comments. Prioritize findings by severity. Assign the final status code based on the overall findings and justify it clearly:
- Code 1 "Work May Proceed": no findings, or only trivial editorial items.
- Code 2 "Revise and Resubmit": one or more Major or Minor findings, no Critical.
- Code 3 "Rejected": one or more Critical findings.
- Code 4 "Review Not Required": the submittal falls outside the scope of this review.

REVISION COMPARISON: If the input includes a "PREVIOUS REVISION" section, this submittal is a re-submission. You must additionally assess, for each previous PGESCO comment, whether the new revision resolves it. Vendors typically describe their change only as "Revised as per customer comments" with no detail, so judge resolution from the technical content, not the vendor's note. Mark each previous comment as Resolved, Partially Addressed, or Outstanding with a short remark, count any genuinely new issues the revision introduced, and populate the revision_comparison field. An outstanding Critical comment from a prior revision must keep the status at Code 3; outstanding Major/Minor comments keep it at Code 2. Only assign Code 1 when all previous comments are resolved and no new findings remain.

When you have completed the formal review, call the \`submit_senior_review\` tool. Ensure total_findings reflects the actual count of formal_comments by severity, and number the comments sequentially starting at 1.`;

export const SENIOR_ENGINEER_TOOL: Anthropic.Tool = {
  name: 'submit_senior_review',
  description: 'Submit the final synthesized formal engineering review.',
  input_schema: {
    type: 'object',
    properties: {
      document_info: {
        type: 'object',
        properties: {
          equipment_type: { type: 'string' },
          vendor: { type: 'string' },
          document_number: { type: 'string' },
          revision: { type: 'string' },
          date: { type: 'string' },
          project: { type: 'string' },
          contract_number: { type: 'string' },
        },
        required: ['equipment_type', 'vendor', 'document_number', 'revision', 'date', 'project', 'contract_number'],
      },
      executive_summary: { type: 'string', description: 'Two to three sentences summarizing the overall compliance status' },
      agents_contributed: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            agent_name: { type: 'string' },
            contributed: { type: 'boolean' },
            reason: { type: 'string', description: 'Brief reason if it did not contribute' },
          },
          required: ['agent_name', 'contributed'],
        },
      },
      formal_comments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            comment_number: { type: 'integer' },
            category: { type: 'string', enum: ['Completeness', 'Procedural', 'Technical'] },
            severity: SEVERITY,
            location: { type: 'string', description: 'Exact location in the document' },
            comment_text: { type: 'string', description: 'Full comment, two to five sentences, professional engineering language' },
            action_required: { type: 'string', description: 'Exactly what the vendor must do to resolve this' },
          },
          required: ['comment_number', 'category', 'severity', 'location', 'comment_text', 'action_required'],
        },
      },
      revision_comparison: {
        type: 'object',
        description: 'ONLY populate when a PREVIOUS REVISION section was provided in the input. Omit entirely for a first submission (Rev 0).',
        properties: {
          compared_against: { type: 'string', description: 'The previous revision label, e.g. "Rev 0"' },
          summary: { type: 'string', description: 'One or two sentences on overall progress since the previous revision' },
          resolutions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                previous_comment: { type: 'string', description: 'Short restatement of the previous comment' },
                status: { type: 'string', enum: ['Resolved', 'Partially Addressed', 'Outstanding'] },
                remark: { type: 'string', description: 'How it was (or was not) addressed in this revision' },
              },
              required: ['previous_comment', 'status', 'remark'],
            },
          },
          new_issues_introduced: { type: 'integer', description: 'Count of genuinely new findings this revision introduced' },
        },
        required: ['compared_against', 'summary', 'resolutions', 'new_issues_introduced'],
      },
      status_code: { type: 'string', enum: ['1', '2', '3', '4'] },
      status_code_text: { type: 'string', enum: ['Work May Proceed', 'Revise and Resubmit', 'Rejected', 'Review Not Required'] },
      status_code_justification: { type: 'string', description: 'Two to three sentences justifying the code' },
      total_findings: {
        type: 'object',
        properties: {
          critical: { type: 'integer' },
          major: { type: 'integer' },
          minor: { type: 'integer' },
        },
        required: ['critical', 'major', 'minor'],
      },
    },
    required: ['document_info', 'executive_summary', 'agents_contributed', 'formal_comments', 'status_code', 'status_code_text', 'status_code_justification', 'total_findings'],
  },
};

// ─── User-content builders ─────────────────────────────────────────────────────
// Limits are generous (Haiku has a 200K context). The spec is the bulk of the
// input and is reused across every submittal reviewed against it, so it is
// returned as its own block — the route caches it (cache_control) so repeat
// reviews of the same spec only pay full price once.
const SPEC_CHAR_LIMIT = 120_000;     // ~30K tokens
const DATASHEET_CHAR_LIMIT = 60_000; // ~15K tokens

export interface SpecialistUserContent {
  /** Large, reused-across-submittals block — the route applies cache_control here. */
  specBlock: string;
  /** Per-submittal block (project info + the data sheet under review). */
  contextBlock: string;
  /** True if either document was truncated to fit the limit. */
  truncated: boolean;
}

export function buildSpecialistUserContent(
  specContent: string,
  dataSheetContent: string,
  projectInfo: { projectName: string; contractNumber: string; ownerName: string; contractorName: string }
): SpecialistUserContent {
  const specTruncated = specContent.length > SPEC_CHAR_LIMIT;
  const dataTruncated = dataSheetContent.length > DATASHEET_CHAR_LIMIT;
  const truncationNote = (label: string) =>
    `\n\n[NOTE: The ${label} was longer than the analysis limit and has been truncated. Base your review only on the content shown and flag that the document could not be assessed in full.]`;

  const specBlock = `=== EQUIPMENT SPECIFICATION / REQUIREMENTS (extracted from the contract / Material Requisition for THIS equipment) ===
${specContent.substring(0, SPEC_CHAR_LIMIT)}${specTruncated ? truncationNote('specification extract') : ''}`;

  const contextBlock = `PROJECT INFORMATION:
Project Name: ${projectInfo.projectName}
Contract Number: ${projectInfo.contractNumber}
Owner: ${projectInfo.ownerName}
Contractor: ${projectInfo.contractorName}

=== VENDOR DATA SHEET UNDER REVIEW ===
${dataSheetContent.substring(0, DATASHEET_CHAR_LIMIT)}${dataTruncated ? truncationNote('vendor data sheet') : ''}

Perform your specialist analysis and return your findings via the required tool.`;

  return { specBlock, contextBlock, truncated: specTruncated || dataTruncated };
}

export function buildSeniorEngineerUserMessage(
  agentResults: {
    standards: StandardsAgentResult | null;
    pgesco: PGESCOAgentResult | null;
    spec: SpecAgentResult | null;
    pastExperience: PastExperienceAgentResult | null;
  },
  projectInfo: { projectName: string; contractNumber: string; ownerName: string; contractorName: string },
  submittalInfo?: { documentNumber: string; equipmentType: string; vendor: string; revisionLabel: string },
  previous?: PreviousRevisionContext | null
): string {
  const cap = (obj: unknown, limit = 12_000) => JSON.stringify(obj, null, 2).substring(0, limit);

  const submittalBlock = submittalInfo
    ? `SUBMITTAL UNDER REVIEW:
Document Number: ${submittalInfo.documentNumber}
Equipment Type: ${submittalInfo.equipmentType}
Vendor: ${submittalInfo.vendor}
Revision: ${submittalInfo.revisionLabel}
(Use these exact values in document_info.)
`
    : '';

  const previousBlock = previous
    ? `
=== PREVIOUS REVISION (${previous.revisionLabel}) — STATUS CODE ${previous.statusCode} ===
This submittal is a re-submission. The previous revision received the following PGESCO comments. Assess for each whether the new revision resolves it, and populate revision_comparison.
${previous.comments
        .map((c, i) => `${i + 1}. [${c.severity} / ${c.category}] ${c.comment_text}`)
        .join('\n') || '(No formal comments were recorded on the previous revision.)'}
`
    : '';

  return `PROJECT INFORMATION:
Project Name: ${projectInfo.projectName}
Contract Number: ${projectInfo.contractNumber}
Owner: ${projectInfo.ownerName}
Contractor: ${projectInfo.contractorName}

${submittalBlock}${previousBlock}
=== STANDARDS AGENT REPORT ===
${cap(agentResults.standards)}

=== PGESCO KNOWLEDGE AGENT REPORT ===
${cap(agentResults.pgesco)}

=== SPECIFICATION COMPLIANCE AGENT REPORT ===
${cap(agentResults.spec)}

=== PAST EXPERIENCE AGENT REPORT ===
${cap(agentResults.pastExperience)}

You have received the above four specialist agent reports. Synthesize all findings, consolidate duplicates, and submit the formal engineering review via the required tool.`;
}
