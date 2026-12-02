export const CANONICAL_FOCUS_AREAS = [
  'Youth Development',
  'Public Health',
  'WASH & Clean Water',
  'Climate Resilience',
  "Girls' Education",
  'Food Security & Agriculture',
  'Economic Empowerment',
  'Human Rights & Governance',
  'Emergency Response',
  'Digital Inclusion',
] as const;

export const CANONICAL_FUNDER_TYPES = [
  'Private Foundation',
  'Bilateral Agency',
  'Multilateral / UN',
  'Corporate Foundation',
  'Community Foundation',
  'Pooled Humanitarian Fund',
] as const;

export const CANONICAL_REGIONS = [
  'East Africa',
  'West Africa',
  'Southern Africa',
  'MENA',
  'South Asia',
  'Southeast Asia',
  'Latin America & Caribbean',
  'North America',
  'Alameda County, CA',
  'Europe',
] as const;

export const CANONICAL_FUNDING_TYPES = [
  'Project / Restricted Grant',
  'Core / Unrestricted Operating Support',
  'Multi-Year Strategic Partnership',
  'Emergency / Rapid Response Grant',
  'Capacity Building Grant',
  'Consortium / Sub-Award',
  'Matching / Co-Financing Grant',
] as const;

export const CANONICAL_SDGS = [
  'SDG 1: No Poverty',
  'SDG 2: Zero Hunger',
  'SDG 3: Good Health and Well-being',
  'SDG 4: Quality Education',
  'SDG 5: Gender Equality',
  'SDG 6: Clean Water and Sanitation',
  'SDG 7: Affordable and Clean Energy',
  'SDG 8: Decent Work and Economic Growth',
  'SDG 9: Industry, Innovation and Infrastructure',
  'SDG 10: Reduced Inequalities',
  'SDG 11: Sustainable Cities and Communities',
  'SDG 12: Responsible Consumption and Production',
  'SDG 13: Climate Action',
  'SDG 14: Life Below Water',
  'SDG 15: Life on Land',
  'SDG 16: Peace, Justice and Strong Institutions',
  'SDG 17: Partnerships for the Goals',
] as const;

export const GRANT_SIZE_BUCKETS = [
  { id: 'under_50k', label: 'Under $50K', min: 0, max: 50000 },
  { id: '50k_250k', label: '$50K – $250K', min: 50000, max: 250000 },
  { id: '250k_1m', label: '$250K – $1M', min: 250000, max: 1000000 },
  { id: 'over_1m', label: '$1M+', min: 1000000, max: 50000000 },
] as const;

export const DEADLINE_WINDOWS = [
  { id: '14d', label: 'Next 14 days', days: 14 },
  { id: '30d', label: 'Next 30 days', days: 30 },
  { id: '90d', label: 'Next 90 days', days: 90 },
  { id: 'rolling', label: 'Rolling / Open', days: 9999 },
] as const;

