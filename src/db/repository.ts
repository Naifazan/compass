import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { buildSeedCatalog } from '../../server/data/seedCatalog.ts';
import { DEFAULT_ORG_PROFILE } from '../data/defaultProfile.ts';
import {
  type ApplicationVersionSnapshot,
  type AuditLogEntry,
  CANONICAL_FOCUS_AREAS,
  type ContentLibraryBlock,
  DEADLINE_WINDOWS,
  type FacetBucket,
  type FunderOrOpportunityItem,
  GRANT_SIZE_BUCKETS,
  type GrantApplicationWorkspace,
  type OrganizationProfile,
  type PipelineItem,
  type ProposalSection,
  type SearchAnalyticsEvent,
  type SearchResponse,
  type TeamMember,
} from '../types/ngo.ts';
import { db } from './index.ts';
import {
  applications,
  chatMessages,
  contentLibraryBlocks,
  grantCatalog,
  orgProfiles,
  pipelineEntries,
  searchAnalytics,
  teamMembers,
} from './schema.ts';

function formatDateDDMMYYYY(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function normalizeFocusArea(raw: string): string {
  const lower = raw.toLowerCase();
  const match = CANONICAL_FOCUS_AREAS.find(
    (c) =>
      c.toLowerCase() === lower ||
      lower.includes(c.toLowerCase().split(' ')[0]) ||
      (c === 'WASH & Clean Water' && (lower.includes('water') || lower.includes('wash'))) ||
      (c === "Girls' Education" && lower.includes('education')) ||
      (c === 'Climate Resilience' && lower.includes('climate')) ||
      (c === 'Public Health' && lower.includes('health')) ||
      (c === 'Youth Development' && lower.includes('youth'))
  );
  return match || 'Youth Development';
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function computeFitAndWhy(
  item: FunderOrOpportunityItem,
  profile: OrganizationProfile
): { fitScore: number; whySurfaced: string } {
  const sharedFocus = item.focusAreas.filter((f) => profile.sectors.includes(f));
  const sharedRegions = item.regions.filter((r) => profile.regions.includes(r));
  const sharedFundingTypes = item.fundingTypes.filter((t) =>
    profile.typesOfFundingWanted.includes(t)
  );

  const sizeOverlap =
    item.maxGrant >= profile.smallestGrantWorthApplyingFor &&
    item.minGrant <= profile.largestGrantWeCouldAbsorb;

  let score = 35;
  score += Math.min(35, sharedFocus.length * 16);
  score += Math.min(18, sharedRegions.length * 10);
  score += sizeOverlap ? 8 : -10;
  score += Math.min(8, sharedFundingTypes.length * 4);
  score = Math.max(15, Math.min(99, score));

  const reasons: string[] = [];
  if (sharedFocus.length > 0) {
    reasons.push(
      `shares ${sharedFocus.length} focus ${sharedFocus.length === 1 ? 'area' : 'areas'} (${sharedFocus.slice(0, 2).join(', ')})`
    );
  }
  if (sharedRegions.length > 0) {
    reasons.push(`works in ${sharedRegions.slice(0, 2).join(' & ')}`);
  }
  if (sizeOverlap) {
    reasons.push('grant range matches absorption capacity');
  }

  const whySurfaced =
    reasons.length > 0
      ? `Surfaced because it ${reasons.join(' and ')}.`
      : `Matches ${item.funderType.toLowerCase()} criteria in ${item.regions[0] || item.location}.`;

  return { fitScore: score, whySurfaced };
}

function buildDefaultApplicationWorkspace(appId: string): GrantApplicationWorkspace {
  return {
    id: appId,
    grantId: '',
    grantTitle: 'Untitled Proposal Workspace',
    donorName: 'Institutional Donor',
    grantWebsiteUrl: '',
    lastEdited: formatDateDDMMYYYY(),
    status: 'Drafting',
    guidanceFileName: '',
    guidanceSummary: '',
    guidanceHasBudgetSection: false,
    eligibilityChecklist: [],
    grantComponents: {
      priorities: {
        key: 'priorities',
        label: 'Grant Priorities',
        description: 'Select donor strategic priorities to anchor the proposal narrative.',
        options: [],
        selected: [],
        customNotes: '',
      },
      objectives: {
        key: 'objectives',
        label: 'Objectives',
        description: 'Select primary grant objectives aligned with donor call.',
        options: [],
        selected: [],
        customNotes: '',
      },
      subObjectives: {
        key: 'subObjectives',
        label: 'Sub-Objectives',
        description: 'Select operational sub-objectives mapped to field deliverables.',
        options: [],
        selected: [],
        customNotes: '',
      },
      outcomes: {
        key: 'outcomes',
        label: 'Outcomes',
        description: 'Select measurable medium-term changes expected from the project.',
        options: [],
        selected: [],
        customNotes: '',
      },
      outputs: {
        key: 'outputs',
        label: 'Outputs',
        description: 'Select tangible deliverables produced by project activities.',
        options: [],
        selected: [],
        customNotes: '',
      },
      activities: {
        key: 'activities',
        label: 'Activities',
        description: 'Select core field activities to include in methodology and workplan.',
        options: [],
        selected: [],
        customNotes: '',
      },
      indicators: {
        key: 'indicators',
        label: 'Indicators',
        description: 'Select core performance indicators to integrate into proposal and IPTT.',
        options: [],
        selected: [],
        customNotes: '',
      },
      budgetCeilings: {
        key: 'budgetCeilings',
        label: 'Budget Ceilings',
        description: 'Select donor-mandated financial limits and cost-ratio ceilings.',
        options: [],
        selected: [],
        customNotes: '',
      },
    },
    needsAssessmentText: '',
    needsAssessmentFileName: '',
    plannedTargetedAreas: [],
    primaryTargetInfo: '',
    sections: [
      {
        id: 'sec-exec',
        title: '1. Executive Summary & Strategic Alignment',
        instruction: 'Summarize project goals, target geography, total funding ask, and alignment with donor priorities.',
        wordLimit: 400,
        mandatory: true,
        content: '',
      },
      {
        id: 'sec-need',
        title: '2. Problem Statement & Needs Assessment Evidence',
        instruction: 'Ground the problem statement in needs assessment data and primary field context.',
        wordLimit: 600,
        mandatory: true,
        content: '',
      },
      {
        id: 'sec-design',
        title: '3. Technical Approach, Objectives & Methodology',
        instruction: 'Detail selected objectives, sub-objectives, outputs, and field activities.',
        wordLimit: 900,
        mandatory: true,
        content: '',
      },
      {
        id: 'sec-meal',
        title: '4. Monitoring, Evaluation, Accountability & Learning (MEAL)',
        instruction: 'Connect selected indicators, baseline/target metrics, and accountability mechanisms.',
        wordLimit: 500,
        mandatory: true,
        content: '',
      },
    ],
    budgetTemplateFileName: '',
    budgetSheets: [],
    mealPlanMarkdown: '',
    mealDataTools: {},
    logframeRows: [],
    ipttRows: [],
    implementationPlanRows: [],
    reportingTemplates: {},
  };
}

let catalogSeeded = false;

export async function ensureCatalogSeeded(): Promise<void> {
  if (catalogSeeded) return;
  try {
    const [{ value }] = await db.select({ value: count() }).from(grantCatalog);
    if (Number(value) > 0) {
      catalogSeeded = true;
      return;
    }

    const seedItems = buildSeedCatalog();
    const chunkSize = 100;
    for (let i = 0; i < seedItems.length; i += chunkSize) {
      const batch = seedItems.slice(i, i + chunkSize).map((item) => ({
        id: item.id,
        kind: item.kind,
        ein: item.ein,
        name: item.name,
        funderName: item.funderName,
        funderType: item.funderType,
        location: item.location,
        regionsJson: JSON.stringify(item.regions),
        focusAreasJson: JSON.stringify(item.focusAreas),
        fundingTypesJson: JSON.stringify(item.fundingTypes),
        minGrant: item.minGrant,
        maxGrant: item.maxGrant,
        avgGrant: item.avgGrant,
        deadline: item.deadline,
        deadlineLabel: item.deadlineLabel,
        summary: item.summary,
        websiteUrl: item.websiteUrl,
        einVerified: Boolean(item.einVerified ?? true),
      }));
      await db.insert(grantCatalog).values(batch).onConflictDoNothing();
    }
    catalogSeeded = true;
  } catch (error) {
    console.error('Database error in ensureCatalogSeeded:', error);
    throw new Error('Unable to initialize grant catalog database.', { cause: error });
  }
}

export async function ensureUserWorkspaceSeeded(
  userId: number,
  userEmail = '',
  userDisplayName = ''
): Promise<OrganizationProfile> {
  try {
    await ensureCatalogSeeded();
    const existing = await db
      .select()
      .from(orgProfiles)
      .where(eq(orgProfiles.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      return safeParseJson<OrganizationProfile>(existing[0].profileJson, DEFAULT_ORG_PROFILE);
    }

    const initialProfile: OrganizationProfile = {
      ...DEFAULT_ORG_PROFILE,
      contactPerson: userDisplayName || DEFAULT_ORG_PROFILE.contactPerson,
      contactEmail: userEmail || DEFAULT_ORG_PROFILE.contactEmail,
    };

    await db
      .insert(orgProfiles)
      .values({
        userId,
        organizationName: initialProfile.organizationName,
        profileJson: JSON.stringify(initialProfile),
      })
      .onConflictDoNothing();

    const seedItems = buildSeedCatalog();
    const opp1 = seedItems.find((c) => c.id === 'opp-1') ?? seedItems[0];
    const opp2 = seedItems.find((c) => c.id === 'opp-2') ?? seedItems[1];
    const opp3 = seedItems.find((c) => c.id === 'opp-8') ?? seedItems[2];

    await db
      .insert(pipelineEntries)
      .values([
        {
          id: `pipe-${userId}-1`,
          userId,
          itemId: opp1.id,
          kind: opp1.kind,
          title: opp1.name,
          funderName: opp1.funderName,
          funderType: opp1.funderType,
          minGrant: opp1.minGrant,
          maxGrant: opp1.maxGrant,
          deadlineLabel: opp1.deadlineLabel,
          websiteUrl: opp1.websiteUrl,
          focusAreasJson: JSON.stringify(opp1.focusAreas),
          fitScore: 94,
          stage: 'Drafting',
          assignedTo: initialProfile.contactPerson || 'Elena Vance',
          addedAt: '14/10/2026',
          applicationId: null,
        },
        {
          id: `pipe-${userId}-2`,
          userId,
          itemId: opp2.id,
          kind: opp2.kind,
          title: opp2.name,
          funderName: opp2.funderName,
          funderType: opp2.funderType,
          minGrant: opp2.minGrant,
          maxGrant: opp2.maxGrant,
          deadlineLabel: opp2.deadlineLabel,
          websiteUrl: opp2.websiteUrl,
          focusAreasJson: JSON.stringify(opp2.focusAreas),
          fitScore: 89,
          stage: 'Eligibility Review',
          assignedTo: 'Marcus Chen',
          addedAt: '22/10/2026',
          applicationId: null,
        },
        {
          id: `pipe-${userId}-3`,
          userId,
          itemId: opp3.id,
          kind: opp3.kind,
          title: opp3.name,
          funderName: opp3.funderName,
          funderType: opp3.funderType,
          minGrant: opp3.minGrant,
          maxGrant: opp3.maxGrant,
          deadlineLabel: opp3.deadlineLabel,
          websiteUrl: opp3.websiteUrl,
          focusAreasJson: JSON.stringify(opp3.focusAreas),
          fitScore: 86,
          stage: 'Discovery',
          assignedTo: initialProfile.contactPerson || 'Elena Vance',
          addedAt: '12/11/2026',
          applicationId: null,
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(teamMembers)
      .values([
        {
          id: `tm-${userId}-1`,
          ownerUserId: userId,
          name: userDisplayName || 'Dr. Amara Okafor',
          email: userEmail || 'a.okafor@globalhumanitarianalliance.org',
          role: 'Owner',
          assignedApps: 3,
          status: 'Active',
        },
        {
          id: `tm-${userId}-2`,
          ownerUserId: userId,
          name: 'Elena Vance',
          email: 'e.vance@globalhumanitarianalliance.org',
          role: 'Grant Manager',
          assignedApps: 4,
          status: 'Active',
        },
        {
          id: `tm-${userId}-3`,
          ownerUserId: userId,
          name: 'Marcus Chen, CPA',
          email: 'm.chen@globalhumanitarianalliance.org',
          role: 'Finance Reviewer',
          assignedApps: 2,
          status: 'Active',
        },
        {
          id: `tm-${userId}-4`,
          ownerUserId: userId,
          name: 'Fatima Al-Mansoor',
          email: 'f.almansoor@globalhumanitarianalliance.org',
          role: 'MEAL Specialist',
          assignedApps: 3,
          status: 'Active',
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(searchAnalytics)
      .values([
        {
          id: `sa-${userId}-1`,
          userId,
          query: 'solar water kenya',
          termLength: 17,
          filtersJson: JSON.stringify({ focus: ['WASH & Clean Water'], region: ['East Africa'] }),
          resultCount: 18,
          firstResultOpened: true,
          tab: 'opportunities',
        },
        {
          id: `sa-${userId}-2`,
          userId,
          query: 'youth apprenticeship alameda',
          termLength: 28,
          filtersJson: JSON.stringify({ focus: ['Youth Development'], region: ['Alameda County, CA'] }),
          resultCount: 7,
          firstResultOpened: true,
          tab: 'funders',
        },
      ])
      .onConflictDoNothing();

    return initialProfile;
  } catch (error) {
    console.error('Database error in ensureUserWorkspaceSeeded:', error);
    throw new Error('Failed to initialize workspace records.', { cause: error });
  }
}

export async function getUserOrgProfile(
  userId: number,
  userEmail = '',
  userDisplayName = ''
): Promise<OrganizationProfile> {
  return ensureUserWorkspaceSeeded(userId, userEmail, userDisplayName);
}

export async function saveUserOrgProfile(
  userId: number,
  patch: Partial<OrganizationProfile>
): Promise<OrganizationProfile> {
  try {
    const current = await ensureUserWorkspaceSeeded(userId);
    const updated: OrganizationProfile = {
      ...current,
      ...patch,
      lastUpdated: formatDateDDMMYYYY(),
    };

    await db
      .update(orgProfiles)
      .set({
        organizationName: updated.organizationName,
        profileJson: JSON.stringify(updated),
        updatedAt: new Date(),
      })
      .where(eq(orgProfiles.userId, userId));

    return updated;
  } catch (error) {
    console.error('Database error in saveUserOrgProfile:', error);
    throw new Error('Unable to save organization profile.', { cause: error });
  }
}

function rowToCatalogItem(r: typeof grantCatalog.$inferSelect): FunderOrOpportunityItem {
  return {
    id: r.id,
    kind: r.kind === 'opportunity' ? 'opportunity' : 'funder',
    ein: r.ein,
    name: r.name,
    funderName: r.funderName,
    funderType: r.funderType,
    location: r.location,
    regions: safeParseJson<string[]>(r.regionsJson, []),
    focusAreas: safeParseJson<string[]>(r.focusAreasJson, []),
    fundingTypes: safeParseJson<string[]>(r.fundingTypesJson, []),
    minGrant: r.minGrant,
    maxGrant: r.maxGrant,
    avgGrant: r.avgGrant,
    deadline: r.deadline,
    deadlineLabel: r.deadlineLabel,
    summary: r.summary,
    websiteUrl: r.websiteUrl,
    einVerified: r.einVerified,
  };
}

export interface SearchParamsInput {
  q?: string;
  focus?: string[];
  funderType?: string[];
  region?: string[];
  country?: string[];
  grantSize?: string[];
  deadline?: string[];
  sort?: string;
  tab?: 'funders' | 'opportunities';
  page?: number;
  limit?: number;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesHardFilters(
  item: FunderOrOpportunityItem,
  params: {
    regex: RegExp | null;
    tokens?: string[];
    focus: string[];
    funderType: string[];
    region: string[];
    country: string[];
    grantSize: string[];
    deadline: string[];
  },
  omitFacet?: 'focus' | 'funderType' | 'region' | 'grantSize'
): boolean {
  if (params.regex) {
    const hay = `${item.name} ${item.funderName} ${item.location} ${item.focusAreas.join(' ')} ${item.summary}`.toLowerCase();
    if (params.tokens && params.tokens.length > 0) {
      const matchesTokens = params.tokens.every((t) => hay.includes(t)) || params.regex.test(hay);
      if (!matchesTokens) {
        const matchesAnyToken = params.tokens.some((t) => hay.includes(t));
        if (!matchesAnyToken) return false;
      }
    } else if (!params.regex.test(hay)) {
      return false;
    }
  }

  if (omitFacet !== 'focus' && params.focus.length > 0) {
    if (!item.focusAreas.some((f) => params.focus.includes(f))) return false;
  }

  if (omitFacet !== 'funderType' && params.funderType.length > 0) {
    if (!params.funderType.includes(item.funderType)) return false;
  }

  if (omitFacet !== 'region' && params.region.length > 0) {
    if (!item.regions.some((r) => params.region.includes(r))) return false;
  }

  if (params.country.length > 0) {
    const geographyText = [item.location, ...item.regions].join(' ').toLowerCase();
    const searchableText = `${geographyText} ${item.summary}`.toLowerCase();
    const isWorldwide = /\b(global|worldwide|world-wide|world wide|all countries|any country)\b/.test(geographyText);
    if (!isWorldwide && !params.country.some((country) => searchableText.includes(country.toLowerCase()))) return false;
  }

  if (omitFacet !== 'grantSize' && params.grantSize.length > 0) {
    const matchesBucket = params.grantSize.some((bucketId) => {
      const b = GRANT_SIZE_BUCKETS.find((x) => x.id === bucketId);
      if (!b) return false;
      return item.maxGrant >= b.min && item.minGrant <= b.max;
    });
    if (!matchesBucket) return false;
  }

  if (params.deadline.length > 0 && item.kind === 'opportunity') {
    const nowMs = new Date('2026-11-28T00:00:00Z').getTime();
    const matchesWindow = params.deadline.some((winId) => {
      if (winId === 'rolling') return item.deadline === null;
      if (!item.deadline) return false;
      const win = DEADLINE_WINDOWS.find((w) => w.id === winId);
      if (!win) return false;
      const diffDays = (new Date(item.deadline).getTime() - nowMs) / 86400000;
      return diffDays >= 0 && diffDays <= win.days;
    });
    if (!matchesWindow) return false;
  }

  return true;
}

export async function searchCatalogSql(
  input: SearchParamsInput,
  userId?: number
): Promise<SearchResponse> {
  try {
    await ensureCatalogSeeded();

    const tab = input.tab === 'funders' ? 'funders' : 'opportunities';
    const targetKind = tab === 'opportunities' ? 'opportunity' : 'funder';
    const q = (input.q ?? '').trim();
    const qTokens = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
    const focus = (input.focus ?? []).filter(Boolean);
    const funderType = (input.funderType ?? []).filter(Boolean);
    const region = (input.region ?? []).filter(Boolean);
    const country = (input.country ?? []).filter(Boolean);
    const grantSize = (input.grantSize ?? []).filter(Boolean);
    const deadline = (input.deadline ?? []).filter(Boolean);
    const sort = input.sort ?? 'best_match';
    const page = Math.max(1, Number(input.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(input.limit ?? 12)));

    const profile = userId ? await getUserOrgProfile(userId) : DEFAULT_ORG_PROFILE;

    const [{ totalKindCount }] = await db
      .select({ totalKindCount: count() })
      .from(grantCatalog)
      .where(eq(grantCatalog.kind, targetKind));

    const whereClause =
      q.length > 0
        ? and(
            eq(grantCatalog.kind, targetKind),
            or(
              ilike(grantCatalog.name, `%${q}%`),
              ilike(grantCatalog.funderName, `%${q}%`),
              ilike(grantCatalog.location, `%${q}%`),
              ilike(grantCatalog.focusAreasJson, `%${q}%`),
              ilike(grantCatalog.summary, `%${q}%`),
              ...(qTokens.length > 1
                ? qTokens.map((t) =>
                    or(
                      ilike(grantCatalog.name, `%${t}%`),
                      ilike(grantCatalog.funderName, `%${t}%`),
                      ilike(grantCatalog.focusAreasJson, `%${t}%`),
                      ilike(grantCatalog.summary, `%${t}%`)
                    )
                  )
                : [])
            )
          )
        : eq(grantCatalog.kind, targetKind);

    const rows = await db.select().from(grantCatalog).where(whereClause);
    const tabCatalog = rows.map(rowToCatalogItem);

    let pipelineIds = new Set<string>();
    if (userId) {
      const pipeRows = await db
        .select({ itemId: pipelineEntries.itemId })
        .from(pipelineEntries)
        .where(eq(pipelineEntries.userId, userId));
      pipelineIds = new Set(pipeRows.map((p) => p.itemId));
    }

    const regex = q.length > 0 ? new RegExp(escapeRegex(q), 'i') : null;
    const filterCfg = { regex, tokens: qTokens, focus, funderType, region, country, grantSize, deadline };

    const matched = tabCatalog.filter((item) => matchesHardFilters(item, filterCfg));

    const qLower = q.toLowerCase();
    const ranked = matched.map((item) => {
      let relevance = 0;
      const hayTitle = `${item.name} ${item.funderName}`.toLowerCase();
      const hayFocus = item.focusAreas.join(' ').toLowerCase();
      const hayLoc = `${item.location} ${item.regions.join(' ')}`.toLowerCase();
      const haySummary = item.summary.toLowerCase();

      if (qLower) {
        if (hayTitle.includes(qLower)) relevance += 60;
        if (hayFocus.includes(qLower)) relevance += 35;
        if (hayLoc.includes(qLower)) relevance += 25;
        if (haySummary.includes(qLower)) relevance += 15;

        for (const token of qTokens) {
          if (hayTitle.includes(token)) relevance += 25;
          if (hayFocus.includes(token)) relevance += 18;
          if (hayLoc.includes(token)) relevance += 12;
          if (haySummary.includes(token)) relevance += 8;
        }
      }

      const { fitScore, whySurfaced } = computeFitAndWhy(item, profile);
      const blended = qLower ? relevance * 0.55 + fitScore * 0.45 : fitScore;

      return {
        ...item,
        relevanceScore: Math.round(blended),
        fitScore,
        whySurfaced,
        inPipeline: pipelineIds.has(item.id),
      };
    });

    ranked.sort((a, b) => {
      if (sort === 'grant_high') return b.maxGrant - a.maxGrant;
      if (sort === 'grant_low') return a.minGrant - b.minGrant;
      if (sort === 'deadline_soon' || sort === 'deadline_late') {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        const difference = new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
        return sort === 'deadline_soon' ? difference : -difference;
      }
      if (sort === 'fit_high') return (b.fitScore ?? 0) - (a.fitScore ?? 0);
      if (sort === 'fit_low') return (a.fitScore ?? 0) - (b.fitScore ?? 0);
      if (sort === 'name_asc') return a.name.localeCompare(b.name);

      const diff = (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
      if (Math.abs(diff) > 0.5) return diff;
      if (targetKind === 'opportunity') {
        const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        const dbTime = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        return da - dbTime;
      }
      return b.avgGrant - a.avgGrant;
    });

    const focusCounts = new Map<string, number>();
    for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'focus'))) {
      for (const f of item.focusAreas) {
        focusCounts.set(f, (focusCounts.get(f) ?? 0) + 1);
      }
    }
    const focusAreasFacet: FacetBucket[] = Array.from(focusCounts.entries())
      .filter(([, cnt]) => cnt > 0)
      .map(([value, cnt]) => ({ value, label: value, count: cnt }))
      .sort((a, b) => b.count - a.count);

    const typeCounts = new Map<string, number>();
    for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'funderType'))) {
      typeCounts.set(item.funderType, (typeCounts.get(item.funderType) ?? 0) + 1);
    }
    const funderTypesFacet: FacetBucket[] = Array.from(typeCounts.entries())
      .filter(([, cnt]) => cnt > 0)
      .map(([value, cnt]) => ({ value, label: value, count: cnt }))
      .sort((a, b) => b.count - a.count);

    const regionCounts = new Map<string, number>();
    for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'region'))) {
      for (const r of item.regions) {
        regionCounts.set(r, (regionCounts.get(r) ?? 0) + 1);
      }
    }
    const regionsFacet: FacetBucket[] = Array.from(regionCounts.entries())
      .filter(([, cnt]) => cnt > 0)
      .map(([value, cnt]) => ({ value, label: value, count: cnt }))
      .sort((a, b) => b.count - a.count);

    const sizeBase = tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'grantSize'));
    const grantSizesFacet: FacetBucket[] = GRANT_SIZE_BUCKETS.map((b) => ({
      value: b.id,
      label: b.label,
      count: sizeBase.filter((item) => item.maxGrant >= b.min && item.minGrant <= b.max).length,
    })).filter((b) => b.count > 0);

    const start = (page - 1) * limit;
    const pagedItems = ranked.slice(start, start + limit);
    const has_more = start + limit < ranked.length;

    return {
      items: pagedItems,
      total: ranked.length,
      catalogTotal: Number(totalKindCount),
      has_more,
      next_cursor: has_more ? page + 1 : null,
      facets: {
        focusAreas: focusAreasFacet,
        funderTypes: funderTypesFacet,
        regions: regionsFacet,
        grantSizes: grantSizesFacet,
      },
    };
  } catch (error) {
    console.error('Database error in searchCatalogSql:', error);
    throw new Error('Grant catalog search query failed.', { cause: error });
  }
}

