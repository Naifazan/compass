import type {
  FitCitation,
  FitDimension,
  FitGap,
  FitNextAction,
  FitRisk,
  FitStatus,
  FunderOrOpportunityItem,
  GrantApplicationWorkspace,
  GrantDetailGroup,
  GrantDetailRow,
  OrganizationProfile,
  PipelineFitPayload,
  PipelineItem,
} from '../src/types/ngo.ts';

/**
 * Deterministic grant fit analysis.
 * Sources, in precedence order: parsed RFP workspace -> catalog record -> Organization Profile.
 * No AI calls: every number and sentence below is reproducible from the three inputs.
 */

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

function statusFor(score: number): FitStatus {
  if (score >= 80) return 'Strong';
  if (score >= 60) return 'Moderate';
  if (score >= 40) return 'Weak';
  return 'Poor';
}

function excerpt(value: string, max = 160): string {
  const clean = (value || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

function parseMoney(raw: string): number {
  const n = Number(String(raw).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function parseDDMMYYYY(raw?: string): Date | null {
  if (!raw) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

function daysUntil(iso?: string | null): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / 86_400_000);
}

const catalogCitation = (field: string, value: string): FitCitation => ({
  field,
  source: 'catalog',
  excerpt: excerpt(value),
});

const profileCitation = (field: string, value: string, capturedAt?: string): FitCitation => ({
  field,
  source: 'org_profile',
  excerpt: excerpt(value),
  capturedAt,
});

const rfpCitation = (field: string, value: string, capturedAt?: string): FitCitation => ({
  field,
  source: 'rfp',
  excerpt: excerpt(value),
  capturedAt,
});

function dimension(
  key: FitDimension['key'],
  label: string,
  score: number,
  rationale: string,
  citations: FitCitation[]
): FitDimension {
  const bounded = clamp(score);
  return { key, label, score: bounded, status: statusFor(bounded), rationale, citations };
}

function componentsOf(workspace: GrantApplicationWorkspace | null) {
  const groups = workspace?.grantComponents;
  const selected = (key: string): string[] => {
    const group = groups?.[key as keyof typeof groups];
    return Array.isArray(group?.selected) ? group.selected.filter(Boolean) : [];
  };
  return {
    priorities: selected('priorities'),
    objectives: selected('objectives'),
    subObjectives: selected('subObjectives'),
    outcomes: selected('outcomes'),
    outputs: selected('outputs'),
    activities: selected('activities'),
    indicators: selected('indicators'),
    budgetCeilings: selected('budgetCeilings'),
  };
}

export function buildPipelineFit(input: {
  pipelineItem: PipelineItem;
  catalogItem: FunderOrOpportunityItem | null;
  profile: OrganizationProfile;
  workspace: GrantApplicationWorkspace | null;
}): PipelineFitPayload {
  const { pipelineItem, profile, workspace } = input;
  const catalog = input.catalogItem;
  const profileUpdatedAt = profile.lastUpdated || '';
  const rfpCapturedAt = workspace?.lastEdited || '';
  const components = componentsOf(workspace);

  // ---- shared facts -------------------------------------------------------
  const focusAreas = catalog?.focusAreas?.length ? catalog.focusAreas : pipelineItem.focusAreas || [];
  const regions = catalog?.regions?.length ? catalog.regions : [];
  const minGrant = catalog?.minGrant ?? pipelineItem.minGrant;
  const maxGrant = catalog?.maxGrant ?? pipelineItem.maxGrant;
  const avgGrant = catalog?.avgGrant ?? Math.round((minGrant + maxGrant) / 2);
  const deadlineDays = daysUntil(catalog?.deadline);
  const sharedFocus = focusAreas.filter((f) => profile.sectors.includes(f));
  const sharedRegions = regions.filter((r) => profile.regions.includes(r));
  const sharedFundingTypes = (catalog?.fundingTypes || []).filter((t) =>
    profile.typesOfFundingWanted.includes(t)
  );

  // ---- 1. eligibility -----------------------------------------------------
  const checklist = Array.isArray(workspace?.eligibilityChecklist)
    ? workspace!.eligibilityChecklist
    : [];
  let eligibility: FitDimension;
  if (checklist.length > 0) {
    const weight = (status: string) =>
      status === 'Eligible' ? 100 : status === 'Ineligible' ? 0 : 55;
    const score =
      checklist.reduce((sum, item) => sum + weight(item.status), 0) / checklist.length;
    const eligible = checklist.filter((c) => c.status === 'Eligible').length;
    const blocked = checklist.filter((c) => c.status === 'Ineligible').length;
    eligibility = dimension(
      'eligibility',
      'Eligibility match',
      score,
      `${eligible} of ${checklist.length} RFP eligibility criteria are met${
        blocked > 0 ? `, ${blocked} blocked` : ''
      }.`,
      checklist.slice(0, 4).map((c) =>
        rfpCitation(
          `RFP › Eligibility › ${c.criterion}`,
          `${c.status}: ${c.orgEvidence || c.processDetails || 'No evidence recorded'}`,
          rfpCapturedAt
        )
      )
    );
  } else {
    const checks = [
      {
        pass: Boolean(profile.legallyRegistered && profile.registrationNumber),
        points: 30,
        field: 'Profile › Legal registration',
        value: `${profile.legallyRegistered} · ${profile.registrationNumber || 'no registration number'}`,
      },
      {
        pass: (profile.taxStatus || []).length > 0,
        points: 20,
        field: 'Profile › Tax status',
        value: (profile.taxStatus || []).join('; '),
      },
      {
        pass: sharedRegions.length > 0,
        points: 25,
        field: 'Profile › Regions of operation',
        value: profile.regions.join('; '),
      },
      {
        pass: sharedFundingTypes.length > 0,
        points: 15,
        field: 'Profile › Funding types wanted',
        value: profile.typesOfFundingWanted.join('; '),
      },
      {
        pass: maxGrant >= profile.smallestGrantWorthApplyingFor,
        points: 10,
        field: 'Profile › Grant size range',
        value: `${money(profile.smallestGrantWorthApplyingFor)} – ${money(
          profile.largestGrantWeCouldAbsorb
        )}`,
      },
    ];
    const rawScore = checks.reduce((sum, c) => sum + (c.pass ? c.points : 0), 0);
    // Profile checks are indirect evidence; cap below a verified RFP checklist.
    const score = Math.min(85, rawScore);
    const failed = checks.filter((c) => !c.pass);
    eligibility = dimension(
      'eligibility',
      'Eligibility match',
      score,
      `No parsed RFP: ${checks.length - failed.length} of ${checks.length} profile-based eligibility checks pass${
        failed.length ? ` (${failed.map((f) => f.field.replace('Profile › ', '')).join(', ')} unconfirmed)` : ''
      }.`,
      checks
        .filter((c) => c.pass)
        .slice(0, 4)
        .map((c) => profileCitation(c.field, c.value, profileUpdatedAt))
    );
  }

  // ---- 2. priority alignment ---------------------------------------------
  const alignmentBase = sharedFocus.length > 0 ? Math.min(100, 55 + sharedFocus.length * 15) : 25;
  const componentBoost = Math.min(
    20,
    components.objectives.length * 5 + components.outcomes.length * 3
  );
  const alignment = dimension(
    'alignment',
    'Priority & objective alignment',
    Math.min(100, alignmentBase + componentBoost),
    sharedFocus.length > 0
      ? `Shares ${sharedFocus.length} thematic ${
          sharedFocus.length === 1 ? 'priority' : 'priorities'
        } (${sharedFocus.slice(0, 3).join(', ')})${
          components.objectives.length
            ? ` and maps to ${components.objectives.length} parsed donor objectives`
            : ''
        }.`
      : `No thematic overlap between the grant's focus areas (${focusAreas.slice(0, 3).join(', ') || 'unstated'}) and the organisation's sectors (${profile.sectors.slice(0, 3).join(', ')}).`,
    [
      catalogCitation('Grant › Focus areas', focusAreas.join('; ') || 'Not stated'),
      profileCitation('Profile › Sectors', profile.sectors.join('; '), profileUpdatedAt),
      ...(components.objectives.length
        ? [rfpCitation('RFP › Objectives', components.objectives.join('; '), rfpCapturedAt)]
        : []),
    ]
  );

  // ---- 3. budget fit ------------------------------------------------------
  const indirectCap = (workspace?.parsedBudgetConstraints || []).find(
    (c) => c.constraintType === 'indirect_pct_cap' && typeof c.numericLimit === 'number'
  );
  let budgetScore: number;
  let budgetReason: string;
  if (minGrant > profile.largestGrantWeCouldAbsorb) {
    budgetScore = 35;
    budgetReason = `Minimum award ${money(minGrant)} exceeds the organisation's absorption ceiling of ${money(
      profile.largestGrantWeCouldAbsorb
    )}.`;
  } else if (maxGrant < profile.smallestGrantWorthApplyingFor) {
    budgetScore = 25;
    budgetReason = `Maximum award ${money(maxGrant)} is below the smallest grant worth applying for (${money(
      profile.smallestGrantWorthApplyingFor
    )}).`;
  } else {
    budgetScore = 100;
    budgetReason = `Award range ${money(minGrant)} – ${money(maxGrant)} sits inside the organisation's ${money(
      profile.smallestGrantWorthApplyingFor
    )} – ${money(profile.largestGrantWeCouldAbsorb)} capacity window.`;
  }
  if (indirectCap && typeof indirectCap.numericLimit === 'number') {
    if (indirectCap.numericLimit < 10) {
      budgetScore = Math.max(30, budgetScore - 25);
      budgetReason += ` Indirect cost cap of ${indirectCap.numericLimit}% is below the 10–15% the organisation budgets for.`;
    } else {
      budgetReason += ` Indirect cost cap of ${indirectCap.numericLimit}% is compatible with the organisation's cost structure.`;
    }
  }
  const budget = dimension('budget', 'Budget fit', budgetScore, budgetReason, [
    catalogCitation('Grant › Award range', `${money(minGrant)} – ${money(maxGrant)}`),
    profileCitation(
      'Profile › Grant size range',
      `${money(profile.smallestGrantWorthApplyingFor)} – ${money(profile.largestGrantWeCouldAbsorb)}`,
      profileUpdatedAt
    ),
    ...(indirectCap
      ? [rfpCitation('RFP › Indirect cost cap', `${indirectCap.numericLimit}%`, rfpCapturedAt)]
      : []),
  ]);

  // ---- 4. capability & capacity -------------------------------------------
  const sectorRows = (profile.sectorExpertise || []).filter((s) => focusAreas.includes(s.sector));
  const tierScore = (level: string) =>
    /tier 1/i.test(level) ? 100 : /tier 2/i.test(level) ? 80 : 55;
  const bestTier = sectorRows.length
    ? Math.max(...sectorRows.map((s) => tierScore(s.level)))
    : 45;
  const managed = parseMoney(profile.largestGrantManaged || '');
  const capacityRatio = managed > 0 ? Math.min(1, managed / Math.max(1, maxGrant)) : 0.4;
  const capabilityScore = bestTier * 0.7 + capacityRatio * 100 * 0.3;
  const capability = dimension(
    'capability',
    'Capability & capacity',
    capabilityScore,
    sectorRows.length
      ? `${sectorRows[0].sector} is a ${sectorRows[0].level.replace(
          ' — ',
          ': '
        )} with ${sectorRows[0].experience}, and the largest grant managed (${profile.largestGrantManaged}) covers ${Math.round(
          capacityRatio * 100
        )}% of this award ceiling.`
      : `No documented sector expertise for ${focusAreas.slice(0, 2).join(', ') || 'this grant'}; largest grant managed is ${profile.largestGrantManaged || 'not recorded'}.`,
    [
      ...(sectorRows.length
        ? [
            profileCitation(
              `Profile › Sector expertise › ${sectorRows[0].sector}`,
              `${sectorRows[0].level} · ${sectorRows[0].experience}`,
              profileUpdatedAt
            ),
          ]
        : []),
      profileCitation('Profile › Largest grant managed', profile.largestGrantManaged || 'Not recorded', profileUpdatedAt),
      profileCitation('Profile › Team size', profile.teamSize || 'Not recorded', profileUpdatedAt),
    ]
  );

  // ---- 5. geographic fit --------------------------------------------------
  const regionRatio = regions.length ? sharedRegions.length / regions.length : 0;
  const hqMatch = (profile.countriesAndRegionsOfOperation || []).some(
    (c) => catalog?.location && catalog.location.toLowerCase().includes(c.toLowerCase())
  );
  const geographyScore = regions.length === 0 ? 55 : regionRatio * 85 + (hqMatch ? 15 : 0);
  const geography = dimension(
    'geography',
    'Geographic fit',
    geographyScore,
    regions.length
      ? `${sharedRegions.length} of ${regions.length} eligible ${
          regions.length === 1 ? 'region is' : 'regions are'
        } covered by the organisation's field presence${
          hqMatch ? `; ${catalog?.location} is a registered operating country` : ''
        }.`
      : `The grant record does not state eligible geographies; organisation operates in ${profile.regions
          .slice(0, 3)
          .join(', ')}.`,
    [
      catalogCitation('Grant › Regions', regions.join('; ') || 'Not stated'),
      profileCitation('Profile › Regions of operation', profile.regions.join('; '), profileUpdatedAt),
      profileCitation(
        'Profile › Countries of operation',
        (profile.countriesAndRegionsOfOperation || []).join('; '),
        profileUpdatedAt
      ),
    ]
  );

  // ---- 6. evidence readiness ---------------------------------------------
  const evidenceChecks = [
    { pass: (profile.pastFundingAndKeyResults || []).length > 0, label: 'Track record' },
    { pass: (profile.policiesAndCompliance || []).length > 0, label: 'Policies & compliance' },
    { pass: sectorRows.length > 0, label: 'Sector proof points' },
    { pass: (profile.registrationsAndCompliance || []).length > 0, label: 'Registrations' },
  ];
  const attachedSections = (workspace?.sections || []).filter(
    (s) => s.attachmentFileName || s.attachmentNotes
  );
  const evidenceScore =
    (evidenceChecks.filter((c) => c.pass).length / evidenceChecks.length) * 85 +
    (attachedSections.length > 0 ? 15 : 0);
  const evidence = dimension(
    'evidence',
    'Evidence readiness',
    evidenceScore,
    `${evidenceChecks.filter((c) => c.pass).length} of ${evidenceChecks.length} evidence categories are backed by profile records${
      attachedSections.length
        ? `, and ${attachedSections.length} required attachment(s) are indexed from the RFP`
        : ''
    }.`,
    [
      profileCitation(
        'Profile › Past funding & key results',
        `${(profile.pastFundingAndKeyResults || []).length} records`,
        profileUpdatedAt
      ),
      profileCitation(
        'Profile › Policies & compliance',
        `${(profile.policiesAndCompliance || []).length} policies`,
        profileUpdatedAt
      ),
      profileCitation(
        'Profile › Registrations & compliance',
        (profile.registrationsAndCompliance || []).join('; ') || 'None recorded',
        profileUpdatedAt
      ),
    ]
  );

  const dimensions = [eligibility, alignment, budget, capability, geography, evidence];
  const weights: Record<FitDimension['key'], number> = {
    eligibility: 0.25,
    alignment: 0.2,
    budget: 0.2,
    capability: 0.15,
    geography: 0.1,
    evidence: 0.1,
  };
  const overall = clamp(
    dimensions.reduce((sum, d) => sum + d.score * weights[d.key], 0)
  );

  // ---- confidence --------------------------------------------------------
  const coverageChecks = [
    Boolean(catalog),
    Boolean(catalog?.deadline),
    focusAreas.length > 0,
    regions.length > 0,
    minGrant > 0 && maxGrant > 0,
    (catalog?.summary || '').length > 0,
    Boolean(profile.organizationName),
    (profile.sectors || []).length > 0,
    (profile.registrationsAndCompliance || []).length > 0,
    Boolean(workspace),
  ];
  const coverage = coverageChecks.filter(Boolean).length / coverageChecks.length;
  const profileDate = parseDDMMYYYY(profile.lastUpdated);
  const profileStale =
    profileDate ? (Date.now() - profileDate.getTime()) / 86_400_000 > 90 : false;
  const confidence = Math.round(
    Math.max(20, Math.min(95, coverage * 70 + (workspace ? 20 : 5) - (profileStale ? 12 : 0)))
  );

  // ---- gaps ---------------------------------------------------------------
  const gaps: FitGap[] = [];
  if (!workspace) {
    gaps.push({
      label: 'RFP not parsed',
      detail:
        'Eligibility criteria, required attachments, submission rules and contacts are not in the catalog record. Parse the RFP in Proposal Writer to complete this analysis.',
    });
  }
  if (checklist.length === 0) {
    gaps.push({
      label: 'Eligibility criteria',
      detail: 'Scored from profile compliance records only — no RFP eligibility checklist is available.',
    });
  }
  if (components.objectives.length === 0 || components.indicators.length === 0) {
    gaps.push({
      label: 'Objectives, outcomes & indicators',
      detail:
        'Donor objectives and indicators have not been extracted from the RFP, so alignment is inferred from thematic focus areas.',
    });
  }
  if (!indirectCap) {
    gaps.push({
      label: 'Budget rules',
      detail: 'No indirect-cost cap or category restrictions were parsed; budget fit uses the award range only.',
    });
  }
  if (attachedSections.length === 0) {
    gaps.push({
      label: 'Required attachments',
      detail:
        'The grant record lists no required attachments. Verify the RFP submission checklist before drafting.',
    });
  }
  if (evidenceChecks.some((c) => !c.pass)) {
    gaps.push({
      label: 'Missing evidence',
      detail: `Not yet documented: ${evidenceChecks
        .filter((c) => !c.pass)
        .map((c) => c.label)
        .join(', ')}.`,
    });
  }

  // ---- risks --------------------------------------------------------------
  const risks: FitRisk[] = [];
  if (deadlineDays !== null && deadlineDays <= 14) {
    risks.push({
      severity: 'high',
      label: 'Short submission window',
      detail: `Deadline is in ${Math.max(0, deadlineDays)} day(s); a full proposal may not be feasible.`,
    });
  } else if (deadlineDays !== null && deadlineDays <= 30) {
    risks.push({
      severity: 'medium',
      label: 'Tight deadline',
      detail: `${deadlineDays} days remain until submission.`,
    });
  }
  if (maxGrant > profile.largestGrantWeCouldAbsorb) {
    risks.push({
      severity: 'high',
      label: 'Award exceeds absorption capacity',
      detail: `Ceiling ${money(maxGrant)} is above the recorded capacity of ${money(
        profile.largestGrantWeCouldAbsorb
      )}.`,
    });
  }
  if (sharedFocus.length === 0) {
    risks.push({
      severity: 'high',
      label: 'Thematic mismatch',
      detail: 'No shared focus area between the grant and the organisation profile.',
    });
  }
  if (indirectCap && typeof indirectCap.numericLimit === 'number' && indirectCap.numericLimit < 10) {
    risks.push({
      severity: 'medium',
      label: 'Indirect cost squeeze',
      detail: `Cap of ${indirectCap.numericLimit}% may leave overheads uncovered.`,
    });
  }
  if (catalog && catalog.einVerified === false) {
    risks.push({
      severity: 'low',
      label: 'Funder identifier unverified',
      detail: 'The catalog record for this funder has not been EIN-verified.',
    });
  }
  if (profileStale) {
    risks.push({
      severity: 'medium',
      label: 'Stale organization profile',
      detail: `Profile last updated ${profile.lastUpdated}; capacity and compliance figures may be out of date.`,
    });
  }

  // ---- next action --------------------------------------------------------
  let nextAction: FitNextAction;
  if (!workspace) {
    nextAction = {
      label: 'Parse the RFP in Proposal Writer',
      reason:
        'Eligibility, attachments and submission rules are still unknown; parsing the donor document closes the largest evidence gaps.',
      action: 'open_writer',
    };
  } else if (eligibility.score < 60) {
    nextAction = {
      label: 'Resolve eligibility gaps before drafting',
      reason: eligibility.rationale,
      action: 'open_writer',
    };
  } else if (budget.score < 60) {
    nextAction = {
      label: 'Re-scope the budget to the donor ceiling',
      reason: budget.rationale,
      action: 'open_writer',
    };
  } else {
    nextAction = {
      label: 'Open Proposal Writer and start the narrative',
      reason: `Eligibility, alignment and budget all clear the threshold (${overall}% overall fit).`,
      action: 'open_writer',
    };
  }

  // ---- grant detail groups ------------------------------------------------
  const rowsOf = (
    entries: Array<[string, string | undefined, FitCitation['source']]>
  ): GrantDetailRow[] =>
    entries
      .filter(([, value]) => Boolean(value && String(value).trim()))
      .map(([label, value, source]) => ({ label, value: String(value), source }));

  const group = (
    key: string,
    label: string,
    rows: GrantDetailRow[],
    gapText: string
  ): GrantDetailGroup => (rows.length > 0 ? { key, label, rows } : { key, label, rows: [], gap: gapText });

  const groups: GrantDetailGroup[] = [
    group(
      'overview',
      'Overview',
      rowsOf([
        ['Funder', catalog?.funderName || pipelineItem.funderName, 'catalog'],
        ['Program / call title', catalog?.name || pipelineItem.title, 'catalog'],
        ['Funder type', catalog?.funderType || pipelineItem.funderType, 'catalog'],
        ['RFP / official link', catalog?.websiteUrl || pipelineItem.websiteUrl, 'catalog'],
        [
          'Deadline',
          catalog?.deadline
            ? `${catalog.deadlineLabel || catalog.deadline}${deadlineDays !== null ? ` (${deadlineDays} days)` : ''}`
            : pipelineItem.deadlineLabel || 'Rolling / not stated',
          'catalog',
        ],
        ['Award range', `${money(minGrant)} – ${money(maxGrant)}`, 'catalog'],
        ['Average award', money(avgGrant), 'catalog'],
        ['EIN / identifier', catalog?.ein ? `${catalog.ein}${catalog.einVerified ? ' · verified' : ''}` : '', 'catalog'],
        ['Summary', catalog?.summary, 'catalog'],
      ]),
      'No catalog record is attached to this saved grant.'
    ),
    group(
      'geography',
      'Geography',
      rowsOf([
        ['Eligible regions', regions.join(' · '), 'catalog'],
        ['Funder location', catalog?.location, 'catalog'],
      ]),
      'Eligible geographies are not stated in the catalog record.'
    ),
    group(
      'priorities',
      'Thematic priorities',
      rowsOf([
        ['Focus areas', focusAreas.join(' · '), 'catalog'],
        ['Donor priorities (RFP)', components.priorities.join('; '), 'rfp'],
      ]),
      'No thematic priorities are recorded for this grant.'
    ),
    group(
      'objectives',
      'Objectives, outcomes & outputs',
      rowsOf([
        ['Objectives', components.objectives.join('; '), 'rfp'],
        ['Sub-objectives', components.subObjectives.join('; '), 'rfp'],
        ['Outcomes', components.outcomes.join('; '), 'rfp'],
        ['Outputs', components.outputs.join('; '), 'rfp'],
        ['Activities', components.activities.join('; '), 'rfp'],
        ['Indicators', components.indicators.join('; '), 'rfp'],
      ]),
      'Objectives, outcomes and indicators are not parsed yet — open the RFP in Proposal Writer.'
    ),
    group(
      'eligibility',
      'Eligibility criteria',
      checklist.map((c) => ({
        label: c.criterion,
        value: `${c.status}${c.orgEvidence ? ` — ${c.orgEvidence}` : ''}`,
        source: 'rfp' as const,
      })),
      'No eligibility checklist has been extracted from the RFP.'
    ),
    group(
      'budget',
      'Budget ceiling & rules',
      rowsOf([
        ['Award range', `${money(minGrant)} – ${money(maxGrant)}`, 'catalog'],
        [
          'Indirect cost cap',
          indirectCap && typeof indirectCap.numericLimit === 'number'
            ? `${indirectCap.numericLimit}%`
            : '',
          'rfp',
        ],
        [
          'Other budget rules',
          (workspace?.parsedBudgetConstraints || [])
            .filter((c) => c.constraintType !== 'indirect_pct_cap')
            .map((c) =>
              `${c.label || c.constraintType}${typeof c.numericLimit === 'number' ? `: ${c.numericLimit}` : ''}`
            )
            .join('; '),
          'rfp',
        ],
        ['Budget ceilings (RFP)', components.budgetCeilings.join('; '), 'rfp'],
      ]),
      'No budget ceilings, indirect caps or category rules are available.'
    ),
    group(
      'attachments',
      'Required attachments',
      attachedSections.map((s) => ({
        label: s.title,
        value: s.attachmentFileName || s.attachmentNotes || '',
        source: 'rfp' as const,
      })),
      'The grant record lists no required attachments — confirm against the RFP checklist.'
    ),
    group(
      'submission',
      'Submission rules',
      rowsOf([
        ['Guidance summary', workspace?.guidanceSummary, 'rfp'],
        ['Ingestion strategy', workspace?.urlIngestionMeta?.fetchStrategy, 'rfp'],
        ['Last parsed', workspace?.lastEdited, 'rfp'],
      ]),
      'Submission format, portal and rules have not been parsed from the RFP.'
    ),
    group('contacts', 'Contacts', [], 'No funder contact details are recorded for this grant.'),
  ];

  const missing = groups.filter((g) => g.rows.length === 0).map((g) => g.key);

  return {
    grant: {
      itemId: pipelineItem.itemId,
      title: catalog?.name || pipelineItem.title,
      funderName: catalog?.funderName || pipelineItem.funderName,
      funderType: catalog?.funderType || pipelineItem.funderType,
      summary: catalog?.summary || '',
      websiteUrl: catalog?.websiteUrl || pipelineItem.websiteUrl || '',
      deadlineLabel: catalog?.deadlineLabel || pipelineItem.deadlineLabel || '',
      minGrant,
      maxGrant,
      avgGrant,
      groups,
    },
    fit: {
      overall,
      status: statusFor(overall),
      confidence,
      model: 'deterministic',
      generatedAt: new Date().toISOString(),
      profileUpdatedAt,
      dimensions,
      gaps,
      risks,
      nextAction,
    },
    provenance: {
      catalog: { capturedAt: pipelineItem.addedAt },
      profile: { capturedAt: profileUpdatedAt },
      rfp: workspace
        ? {
            sourceName: workspace.guidanceFileName || workspace.grantWebsiteUrl || 'Grant application workspace',
            capturedAt: rfpCapturedAt,
            confidence: workspace.urlIngestionMeta?.confidence ?? 0.7,
          }
        : null,
    },
    missing,
  };
}