export const PROFILE_DROPDOWN_OPTIONS = {
  organizationType: [
    'International NGO (INGO)',
    'National / Local NGO',
    'Community-Based Organization (CBO)',
    '501(c)(3) Nonprofit',
    'Charity / Foundation',
    'Social Enterprise',
    'Academic / Research Nonprofit',
    'Faith-Based Humanitarian Organization',
  ],
  legallyRegistered: ['Yes — Active Registration', 'Yes — Renewal Pending', 'Fiscal Sponsorship'],
  countries: [
    'United States',
    'United Kingdom',
    'Kenya',
    'Uganda',
    'Ethiopia',
    'Jordan',
    'Lebanon',
    'Bangladesh',
    'Nepal',
    'Colombia',
    'Nigeria',
    'Ghana',
    'Philippines',
    'Switzerland',
    'Germany',
  ],
  taxStatus: [
    '501(c)(3) Tax-Exempt (US)',
    'UK Registered Charity (Charity Commission)',
    'NGO Bureau Tax-Exempt Status',
    'VAT-Exempt Humanitarian Entity',
    'Equivalent Determination (NGOsource / CAF)',
  ],
  languages: [
    'English',
    'Arabic',
    'French',
    'Spanish',
    'Swahili',
    'Amharic',
    'Bengali',
    'Portuguese',
  ],
  scopeOfWork: [
    'Direct Service Delivery',
    'Community Mobilization & Training',
    'Humanitarian Emergency Response',
    'Policy Advocacy & Systems Strengthening',
    'Technical Assistance & Capacity Building',
    'Applied Research & MEAL',
    'Cash & Voucher Assistance (CVA)',
  ],
  populationsServed: [
    'Adolescent Girls & Young Women',
    'Displaced Persons & Refugees',
    'Rural Smallholder Farmers',
    'Urban Low-Income Youth',
    'Women-Headed Households',
    'Persons with Disabilities',
    'Indigenous & Pastoralist Communities',
    'Frontline Community Health Workers',
  ],
  beneficiaries: [
    'Direct Program Participants (150,000+ annually)',
    'Local Partner CBOs (45+ organizations)',
    'Public Primary Schools & Clinics',
    'Municipal Water & Sanitation Committees',
    'Youth Cooperatives & MSMEs',
  ],
  whatFundingIsFor: [
    'Program Delivery & Field Operations',
    'Staff Salaries & Technical Personnel',
    'Infrastructure & WASH Hardware',
    'MEAL, Baseline & Impact Evaluation',
    'Indirect / Overhead Costs (NICRA / 10–15%)',
    'Partner Sub-Grants & Capacity Strengthening',
    'Emergency Pre-Positioning & Logistics',
  ],
  typicalProjectDuration: [
    '6 – 12 Months',
    '12 – 24 Months',
    '24 – 36 Months',
    '36 – 60 Months',
    'Rapid Response (3 – 6 Months)',
  ],
  consortiumOpenness: [
    'Yes — Prime Applicant or Sub-Recipient',
    'Yes — Prime Lead Only',
    'Yes — Technical / Local Implementing Partner',
    'No — Standalone Applications Only',
  ],
  complianceRegistrations: [
    'SAM.gov Active (UEI Verified)',
    'UN Partner Portal (UNPP) Verified',
    'ECHO / EU PADOR Registered',
    'IATI Aid Transparency Publisher',
    'CHS (Core Humanitarian Standard) Verified',
    'NGOsource Equivalency Determination',
    'OFAC / Sanctions Screening Compliant',
  ],
  policyNames: [
    'Child & Adult Safeguarding / PSEA Policy',
    'Anti-Fraud, Bribery & Corruption Policy',
    'Financial Management & Procurement Manual',
    'Conflict of Interest & Ethics Policy',
    'Whistleblower & Speak-Up Policy',
    'Data Protection & GDPR Privacy Policy',
    'Gender Equality, Disability & Social Inclusion (GEDSI)',
    'Environmental & Social Safeguards Policy',
  ],
  policyStatuses: ['Active & Enforced', 'Under Annual Review', 'Draft / Pending Board Approval'],
  approvedByOptions: [
    'Board of Directors',
    'Audit & Risk Committee',
    'Executive Leadership Team',
    'General Assembly',
  ],
  policyUseOptions: [
    'Mandatory for All Staff & Partners',
    'Donor Due Diligence Pack',
    'Field Operations & Procurement',
    'Grant Compliance & Sub-Awarding',
  ],
  restrictedStatus: ['Mixed (Restricted + Unrestricted)', 'Primarily Restricted', 'Unrestricted Core'],
  fundingSources: [
    'Bilateral Government Grants',
    'Multilateral / UN Agencies',
    'Private & Family Foundations',
    'Corporate Philanthropy',
    'Individual & Major Donors',
    'Fee-for-Service / Social Enterprise',
  ],
  accountingSoftware: ['QuickBooks Online Nonprofit', 'Sage Intacct', 'SAP Business One', 'NetSuite Social Impact', 'Xero'],
  accountingBasis: ['Accrual Basis (IPSAS / GAAP)', 'Modified Accrual Basis', 'Cash Basis'],
  financialReporting: [
    'Monthly Management & Variance Reports',
    'Quarterly Donor Financial Reports',
    'Annual Audited Financial Statements (IFRS / US GAAP)',
    'Project-Code Cost-Center Tracking',
  ],
  financialMonitoring: [
    'Budget vs. Actual (BvA) Monthly Reviews',
    'Donor Burn-Rate & Cashflow Forecasting',
    'Field Advance & Liquidation Tracking',
    'Automated Threshold Alerts',
  ],
  reconciliation: [
    'Monthly Bank & Petty Cash Reconciliation',
    'Quarterly Inter-Company & Sub-Grantee Reconciliation',
    'Payroll & Timesheet Allocation Verification',
  ],
  fiduciaryResponsibilities: [
    'Segregation of Duties (Initiator / Reviewer / Approver)',
    'Dual-Signatory Bank Authorization',
    'Board Finance Committee Quarterly Oversight',
  ],
  internalControls: [
    'Three-Quote Competitive Procurement Policy',
    'Written Delegation of Authority Matrix',
    'Fixed Asset Register & Annual Physical Count',
    'Bi-Annual Risk Register Review',
  ],
  auditOptions: [
    'Unqualified (Clean) Audit Opinion',
    'Single Audit (2 CFR Part 200) Compliant',
    'Project-Specific Donor Audits Completed',
  ],
  internalAudit: [
    'Dedicated Internal Audit & Compliance Officer',
    'Quarterly Spot-Checks on Field Offices',
    'Sub-Recipient Financial Monitoring Visits',
  ],
  externalAudit: [
    'Independent Big-4 / Tier-1 CPA Firm',
    'Certified Public Accountants (Annual Statutory Audit)',
  ],
  auditFrequency: ['Annual Statutory + Project Audits', 'Semi-Annual', 'Quarterly Internal + Annual External'],
  controlAreas: [
    'Cash & Bank Management',
    'Procurement & Vendor Selection',
    'Payroll & Timesheet Allocation',
    'Sub-Grantee Monitoring',
    'Asset & Inventory Control',
    'Donor Compliance & Cost Allowability',
  ],
  controlRatings: ['Strong / Fully Compliant', 'Adequate / Minor Improvements', 'Developing'],
  controlEvidence: [
    'Signed Bank Reconciliations & Dual Signatures',
    'Procurement Committee Minutes & Bid Analyses',
    'Donor-Compliant Time & Effort Sheets',
    'Clean External Audit Management Letters',
    'Sub-Grant Monitoring Field Reports',
  ],
  governingBodyTypes: ['Independent Board of Directors', 'Board of Trustees', 'Supervisory Council'],
  governanceStructure: [
    'Executive Board + Finance/Audit, Program & Governance Committees',
    'Non-Executive Independent Majority Board',
  ],
  governanceResponsibilities: [
    'Strategic Direction & Mission Integrity',
    'Fiduciary Oversight & Audit Approval',
    'Executive Director Appointment & Review',
    'Risk Management & Policy Approval',
  ],
  appointmentProcess: [
    'Nominating Committee Vet + Majority Board Vote (3-Year Renewable Terms)',
    'General Assembly Election',
  ],
  oversightMechanisms: [
    'Quarterly Board Meetings & Committee Reviews',
    'Annual CEO Performance Evaluation',
    'Independent Whistleblower Channel to Board Chair',
  ],
  decisionMaking: [
    'Quorum Majority Vote (Conflict-of-Interest Recusal Enforced)',
    'Consensus with Formal Resolution Minutes',
  ],
  officeTypes: ['Global Headquarters', 'Regional Hub Office', 'Country Office', 'Field Sub-Office'],
  officeStatuses: ['Active — Permanent Lease', 'Active — Shared Hub', 'Project-Based Operational Site'],
  expertiseLevels: ['Tier 1 — Flagship Institutional Practice', 'Tier 2 — Established Regional Practice', 'Emerging Practice'],
  proofTypes: [
    'Multi-Year Donor Evaluation Reports',
    'Peer-Reviewed Studies / Published Learning Briefs',
    'Clean Donor Audit & Closeout Certificates',
    'Government MoU & Technical Working Group Seat',
  ],
} as const;