export async function bulkInsertGrantsSql(
  items: Partial<FunderOrOpportunityItem>[]
): Promise<{ savedCount: number; catalogTotal: number }> {
  try {
    await ensureCatalogSeeded();
    const existingRows = await db
      .select({ kind: grantCatalog.kind, name: grantCatalog.name, ein: grantCatalog.ein })
      .from(grantCatalog);

    const existingKeys = new Set(
      existingRows.map((c) => `${c.kind}|${c.name.toLowerCase()}|${c.ein.toLowerCase()}`)
    );

    const toInsert: Array<typeof grantCatalog.$inferInsert> = [];
    for (const raw of items) {
      const name = String(raw.name || 'Imported Grant Opportunity').trim();
      const ein = String(raw.ein || 'Imported').trim();
      const kind = raw.kind === 'funder' ? 'funder' : 'opportunity';
      const dedupeKey = `${kind}|${name.toLowerCase()}|${ein.toLowerCase()}`;
      if (existingKeys.has(dedupeKey)) continue;
      existingKeys.add(dedupeKey);

      const minGrant = Number(raw.minGrant) || 25000;
      const maxGrant = Number(raw.maxGrant) || Math.max(minGrant * 2, 150000);
      const focusAreas =
        Array.isArray(raw.focusAreas) && raw.focusAreas.length > 0
          ? raw.focusAreas.map(normalizeFocusArea)
          : ['Youth Development'];
      const regions =
        Array.isArray(raw.regions) && raw.regions.length > 0 ? raw.regions : ['North America'];

      const fundingTypes =
        Array.isArray(raw.fundingTypes) && raw.fundingTypes.length > 0
          ? raw.fundingTypes
          : ['Project / Restricted Grant'];

      toInsert.push({
        id: raw.id || `imp-${Date.now()}-${toInsert.length}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        ein,
        name,
        funderName: String(raw.funderName || name),
        funderType: String(raw.funderType || 'Private Foundation'),
        location: String(raw.location || 'Global'),
        regionsJson: JSON.stringify(regions),
        focusAreasJson: JSON.stringify(focusAreas),
        fundingTypesJson: JSON.stringify(fundingTypes),
        minGrant,
        maxGrant,
        avgGrant: Math.round((minGrant + maxGrant) / 2),
        deadline: raw.deadline || null,
        deadlineLabel: String(raw.deadlineLabel || 'Rolling / Imported'),
        summary: String(
          raw.summary || `Imported funding opportunity from ${raw.funderName || name}.`
        ),
        websiteUrl: String(raw.websiteUrl || 'https://grants.gov'),
        einVerified: false,
      });
    }

    if (toInsert.length > 0) {
      await db.insert(grantCatalog).values(toInsert).onConflictDoNothing();
    }

    const [{ total }] = await db.select({ total: count() }).from(grantCatalog);
    return { savedCount: toInsert.length, catalogTotal: Number(total) };
  } catch (error) {
    console.error('Database error in bulkInsertGrantsSql:', error);
    throw new Error('Failed to save grants to catalog.', { cause: error });
  }
}

export async function getUserPipeline(userId: number): Promise<PipelineItem[]> {
  try {
    await ensureUserWorkspaceSeeded(userId);
    const rows = await db
      .select()
      .from(pipelineEntries)
      .where(eq(pipelineEntries.userId, userId))
      .orderBy(desc(pipelineEntries.createdAt));

    return rows.map((r) => ({
      id: r.id,
      itemId: r.itemId,
      kind: r.kind === 'opportunity' ? 'opportunity' : 'funder',
      title: r.title,
      funderName: r.funderName,
      funderType: r.funderType,
      minGrant: r.minGrant,
      maxGrant: r.maxGrant,
      deadlineLabel: r.deadlineLabel,
      websiteUrl: r.websiteUrl,
      focusAreas: safeParseJson<string[]>(r.focusAreasJson, []),
      fitScore: r.fitScore,
      stage: r.stage as PipelineItem['stage'],
      assignedTo: r.assignedTo,
      addedAt: r.addedAt,
      applicationId: r.applicationId || undefined,
    }));
  } catch (error) {
    console.error('Database error in getUserPipeline:', error);
    throw new Error('Failed to load grant pipeline.', { cause: error });
  }
}

export async function toggleUserPipeline(
  userId: number,
  item: FunderOrOpportunityItem
): Promise<{ inPipeline: boolean; item?: PipelineItem; pipeline: PipelineItem[] }> {
  try {
    const profile = await ensureUserWorkspaceSeeded(userId);
    const existing = await db
      .select()
      .from(pipelineEntries)
      .where(and(eq(pipelineEntries.userId, userId), eq(pipelineEntries.itemId, item.id)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(pipelineEntries)
        .where(and(eq(pipelineEntries.userId, userId), eq(pipelineEntries.itemId, item.id)));
      const pipeline = await getUserPipeline(userId);
      return { inPipeline: false, pipeline };
    }

    const { fitScore } = computeFitAndWhy(item, profile);
    const newId = `pipe-${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: PipelineItem = {
      id: newId,
      itemId: item.id,
      kind: item.kind,
      title: item.name,
      funderName: item.funderName,
      funderType: item.funderType,
      minGrant: item.minGrant,
      maxGrant: item.maxGrant,
      deadlineLabel: item.deadlineLabel,
      websiteUrl: item.websiteUrl,
      focusAreas: item.focusAreas,
      fitScore,
      stage: 'Discovery',
      assignedTo: profile.contactPerson || 'Elena Vance',
      addedAt: formatDateDDMMYYYY(),
    };

    await db.insert(pipelineEntries).values({
      id: newItem.id,
      userId,
      itemId: newItem.itemId,
      kind: newItem.kind,
      title: newItem.title,
      funderName: newItem.funderName,
      funderType: newItem.funderType,
      minGrant: newItem.minGrant,
      maxGrant: newItem.maxGrant,
      deadlineLabel: newItem.deadlineLabel,
      websiteUrl: newItem.websiteUrl,
      focusAreasJson: JSON.stringify(newItem.focusAreas),
      fitScore: newItem.fitScore,
      stage: newItem.stage,
      assignedTo: newItem.assignedTo,
      addedAt: newItem.addedAt,
      applicationId: null,
    });

    const pipeline = await getUserPipeline(userId);
    return { inPipeline: true, item: newItem, pipeline };
  } catch (error) {
    console.error('Database error in toggleUserPipeline:', error);
    throw new Error('Failed to update grant pipeline.', { cause: error });
  }
}

export async function updateUserPipelineStage(
  userId: number,
  pipelineId: string,
  patch: Partial<PipelineItem>
): Promise<PipelineItem | null> {
  try {
    const existing = await db
      .select()
      .from(pipelineEntries)
      .where(and(eq(pipelineEntries.id, pipelineId), eq(pipelineEntries.userId, userId)))
      .limit(1);

    if (existing.length === 0) return null;

    const updateVals: Partial<typeof pipelineEntries.$inferInsert> = {};
    if (patch.stage) updateVals.stage = patch.stage;
    if (patch.assignedTo) updateVals.assignedTo = patch.assignedTo;
    if (patch.applicationId !== undefined) updateVals.applicationId = patch.applicationId;

    const [updated] = await db
      .update(pipelineEntries)
      .set(updateVals)
      .where(and(eq(pipelineEntries.id, pipelineId), eq(pipelineEntries.userId, userId)))
      .returning();

    return {
      id: updated.id,
      itemId: updated.itemId,
      kind: updated.kind === 'opportunity' ? 'opportunity' : 'funder',
      title: updated.title,
      funderName: updated.funderName,
      funderType: updated.funderType,
      minGrant: updated.minGrant,
      maxGrant: updated.maxGrant,
      deadlineLabel: updated.deadlineLabel,
      websiteUrl: updated.websiteUrl,
      focusAreas: safeParseJson<string[]>(updated.focusAreasJson, []),
      fitScore: updated.fitScore,
      stage: updated.stage as PipelineItem['stage'],
      assignedTo: updated.assignedTo,
      addedAt: updated.addedAt,
      applicationId: updated.applicationId || undefined,
    };
  } catch (error) {
    console.error('Database error in updateUserPipelineStage:', error);
    throw new Error('Failed to update pipeline record.', { cause: error });
  }
}

export async function deleteUserPipelineEntry(
  userId: number,
  pipelineId: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(pipelineEntries)
      .where(and(eq(pipelineEntries.id, pipelineId), eq(pipelineEntries.userId, userId)))
      .returning({ id: pipelineEntries.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error in deleteUserPipelineEntry:', error);
    throw new Error('Failed to delete pipeline record.', { cause: error });
  }
}

export async function getUserApplications(userId: number): Promise<GrantApplicationWorkspace[]> {
  try {
    await ensureUserWorkspaceSeeded(userId);
    const rows = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, userId))
      .orderBy(desc(applications.updatedAt));
    return rows.map((r) => safeParseJson<GrantApplicationWorkspace>(r.workspaceJson, buildDefaultApplicationWorkspace(r.id)));
  } catch (error) {
    console.error('Database error in getUserApplications:', error);
    throw new Error('Failed to load grant applications.', { cause: error });
  }
}

export async function getUserApplicationById(
  userId: number,
  appId: string
): Promise<GrantApplicationWorkspace | null> {
  try {
    const rows = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, appId), eq(applications.userId, userId)))
      .limit(1);
    if (rows.length === 0) return null;
    return safeParseJson<GrantApplicationWorkspace>(rows[0].workspaceJson, buildDefaultApplicationWorkspace(appId));
  } catch (error) {
    console.error('Database error in getUserApplicationById:', error);
    throw new Error('Failed to load application workspace.', { cause: error });
  }
}

