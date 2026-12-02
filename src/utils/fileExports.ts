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
import * as XLSX from 'xlsx';
import {
  BrandColors,
  BudgetSheet,
  FunderOrOpportunityItem,
  GrantApplicationWorkspace,
  IpttRow,
  MealKpiRow,
  OrganizationProfile,
} from '../types/ngo';

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read file: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function exportBudgetWorkbookXlsx(sheets: BudgetSheet[], filename: string): void {
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet, idx) => {
    const safeName = (sheet.name || `Sheet_${idx + 1}`).slice(0, 31);
    const rows =
      sheet.rows.length > 0
        ? sheet.rows
        : [
            Object.fromEntries(
              (sheet.columns.length > 0 ? sheet.columns : ['Category', 'Amount']).map((c) => [
                c,
                '',
              ])
            ),
          ];
    const ws = XLSX.utils.json_to_sheet(rows, {
      header: sheet.columns.length > 0 ? sheet.columns : undefined,
    });
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportIpttWorkbookXlsx(ipttRows: IpttRow[], grantTitle: string): void {
  const wb = XLSX.utils.book_new();
  const formatted = ipttRows.map((r) => ({
    'Indicator ID': r.indicatorId,
    Level: r.level,
    'Indicator Statement': r.indicatorStatement,
    Baseline: r.baseline,
    Target: r.target,
    'Q1 Actual': r.q1,
    'Q2 Actual': r.q2,
    'Q3 Actual': r.q3,
    'Q4 Actual': r.q4,
    'Total Achieved': r.totalAchieved,
    '% Progress': r.percentProgress,
    'Data Source': r.dataSource,
    Frequency: r.frequency,
    Responsible: r.responsible,
  }));
  const ws = XLSX.utils.json_to_sheet(formatted);
  XLSX.utils.book_append_sheet(wb, ws, 'IPTT_Tracking_Table');
  const slug = grantTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 28);
  XLSX.writeFile(wb, `IPTT_${slug || 'project'}.xlsx`);
}

export function exportImplementationPlanXlsx(
  rows: GrantApplicationWorkspace['implementationPlanRows'],
  grantTitle: string
): void {
  const wb = XLSX.utils.book_new();
  const formatted = rows.map((r) => ({
    Activity: r.activity,
    Timeline: r.timeline,
    'Responsible Lead': r.lead,
    Milestone: r.milestone,
    Deliverable: r.deliverable,
  }));
  const ws = XLSX.utils.json_to_sheet(formatted);
  XLSX.utils.book_append_sheet(wb, ws, 'Implementation_Plan');
  const slug = grantTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 28);
  XLSX.writeFile(wb, `Implementation_Plan_${slug || 'project'}.xlsx`);
}

export function exportMealKpisXlsx(kpis: MealKpiRow[], grantTitle: string): void {
  const wb = XLSX.utils.book_new();
  const formatted = kpis.map((k) => ({
    'KPI Code': k.kpiCode,
    Level: k.level,
    'Key Performance Indicator': k.kpiName,
    Definition: k.definition,
    Baseline: k.baseline,
    Target: k.target,
    'Data Source': k.dataSource,
    'Collection Method / Tool': k.collectionMethod,
    'Collection Frequency': k.collectionFrequency,
    Disaggregation: k.disaggregation,
    'Responsible Lead': k.responsibleRole,
  }));
  const ws = XLSX.utils.json_to_sheet(formatted);
  XLSX.utils.book_append_sheet(wb, ws, 'MEAL_KPI_Matrix');
  const slug = grantTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 28);
  XLSX.writeFile(wb, `MEAL_KPI_Matrix_${slug || 'project'}.xlsx`);
}