export interface PastFundingItem {
  id: string;
  funderName: string;
  amount: string;
  year: string;
  resultDeliverable: string;
}

export interface ProjectDeliveredRow {
  id: string;
  project: string;
  donor: string;
  place: string[];
  period: string;
  budget: string;
  outcomesOrSectors: string[];
}

export interface PolicyComplianceRow {
  id: string;
  policy: string;
  status: string;
  version: string;
  approvedBy: string;
  reviewAndExpiry: string;
  use: string[];
}

export interface AnnualBudgetRow {
  id: string;
  year: string;
  budget: string;
  actual: string;
  donorFunds: string;
  restrictedUnrestricted: string;
  sources: string[];
}

export interface FinancialControlAssessmentRow {
  id: string;
  area: string;
  selfAssessedRating: string;
  evidence: string[];
}

export interface ManagementPositionRow {
  id: string;
  position: string;
  name: string;
  unit: string;
  reportsTo: string;
  function: string;
  duties: string;
}

export interface OfficePlaceRow {
  id: string;
  place: string;
  type: string;
  status: string;
  period: string;
  sectors: string[];
}

export interface SectorExpertiseRow {
  id: string;
  sector: string;
  level: string;
  experience: string;
  proof: string[];
  details: string;
}

export interface BrandColors {
  primary: string;
  secondary: string;
  title: string;
  subtitle: string;
}