export async function createUserApplication(
  userId: number,
  payload: {
    grantId?: string;
    grantTitle: string;
    donorName: string;
    grantWebsiteUrl?: string;
  }
): Promise<GrantApplicationWorkspace> {
  try {
    const profile = await ensureUserWorkspaceSeeded(userId);
    if (payload.grantId) {
      const existing = await db
        .select()
        .from(applications)
        .where(and(eq(applications.userId, userId), eq(applications.grantId, payload.grantId)))
        .limit(1);
      if (existing.length > 0) {
        return safeParseJson<GrantApplicationWorkspace>(
          existing[0].workspaceJson,
          buildDefaultApplicationWorkspace(existing[0].id)
        );
      }
    }

    const template = buildDefaultApplicationWorkspace(`app-${userId}-${Date.now()}`);
    const created: GrantApplicationWorkspace = {
      id: template.id,
      grantId: payload.grantId || `custom-${Date.now()}`,
      grantTitle: payload.grantTitle || 'New Grant Application',
      donorName: payload.donorName || 'Institutional Donor',
      grantWebsiteUrl: payload.grantWebsiteUrl || '',
      lastEdited: formatDateDDMMYYYY(),
      status: 'Drafting',
      guidanceFileName: '',
      guidanceSummary: '',
      guidanceHasBudgetSection: false,
      eligibilityChecklist: [],
      grantComponents: {
        priorities: { ...template.grantComponents.priorities, options: [], selected: [], customNotes: '' },
        objectives: { ...template.grantComponents.objectives, options: [], selected: [], customNotes: '' },
        subObjectives: { ...template.grantComponents.subObjectives, options: [], selected: [], customNotes: '' },
        outcomes: { ...template.grantComponents.outcomes, options: [], selected: [], customNotes: '' },
        outputs: { ...template.grantComponents.outputs, options: [], selected: [], customNotes: '' },
        activities: { ...template.grantComponents.activities, options: [], selected: [], customNotes: '' },
        indicators: { ...template.grantComponents.indicators, options: [], selected: [], customNotes: '' },
        budgetCeilings: { ...template.grantComponents.budgetCeilings, options: [], selected: [], customNotes: '' },
      },
      needsAssessmentText: '',
      needsAssessmentFileName: '',
      plannedTargetedAreas: [...profile.regions.slice(0, 2)],
      primaryTargetInfo: '',
      sections: [
        {
          id: 'sec-exec',
          title: '1. Executive Summary & Strategic Alignment',
          instruction: 'Summarize project goals, total ask, target geographies, and donor fit.',
          wordLimit: 400,
          mandatory: true,
          content: '',
        },
        {
          id: 'sec-need',
          title: '2. Needs Assessment & Target Context',
          instruction: 'Present baseline evidence from needs assessment and primary area knowledge.',
          wordLimit: 600,
          mandatory: true,
          content: '',
        },
        {
          id: 'sec-design',
          title: '3. Technical Approach, Objectives & Outputs',
          instruction: 'Connect saved priorities, objectives, sub-objectives, outputs, and activities.',
          wordLimit: 850,
          mandatory: true,
          content: '',
        },
        {
          id: 'sec-meal',
          title: '4. MEAL Plan & Budget Narrative',
          instruction: 'Reference indicators, data collection systems, and cost-ratio ceilings.',
          wordLimit: 500,
          mandatory: true,
          content: '',
        },
      ],
      budgetTemplateFileName: '',
      budgetSheets: [
        {
          name: 'Budget_Summary',
          divisions: ['Personnel', 'Program Operations', 'MEAL', 'Indirect Costs'],
          columns: ['Category', 'Division', 'Amount ($)', '% of Total', 'Justification'],
          rows: [],
        },
      ],
      mealPlanMarkdown: '',
      mealDataTools: {},
      logframeRows: [],
      ipttRows: [],
      implementationPlanRows: [],
      reportingTemplates: {},
    };

    await db.insert(applications).values({
      id: created.id,
      userId,
      grantId: created.grantId,
      grantTitle: created.grantTitle,
      donorName: created.donorName,
      lastEdited: created.lastEdited,
      status: created.status,
      workspaceJson: JSON.stringify(created),
    });

    if (payload.grantId) {
      await db
        .update(pipelineEntries)
        .set({ applicationId: created.id })
        .where(and(eq(pipelineEntries.userId, userId), eq(pipelineEntries.itemId, payload.grantId)));
    }

    return created;
  } catch (error) {
    console.error('Database error in createUserApplication:', error);
    throw new Error('Failed to create grant application.', { cause: error });
  }
}