export async function exportMealPlanDocx(app: GrantApplicationWorkspace): Promise<void> {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      text: `MEAL Plan: ${app.grantTitle}`,
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Donor: ${app.donorName}  |  Generated: ${app.mealPlanGeneratedAt || app.lastEdited}`,
          italics: true,
        }),
      ],
    }),
    new Paragraph({ text: '' }),
  ];

  const lines = (app.mealPlanMarkdown || '').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      children.push(new Paragraph({ text: '' }));
    } else if (/^\d+\.\s+/.test(trimmed) || trimmed.startsWith('## ')) {
      children.push(
        new Paragraph({
          text: trimmed.replace(/^#+\s*/, ''),
          heading: HeadingLevel.HEADING_1,
        })
      );
    } else {
      children.push(new Paragraph({ text: trimmed }));
    }
  }

  if (app.mealPlanKpis && app.mealPlanKpis.length > 0) {
    children.push(new Paragraph({ text: '' }));
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Key Performance Indicators (KPIs) & Data Collection Matrix',
            bold: true,
            size: 24,
            color: '065F46',
          }),
        ],
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 200, after: 120 },
      })
    );

    const headers = ['KPI Code & Name', 'Level', 'Baseline', 'Target', 'Data Source', 'Frequency', 'Responsible'];
    const kpiRows = app.mealPlanKpis.map((k) => [
      `${k.kpiCode}: ${k.kpiName}`,
      k.level,
      k.baseline,
      k.target,
      k.dataSource,
      k.collectionFrequency,
      k.responsibleRole,
    ]);

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: headers.map((h, i) =>
              new TableCell({
                width: { size: [25, 12, 10, 10, 15, 14, 14][i] || 14, type: WidthType.PERCENTAGE },
                shading: { fill: 'F1F5F9' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  bottom: { style: BorderStyle.SINGLE, size: 8, color: '065F46' },
                  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                },
                margins: { top: 100, bottom: 100, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: h, bold: true, color: '065F46', size: 18 })],
                  }),
                ],
              })
            ),
          }),
          ...kpiRows.map((r, rIdx) =>
            new TableRow({
              children: r.map((val, cIdx) =>
                new TableCell({
                  width: { size: [25, 12, 10, 10, 15, 14, 14][cIdx] || 14, type: WidthType.PERCENTAGE },
                  shading: rIdx % 2 === 1 ? { fill: 'F8FAFC' } : undefined,
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                    bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: val || '—', size: 17, color: '1E293B' })],
                    }),
                  ],
                })
              ),
            })
          ),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${app.grantTitle.replace(/[^a-z0-9]+/gi, '_').slice(0, 32)}_MEAL_Plan.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseMarkdownToDocx(text: string, primaryColor: string): (Paragraph | Table)[] {
  const elements: (Paragraph | Table)[] = [];
  const lines = text.split('\n');
  let tableBuffer: string[] = [];

  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    const cleanRows = tableBuffer
      .map((l) =>
        l
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      )
      .filter((cols) => !cols.every((c) => /^[-:\s]+$/.test(c)));

    if (cleanRows.length > 0) {
      const headers = cleanRows[0];
      const dataRows = cleanRows.slice(1);
      const colWidth = Math.floor(100 / Math.max(1, headers.length));

      elements.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: headers.map((h) =>
                new TableCell({
                  width: { size: colWidth, type: WidthType.PERCENTAGE },
                  shading: { fill: 'F1F5F9' },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 8, color: primaryColor },
                    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  },
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: h, bold: true, color: primaryColor, size: 18 })],
                    }),
                  ],
                })
              ),
            }),
            ...dataRows.map((r, rIdx) =>
              new TableRow({
                children: r.map((cellText) =>
                  new TableCell({
                    width: { size: colWidth, type: WidthType.PERCENTAGE },
                    shading: rIdx % 2 === 1 ? { fill: 'F8FAFC' } : undefined,
                    borders: {
                      top: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                      bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
                      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                    },
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: cellText || '—', size: 18, color: '1E293B' })],
                      }),
                    ],
                  })
                ),
              })
            ),
          ],
        })
      );
      elements.push(new Paragraph({ text: '' }));
    }
    tableBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      tableBuffer.push(trimmed);
    } else {
      flushTable();
      if (trimmed.length > 0) {
        elements.push(new Paragraph({ text: trimmed, spacing: { after: 100 } }));
      }
    }
  }
  flushTable();

  return elements;
}

export async function exportProposalDocx(
  app: GrantApplicationWorkspace,
  brandColors?: BrandColors
): Promise<void> {
  const brand = brandColors || (() => {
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
  const titleColor = cleanHex(brand.title, '0F172A');
  const subtitleColor = cleanHex(brand.subtitle, '475569');

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      children: [
        new TextRun({
          text: app.grantTitle,
          bold: true,
          size: 36,
          color: titleColor,
        }),
      ],
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Donor: ${app.donorName}  |  Status: ${app.status}  |  Last updated: ${app.lastEdited}`,
          italics: true,
          color: subtitleColor,
        }),
      ],
      spacing: { after: 240 },
    }),
  ];

  for (const sec of app.sections) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: sec.title,
            bold: true,
            size: 26,
            color: primaryColor,
          }),
        ],
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 120 },
        keepNext: true,
      })
    );
    if (!sec.content.trim()) {
      children.push(new Paragraph({ text: '[Section pending generation]' }));
    } else {
      const parsedElements = parseMarkdownToDocx(sec.content, primaryColor);
      children.push(...parsedElements);
    }
    children.push(new Paragraph({ text: '' }));
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${app.grantTitle.replace(/[^a-z0-9]+/gi, '_').slice(0, 36)}_Proposal.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportOrganizationProfileDocx(profile: OrganizationProfile): Promise<void> {
  const makeField = (label: string, value: string | number | undefined | null) =>
    new Paragraph({
      children: [
        new TextRun({ text: `${label}: `, bold: true }),
        new TextRun({ text: String(value || 'Not specified') }),
      ],
    });

  const makeHeading = (text: string) =>
    new Paragraph({
      text,
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    });

  const children: Paragraph[] = [
    new Paragraph({
      text: profile.organizationName || 'Organization Profile',
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Institutional Profile & Capability Statement  |  Last updated: ${profile.lastUpdated || 'Current'}`,
          italics: true,
        }),
      ],
    }),
    new Paragraph({ text: '' }),

    // Section 1
    makeHeading('1. Legal Identity & Headquarters'),
    makeField('Organization Name', profile.organizationName),
    makeField('Registration Number', profile.registrationNumber),
    makeField('Organization Type', profile.organizationType?.join(', ')),
    makeField('Legally Registered Status', profile.legallyRegistered),
    makeField('Countries of Legal Registration', profile.countriesOfLegalRegistration?.join(', ')),
    makeField('Headquarters Country', profile.headquartersCountry),
    makeField('Tax Status', profile.taxStatus?.join(', ')),
    makeField('Year Founded', profile.yearFounded),
    makeField('Website / Social Link', profile.websiteOrSocialLink),
    makeField('Official Address', profile.address),
    makeField('Email', profile.organizationEmail),
    makeField('Phone', profile.organizationPhone),
    makeField('Contact Person', `${profile.contactPerson} (${profile.contactTitle})`),
    makeField('Contact Email', profile.contactEmail),
    makeField('Working Languages', profile.languages?.join(', ')),
    new Paragraph({ text: '' }),

    // Section 2
    makeHeading('2. Where We Are and Where We Work'),
    makeField('Headquarters Country', profile.headquartersCountry),
    makeField('Countries & Regions of Operation', profile.countriesAndRegionsOfOperation?.join(', ')),
    makeField('Regions', profile.regions?.join(', ')),
    makeField('Scope of Work & Operational Modalities', profile.scopeOfWork?.join(', ')),
    new Paragraph({ text: '' }),

    // Section 3
    makeHeading('3. What We Do and Who We Serve'),
    makeField('Thematic Sectors / Focus Areas', profile.sectors?.join(', ')),
    makeField('Populations Served', profile.populationsServed?.join(', ')),
    makeField('Beneficiaries', profile.beneficiaries?.join(', ')),
    makeField('Sustainable Development Goals (SDGs)', profile.sustainableDevelopmentGoals?.join(', ')),
    makeField('Mission Statement', profile.mission),
    makeField('Theory of Change', profile.theoryOfChange),
    makeField('Strategic Plan Overview', profile.strategicPlan),
    new Paragraph({ text: '' }),

    // Section 4
    makeHeading('4. Funding & Absorptive Capacity'),
    makeField('Funding Needed', profile.fundingWeNeed),
    makeField(
      'Grant Absorption Range',
      `$${profile.smallestGrantWorthApplyingFor?.toLocaleString() || '0'} – $${profile.largestGrantWeCouldAbsorb?.toLocaleString() || '0'}`
    ),
    makeField('Types of Funding Wanted', profile.typesOfFundingWanted?.join(', ')),
    makeField('What Funding Is For', profile.whatFundingIsFor?.join(', ')),
    makeField('Typical Project Duration', profile.typicalProjectDuration?.join(', ')),
    makeField('Consortium Openness', profile.openToWorkingInConsortium),
    makeField('Annual Operating Budget', profile.annualBudget),
    makeField('Full-Time Team Size', profile.teamSize),
    makeField('Largest Single Grant Managed', profile.largestGrantManaged),
    new Paragraph({ text: '' }),

    // Section 5
    makeHeading('5. Registrations & Global Compliance'),
    makeField('Registrations & Portals', profile.registrationsAndCompliance?.join(', ')),
  ];
  children.push(new Paragraph({ text: '' }));

  // Section 6
  children.push(makeHeading('6. Prior Institutional Grants & Track Record'));
  if (profile.pastFundingAndKeyResults && profile.pastFundingAndKeyResults.length > 0) {
    for (const g of profile.pastFundingAndKeyResults) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${g.funderName || 'Funder'}`, bold: true }),
            new TextRun({ text: ` (${g.year || 'N/A'})  |  Award: ${g.amount || 'N/A'}` }),
          ],
        })
      );
      if (g.resultDeliverable) {
        children.push(new Paragraph({ text: `Key Results: ${g.resultDeliverable}` }));
      }
      children.push(new Paragraph({ text: '' }));
    }
  }
  if (profile.projectsDelivered && profile.projectsDelivered.length > 0) {
    for (const p of profile.projectsDelivered) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${p.project} — ${p.donor}`, bold: true }),
            new TextRun({
              text: ` (${p.period})  |  Budget: ${p.budget}  |  Locations: ${p.place?.join(', ') || 'N/A'}`,
            }),
          ],
        })
      );
      if (p.outcomesOrSectors?.length) {
        children.push(new Paragraph({ text: `Outcomes / Sectors: ${p.outcomesOrSectors.join(', ')}` }));
      }
      children.push(new Paragraph({ text: '' }));
    }
  }
  if (!profile.pastFundingAndKeyResults?.length && !profile.projectsDelivered?.length) {
    children.push(new Paragraph({ text: 'No prior grants or projects recorded.' }));
    children.push(new Paragraph({ text: '' }));
  }

  // Section 7
  children.push(makeHeading('7. Key Institutional Policies & Safeguards'));
  if (profile.policiesAndCompliance && profile.policiesAndCompliance.length > 0) {
    for (const p of profile.policiesAndCompliance) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${p.policy}: `, bold: true }),
            new TextRun({
              text: `${p.status} (v${p.version})  |  Approved by: ${p.approvedBy}  |  Review: ${p.reviewAndExpiry}`,
            }),
          ],
        })
      );
    }
  }
  children.push(new Paragraph({ text: '' }));

  // Section 8
  children.push(makeHeading('8. Financial Management, Systems & Controls'));
  children.push(makeField('Accounting Software', profile.accountingSoftware?.join(', ')));
  children.push(makeField('Accounting Basis', profile.accountingBasis?.join(', ')));
  children.push(makeField('Financial Reporting', profile.financialReporting?.join(', ')));
  children.push(makeField('Audit History & Standing', profile.audit?.join(', ')));
  children.push(makeField('Internal Audit Function', profile.internalAudit?.join(', ')));
  children.push(makeField('External Audit Firm', profile.externalAudit?.join(', ')));
  children.push(makeField('Audit Frequency', profile.auditFrequency));
  if (profile.annualBudgets?.length) {
    for (const b of profile.annualBudgets) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `FY ${b.year}: `, bold: true }),
            new TextRun({
              text: `Budget: ${b.budget} | Actual: ${b.actual} | Donor Funds: ${b.donorFunds} (${b.restrictedUnrestricted})`,
            }),
          ],
        })
      );
    }
  }
  children.push(new Paragraph({ text: '' }));

  // Section 9
  children.push(makeHeading('9. Governance & Oversight'));
  children.push(makeField('Governing Body Type', profile.governingBody));
  children.push(makeField('Number of Board Members', profile.numberOfMembers));
  children.push(makeField('Structure & Committees', profile.structure));
  children.push(makeField('Governance Responsibilities', profile.governanceResponsibilities?.join(', ')));
  children.push(makeField('Appointment Process', profile.appointment));
  children.push(makeField('Oversight Mechanisms', profile.oversight?.join(', ')));
  children.push(makeField('Decision Making', profile.decisionMaking));
  children.push(makeField('Policies Approved by Body', profile.policiesApprovedByBody?.join(', ')));
  children.push(new Paragraph({ text: '' }));

  // Section 10
  children.push(makeHeading('10. Human Resources & Field Presence'));
  children.push(makeField('Permanent Staff Count', profile.permanentStaff));
  children.push(makeField('Field Personnel', profile.fieldStaff));
  children.push(makeField('Technical Capacity', profile.technicalCapacity?.join(', ')));
  children.push(makeField('Functional Teams', profile.teams?.join(', ')));
  children.push(makeField('Networks & Coalitions', profile.networks?.join(', ')));
  children.push(makeField('Logistics & Fleet', profile.logistics?.join(', ')));
  children.push(makeField('Procurement Controls', profile.procurement?.join(', ')));
  children.push(makeField('Infrastructure & ICT', profile.infrastructure?.join(', ')));
  if (profile.officesAndProjectPlaces && profile.officesAndProjectPlaces.length > 0) {
    for (const o of profile.officesAndProjectPlaces) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `• ${o.place}: `, bold: true }),
            new TextRun({
              text: `${o.type} - ${o.status} (${o.period}) [${o.sectors?.join(', ') || ''}]`,
            }),
          ],
        })
      );
    }
  }
  children.push(new Paragraph({ text: '' }));

  // Section 11 & 12
  children.push(makeHeading('11. Past Performance & Core Competencies'));
  if (profile.sectorExpertise && profile.sectorExpertise.length > 0) {
    for (const e of profile.sectorExpertise) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `• ${e.sector} (${e.level}): `, bold: true }),
            new TextRun({ text: `${e.experience} — ${e.details}` }),
          ],
        })
      );
      if (e.proof?.length) {
        children.push(new Paragraph({ text: `  Institutional Evidence: ${e.proof.join(', ')}` }));
      }
    }
  }
  children.push(new Paragraph({ text: '' }));

  children.push(makeHeading('12. Institutional Readiness & Verification'));
  children.push(
    makeField(
      'Institutional Due Diligence Status',
      profile.institutionalChecksComplete ? 'Verified & Complete' : 'In Progress'
    )
  );
  children.push(makeField('Profile Last Updated', profile.lastUpdated));

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(profile.organizationName || 'Organization').replace(/[^a-z0-9]+/gi, '_').slice(0, 36)}_Profile.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export type GrantSchemaFieldKey =
  | 'name'
  | 'funderName'
  | 'funderType'
  | 'ein'
  | 'focusAreas'
  | 'regions'
  | 'location'
  | 'fundingTypes'
  | 'minGrant'
  | 'maxGrant'
  | 'deadlineLabel'
  | 'websiteUrl'
  | 'summary';