export interface OrganizationProfile {
  brandColors: BrandColors;
  // 1. Identity and legal status
  organizationName: string;
  organizationType: string[];
  legallyRegistered: string;
  registrationNumber: string;
  countriesOfLegalRegistration: string[];
  headquartersCountry: string;
  taxStatus: string[];
  yearFounded: string;
  websiteOrSocialLink: string;
  address: string;
  organizationEmail: string;
  organizationPhone: string;
  contactPerson: string;
  contactTitle: string;
  contactEmail: string;
  contactPhone: string;
  languages: string[];

  // 2. Where we are and where we work
  countriesAndRegionsOfOperation: string[];
  regions: string[];
  scopeOfWork: string[];

  // 3. What we do and who we serve
  sectors: string[];
  populationsServed: string[];
  beneficiaries: string[];
  sustainableDevelopmentGoals: string[];
  mission: string;
  theoryOfChange: string;
  strategicPlan: string;

  // 4. The funding we are looking for
  fundingWeNeed: string;
  smallestGrantWorthApplyingFor: number;
  largestGrantWeCouldAbsorb: number;
  typesOfFundingWanted: string[];
  whatFundingIsFor: string[];
  typicalProjectDuration: string[];
  openToWorkingInConsortium: string;

  // 5. Capacity and compliance
  annualBudget: string;
  teamSize: string;
  largestGrantManaged: string;
  registrationsAndCompliance: string[];

  // 6. Track record
  pastFundingAndKeyResults: PastFundingItem[];
  projectsDelivered: ProjectDeliveredRow[];

  // 7. Policies and compliance
  policiesAndCompliance: PolicyComplianceRow[];

  // 8. Financial and fiduciary capacity
  annualBudgets: AnnualBudgetRow[];
  accountingSoftware: string[];
  accountingBasis: string[];
  financialReporting: string[];
  financialMonitoring: string[];
  reconciliation: string[];
  responsibilities: string[];
  internalControls: string[];
  audit: string[];
  internalAudit: string[];
  externalAudit: string[];
  auditFrequency: string;
  selfAssessmentOfFinancialControls: FinancialControlAssessmentRow[];

  // 9. Governance and structure
  governingBody: string;
  numberOfMembers: string;
  structure: string;
  governanceResponsibilities: string[];
  appointment: string;
  oversight: string[];
  decisionMaking: string;
  policiesApprovedByBody: string[];
  managementPositions: ManagementPositionRow[];