export async function updateUserApplication(
  userId: number,
  appId: string,
  patch: Partial<GrantApplicationWorkspace>
): Promise<GrantApplicationWorkspace | null> {
  try {
    const existing = await getUserApplicationById(userId, appId);
    if (!existing) return null;

    const updated: GrantApplicationWorkspace = {
      ...existing,
      ...patch,
      id: existing.id,
      lastEdited: formatDateDDMMYYYY(),
    };

    await db
      .update(applications)
      .set({
        grantTitle: updated.grantTitle,
        donorName: updated.donorName,
        lastEdited: updated.lastEdited,
        status: updated.status,
        workspaceJson: JSON.stringify(updated),
        updatedAt: new Date(),
      })
      .where(and(eq(applications.id, appId), eq(applications.userId, userId)));

    return updated;
  } catch (error) {
    console.error('Database error in updateUserApplication:', error);
    throw new Error('Failed to save application workspace.', { cause: error });
  }
}

export async function deleteUserApplication(
  userId: number,
  appId: string
): Promise<boolean> {
  try {
    const deleted = await db
      .delete(applications)
      .where(and(eq(applications.id, appId), eq(applications.userId, userId)))
      .returning({ id: applications.id });
    if (deleted.length > 0) {
      await db
        .update(pipelineEntries)
        .set({ applicationId: null })
        .where(and(eq(pipelineEntries.userId, userId), eq(pipelineEntries.applicationId, appId)));
      return true;
    }
    return false;
  } catch (error) {
    console.error('Database error in deleteUserApplication:', error);
    throw new Error('Failed to delete grant application.', { cause: error });
  }
}

