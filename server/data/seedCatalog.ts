import {
  CANONICAL_FOCUS_AREAS,
  CANONICAL_FUNDER_TYPES,
  CANONICAL_FUNDING_TYPES,
  CANONICAL_REGIONS,
  type FunderOrOpportunityItem,
} from '../../src/types/ngo.ts';

const REAL_FOUNDATION_SEEDS: Array<{
  name: string;
  ein: string;
  funderType: string;
  location: string;
  regions: string[];
  focusAreas: string[];
  minGrant: number;
  maxGrant: number;
  websiteUrl: string;
  summary: string;
}> = [
  {
    name: 'Conrad N. Hilton Foundation',
    ein: '95-6038817',
    funderType: 'Private Foundation',
    location: 'Westlake Village, CA',
    regions: ['East Africa', 'West Africa', 'North America'],
    focusAreas: ['WASH & Clean Water', 'Youth Development', 'Emergency Response'],
    minGrant: 150000,
    maxGrant: 1500000,
    websiteUrl: 'https://www.hiltonfoundation.org/grants',
    summary:
      'Supports safe water access, systems strengthening for municipal WASH utilities, and opportunity youth career pathways.',
  },
  {
    name: 'East Bay Community Foundation',
    ein: '94-6070996',
    funderType: 'Community Foundation',
    location: 'Oakland, Alameda County, CA',
    regions: ['Alameda County, CA', 'North America'],
    focusAreas: ['Youth Development', 'Economic Empowerment', 'Climate Resilience'],
    minGrant: 25000,
    maxGrant: 250000,
    websiteUrl: 'https://www.ebcf.org/grants',
    summary:
      'Invests in grassroots nonprofits across Alameda County advancing youth leadership, climate justice, and equitable workforce pipelines.',
  },
  {
    name: 'The David and Lucile Packard Foundation',
    ein: '94-2278431',
    funderType: 'Private Foundation',
    location: 'Los Altos, CA',
    regions: ['East Africa', 'South Asia', 'North America', 'Alameda County, CA'],
    focusAreas: ['Public Health', 'Climate Resilience', "Girls' Education"],
    minGrant: 100000,
    maxGrant: 1200000,
    websiteUrl: 'https://www.packard.org/grants-and-investments',
    summary:
      'Partners with NGOs working on reproductive and maternal health, coastal climate resilience, and adolescent girls secondary education.',
  },
  {
    name: 'USAID Bureau for Humanitarian Assistance (BHA)',
    ein: '00-0001001',
    funderType: 'Bilateral Agency',
    location: 'Washington, DC',
    regions: ['East Africa', 'MENA', 'South Asia', 'West Africa'],
    focusAreas: ['Emergency Response', 'WASH & Clean Water', 'Food Security & Agriculture'],
    minGrant: 500000,
    maxGrant: 5000000,
    websiteUrl: 'https://www.usaid.gov/humanitarian-assistance',
    summary:
      'Awards multi-year humanitarian resilience and emergency WASH, nutrition, and shelter grants to pre-vetted INGOs and local consortia.',
  },
  {
    name: 'UNICEF Innovation & Program Partnerships',
    ein: '00-0002002',
    funderType: 'Multilateral / UN',
    location: 'New York, NY / Nairobi',
    regions: ['East Africa', 'MENA', 'South Asia', 'Southeast Asia'],
    focusAreas: ["Girls' Education", 'WASH & Clean Water', 'Digital Inclusion', 'Public Health'],
    minGrant: 100000,
    maxGrant: 2000000,
    websiteUrl: 'https://www.unpartnerportal.org',
    summary:
      'Co-finances school WASH infrastructure, adolescent girls STEM education, and digital public health tools through UNPP-verified partners.',
  },
  {
    name: 'Bill & Melinda Gates Foundation',
    ein: '56-2618866',
    funderType: 'Private Foundation',
    location: 'Seattle, WA',
    regions: ['East Africa', 'West Africa', 'South Asia'],
    focusAreas: ['Public Health', 'WASH & Clean Water', 'Food Security & Agriculture'],
    minGrant: 250000,
    maxGrant: 4000000,
    websiteUrl: 'https://www.gatesfoundation.org/about/how-we-work/grant-opportunities',
    summary:
      'Funds transformative global health delivery, sanitation innovation, and climate-adaptive smallholder agricultural systems.',
  },
  {
    name: 'Skoll Foundation',
    ein: '94-3328889',
    funderType: 'Private Foundation',
    location: 'Palo Alto, CA',
    regions: ['East Africa', 'South Asia', 'Latin America & Caribbean', 'North America'],
    focusAreas: ['Climate Resilience', 'Economic Empowerment', 'Human Rights & Governance'],
    minGrant: 200000,
    maxGrant: 1500000,
    websiteUrl: 'https://skoll.org/about/grants',
    summary:
      'Backs social entrepreneurs and scaling NGOs driving systemic breakthroughs in climate adaptation, inclusive livelihoods, and civic governance.',
  },
  {
    name: 'Google.org Impact Challenge',
    ein: '20-1695800',
    funderType: 'Corporate Foundation',
    location: 'Mountain View, CA',
    regions: ['North America', 'Alameda County, CA', 'Europe', 'East Africa', 'South Asia'],
    focusAreas: ['Digital Inclusion', 'Youth Development', 'Climate Resilience'],
    minGrant: 75000,
    maxGrant: 1000000,
    websiteUrl: 'https://www.google.org',
    summary:
      'Provides catalytic grants and technical fellowships to nonprofits deploying AI, digital skilling, and open climate data for underserved communities.',
  },
  {
    name: 'UNHCR Country-Based Pooled Fund',
    ein: '00-0003003',
    funderType: 'Pooled Humanitarian Fund',
    location: 'Geneva / Amman',
    regions: ['MENA', 'East Africa', 'Southern Africa'],
    focusAreas: ['Emergency Response', 'Public Health', 'WASH & Clean Water', 'Human Rights & Governance'],
    minGrant: 150000,
    maxGrant: 1200000,
    websiteUrl: 'https://www.unocha.org/cbpf',
    summary:
      'Allocates rapid humanitarian funding for refugee protection, primary health clinics, and water trucking/solarization in displacement settings.',
  },
  {
    name: 'Mastercard Foundation',
    ein: '98-0513264',
    funderType: 'Private Foundation',
    location: 'Toronto / Kigali / Nairobi',
    regions: ['East Africa', 'West Africa', 'Southern Africa'],
    focusAreas: ['Youth Development', 'Economic Empowerment', "Girls' Education", 'Digital Inclusion'],
    minGrant: 250000,
    maxGrant: 3000000,
    websiteUrl: 'https://mastercardfdn.org',
    summary:
      'Advances dignified work for young women and youth across Africa through vocational education, digital entrepreneurship, and consortium grants.',
  },
  {
    name: 'S.D. Bechtel, Jr. Foundation Legacy Collaborative',
    ein: '94-3192602',
    funderType: 'Private Foundation',
    location: 'San Francisco, CA',
    regions: ['Alameda County, CA', 'North America'],
    focusAreas: ['Youth Development', 'Climate Resilience', 'WASH & Clean Water'],
    minGrant: 40000,
    maxGrant: 350000,
    websiteUrl: 'https://sdbjrfoundation.org',
    summary:
      'Supports STEM education, youth outdoor leadership, and California watershed stewardship across Alameda and Bay Area counties.',
  },
  {
    name: 'European Civil Protection & Humanitarian Aid (ECHO)',
    ein: '00-0004004',
    funderType: 'Bilateral Agency',
    location: 'Brussels, Belgium',
    regions: ['MENA', 'East Africa', 'West Africa', 'South Asia', 'Latin America & Caribbean'],
    focusAreas: ['Emergency Response', 'WASH & Clean Water', 'Food Security & Agriculture'],
    minGrant: 400000,
    maxGrant: 3500000,
    websiteUrl: 'https://civil-protection-humanitarian-aid.ec.europa.eu',
    summary:
      'Funds life-saving multi-sector humanitarian operations, disaster preparedness, and emergency WASH/nutrition interventions for certified NGO partners.',
  },
];