export interface GrantSchemaFieldMeta {
  key: GrantSchemaFieldKey;
  label: string;
  required?: boolean;
  aliases: string[];
}

export const GRANT_IMPORT_SCHEMA_FIELDS: GrantSchemaFieldMeta[] = [
  {
    key: 'name',
    label: 'Grant Title',
    required: true,
    aliases: [
      'grant title',
      'title',
      'grant name',
      'opportunity',
      'opportunity name',
      'program',
      'program name',
      'call title',
      'rfp title',
      'name',
    ],
  },
  {
    key: 'funderName',
    label: 'Funder / Donor Name',
    required: true,
    aliases: [
      'funder name',
      'funder',
      'donor name',
      'donor',
      'foundation',
      'agency',
      'sponsor',
      'organization',
    ],
  },
  {
    key: 'funderType',
    label: 'Funder Type',
    aliases: ['funder type', 'donor type', 'entity type', 'type', 'funder category'],
  },
  {
    key: 'focusAreas',
    label: 'Focus Areas / Sectors',
    aliases: [
      'focus areas',
      'focus area',
      'focus',
      'sectors',
      'sector',
      'thematic area',
      'theme',
      'category',
      'program area',
    ],
  },
  {
    key: 'regions',
    label: 'Target Regions',
    aliases: [
      'regions',
      'region',
      'geographic focus',
      'geography',
      'eligible countries',
      'countries',
      'country',
    ],
  },
  {
    key: 'fundingTypes',
    label: 'Funding Types',
    aliases: ['funding types', 'funding type', 'grant type', 'mechanism', 'instrument'],
  },
  {
    key: 'minGrant',
    label: 'Min Award ($)',
    aliases: ['min grant', 'min award', 'minimum award', 'minimum', 'min', 'award min', 'floor'],
  },
  {
    key: 'maxGrant',
    label: 'Max Award ($)',
    aliases: [
      'max grant',
      'max award',
      'maximum award',
      'maximum',
      'max',
      'ceiling',
      'award ceiling',
      'amount',
      'grant size',
      'total funding',
    ],
  },
  {
    key: 'deadlineLabel',
    label: 'Deadline',
    aliases: [
      'deadline',
      'due date',
      'closing date',
      'close date',
      'submission date',
      'application deadline',
    ],
  },
  {
    key: 'websiteUrl',
    label: 'Website / RFP URL',
    aliases: ['website', 'website url', 'url', 'rfp url', 'apply url', 'link', 'portal'],
  },
  {
    key: 'ein',
    label: 'EIN / Reference ID',
    aliases: ['ein', 'tax id', 'irs ein', 'rfp id', 'call id', 'reference', 'registration'],
  },
  {
    key: 'location',
    label: 'Location / HQ',
    aliases: ['location', 'city', 'hq', 'headquarters', 'state'],
  },
  {
    key: 'summary',
    label: 'Summary / Description',
    aliases: ['summary', 'description', 'scope', 'overview', 'notes', 'eligibility'],
  },
];