export function buildVersionSnapshot(
  app: GrantApplicationWorkspace,
  actorName: string,
  triggerType: ApplicationVersionSnapshot['triggerType'],
  label: string
): ApplicationVersionSnapshot {
  const existingVersions = app.versions || [];
  const nextVersionNumber =
    existingVersions.length > 0
      ? Math.max(...existingVersions.map((v) => v.versionNumber || 0)) + 1
      : 1;
  const sectionsCopy: ProposalSection[] = (app.sections || []).map((s) => ({ ...s }));
  const completedCount = sectionsCopy.filter((s) => Boolean(s.content?.trim()) || Boolean(s.tableRows?.length)).length;
  const totalWords = sectionsCopy.reduce(
    (sum, s) => sum + (s.content?.trim() ? s.content.trim().split(/\s+/).length : 0),
    0
  );

  return {
    id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    versionNumber: nextVersionNumber,
    label,
    triggerType,
    createdAt: new Date().toISOString(),
    createdBy: actorName || 'Lead Writer',
    sections: sectionsCopy,
    budgetSheets: (app.budgetSheets || []).map((b) => ({ ...b })),
    summaryStats: {
      completedCount,
      totalWords,
    },
  };
}

export function appendAuditEntry(
  existingLogs: AuditLogEntry[] | undefined,
  actor: string,
  action: string,
  detail: string
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor: actor || 'Team Member',
    action,
    detail,
  };
  return [entry, ...(existingLogs || [])].slice(0, 60);
}

