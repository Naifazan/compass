import type { OrganizationProfile } from '../types/ngo.ts';

export const DEFAULT_ORG_PROFILE: OrganizationProfile = {
  brandColors: {
    primary: '#065f46',
    secondary: '#047857',
    title: '#0f172a',
    subtitle: '#475569',
  },
  // 1. Identity and legal status
  organizationName: 'Global Humanitarian Alliance',
  organizationType: ['International NGO (INGO)', '501(c)(3) Nonprofit'],
  legallyRegistered: 'Yes — Active Registration',
  registrationNumber: 'EIN 84-2917450 / NGO-KE-4418',
  countriesOfLegalRegistration: ['United States', 'Kenya', 'Jordan'],
  headquartersCountry: 'United States',
  taxStatus: ['501(c)(3) Tax-Exempt (US)', 'Equivalent Determination (NGOsource / CAF)'],
  yearFounded: '2014',
  websiteOrSocialLink: 'https://globalhumanitarianalliance.org',
  address: '1420 Broadway, Suite 410, Oakland, CA 94612 (Alameda County)',
  organizationEmail: 'grants@globalhumanitarianalliance.org',
  organizationPhone: '+1 (510) 555-0194',
  contactPerson: 'Elena Vance',
  contactTitle: 'Director of Institutional Funding',
  contactEmail: 'e.vance@globalhumanitarianalliance.org',
  contactPhone: '+1 (510) 555-0188',
  languages: ['English', 'Arabic', 'Swahili', 'French'],

  // 2. Where we are and where we work
  countriesAndRegionsOfOperation: ['Kenya', 'Uganda', 'Ethiopia', 'Jordan', 'United States'],
  regions: ['East Africa', 'MENA', 'Alameda County, CA', 'North America'],
  scopeOfWork: [
    'Direct Service Delivery',
    'Community Mobilization & Training',
    'Humanitarian Emergency Response',
    'Technical Assistance & Capacity Building',
  ],

  // 3. What we do and who we serve
  sectors: [
    'WASH & Clean Water',
    'Youth Development',
    'Public Health',
    'Climate Resilience',
    "Girls' Education",
  ],
  populationsServed: [
    'Adolescent Girls & Young Women',
    'Displaced Persons & Refugees',
    'Urban Low-Income Youth',
    'Rural Smallholder Farmers',
  ],
  beneficiaries: [
    'Direct Program Participants (150,000+ annually)',
    'Local Partner CBOs (45+ organizations)',
    'Public Primary Schools & Clinics',
  ],
  sustainableDevelopmentGoals: [
    'SDG 3: Good Health and Well-being',
    'SDG 4: Quality Education',
    'SDG 5: Gender Equality',
    'SDG 6: Clean Water and Sanitation',
    'SDG 13: Climate Action',
  ],
  mission:
    'To equip climate-vulnerable and displacement-affected communities with resilient water systems, community health clinics, and youth livelihood pathways led by local institutions.',
  theoryOfChange:
    'If local CBOs and municipal service committees receive multi-year flexible capital alongside technical WASH, public health, and youth workforce systems, then marginalized households achieve sustained reductions in waterborne disease, school attrition, and climate-induced income shocks.',
  strategicPlan: '2025–2029 Localization & Climate-Resilient Communities Strategic Framework',

  // 4. The funding we are looking for
  fundingWeNeed: '$4,200,000 annual institutional pipeline across multi-year and rapid-response tracks',
  smallestGrantWorthApplyingFor: 50000,
  largestGrantWeCouldAbsorb: 2500000,
  typesOfFundingWanted: [
    'Project / Restricted Grant',
    'Multi-Year Strategic Partnership',
    'Core / Unrestricted Operating Support',
    'Consortium / Sub-Award',
  ],
  whatFundingIsFor: [
    'Program Delivery & Field Operations',
    'Staff Salaries & Technical Personnel',
    'Infrastructure & WASH Hardware',
    'MEAL, Baseline & Impact Evaluation',
    'Indirect / Overhead Costs (NICRA / 10–15%)',
  ],
  typicalProjectDuration: ['12 – 24 Months', '24 – 36 Months'],
  openToWorkingInConsortium: 'Yes — Prime Applicant or Sub-Recipient',

  // 5. Capacity and compliance
  annualBudget: '$6,850,000 (FY 2026)',
  teamSize: '84 Full-Time Staff (18 HQ, 66 Field)',
  largestGrantManaged: '$2,150,000 (36-month USAID/BHA WASH & Resilience Consortium)',
  registrationsAndCompliance: [
    'SAM.gov Active (UEI Verified)',
    'UN Partner Portal (UNPP) Verified',
    'ECHO / EU PADOR Registered',
    'CHS (Core Humanitarian Standard) Verified',
    'NGOsource Equivalency Determination',
  ],

  // 6. Track record
  pastFundingAndKeyResults: [
    {
      id: 'pf-1',
      funderName: 'Hilton Foundation',
      amount: '$850,000',
      year: '2025',
      resultDeliverable: '42 solar-powered boreholes serving 68,000 residents in Turkana & Kakuma with 97% uptime.',
    },
    {
      id: 'pf-2',
      funderName: 'UNICEF East Africa',
      amount: '$1,240,000',
      year: '2024',
      resultDeliverable: 'WASH-in-Schools & menstrual hygiene facilities across 54 rural primary schools.',
    },
    {
      id: 'pf-3',
      funderName: 'Alameda County Community Resilience Fund',
      amount: '$210,000',
      year: '2025',
      resultDeliverable: 'Youth green-jobs apprenticeship cohort graduating 185 young adults into climate tech placements.',
    },
  ],
  projectsDelivered: [
    {
      id: 'proj-1',
      project: 'Solar WASH & Community Water Governance',
      donor: 'Conrad N. Hilton Foundation',
      place: ['East Africa', 'Kenya'],
      period: '2023 – 2025',
      budget: '$850,000',
      outcomesOrSectors: ['WASH & Clean Water', 'Climate Resilience'],
    },
    {
      id: 'proj-2',
      project: 'East Bay Youth Climate & Digital Pathways',
      donor: 'East Bay Community Foundation',
      place: ['Alameda County, CA', 'North America'],
      period: '2024 – 2026',
      budget: '$320,000',
      outcomesOrSectors: ['Youth Development', 'Digital Inclusion'],
    },
    {
      id: 'proj-3',
      project: 'Maternal Health & Safe Water Clinics',
      donor: 'UNHCR / Jordan Humanitarian Fund',
      place: ['MENA', 'Jordan'],
      period: '2022 – 2025',
      budget: '$1,450,000',
      outcomesOrSectors: ['Public Health', 'WASH & Clean Water'],
    },
  ],

  // 7. Policies and compliance
  policiesAndCompliance: [
    {
      id: 'pol-1',
      policy: 'Child & Adult Safeguarding / PSEA Policy',
      status: 'Active & Enforced',
      version: 'v4.2',
      approvedBy: 'Board of Directors',
      reviewAndExpiry: 'Next review: 15/06/2027',
      use: ['Mandatory for All Staff & Partners', 'Donor Due Diligence Pack'],
    },
    {
      id: 'pol-2',
      policy: 'Anti-Fraud, Bribery & Corruption Policy',
      status: 'Active & Enforced',
      version: 'v3.1',
      approvedBy: 'Audit & Risk Committee',
      reviewAndExpiry: 'Next review: 01/09/2027',
      use: ['Mandatory for All Staff & Partners', 'Grant Compliance & Sub-Awarding'],
    },
    {
      id: 'pol-3',
      policy: 'Financial Management & Procurement Manual',
      status: 'Active & Enforced',
      version: 'v5.0',
      approvedBy: 'Board of Directors',
      reviewAndExpiry: 'Next review: 31/12/2026',
      use: ['Field Operations & Procurement', 'Donor Due Diligence Pack'],
    },
  ],

  // 8. Financial and fiduciary capacity
  annualBudgets: [
    {
      id: 'ab-1',
      year: '2024',
      budget: '$5,400,000',
      actual: '$5,280,000',
      donorFunds: '$4,750,000',
      restrictedUnrestricted: 'Mixed (Restricted + Unrestricted)',
      sources: ['Private & Family Foundations', 'Multilateral / UN Agencies'],
    },
    {
      id: 'ab-2',
      year: '2025',
      budget: '$6,200,000',
      actual: '$6,145,000',
      donorFunds: '$5,610,000',
      restrictedUnrestricted: 'Mixed (Restricted + Unrestricted)',
      sources: ['Bilateral Government Grants', 'Private & Family Foundations', 'Multilateral / UN Agencies'],
    },
    {
      id: 'ab-3',
      year: '2026',
      budget: '$6,850,000',
      actual: '$5,120,000 (YTD)',
      donorFunds: '$6,180,000',
      restrictedUnrestricted: 'Mixed (Restricted + Unrestricted)',
      sources: ['Bilateral Government Grants', 'Private & Family Foundations', 'Individual & Major Donors'],
    },
  ],
  accountingSoftware: ['Sage Intacct', 'QuickBooks Online Nonprofit'],
  accountingBasis: ['Accrual Basis (IPSAS / GAAP)'],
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
  ],
  reconciliation: [
    'Monthly Bank & Petty Cash Reconciliation',
    'Quarterly Inter-Company & Sub-Grantee Reconciliation',
    'Payroll & Timesheet Allocation Verification',
  ],
  responsibilities: [
    'Segregation of Duties (Initiator / Reviewer / Approver)',
    'Dual-Signatory Bank Authorization',
    'Board Finance Committee Quarterly Oversight',
  ],
  internalControls: [
    'Three-Quote Competitive Procurement Policy',
    'Written Delegation of Authority Matrix',
    'Fixed Asset Register & Annual Physical Count',
  ],
  audit: ['Unqualified (Clean) Audit Opinion', 'Single Audit (2 CFR Part 200) Compliant'],
  internalAudit: [
    'Dedicated Internal Audit & Compliance Officer',
    'Quarterly Spot-Checks on Field Offices',
    'Sub-Recipient Financial Monitoring Visits',
  ],
  externalAudit: ['Independent Big-4 / Tier-1 CPA Firm'],
  auditFrequency: 'Annual Statutory + Project Audits',
  selfAssessmentOfFinancialControls: [
    {
      id: 'fc-1',
      area: 'Cash & Bank Management',
      selfAssessedRating: 'Strong / Fully Compliant',
      evidence: ['Signed Bank Reconciliations & Dual Signatures'],
    },
    {
      id: 'fc-2',
      area: 'Procurement & Vendor Selection',
      selfAssessedRating: 'Strong / Fully Compliant',
      evidence: ['Procurement Committee Minutes & Bid Analyses'],
    },
    {
      id: 'fc-3',
      area: 'Donor Compliance & Cost Allowability',
      selfAssessedRating: 'Strong / Fully Compliant',
      evidence: ['Donor-Compliant Time & Effort Sheets', 'Clean External Audit Management Letters'],
    },
  ],

  // 9. Governance and structure
  governingBody: 'Independent Board of Directors',
  numberOfMembers: '9 Independent Voting Members (55% Women, 44% Global South Representation)',
  structure: 'Executive Board + Finance/Audit, Program & Governance Committees',
  governanceResponsibilities: [
    'Strategic Direction & Mission Integrity',
    'Fiduciary Oversight & Audit Approval',
    'Executive Director Appointment & Review',
    'Risk Management & Policy Approval',
  ],
  appointment: 'Nominating Committee Vet + Majority Board Vote (3-Year Renewable Terms)',
  oversight: [
    'Quarterly Board Meetings & Committee Reviews',
    'Annual CEO Performance Evaluation',
    'Independent Whistleblower Channel to Board Chair',
  ],
  decisionMaking: 'Quorum Majority Vote (Conflict-of-Interest Recusal Enforced)',
  policiesApprovedByBody: [
    'Child & Adult Safeguarding / PSEA Policy',
    'Anti-Fraud, Bribery & Corruption Policy',
    'Financial Management & Procurement Manual',
    'Conflict of Interest & Ethics Policy',
  ],
  managementPositions: [
    {
      id: 'mp-1',
      position: 'Chief Executive Officer',
      name: 'Dr. Amara Okafor',
      unit: 'Executive Office',
      reportsTo: 'Board of Directors',
      function: 'Executive Leadership & External Representation',
      duties: 'Leads global strategy, donor relations, and board accountability.',
    },
    {
      id: 'mp-2',
      position: 'Chief Financial Officer',
      name: 'Marcus Chen, CPA',
      unit: 'Finance & Compliance',
      reportsTo: 'Chief Executive Officer',
      function: 'Fiduciary Stewardship & Audit Compliance',
      duties: 'Oversees Sage Intacct ERP, 2 CFR 200 compliance, and annual audits.',
    },
    {
      id: 'mp-3',
      position: 'Director of Institutional Funding',
      name: 'Elena Vance',
      unit: 'Grants & Partnerships',
      reportsTo: 'Chief Executive Officer',
      function: 'Proposal Development & Donor Stewardship',
      duties: 'Leads bilateral, UN, and foundation grant capture and consortium management.',
    },
  ],

  // 10. Operational footprint
  officesAndProjectPlaces: [
    {
      id: 'off-1',
      place: 'Alameda County, CA',
      type: 'Global Headquarters',
      status: 'Active — Permanent Lease',
      period: '2014 – Present',
      sectors: ['Youth Development', 'Digital Inclusion'],
    },
    {
      id: 'off-2',
      place: 'East Africa',
      type: 'Regional Hub Office',
      status: 'Active — Permanent Lease',
      period: '2017 – Present',
      sectors: ['WASH & Clean Water', 'Climate Resilience', "Girls' Education"],
    },
    {
      id: 'off-3',
      place: 'MENA',
      type: 'Country Office',
      status: 'Active — Shared Hub',
      period: '2019 – Present',
      sectors: ['Public Health', 'Emergency Response'],
    },
  ],
  permanentStaff: '52 Core Technical & Operational Staff',
  fieldStaff: '32 Community Mobilizers, WASH Engineers & MEAL Officers',
  technicalCapacity: ['Hydrogeological & Solar WASH Engineering', 'Digital KoboToolbox MEAL Systems', 'Community Health Epidemiology'],
  teams: ['Grants & Proposal Unit', 'WASH & Climate Engineering Team', 'MEAL & Learning Unit', 'Finance & Sub-Grants Team'],
  networks: ['WASH Cluster Working Group', 'InterAction', 'CHS Alliance', 'East Bay Nonprofit Coalition'],
  logistics: ['4x4 Fleet in East Africa', 'Pre-positioned Emergency Hygiene Warehouses (Nairobi & Amman)'],
  procurement: ['Tiered Approval Thresholds', 'Vetted Regional Supplier Roster', 'Anti-Terrorism Vetting'],
  infrastructure: ['Cloud ERP & Encrypted Document Vault', 'Solar-Backed Field Hubs', 'Satellite Comms Kits'],

  // 11. Sector expertise
  sectorExpertise: [
    {
      id: 'se-1',
      sector: 'WASH & Clean Water',
      level: 'Tier 1 — Flagship Institutional Practice',
      experience: '11 years · 140+ community water systems',
      proof: ['Multi-Year Donor Evaluation Reports', 'Clean Donor Audit & Closeout Certificates'],
      details: 'Solar borehole rehabilitation, municipal water committee governance, and school WASH.',
    },
    {
      id: 'se-2',
      sector: 'Youth Development',
      level: 'Tier 1 — Flagship Institutional Practice',
      experience: '9 years · 4,800 youth trained & placed',
      proof: ['Multi-Year Donor Evaluation Reports', 'Government MoU & Technical Working Group Seat'],
      details: 'Green-economy apprenticeships, TVET curricula, and civic youth leadership in East Africa & Alameda County.',
    },
    {
      id: 'se-3',
      sector: 'Public Health',
      level: 'Tier 2 — Established Regional Practice',
      experience: '7 years · 28 rural clinics supported',
      proof: ['Peer-Reviewed Studies / Published Learning Briefs'],
      details: 'Maternal and child health outreach, cholera prevention, and community health worker supervision.',
    },
  ],

  // 12. Institutional facts and checks
  institutionalChecksComplete: true,
  lastUpdated: '28/11/2026',
};
