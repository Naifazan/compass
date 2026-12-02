import fs from 'fs';
import path from 'path';
import { DEFAULT_ORG_PROFILE } from '../src/data/defaultProfile';
import {
  DEADLINE_WINDOWS,
  FacetBucket,
  FunderOrOpportunityItem,
  GRANT_SIZE_BUCKETS,
  GrantApplicationWorkspace,
  OrganizationProfile,
  PipelineItem,
  SearchAnalyticsEvent,
  SearchResponse,
  TeamMember,
} from '../src/types/ngo';
import { buildSeedCatalog } from './data/seedCatalog';

export interface AppDatabase {
  profile: OrganizationProfile;
  catalog: FunderOrOpportunityItem[];
  pipeline: PipelineItem[];
  applications: GrantApplicationWorkspace[];
  searchAnalytics: SearchAnalyticsEvent[];
  team: TeamMember[];
}

const DB_DIR = path.resolve(process.cwd(), 'server', 'data');
const DB_PATH = path.join(DB_DIR, 'db.json');


function createInitialDb(): AppDatabase {
  const catalog = buildSeedCatalog();
  const opp1 = catalog.find((c) => c.id === 'opp-1') ?? catalog[0];
  const opp2 = catalog.find((c) => c.id === 'opp-2') ?? catalog[1];
  const opp3 = catalog.find((c) => c.id === 'opp-8') ?? catalog[2];

  return {
    profile: DEFAULT_ORG_PROFILE,
    catalog,
    pipeline: [
      {
        id: 'pipe-1',
        itemId: opp1.id,
        kind: opp1.kind,
        title: opp1.name,
        funderName: opp1.funderName,
        funderType: opp1.funderType,
        minGrant: opp1.minGrant,
        maxGrant: opp1.maxGrant,
        deadlineLabel: opp1.deadlineLabel,
        websiteUrl: opp1.websiteUrl,
        focusAreas: opp1.focusAreas,
        fitScore: 94,
        stage: 'Drafting',
        assignedTo: 'Elena Vance',
        addedAt: '14/10/2026',
      },
      {
        id: 'pipe-2',
        itemId: opp2.id,
        kind: opp2.kind,
        title: opp2.name,
        funderName: opp2.funderName,
        funderType: opp2.funderType,
        minGrant: opp2.minGrant,
        maxGrant: opp2.maxGrant,
        deadlineLabel: opp2.deadlineLabel,
        websiteUrl: opp2.websiteUrl,
        focusAreas: opp2.focusAreas,
        fitScore: 89,
        stage: 'Eligibility Review',
        assignedTo: 'Marcus Chen',
        addedAt: '22/10/2026',
      },
      {
        id: 'pipe-3',
        itemId: opp3.id,
        kind: opp3.kind,
        title: opp3.name,
        funderName: opp3.funderName,
        funderType: opp3.funderType,
        minGrant: opp3.minGrant,
        maxGrant: opp3.maxGrant,
        deadlineLabel: opp3.deadlineLabel,
        websiteUrl: opp3.websiteUrl,
        focusAreas: opp3.focusAreas,
        fitScore: 86,
        stage: 'Discovery',
        assignedTo: 'Elena Vance',
        addedAt: '12/11/2026',
      },
    ],
    applications: [],
    searchAnalytics: [
      {
        id: 'sa-1',
        timestamp: '2026-11-25T10:12:00Z',
        query: 'solar water kenya',
        termLength: 17,
        filters: { focus: ['WASH & Clean Water'], region: ['East Africa'] },
        resultCount: 18,
        firstResultOpened: true,
        tab: 'opportunities',
      },
      {
        id: 'sa-2',
        timestamp: '2026-11-26T14:30:00Z',
        query: 'youth apprenticeship alameda',
        termLength: 28,
        filters: { focus: ['Youth Development'], region: ['Alameda County, CA'] },
        resultCount: 7,
        firstResultOpened: true,
        tab: 'funders',
      },
      {
        id: 'sa-3',
        timestamp: '2026-11-27T09:05:00Z',
        query: 'biogas cold chain refugee camp',
        termLength: 30,
        filters: { focus: ['Climate Resilience'], grantSize: ['over_1m'] },
        resultCount: 0,
        firstResultOpened: false,
        tab: 'opportunities',
      },
    ],
    team: [
      {
        id: 'tm-1',
        name: 'Dr. Amara Okafor',
        email: 'a.okafor@globalhumanitarianalliance.org',
        role: 'Owner',
        assignedApps: 3,
        status: 'Active',
      },
      {
        id: 'tm-2',
        name: 'Elena Vance',
        email: 'e.vance@globalhumanitarianalliance.org',
        role: 'Grant Manager',
        assignedApps: 4,
        status: 'Active',
      },
      {
        id: 'tm-3',
        name: 'Marcus Chen, CPA',
        email: 'm.chen@globalhumanitarianalliance.org',
        role: 'Finance Reviewer',
        assignedApps: 2,
        status: 'Active',
      },
      {
        id: 'tm-4',
        name: 'Fatima Al-Mansoor',
        email: 'f.almansoor@globalhumanitarianalliance.org',
        role: 'MEAL Specialist',
        assignedApps: 3,
        status: 'Active',
      },
      {
        id: 'tm-5',
        name: 'Daniel Kiprop',
        email: 'd.kiprop@globalhumanitarianalliance.org',
        role: 'Proposal Writer',
        assignedApps: 2,
        status: 'Active',
      },
    ],
  };
}