export async function patchUserApplicationSection(
  userId: number,
  appId: string,
  sectionId: string,
  sectionPatch: Partial<ProposalSection>,
  actorName = 'Team Member'
): Promise<GrantApplicationWorkspace | null> {
  const existing = await getUserApplicationById(userId, appId);
  if (!existing) return null;

  let auditLogs = existing.auditLogs || [];
  let found = false;

  const nextSections = (existing.sections || []).map((sec) => {
    if (sec.id !== sectionId) return sec;
    found = true;
    if (
      sectionPatch.lockedAgainstAi !== undefined &&
      sectionPatch.lockedAgainstAi !== sec.lockedAgainstAi
    ) {
      auditLogs = appendAuditEntry(
        auditLogs,
        actorName,
        sectionPatch.lockedAgainstAi ? 'Section Locked vs AI' : 'Section Unlocked for AI',
        sec.title
      );
    }
    if (
      sectionPatch.approvalStatus !== undefined &&
      sectionPatch.approvalStatus !== sec.approvalStatus
    ) {
      auditLogs = appendAuditEntry(
        auditLogs,
        actorName,
        `Approval -> ${sectionPatch.approvalStatus}`,
        sec.title
      );
    }
    if (
      sectionPatch.comments !== undefined &&
      sectionPatch.comments.length > (sec.comments?.length || 0)
    ) {
      auditLogs = appendAuditEntry(auditLogs, actorName, 'Comment Added', sec.title);
    }
    return {
      ...sec,
      ...sectionPatch,
      id: sec.id,
    };
  });

  if (!found) return null;
  return updateUserApplication(userId, appId, {
    sections: nextSections,
    auditLogs,
  });
}

export async function createUserApplicationSnapshot(
  userId: number,
  appId: string,
  actorName: string,
  triggerType: ApplicationVersionSnapshot['triggerType'],
  label: string
): Promise<GrantApplicationWorkspace | null> {
  const existing = await getUserApplicationById(userId, appId);
  if (!existing) return null;

  const snapshot = buildVersionSnapshot(existing, actorName, triggerType, label);
  const nextVersions = [snapshot, ...(existing.versions || [])].slice(0, 20);
  const nextAudit = appendAuditEntry(existing.auditLogs, actorName, 'Snapshot Saved', label);

  return updateUserApplication(userId, appId, {
    versions: nextVersions,
    auditLogs: nextAudit,
  });
}