function normalizeHeaderToken(header: string): string {
  return header
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function autoDetectGrantColumnMapping(
  rawHeaders: string[]
): Record<GrantSchemaFieldKey, string> {
  const usedHeaders = new Set<string>();
  const mapping = {} as Record<GrantSchemaFieldKey, string>;

  const normalizedHeaders = rawHeaders.map((h) => ({
    raw: h,
    norm: normalizeHeaderToken(h),
  }));

  for (const field of GRANT_IMPORT_SCHEMA_FIELDS) {
    let matched = '';
    // Pass 1: exact normalized match
    for (const alias of field.aliases) {
      const hit = normalizedHeaders.find(
        (h) => !usedHeaders.has(h.raw) && h.norm === alias
      );
      if (hit) {
        matched = hit.raw;
        break;
      }
    }
    // Pass 2: substring containment match
    if (!matched) {
      for (const alias of field.aliases) {
        const hit = normalizedHeaders.find(
          (h) =>
            !usedHeaders.has(h.raw) &&
            (h.norm.includes(alias) || (h.norm.length >= 3 && alias.includes(h.norm)))
        );
        if (hit) {
          matched = hit.raw;
          break;
        }
      }
    }
    if (matched) usedHeaders.add(matched);
    mapping[field.key] = matched;
  }

  return mapping;
}

function parseGrantAmount(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  const str = String(raw ?? '').trim().toLowerCase();
  if (!str) return fallback;
  const numMatch = str.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([km])?/i);
  if (!numMatch) return fallback;
  let val = Number(numMatch[1]);
  if (!Number.isFinite(val) || val <= 0) return fallback;
  const suffix = (numMatch[2] || '').toLowerCase();
  if (suffix === 'k') val *= 1000;
  else if (suffix === 'm') val *= 1000000;
  return Math.round(val);
}

