import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { OrganizationProfile } from '../types/ngo';

const displayValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join('; ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(
        ([key, item]) =>
          `${key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}: ${displayValue(
            item
          )}`
      )
      .filter((part) => !part.endsWith(': '))
      .join(' | ');
  }
  return String(value);
};

function createDocxTable(
  headers: string[],
  rows: (string | number | undefined | null)[][],
  primaryHex: string,
  colWidthPercentages?: number[]
): Table {
  const numCols = headers.length;
  const colWidths =
    colWidthPercentages && colWidthPercentages.length === numCols
      ? colWidthPercentages
      : headers.map(() => Math.floor(100 / numCols));

  const tableHeaderRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h, i) =>
        new TableCell({
          width: { size: colWidths[i], type: WidthType.PERCENTAGE },
          shading: { fill: 'F1F5F9' },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 8, color: primaryHex },
            left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          margins: { top: 120, bottom: 120, left: 140, right: 140 },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: h,
                  bold: true,
                  color: primaryHex,
                  size: 19,
                }),
              ],
              spacing: { before: 0, after: 0 },
            }),
          ],
        })
    ),
  });

  const dataRows = rows.map(
    (row, rIdx) =>
      new TableRow({
        children: row.map(
          (val, cIdx) =>
            new TableCell({
              width: { size: colWidths[cIdx], type: WidthType.PERCENTAGE },
              shading: rIdx % 2 === 1 ? { fill: 'F8FAFC' } : undefined,
              borders: {
                top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              },
              margins: { top: 90, bottom: 90, left: 140, right: 140 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: val !== null && val !== undefined && val !== '' ? String(val) : '—',
                      size: 18,
                      color: '1E293B',
                    }),
                  ],
                  spacing: { before: 0, after: 0 },
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [tableHeaderRow, ...dataRows],
  });
}

function createFieldsTable(
  fields: Array<{ label: string; value: unknown }>,
  titleHex: string
): Table {
  const valid = fields.filter((f) => {
    const val = displayValue(f.value);
    return val && val.trim().length > 0;
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: valid.map(
      (f) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              shading: { fill: 'F8FAFC' },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              },
              margins: { top: 90, bottom: 90, left: 140, right: 140 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: f.label, bold: true, color: titleHex, size: 19 }),
                  ],
                  spacing: { before: 0, after: 0 },
                }),
              ],
            }),
            new TableCell({
              width: { size: 70, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              },
              margins: { top: 90, bottom: 90, left: 140, right: 140 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: displayValue(f.value), size: 19, color: '1E293B' }),
                  ],
                  spacing: { before: 0, after: 0 },
                }),
              ],
            }),
          ],
        })
    ),
  });
}