export async function restoreUserApplicationSnapshot(
  userId: number,
  appId: string,
  versionId: string,
  actorName: string
): Promise<GrantApplicationWorkspace | null> {
  const existing = await getUserApplicationById(userId, appId);
  if (!existing) return null;

  const target = (existing.versions || []).find((v) => v.id === versionId);
  if (!target) return null;

  const safetyBackup = buildVersionSnapshot(
    existing,
    actorName,
    'manual',
    `Auto-backup prior to restoring "v${target.versionNumber}: ${target.label}"`
  );

  const restoredMap = new Map(target.sections.map((s) => [s.id, s]));
  const nextSections = (existing.sections || []).map((sec) => {
    const snapSec = restoredMap.get(sec.id);
    if (!snapSec) return sec;
    return {
      ...sec,
      lastAiDraftSnapshot: sec.content,
      content: snapSec.content ?? sec.content,
      tableRows: snapSec.tableRows ?? sec.tableRows,
    };
  });

  const nextVersions = [safetyBackup, ...(existing.versions || [])].slice(0, 20);
  const nextAudit = appendAuditEntry(
    existing.auditLogs,
    actorName,
    'Snapshot Restored',
    `Restored v${target.versionNumber}: ${target.label}`
  );

  return updateUserApplication(userId, appId, {
    sections: nextSections,
    budgetSheets: target.budgetSheets?.length ? target.budgetSheets : existing.budgetSheets,
    versions: nextVersions,
    auditLogs: nextAudit,
  });
}

export async function recordSearchAnalyticsSql(
  payload: {
    query: string;
    termLength: number;
    filters: Record<string, string[]>;
    resultCount: number;
    firstResultOpened: boolean;
    tab: 'funders' | 'opportunities';
  },
  userId?: number
): Promise<string> {
  try {
    const id = `sa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await db.insert(searchAnalytics).values({
      id,
      userId: userId ?? null,
      query: payload.query,
      termLength: payload.termLength,
      filtersJson: JSON.stringify(payload.filters || {}),
      resultCount: payload.resultCount,
      firstResultOpened: payload.firstResultOpened,
      tab: payload.tab,
    });
    return id;
  } catch (error) {
    console.error('Database error in recordSearchAnalyticsSql:', error);
    throw new Error('Failed to log search telemetry.', { cause: error });
  }
}

export async function markSearchResultOpenedSql(id: string): Promise<void> {
  try {
    await db
      .update(searchAnalytics)
      .set({ firstResultOpened: true })
      .where(eq(searchAnalytics.id, id));
  } catch (error) {
    console.error('Database error in markSearchResultOpenedSql:', error);
  }
}

export async function getUserSearchAnalytics(userId: number): Promise<SearchAnalyticsEvent[]> {
  try {
    const rows = await db
      .select()
      .from(searchAnalytics)
      .where(eq(searchAnalytics.userId, userId))
      .orderBy(desc(searchAnalytics.createdAt))
      .limit(50);

    return rows.map((r) => ({
      id: r.id,
      timestamp: r.createdAt.toISOString(),
      query: r.query,
      termLength: r.termLength,
      filters: safeParseJson<Record<string, string[]>>(r.filtersJson, {}),
      resultCount: r.resultCount,
      firstResultOpened: r.firstResultOpened,
      tab: r.tab === 'opportunities' ? 'opportunities' : 'funders',
    }));
  } catch (error) {
    console.error('Database error in getUserSearchAnalytics:', error);
    throw new Error('Failed to load search analytics.', { cause: error });
  }
}

export async function getUserTeam(userId: number): Promise<TeamMember[]> {
  try {
    await ensureUserWorkspaceSeeded(userId);
    const rows = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.ownerUserId, userId));

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role as TeamMember['role'],
      assignedApps: r.assignedApps,
      status: r.status === 'Invited' ? 'Invited' : 'Active',
    }));
  } catch (error) {
    console.error('Database error in getUserTeam:', error);
    throw new Error('Failed to load team roster.', { cause: error });
  }
}

export async function addUserTeamMember(
  userId: number,
  payload: { name: string; email: string; role: TeamMember['role'] }
): Promise<TeamMember[]> {
  try {
    await db.insert(teamMembers).values({
      id: `tm-${userId}-${Date.now()}`,
      ownerUserId: userId,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      assignedApps: 0,
      status: 'Invited',
    });
    return getUserTeam(userId);
  } catch (error) {
    console.error('Database error in addUserTeamMember:', error);
    throw new Error('Failed to add team member.', { cause: error });
  }
}

export async function updateUserTeamRole(
  userId: number,
  memberId: string,
  role: TeamMember['role']
): Promise<TeamMember[] | null> {
  try {
    const existing = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.id, memberId), eq(teamMembers.ownerUserId, userId)))
      .limit(1);
    if (existing.length === 0) return null;

    await db
      .update(teamMembers)
      .set({ role })
      .where(and(eq(teamMembers.id, memberId), eq(teamMembers.ownerUserId, userId)));
    return getUserTeam(userId);
  } catch (error) {
    console.error('Database error in updateUserTeamRole:', error);
    throw new Error('Failed to update team member role.', { cause: error });
  }
}

export async function getCatalogItemById(
  id: string
): Promise<FunderOrOpportunityItem | null> {
  try {
    const rows = await db.select().from(grantCatalog).where(eq(grantCatalog.id, id)).limit(1);
    return rows.length > 0 ? rowToCatalogItem(rows[0]) : null;
  } catch (error) {
    console.error('Database error in getCatalogItemById:', error);
    throw new Error('Failed to load catalog record.', { cause: error });
  }
}

export async function getCatalogStats(): Promise<{
  totalFunders: number;
  totalOpportunities: number;
}> {
  try {
    await ensureCatalogSeeded();
    const [{ fundersCount }] = await db
      .select({ fundersCount: count() })
      .from(grantCatalog)
      .where(eq(grantCatalog.kind, 'funder'));
    const [{ oppCount }] = await db
      .select({ oppCount: count() })
      .from(grantCatalog)
      .where(eq(grantCatalog.kind, 'opportunity'));

    return {
      totalFunders: Number(fundersCount),
      totalOpportunities: Number(oppCount),
    };
  } catch (error) {
    console.error('Database error in getCatalogStats:', error);
    throw new Error('Failed to retrieve catalog statistics.', { cause: error });
  }
}

export interface StoredChatMessage {
  id: number;
  sessionId: string;
  role: 'user' | 'assistant';
  persona: string;
  modelUsed: string;
  content: string;
  sources: Array<{ title: string; uri: string }>;
  createdAt: string;
}

export async function getUserChatMessages(
  userId: number,
  sessionId = 'default'
): Promise<StoredChatMessage[]> {
  try {
    const rows = await db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.userId, userId), eq(chatMessages.sessionId, sessionId)))
      .orderBy(chatMessages.id);

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      role: r.role === 'assistant' ? 'assistant' : 'user',
      persona: r.assistantPersona,
      modelUsed: r.modelUsed,
      content: r.content,
      sources: safeParseJson<Array<{ title: string; uri: string }>>(r.sourcesJson, []),
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database error in getUserChatMessages:', error);
    throw new Error('Failed to retrieve chat history.', { cause: error });
  }
}

export async function appendChatTurnSql(params: {
  userId: number;
  sessionId: string;
  persona: string;
  modelUsed: string;
  userContent: string;
  assistantContent: string;
  sources: Array<{ title: string; uri: string }>;
}): Promise<void> {
  try {
    await db.insert(chatMessages).values([
      {
        userId: params.userId,
        sessionId: params.sessionId,
        role: 'user',
        assistantPersona: params.persona,
        modelUsed: params.modelUsed,
        content: params.userContent,
        sourcesJson: JSON.stringify([]),
      },
      {
        userId: params.userId,
        sessionId: params.sessionId,
        role: 'assistant',
        assistantPersona: params.persona,
        modelUsed: params.modelUsed,
        content: params.assistantContent,
        sourcesJson: JSON.stringify(params.sources),
      },
    ]);
  } catch (error) {
    console.error('Database error in appendChatTurnSql:', error);
    throw new Error('Failed to save conversation turn.', { cause: error });
  }
}

export async function clearUserChatMessages(
  userId: number,
  sessionId = 'default'
): Promise<void> {
  try {
    await db
      .delete(chatMessages)
      .where(and(eq(chatMessages.userId, userId), eq(chatMessages.sessionId, sessionId)));
  } catch (error) {
    console.error('Database error in clearUserChatMessages:', error);
    throw new Error('Failed to clear chat history.', { cause: error });
  }
}

let contentLibraryTableReady = false;

async function ensureContentLibraryTable(): Promise<void> {
  if (contentLibraryTableReady) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS content_library_blocks (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      sector_tags_json TEXT NOT NULL,
      content TEXT NOT NULL,
      source_citation TEXT NOT NULL DEFAULT '',
      verified BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  contentLibraryTableReady = true;
}

export async function getUserContentLibrary(userId: number): Promise<ContentLibraryBlock[]> {
  try {
    await ensureContentLibraryTable();
    const existing = await db
      .select()
      .from(contentLibraryBlocks)
      .where(eq(contentLibraryBlocks.userId, userId))
      .orderBy(desc(contentLibraryBlocks.createdAt));

    if (existing.length === 0) {
      const profile = await ensureUserWorkspaceSeeded(userId);
      const today = formatDateDDMMYYYY();
      const seedBlocks: ContentLibraryBlock[] = [
        {
          id: `cl-${userId}-history`,
          title: `${profile.organizationName} — Organizational History & Track Record`,
          category: 'Organizational History',
          tags: profile.sectors.slice(0, 3),
          content: `${profile.organizationName} (${profile.organizationType.join(', ')}) is a legally registered NGO headquartered in ${profile.headquartersCountry} (Reg #${profile.registrationNumber || 'Active'}, ${profile.yearFounded ? `founded ${profile.yearFounded}` : 'established field presence'}) managing an annual portfolio of ${profile.annualBudget} with ${profile.teamSize} staff. Proven past results include: ${profile.pastFundingAndKeyResults.slice(0, 2).map((r) => `${r.funderName}: ${r.resultDeliverable}`).join('; ') || 'multi-year community-led service delivery'}.`,
          sourceCitation: 'Organization Profile Record',
          verified: true,
          updatedAt: today,
        },
        {
          id: `cl-${userId}-safeguarding`,
          title: 'Safeguarding, PSEA & Do-No-Harm Standard Protocol',
          category: 'Safeguarding & PSEA',
          tags: ['Protection', 'Safeguarding', 'Humanitarian'],
          content: `${profile.organizationName} enforces a zero-tolerance Safeguarding & Prevention of Sexual Exploitation and Abuse (PSEA) policy aligned with IASC Six Core Principles. All field personnel, enumerators, and downstream partners complete mandatory annual vetting, sign the Code of Conduct prior to deployment, and operate confidential community feedback and reporting hotlines with 48-hour escalation SLAs.`,
          sourceCitation: 'Approved Org Safeguarding SOP',
          verified: true,
          updatedAt: today,
        },
        {
          id: `cl-${userId}-meal`,
          title: 'Core MEAL Architecture & Data Quality Assurance',
          category: 'MEAL Methodology',
          tags: profile.sectors.slice(0, 2),
          content: `Our Monitoring, Evaluation, Accountability & Learning (MEAL) system integrates mobile digital data collection (KoboToolbox/ODK) with GPS/timestamp validation, disaggregated indicators (sex, age, disability via Washington Group Short Set), quarterly Data Quality Audits (DQA), and Core Humanitarian Standard (CHS) participatory feedback loops feeding adaptive management reviews.`,
          sourceCitation: 'Standard MEAL Manual',
          verified: true,
          updatedAt: today,
        },
        {
          id: `cl-${userId}-finance`,
          title: 'Fiduciary Controls, Procurement & Cost-Efficiency Standards',
          category: 'Financial Controls',
          tags: ['Finance', 'Compliance', 'Procurement'],
          content: `Financial governance follows segregated authorization thresholds, three-bid competitive procurement above $1,000, monthly bank reconciliations, time-and-effort timesheets for personnel cost allocation, and annual independent statutory audits (${profile.audit?.join(', ') || 'external audit compliant'}).`,
          sourceCitation: 'Finance & Procurement Manual',
          verified: true,
          updatedAt: today,
        },
      ];

      await db.insert(contentLibraryBlocks).values(
        seedBlocks.map((b) => ({
          id: b.id,
          userId,
          title: b.title,
          category: b.category,
          sectorTagsJson: JSON.stringify(b.tags),
          content: b.content,
          sourceCitation: b.sourceCitation || '',
          verified: Boolean(b.verified),
          updatedAt: b.updatedAt,
        }))
      );
      return seedBlocks;
    }

    return existing.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category as ContentLibraryBlock['category'],
      tags: safeParseJson<string[]>(r.sectorTagsJson, []),
      content: r.content,
      sourceCitation: r.sourceCitation,
      verified: r.verified,
      updatedAt: r.updatedAt,
    }));
  } catch (error) {
    console.error('Database error in getUserContentLibrary:', error);
    throw new Error('Failed to load content library.', { cause: error });
  }
}