function parseSpreadsheetDeadline(raw: unknown): {
  deadline: string | null;
  deadlineLabel: string;
} {
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    // Excel serial date number
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const yyyy = dt.getUTCFullYear();
      return {
        deadline: `${yyyy}-${mm}-${dd}`,
        deadlineLabel: `${dd}/${mm}/${yyyy}`,
      };
    }
  }

  const str = String(raw ?? '').trim();
  if (!str) {
    return { deadline: null, deadlineLabel: 'Rolling / Imported' };
  }

  // ISO YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, yyyy, m, d] = isoMatch;
    const mm = m.padStart(2, '0');
    const dd = d.padStart(2, '0');
    return {
      deadline: `${yyyy}-${mm}-${dd}`,
      deadlineLabel: `${dd}/${mm}/${yyyy}`,
    };
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const slashMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const yyyy = slashMatch[3];
    const dd = String(first > 12 ? first : second > 12 ? second : first).padStart(2, '0');
    const mm = String(first > 12 ? second : second > 12 ? first : second).padStart(2, '0');
    return {
      deadline: `${yyyy}-${mm}-${dd}`,
      deadlineLabel: `${dd}/${mm}/${yyyy}`,
    };
  }

  const parsedDt = new Date(str);
  if (!Number.isNaN(parsedDt.getTime())) {
    const dd = String(parsedDt.getDate()).padStart(2, '0');
    const mm = String(parsedDt.getMonth() + 1).padStart(2, '0');
    const yyyy = parsedDt.getFullYear();
    return {
      deadline: `${yyyy}-${mm}-${dd}`,
      deadlineLabel: `${dd}/${mm}/${yyyy}`,
    };
  }

  return { deadline: null, deadlineLabel: str };
}