export async function exportOrganizationProfileDocx(profile: OrganizationProfile): Promise<void> {
  const brand =
    profile.brandColors ||
    (() => {
      try {
        const s = localStorage.getItem('grantcompass_brand_colors');
        if (s) return JSON.parse(s);
      } catch {}
      return { primary: '#065f46', secondary: '#047857', title: '#0f172a', subtitle: '#475569' };
    })();

  const cleanHex = (hex?: string, fallback = '065F46') => {
    if (!hex) return fallback;
    return hex.replace(/^#/, '').toUpperCase();
  };

  const primaryColor = cleanHex(brand.primary, '065F46');
  const secondaryColor = cleanHex(brand.secondary, '047857');
  const titleColor = cleanHex(brand.title, '0F172A');
  const subtitleColor = cleanHex(brand.subtitle, '475569');

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      children: [
        new TextRun({
          text: 'Organization Profile & Institutional Due Diligence',
          bold: true,
          size: 36,
          color: titleColor,
        }),
      ],
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${profile.organizationName || 'Organization'}  |  Last updated: ${
            profile.lastUpdated || 'Current'
          }`,
          italics: true,
          color: subtitleColor,
          size: 20,
        }),
      ],
      spacing: { after: 260 },
    }),
  ];

  const addSection = (title: string) =>
    new Paragraph({
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 28,
          color: primaryColor,
        }),
      ],
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 280, after: 120 },
      keepNext: true,
    });

  const addSubheading = (title: string) =>
    new Paragraph({
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 22,
          color: secondaryColor,
        }),
      ],
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 200, after: 100 },
      keepNext: true,
    });

  // Section 1: Identity and legal status
  children.push(addSection('1. Identity and legal status'));
  children.push(
    createFieldsTable(
      [
        { label: 'Organization Name', value: profile.organizationName },
        { label: 'Organization Type', value: profile.organizationType },
        { label: 'Legally Registered', value: profile.legallyRegistered },
        { label: 'Registration Number', value: profile.registrationNumber },
        { label: 'Countries of Registration', value: profile.countriesOfLegalRegistration },
        { label: 'Headquarters Country', value: profile.headquartersCountry },
        { label: 'Tax Status', value: profile.taxStatus },
        { label: 'Year Founded', value: profile.yearFounded },
        { label: 'Website / Social Link', value: profile.websiteOrSocialLink },
        { label: 'Address', value: profile.address },
        { label: 'Email', value: profile.organizationEmail },
        { label: 'Phone', value: profile.organizationPhone },
        { label: 'Contact Person', value: profile.contactPerson },
        { label: 'Contact Title', value: profile.contactTitle },
        { label: 'Contact Email', value: profile.contactEmail },
        { label: 'Contact Phone', value: profile.contactPhone },
        { label: 'Working Languages', value: profile.languages },
      ],
      titleColor
    )
  );

  // Section 2: Where we are and where we work
  children.push(addSection('2. Where we are and where we work'));
  children.push(
    createFieldsTable(
      [
        {
          label: 'Countries & Operating Regions',
          value: profile.countriesAndRegionsOfOperation,
        },
        { label: 'Regional Desks', value: profile.regions },
        { label: 'Scope of Work', value: profile.scopeOfWork },
      ],
      titleColor
    )
  );

  // Section 3: What we do and who we serve
  children.push(addSection('3. What we do and who we serve'));
  children.push(
    createFieldsTable(
      [
        { label: 'Core Sectors', value: profile.sectors },
        { label: 'Populations Served', value: profile.populationsServed },
        { label: 'Primary Beneficiaries', value: profile.beneficiaries },
        { label: 'Sustainable Development Goals', value: profile.sustainableDevelopmentGoals },
        { label: 'Mission Statement', value: profile.mission },
        { label: 'Theory of Change', value: profile.theoryOfChange },
        { label: 'Strategic Plan Summary', value: profile.strategicPlan },
      ],
      titleColor
    )
  );

  // Section 4: The funding we are looking for
  children.push(addSection('4. The funding we are looking for'));
  children.push(
    createFieldsTable(
      [
        { label: 'Funding Needed & Use of Funds', value: profile.fundingWeNeed },
        {
          label: 'Smallest Grant Worth Applying For',
          value: profile.smallestGrantWorthApplyingFor
            ? `$${Number(profile.smallestGrantWorthApplyingFor).toLocaleString()}`
            : '',
        },
        {
          label: 'Largest Grant We Could Absorb',
          value: profile.largestGrantWeCouldAbsorb
            ? `$${Number(profile.largestGrantWeCouldAbsorb).toLocaleString()}`
            : '',
        },
        { label: 'Types of Funding Wanted', value: profile.typesOfFundingWanted },
        { label: 'Eligible Cost Categories', value: profile.whatFundingIsFor },
        { label: 'Typical Project Duration', value: profile.typicalProjectDuration },
        { label: 'Consortium Lead / Partner Stance', value: profile.openToWorkingInConsortium },
      ],
      titleColor
    )
  );

  // Section 5: Capacity and compliance
  children.push(addSection('5. Capacity and compliance'));
  children.push(
    createFieldsTable(
      [
        { label: 'Annual Operating Budget', value: profile.annualBudget },
        { label: 'Total Team Size', value: profile.teamSize },
        { label: 'Largest Single Grant Managed', value: profile.largestGrantManaged },
        { label: 'Registrations & Certifications', value: profile.registrationsAndCompliance },
      ],
      titleColor
    )
  );

  // Section 6: Track record
  children.push(addSection('6. Track record'));
  if (profile.pastFundingAndKeyResults?.length) {
    children.push(addSubheading('Past Funding & Key Institutional Grants'));
    children.push(
      createDocxTable(
        ['Funder / Donor', 'Year', 'Grant Amount', 'Key Deliverables & Results'],
        profile.pastFundingAndKeyResults.map((p) => [
          p.funderName,
          p.year,
          p.amount ? `$${Number(p.amount).toLocaleString()}` : p.amount || '—',
          p.resultDeliverable,
        ]),
        primaryColor,
        [28, 12, 18, 42]
      )
    );
  }

  if (profile.projectsDelivered?.length) {
    children.push(addSubheading('Projects Delivered in Target Geography'));
    children.push(
      createDocxTable(
        ['Project Name', 'Donor', 'Locations', 'Period', 'Budget', 'Outcomes & Sectors'],
        profile.projectsDelivered.map((p) => [
          p.project,
          p.donor,
          (p.place || []).join(', '),
          p.period,
          p.budget ? `$${Number(p.budget).toLocaleString()}` : p.budget || '—',
          (p.outcomesOrSectors || []).join(', '),
        ]),
        primaryColor,
        [22, 16, 16, 12, 14, 20]
      )
    );
  }

  // Section 7: Policies and compliance
  children.push(addSection('7. Policies and compliance'));
  if (profile.policiesAndCompliance?.length) {
    children.push(
      createDocxTable(
        ['Policy Name', 'Status', 'Version', 'Approved By', 'Review / Expiry', 'Applications'],
        profile.policiesAndCompliance.map((p) => [
          p.policy,
          p.status,
          p.version,
          p.approvedBy,
          p.reviewAndExpiry,
          (p.use || []).join(', '),
        ]),
        primaryColor,
        [25, 12, 10, 16, 17, 20]
      )
    );
  }

  // Section 8: Financial and fiduciary capacity
  children.push(addSection('8. Financial and fiduciary capacity'));
  if (profile.annualBudgets?.length) {
    children.push(addSubheading('Annual Operating Budgets'));
    children.push(
      createDocxTable(
        ['Fiscal Year', 'Approved Budget', 'Actual Spend', 'Donor Funds', 'Type', 'Funding Sources'],
        profile.annualBudgets.map((b) => [
          b.year,
          b.budget,
          b.actual,
          b.donorFunds,
          b.restrictedUnrestricted,
          (b.sources || []).join(', '),
        ]),
        primaryColor,
        [12, 18, 18, 18, 14, 20]
      )
    );
  }

  children.push(addSubheading('Fiduciary & Accounting Systems'));
  children.push(
    createFieldsTable(
      [
        { label: 'Accounting Software & ERP', value: profile.accountingSoftware },
        { label: 'Accounting Basis', value: profile.accountingBasis },
        { label: 'Financial Reporting Frequency', value: profile.financialReporting },
        { label: 'Budget Monitoring Protocol', value: profile.financialMonitoring },
        { label: 'Bank & Balance Reconciliation', value: profile.reconciliation },
        { label: 'Segregation of Responsibilities', value: profile.responsibilities },
        { label: 'Internal Control Policies', value: profile.internalControls },
        { label: 'External Audit Firm', value: profile.externalAudit },
        { label: 'Audit Standard & Frequency', value: profile.auditFrequency },
      ],
      titleColor
    )
  );

  if (profile.selfAssessmentOfFinancialControls?.length) {
    children.push(addSubheading('Financial Controls Self-Assessment'));
    children.push(
      createDocxTable(
        ['Fiduciary Control Area', 'Self-Assessed Rating', 'Verification Evidence & References'],
        profile.selfAssessmentOfFinancialControls.map((c) => [
          c.area,
          c.selfAssessedRating,
          (c.evidence || []).join(', '),
        ]),
        primaryColor,
        [30, 25, 45]
      )
    );
  }

  // Section 9: Governance and structure
  children.push(addSection('9. Governance and structure'));
  children.push(
    createFieldsTable(
      [
        { label: 'Governing Body', value: profile.governingBody },
        { label: 'Number of Members', value: profile.numberOfMembers },
        { label: 'Board Structure', value: profile.structure },
        { label: 'Governance Responsibilities', value: profile.governanceResponsibilities },
        { label: 'Appointment Process', value: profile.appointment },
        { label: 'Oversight Mechanisms', value: profile.oversight },
        { label: 'Decision-Making & Recusal Rules', value: profile.decisionMaking },
        {
          label: 'Policies Approved by Governing Body',
          value: profile.policiesApprovedByBody,
        },
      ],
      titleColor
    )
  );

  if (profile.managementPositions?.length) {
    children.push(addSubheading('Management & Executive Positions'));
    children.push(
      createDocxTable(
        ['Position Title', 'Executive Name', 'Department / Unit', 'Reports To', 'Key Duties'],
        profile.managementPositions.map((m) => [
          m.position,
          m.name,
          m.unit,
          m.reportsTo,
          m.duties || m.function,
        ]),
        primaryColor,
        [24, 20, 18, 18, 20]
      )
    );
  }

  // Section 10: Operational footprint
  children.push(addSection('10. Operational footprint'));
  if (profile.officesAndProjectPlaces?.length) {
    children.push(addSubheading('Offices & Project Delivery Hubs'));
    children.push(
      createDocxTable(
        ['Office / Location', 'Facility Type', 'Operational Status', 'Period', 'Sectors Supported'],
        profile.officesAndProjectPlaces.map((o) => [
          o.place,
          o.type,
          o.status,
          o.period,
          (o.sectors || []).join(', '),
        ]),
        primaryColor,
        [24, 18, 16, 16, 26]
      )
    );
  }

  children.push(addSubheading('Human Resources & Field Logistics'));
  children.push(
    createFieldsTable(
      [
        { label: 'Permanent Salaried Staff', value: profile.permanentStaff },
        { label: 'Field Staff & Community Animators', value: profile.fieldStaff },
        { label: 'Technical Capacities', value: profile.technicalCapacity },
        { label: 'Operational Teams', value: profile.teams },
        { label: 'Humanitarian Networks & Clusters', value: profile.networks },
        { label: 'Logistics & Warehousing Fleet', value: profile.logistics },
        { label: 'Procurement Vetting & Thresholds', value: profile.procurement },
        { label: 'IT & Solar Field Infrastructure', value: profile.infrastructure },
      ],
      titleColor
    )
  );

  // Section 11: Sector expertise
  children.push(addSection('11. Sector expertise'));
  if (profile.sectorExpertise?.length) {
    children.push(
      createDocxTable(
        ['Sector / Sub-Sector', 'Competence Tier', 'Years of Experience', 'Verifiable Track Record'],
        profile.sectorExpertise.map((s) => [s.sector, s.level, s.experience, s.details]),
        primaryColor,
        [24, 18, 18, 40]
      )
    );
  }

  // Section 12: Institutional facts and checks
  children.push(addSection('12. Institutional facts and checks'));
  children.push(
    createFieldsTable(
      [
        {
          label: 'Institutional Due Diligence Status',
          value: profile.institutionalChecksComplete ? 'Verified & Complete' : 'In Progress',
        },
        { label: 'Last Profile Review Date', value: profile.lastUpdated },
      ],
      titleColor
    )
  );

  const document = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 900, right: 900, bottom: 900, left: 900 } },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(document);
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = `${(profile.organizationName || 'Organization_Profile')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')}_Organization_Profile.docx`;
  window.document.body.appendChild(anchor);
  anchor.click();
  window.document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