  // 10. Operational footprint
  officesAndProjectPlaces: OfficePlaceRow[];
  permanentStaff: string;
  fieldStaff: string;
  technicalCapacity: string[];
  teams: string[];
  networks: string[];
  logistics: string[];
  procurement: string[];
  infrastructure: string[];

  // 11. Sector expertise
  sectorExpertise: SectorExpertiseRow[];

  // 12. Institutional facts and checks
  institutionalChecksComplete: boolean;
  lastUpdated: string;
}

export interface FunderOrOpportunityItem {
  id: string;
  kind: 'funder' | 'opportunity';
  ein: string;
  name: string;
  funderName: string;
  funderType: string;
  location: string;
  regions: string[];
  focusAreas: string[];
  fundingTypes: string[];
  minGrant: number;
  maxGrant: number;
  avgGrant: number;
  deadline: string | null; // ISO YYYY-MM-DD or null for rolling
  deadlineLabel: string;
  summary: string;
  websiteUrl: string;
  einVerified?: boolean;
  // Computed server-side per query:
  relevanceScore?: number;
  fitScore?: number;
  whySurfaced?: string;
  inPipeline?: boolean;
}

export interface FacetBucket {
  value: string;
  label: string;
  count: number;
}

export interface SearchResponse {
  items: FunderOrOpportunityItem[];
  total: number;
  catalogTotal: number;
  has_more: boolean;
  next_cursor: number | null;
  facets: {
    focusAreas: FacetBucket[];
    funderTypes: FacetBucket[];
    regions: FacetBucket[];
    grantSizes: FacetBucket[];
  };
}

export interface PipelineItem {
  id: string;
  itemId: string;
  kind: 'funder' | 'opportunity';
  title: string;
  funderName: string;
  funderType: string;
  minGrant: number;
  maxGrant: number;
  deadlineLabel: string;
  websiteUrl: string;
  focusAreas: string[];
  fitScore: number;
  stage: 'Discovery' | 'Eligibility Review' | 'Drafting' | 'Internal Review' | 'Submitted';
  assignedTo: string;
  addedAt: string; // DD/MM/YYYY
  applicationId?: string;
}

export interface SourceProvenance {
  sourceType: 'template_file' | 'guidance_file' | 'rfp_url' | 'org_profile';
  sourceName: string;
  sourceUri?: string;
  locationRef: string;
  rawExcerpt: string;
  confidence: number; // 0.0 to 1.0
  needsHumanReview: boolean;
}

export interface SectionComment {
  id: string;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
  resolved: boolean;
}

export interface ParsedBudgetConstraint {
  id: string;
  label: string;
  constraintType:
    | 'max_total'
    | 'min_total'
    | 'indirect_pct_cap'
    | 'category_pct_cap'
    | 'co_financing_pct'
    | 'disallowed_cost';
  numericLimit?: number;
  targetCategory?: string;
}

// ---- Imported donor guidelines (kept as an authoritative compliance dossier) ----

export type GuidanceRequirementCategory =
  | 'eligibility'
  | 'content'
  | 'evaluation'
  | 'formatting'
  | 'budget'
  | 'compliance'
  | 'submission';

export interface GuidanceRequirement {
  /** Stable reference used in prompts and the writer UI, e.g. "GR-3". */
  id: string;
  category: GuidanceRequirementCategory;
  /** One binding instruction stated by the donor, in the donor's own terms. */
  requirement: string;
  /** Exact section titles / numbers this requirement governs. Empty means every item. */
  appliesTo?: string[];
  /** Stated scoring weight, e.g. "30%" or "20 points". */
  weight?: string;
  /** Short verbatim anchor from the donor document. */
  sourceExcerpt?: string;
}

export interface GuidanceDossier {
  sourceLabel: string;
  sourceType: 'file' | 'url' | 'manual';
  importedAt: string;
  /** Extracted donor guidance text retained verbatim so detailed rules stay available to the writer. */
  sourceText: string;
  sourceCharCount: number;
  requirements: GuidanceRequirement[];
}