const ADJECTIVES = [
  'Pacific',
  'Meridian',
  'Catalyst',
  'Horizon',
  'Beacon',
  'Civic',
  'Harbor',
  'Summit',
  'Vanguard',
  'Bridge',
  'Atlas',
  'Alder',
  'oakland',
  'Frontier',
  'Verdant',
  'Equinox',
  'Solidarity',
  'Commonwealth',
  'Cascade',
  'Kestrel',
];

const NOUNS = [
  'Global Fund',
  'Philanthropic Trust',
  'Resilience Foundation',
  'Development Initiative',
  'Impact Endowment',
  'Humanitarian Partnership',
  'Civic Grants Council',
  'Community Venture Fund',
  'Action Alliance',
  'Stewardship Fund',
];

const CITIES = [
  'Oakland, Alameda County, CA',
  'Nairobi, Kenya',
  'Amman, Jordan',
  'London, UK',
  'Geneva, Switzerland',
  'New York, NY',
  'Berkeley, Alameda County, CA',
  'Washington, DC',
  'Dhaka, Bangladesh',
  'Bogota, Colombia',
  'Kampala, Uganda',
  'Singapore',
];

const OPP_TITLES = [
  'Community WASH Infrastructure & Solar Water Systems Call',
  'Youth Green-Jobs & Digital Apprenticeship Initiative',
  'Climate-Resilient Rural Livelihoods & Food Security Grant',
  'Adolescent Girls Secondary Transition & STEM Fellowship',
  'Primary Maternal Health & Clinic Strengthening Window',
  'Rapid Humanitarian Response & Protection Allocation',
  'Local CBO Capacity Strengthening & Fiduciary Readiness Fund',
  'Civic Governance, Accountability & Legal Aid Program',
  'Urban Youth Workforce & Financial Inclusion Challenge',
  'Multi-Year Core Operating Support for Frontline NGOs',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildDeadline(seed: number): { iso: string | null; label: string } {
  if (seed % 7 === 0) {
    return { iso: null, label: 'Rolling / Open' };
  }
  const baseDate = new Date('2026-11-28T00:00:00Z');
  const offsetDays = 6 + ((seed * 11) % 145); // 6 to 150 days from 2026-11-28
  const target = new Date(baseDate.getTime() + offsetDays * 86400000);
  const yyyy = target.getUTCFullYear();
  const mm = pad2(target.getUTCMonth() + 1);
  const dd = pad2(target.getUTCDate());
  return {
    iso: `${yyyy}-${mm}-${dd}`,
    label: `${dd}/${mm}/${yyyy}`,
  };
}

export function buildSeedCatalog(): FunderOrOpportunityItem[] {
  const items: FunderOrOpportunityItem[] = [];
  const seenKeys = new Set<string>();

  const addUnique = (item: FunderOrOpportunityItem) => {
    const dedupeKey =
      item.kind === 'funder'
        ? `funder|${item.name.toLowerCase()}|${item.ein}`
        : `opp|${item.name.toLowerCase()}|${item.funderName.toLowerCase()}|${item.ein}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    items.push(item);
  };

  // Add the 12 core real-world funder seeds
  REAL_FOUNDATION_SEEDS.forEach((f, idx) => {
    addUnique({
      id: `funder-${idx + 1}`,
      kind: 'funder',
      ein: f.ein,
      name: f.name,
      funderName: f.name,
      funderType: f.funderType,
      location: f.location,
      regions: f.regions,
      focusAreas: f.focusAreas,
      fundingTypes: [
        CANONICAL_FUNDING_TYPES[idx % CANONICAL_FUNDING_TYPES.length],
        CANONICAL_FUNDING_TYPES[(idx + 2) % CANONICAL_FUNDING_TYPES.length],
      ],
      minGrant: f.minGrant,
      maxGrant: f.maxGrant,
      avgGrant: Math.round((f.minGrant + f.maxGrant) / 2),
      deadline: null,
      deadlineLabel: 'Rolling / Annual Cycle',
      summary: f.summary,
      websiteUrl: f.websiteUrl,
      einVerified: true,
    });
  });

  // Generate remaining funders up to 212 total funders (deduped by name + ein)
  let i = 0;
  while (items.filter((x) => x.kind === 'funder').length < 212 && i < 500) {
    i++;
    const adj = ADJECTIVES[i % ADJECTIVES.length];
    const capAdj = adj.charAt(0).toUpperCase() + adj.slice(1);
    const noun = NOUNS[Math.floor(i / ADJECTIVES.length) % NOUNS.length];
    const suffix = i > ADJECTIVES.length * NOUNS.length ? ` ${Math.floor(i / 200) + 1}` : '';
    const name = `${capAdj} ${noun}${suffix}`;
    const ein = `${12 + (i % 85)}-${1000000 + ((i * 7919) % 8999999)}`;
    const funderType = CANONICAL_FUNDER_TYPES[i % CANONICAL_FUNDER_TYPES.length];
    const region1 = CANONICAL_REGIONS[i % CANONICAL_REGIONS.length];
    const region2 = CANONICAL_REGIONS[(i + 3) % CANONICAL_REGIONS.length];
    const regions = Array.from(new Set([region1, region2]));
    const f1 = CANONICAL_FOCUS_AREAS[i % CANONICAL_FOCUS_AREAS.length];
    const f2 = CANONICAL_FOCUS_AREAS[(i + 4) % CANONICAL_FOCUS_AREAS.length];
    const f3 = CANONICAL_FOCUS_AREAS[(i + 7) % CANONICAL_FOCUS_AREAS.length];
    const focusAreas = i % 3 === 0 ? [f1, f2, f3] : [f1, f2];
    const minBrackets = [15000, 25000, 50000, 100000, 250000, 500000];
    const minGrant = minBrackets[i % minBrackets.length];
    const maxGrant = minGrant * (3 + (i % 6));
    const location = CITIES[i % CITIES.length];

    addUnique({
      id: `funder-seed-${i}`,
      kind: 'funder',
      ein,
      name,
      funderName: name,
      funderType,
      location,
      regions,
      focusAreas,
      fundingTypes: [
        CANONICAL_FUNDING_TYPES[i % CANONICAL_FUNDING_TYPES.length],
        CANONICAL_FUNDING_TYPES[(i + 1) % CANONICAL_FUNDING_TYPES.length],
      ],
      minGrant,
      maxGrant,
      avgGrant: Math.round((minGrant + maxGrant) / 2),
      deadline: null,
      deadlineLabel: i % 4 === 0 ? 'Invitation / Rolling' : 'Quarterly Cycle',
      summary: `${name} is a ${funderType.toLowerCase()} based in ${location} backing verified NGOs delivering ${focusAreas.join(' and ')} programs across ${regions.join(' and ')}.`,
      websiteUrl: `https://grants.example.org/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      einVerified: true,
    });
  }

  // Generate 160 open grant opportunities tied to seeded funders
  const funders = items.filter((x) => x.kind === 'funder');
  for (let j = 0; j < 160; j++) {
    const parent = funders[j % funders.length];
    const baseTitle = OPP_TITLES[j % OPP_TITLES.length];
    const cycleTag = j < 24 ? '2027' : `2027 Window ${Math.floor(j / 24) + 1}`;
    const title = `${parent.name.split(' ').slice(0, 2).join(' ')}: ${baseTitle} (${cycleTag})`;
    const { iso, label } = buildDeadline(j + 1);
    const focus1 = parent.focusAreas[0];
    const focus2 = CANONICAL_FOCUS_AREAS[(j + 2) % CANONICAL_FOCUS_AREAS.length];
    const focusAreas = Array.from(new Set([focus1, focus2]));

    addUnique({
      id: `opp-${j + 1}`,
      kind: 'opportunity',
      ein: parent.ein,
      name: title,
      funderName: parent.name,
      funderType: parent.funderType,
      location: parent.location,
      regions: parent.regions,
      focusAreas,
      fundingTypes: parent.fundingTypes,
      minGrant: parent.minGrant,
      maxGrant: parent.maxGrant,
      avgGrant: parent.avgGrant,
      deadline: iso,
      deadlineLabel: label,
      summary: `Open Request for Proposals (RFP) from ${parent.name} targeting ${focusAreas.join(', ')} initiatives in ${parent.regions.join(' & ')}. Eligible registered NGOs and consortium leads may apply up to $${parent.maxGrant.toLocaleString()}.`,
      websiteUrl: parent.websiteUrl,
      einVerified: true,
    });
  }

  return items;
}