let cachedDb: AppDatabase | null = null;

export function getDb(): AppDatabase {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      cachedDb = JSON.parse(raw) as AppDatabase;
      return cachedDb;
    } catch {
      // Fall back to re-seed if file corrupt
    }
  }
  cachedDb = createInitialDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(cachedDb, null, 2), 'utf-8');
  return cachedDb;
}

export function saveDb(db: AppDatabase): void {
  cachedDb = db;
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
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

export interface SearchParamsInput {
  q?: string;
  focus?: string[];
  funderType?: string[];
  region?: string[];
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
    focus: string[];
    funderType: string[];
    region: string[];
    grantSize: string[];
    deadline: string[];
  },
  omitFacet?: 'focus' | 'funderType' | 'region' | 'grantSize'
): boolean {
  if (params.regex) {
    const hay = `${item.name} ${item.funderName} ${item.location} ${item.focusAreas.join(' ')} ${item.summary}`;
    if (!params.regex.test(hay)) return false;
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

export function runServerSearch(input: SearchParamsInput): SearchResponse {
  const db = getDb();
  const tab = input.tab === 'opportunities' ? 'opportunities' : 'funders';
  const targetKind = tab === 'opportunities' ? 'opportunity' : 'funder';
  const q = (input.q ?? '').trim();
  const focus = (input.focus ?? []).filter(Boolean);
  const funderType = (input.funderType ?? []).filter(Boolean);
  const region = (input.region ?? []).filter(Boolean);
  const grantSize = (input.grantSize ?? []).filter(Boolean);
  const deadline = (input.deadline ?? []).filter(Boolean);
  const sort = input.sort ?? 'best_match';
  const page = Math.max(1, Number(input.page ?? 1));
  const limit = Math.min(50, Math.max(1, Number(input.limit ?? 12)));

  const regex = q.length > 0 ? new RegExp(escapeRegex(q), 'i') : null;
  const tabCatalog = db.catalog.filter((item) => item.kind === targetKind);
  const pipelineIds = new Set(db.pipeline.map((p) => p.itemId));

  const filterCfg = { regex, focus, funderType, region, grantSize, deadline };

  // Hard filter matches
  const matched = tabCatalog.filter((item) => matchesHardFilters(item, filterCfg));

  // Layer 2: Soft ranking (relevance + fit score + tie-breaker)
  const qLower = q.toLowerCase();
  const ranked = matched.map((item) => {
    let relevance = 0;
    if (qLower) {
      if (item.name.toLowerCase().includes(qLower) || item.funderName.toLowerCase().includes(qLower)) {
        relevance += 50;
      }
      if (item.focusAreas.some((f) => f.toLowerCase().includes(qLower))) {
        relevance += 30;
      }
      if (item.location.toLowerCase().includes(qLower) || item.regions.some((r) => r.toLowerCase().includes(qLower))) {
        relevance += 20;
      }
      if (item.summary.toLowerCase().includes(qLower)) {
        relevance += 12;
      }
    }

    const { fitScore, whySurfaced } = computeFitAndWhy(item, db.profile);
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
    if (sort === 'deadline_soon') {
      const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      const dbTime = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      return da - dbTime;
    }
    if (sort === 'name_asc') return a.name.localeCompare(b.name);

    // Default best_match: blended relevance + fit, tie-break by nearest deadline (opp) or avgGrant (funder)
    const diff = (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
    if (Math.abs(diff) > 0.5) return diff;
    if (targetKind === 'opportunity') {
      const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      const dbTime = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      return da - dbTime;
    }
    return b.avgGrant - a.avgGrant;
  });

  // Live data-derived facets (hide 0 counts!)
  const focusCounts = new Map<string, number>();
  for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'focus'))) {
    for (const f of item.focusAreas) {
      focusCounts.set(f, (focusCounts.get(f) ?? 0) + 1);
    }
  }
  const focusAreasFacet: FacetBucket[] = Array.from(focusCounts.entries())
    .filter(([, count]) => count > 0)
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => b.count - a.count);

  const typeCounts = new Map<string, number>();
  for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'funderType'))) {
    typeCounts.set(item.funderType, (typeCounts.get(item.funderType) ?? 0) + 1);
  }
  const funderTypesFacet: FacetBucket[] = Array.from(typeCounts.entries())
    .filter(([, count]) => count > 0)
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => b.count - a.count);

  const regionCounts = new Map<string, number>();
  for (const item of tabCatalog.filter((x) => matchesHardFilters(x, filterCfg, 'region'))) {
    for (const r of item.regions) {
      regionCounts.set(r, (regionCounts.get(r) ?? 0) + 1);
    }
  }
  const regionsFacet: FacetBucket[] = Array.from(regionCounts.entries())
    .filter(([, count]) => count > 0)
    .map(([value, count]) => ({ value, label: value, count }))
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
    catalogTotal: tabCatalog.length,
    has_more,
    next_cursor: has_more ? page + 1 : null,
    facets: {
      focusAreas: focusAreasFacet,
      funderTypes: funderTypesFacet,
      regions: regionsFacet,
      grantSizes: grantSizesFacet,
    },
  };
}