export function mapRawRowsToGrantSchema(
  rawRows: Record<string, unknown>[],
  mapping: Record<GrantSchemaFieldKey, string>
): Partial<FunderOrOpportunityItem>[] {
  return rawRows
    .map((row, idx) => {
      const readField = (key: GrantSchemaFieldKey): unknown => {
        const header = mapping[key];
        return header ? row[header] : '';
      };
      const readStr = (key: GrantSchemaFieldKey): string =>
        String(readField(key) ?? '').trim();

      const name = readStr('name') || `Imported Grant #${idx + 1}`;
      const funderName = readStr('funderName') || name;
      const minGrant = parseGrantAmount(readField('minGrant'), 25000);
      const maxGrant = Math.max(
        minGrant,
        parseGrantAmount(readField('maxGrant'), Math.max(minGrant * 2, 150000))
      );
      const focusRaw = readStr('focusAreas');
      const regionRaw = readStr('regions');
      const fundingRaw = readStr('fundingTypes');
      const { deadline, deadlineLabel } = parseSpreadsheetDeadline(readField('deadlineLabel'));
      const rawUrl = readStr('websiteUrl');
      const websiteUrl =
        rawUrl && /^https?:\/\//i.test(rawUrl)
          ? rawUrl
          : rawUrl
          ? `https://${rawUrl}`
          : 'https://grants.gov';

      return {
        id: `imp-${Date.now()}-${idx}`,
        kind: 'opportunity' as const,
        ein: readStr('ein') || `IMP-${1000 + idx}`,
        name,
        funderName,
        funderType: readStr('funderType') || 'Private Foundation',
        location: readStr('location') || regionRaw || 'Global',
        regions: regionRaw
          ? regionRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
          : ['East Africa'],
        focusAreas: focusRaw
          ? focusRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
          : ['Youth Development'],
        fundingTypes: fundingRaw
          ? fundingRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
          : ['Project / Restricted Grant'],
        minGrant,
        maxGrant,
        avgGrant: Math.round((minGrant + maxGrant) / 2),
        deadline,
        deadlineLabel,
        websiteUrl,
        summary:
          readStr('summary') ||
          `Imported grant opportunity from ${funderName} covering ${focusRaw || 'multi-sector programs'}.`,
      };
    })
    .filter((item) => Boolean(item.name && item.name.trim()));
}