export interface EligibilityCheckItem {
  id: string;
  criterion: string;
  status: 'Eligible' | 'Partial / Action Needed' | 'Ineligible';
  orgEvidence: string;
  processDetails: string;
  userNotes: string;
  verified: boolean;
  confidence?: number;
  sourceCitation?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface GrantComponentGroup {
  key:
    | 'priorities'
    | 'objectives'
    | 'subObjectives'
    | 'outcomes'
    | 'outputs'
    | 'activities'
    | 'indicators'
    | 'budgetCeilings';
  label: string;
  description: string;
  options: string[];
  selected: string[];
  customNotes: string;
  provenance?: string;
  confidence?: number;
}

export type TemplateItemType =
  | 'section'
  | 'subsection'
  | 'field'
  | 'subfield'
  | 'question'
  | 'sub_question'
  | 'table'
  | 'attachment';

export interface ProposalSection {
  id: string;
  title: string;
  instruction: string;
  wordLimit: number;
  charLimit?: number;
  mandatory: boolean;
  content: string;
  itemType?: TemplateItemType;
  parentTitle?: string;
  questionPrompt?: string;
  scoringCriteria?: string;
  maxPoints?: number;
  conditionalLogic?: string;
  tableColumns?: string[];
  tableRows?: Record<string, string>[];
  attachmentFileName?: string;
  attachmentNotes?: string;
  boundComponentKeys?: GrantComponentGroup['key'][];
  provenance?: SourceProvenance;
  lockedAgainstAi?: boolean;
  lastAiDraftSnapshot?: string;
  assignedTo?: string;
  approvalStatus?: 'draft' | 'in_review' | 'approved';
  comments?: SectionComment[];
}

export interface BudgetSheet {
  name: string;
  divisions: string[];
  columns: string[];
  rows: Record<string, string | number>[];
}

export interface IpttRow {
  indicatorId: string;
  level: string;
  indicatorStatement: string;
  baseline: string;
  target: string;
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  totalAchieved: string;
  percentProgress: string;
  dataSource: string;
  frequency: string;
  responsible: string;
}

export interface MealKpiRow {
  kpiCode: string;
  level: string;
  kpiName: string;
  definition: string;
  baseline: string;
  target: string;
  dataSource: string;
  collectionMethod: string;
  collectionFrequency: string;
  disaggregation: string;
  responsibleRole: string;
}

export interface ApplicationReferenceDocument {
  id: string;
  fileName: string;
  fileType: 'docx' | 'pdf';
  extractedText: string;
  wordCount: number;
  charCount: number;
  uploadedAt: string; // DD/MM/YYYY
}

export interface ExtractedTemplateField {
  id: string;
  title: string;
  question: string;
  instruction?: string;
  wordLimit?: number;
  charLimit?: number;
  mandatory?: boolean;
  itemType?: TemplateItemType;
  parentTitle?: string;
}

export interface ApplicationVersionSnapshot {
  id: string;
  versionNumber: number;
  label: string;
  triggerType: 'manual' | 'pre_ai_improve' | 'pre_ai_write' | 'approval' | 'submission';
  createdAt: string;
  createdBy: string;
  sections: ProposalSection[];
  budgetSheets: BudgetSheet[];
  summaryStats: {
    completedCount: number;
    totalWords: number;
  };
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface UrlIngestionMeta {
  fetchStrategy: string;
  discoveredPdfUrls: string[];
  fetchedAt: string;
  confidence: number;
  errorNote?: string;
}

export interface ContentLibraryBlock {
  id: string;
  category:
    | 'Organizational History'
    | 'Safeguarding & PSEA'
    | 'MEAL Methodology'
    | 'Financial Controls'
    | 'Past Results'
    | 'Custom Evidence';
  title: string;
  content: string;
  tags: string[];
  sourceCitation?: string;
  verified?: boolean;
  updatedAt: string;
}

export interface GrantApplicationWorkspace {
  id: string;
  grantId: string;
  grantTitle: string;
  donorName: string;
  grantWebsiteUrl: string;
  lastEdited: string; // DD/MM/YYYY e.g. 20/10/2026
  status: 'Drafting' | 'Eligibility Checked' | 'Ready for Review' | 'Submitted';
  guidanceFileName: string;
  guidanceSummary: string;
  guidanceHasBudgetSection: boolean;
  /** Detailed guidelines retained from the imported document, URL, or pasted RFP text. */
  guidanceDossier?: GuidanceDossier;
  eligibilityChecklist: EligibilityCheckItem[];
  grantComponents: Record<GrantComponentGroup['key'], GrantComponentGroup>;
  extractedTemplateFields?: ExtractedTemplateField[];
  needsConfirmationReview?: boolean;
  urlIngestionMeta?: UrlIngestionMeta;
  parsedBudgetConstraints?: ParsedBudgetConstraint[];
  versions?: ApplicationVersionSnapshot[];
  auditLogs?: AuditLogEntry[];
  needsAssessmentText: string;
  needsAssessmentFileName: string;
  referenceDocuments?: ApplicationReferenceDocument[];
  plannedTargetedAreas: string[];
  primaryTargetInfo: string;
  sections: ProposalSection[];
  budgetTemplateFileName: string;
  budgetSheets: BudgetSheet[];
  mealPlanMarkdown: string;
  mealPlanKpis?: MealKpiRow[];
  mealPlanGeneratedAt?: string;
  mealDataTools: Record<string, string>;
  logframeRows: {
    level: string;
    narrative: string;
    indicators: string;
    meansOfVerification: string;
    assumptions: string;
  }[];
  ipttRows: IpttRow[];
  implementationPlanRows: {
    activity: string;
    timeline: string;
    lead: string;
    milestone: string;
    deliverable: string;
  }[];
  reportingTemplates: Record<string, string>;
}

export interface SearchAnalyticsEvent {
  id: string;
  timestamp: string;
  query: string;
  termLength: number;
  filters: Record<string, string[]>;
  resultCount: number;
  firstResultOpened: boolean;
  tab: 'funders' | 'opportunities';
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Grant Manager' | 'Proposal Writer' | 'MEAL Specialist' | 'Finance Reviewer';
  assignedApps: number;
  status: 'Active' | 'Invited';
}

// ---- Fit analysis (deterministic) ----

export type FitCitationSource = 'catalog' | 'org_profile' | 'rfp';

export interface FitCitation {
  field: string;
  source: FitCitationSource;
  excerpt: string;
  capturedAt?: string;
}

export type FitStatus = 'Strong' | 'Moderate' | 'Weak' | 'Poor';

export interface FitDimension {
  key: 'eligibility' | 'alignment' | 'budget' | 'capability' | 'geography' | 'evidence';
  label: string;
  score: number;
  status: FitStatus;
  rationale: string;
  citations: FitCitation[];
}

export interface FitGap {
  label: string;
  detail: string;
}

export interface FitRisk {
  severity: 'high' | 'medium' | 'low';
  label: string;
  detail: string;
}

export interface FitNextAction {
  label: string;
  reason: string;
  action: 'open_writer' | 'update_profile';
}

export interface GrantDetailRow {
  label: string;
  value: string;
  source: FitCitationSource;
}

export interface GrantDetailGroup {
  key: string;
  label: string;
  rows: GrantDetailRow[];
  gap?: string;
}

export interface PipelineFitPayload {
  grant: {
    itemId: string;
    title: string;
    funderName: string;
    funderType: string;
    summary: string;
    websiteUrl: string;
    deadlineLabel: string;
    minGrant: number;
    maxGrant: number;
    avgGrant: number;
    groups: GrantDetailGroup[];
  };
  fit: {
    overall: number;
    status: FitStatus;
    confidence: number;
    model: 'deterministic';
    generatedAt: string;
    profileUpdatedAt: string;
    dimensions: FitDimension[];
    gaps: FitGap[];
    risks: FitRisk[];
    nextAction: FitNextAction;
  };
  provenance: {
    catalog: { capturedAt: string };
    profile: { capturedAt: string };
    rfp: { sourceName: string; capturedAt: string; confidence: number } | null;
  };
  missing: string[];
}