export async function upsertUserContentLibraryBlock(
  userId: number,
  block: Omit<ContentLibraryBlock, 'id' | 'updatedAt'> & { id?: string }
): Promise<ContentLibraryBlock> {
  try {
    await ensureContentLibraryTable();
    const id = block.id?.trim() || `cl-${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const updatedAt = formatDateDDMMYYYY();

    const existing = await db
      .select()
      .from(contentLibraryBlocks)
      .where(and(eq(contentLibraryBlocks.id, id), eq(contentLibraryBlocks.userId, userId)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(contentLibraryBlocks)
        .set({
          title: block.title,
          category: block.category,
          sectorTagsJson: JSON.stringify(block.tags || []),
          content: block.content,
          sourceCitation: block.sourceCitation || '',
          verified: Boolean(block.verified),
          updatedAt,
        })
        .where(and(eq(contentLibraryBlocks.id, id), eq(contentLibraryBlocks.userId, userId)));
    } else {
      await db.insert(contentLibraryBlocks).values({
        id,
        userId,
        title: block.title,
        category: block.category,
        sectorTagsJson: JSON.stringify(block.tags || []),
        content: block.content,
        sourceCitation: block.sourceCitation || '',
        verified: Boolean(block.verified),
        updatedAt,
      });
    }

    return {
      id,
      title: block.title,
      category: block.category,
      tags: block.tags || [],
      content: block.content,
      sourceCitation: block.sourceCitation || '',
      verified: Boolean(block.verified),
      updatedAt,
    };
  } catch (error) {
    console.error('Database error in upsertUserContentLibraryBlock:', error);
    throw new Error('Failed to save content library block.', { cause: error });
  }
}

export async function deleteUserContentLibraryBlock(
  userId: number,
  blockId: string
): Promise<boolean> {
  try {
    await ensureContentLibraryTable();
    const deleted = await db
      .delete(contentLibraryBlocks)
      .where(and(eq(contentLibraryBlocks.id, blockId), eq(contentLibraryBlocks.userId, userId)))
      .returning({ id: contentLibraryBlocks.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error in deleteUserContentLibraryBlock:', error);
    throw new Error('Failed to delete content library block.', { cause: error });
  }
}