export interface ParsedSpreadsheetImport {
  fileName: string;
  rawHeaders: string[];
  rawRows: Record<string, unknown>[];
  columnMapping: Record<GrantSchemaFieldKey, string>;
  items: Partial<FunderOrOpportunityItem>[];
}

export async function parseGrantsSpreadsheetWithMapping(
  file: File
): Promise<ParsedSpreadsheetImport> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  const headerSet = new Set<string>();
  for (const row of rawRows) {
    Object.keys(row).forEach((k) => {
      if (k.trim()) headerSet.add(k);
    });
  }
  const rawHeaders = Array.from(headerSet);
  const columnMapping = autoDetectGrantColumnMapping(rawHeaders);
  const items = mapRawRowsToGrantSchema(rawRows, columnMapping);

  return {
    fileName: file.name,
    rawHeaders,
    rawRows,
    columnMapping,
    items,
  };
}

export async function parseGrantsSpreadsheet(
  file: File
): Promise<Partial<FunderOrOpportunityItem>[]> {
  const parsed = await parseGrantsSpreadsheetWithMapping(file);
  return parsed.items;
}

export function downloadGrantsImportTemplateCsv(): void {
  const headers = [
    'Grant Title',
    'Funder Name',
    'Funder Type',
    'Focus Areas',
    'Regions',
    'Funding Types',
    'Min Award',
    'Max Award',
    'Deadline',
    'Website URL',
    'EIN',
    'Location',
    'Summary',
  ];
  const sampleRow = [
    'East Africa Climate-Resilient Solar WASH Call 2027',
    'Conrad N. Hilton Foundation',
    'Private Foundation',
    'WASH & Clean Water; Climate Resilience',
    'East Africa',
    'Project / Restricted Grant',
    '150000',
    '950000',
    '30/06/2027',
    'https://www.hiltonfoundation.org/grants',
    '95-6038817',
    'Nairobi, Kenya',
    'Supports solarized borehole infrastructure and municipal utility governance.',
  ];
  const escapeCsv = (val: string) =>
    /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
  const csvContent = `${headers.map(escapeCsv).join(',')}\n${sampleRow.map(escapeCsv).join(',')}\n`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'GrantCompass_Bulk_Import_Template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

