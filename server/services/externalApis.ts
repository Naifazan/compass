import type { FunderOrOpportunityItem } from '../../src/types/ngo.ts';

export function validateSafeExternalUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please enter a website URL.');
  }
  const normalized = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Invalid URL format. Please enter a valid https:// or http:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('127.') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc00:') ||
    host.startsWith('fd') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Please enter a valid public external website URL.');
  }
  return parsed.toString();
}

// ---------------------------------------------------------------------------
// 1. TAVILY API (Search + Extract)
// ---------------------------------------------------------------------------

export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score?: number;
}

export async function tavilySearch(params: {
  query: string;
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  includeAnswer?: boolean;
}): Promise<{ answer?: string; results: TavilySearchResult[] }> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return { results: [] };

  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: params.query,
        max_results: params.maxResults ?? 8,
        search_depth: params.searchDepth ?? 'advanced',
        include_answer: params.includeAnswer ?? true,
        include_raw_content: false,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.warn(`[Tavily Search] HTTP ${res.status}`);
      return { results: [] };
    }

    const data = (await res.json()) as {
      answer?: string;
      results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
    };

    const results: TavilySearchResult[] = (data.results || [])
      .filter((r) => r.url && r.title)
      .map((r) => ({
        title: String(r.title).trim(),
        url: String(r.url).trim(),
        content: String(r.content || '').trim(),
        score: typeof r.score === 'number' ? r.score : undefined,
      }));

    return {
      answer: typeof data.answer === 'string' ? data.answer.trim() : undefined,
      results,
    };
  } catch (err) {
    console.warn('[Tavily Search] Request failed:', err instanceof Error ? err.message : err);
    return { results: [] };
  }
}

export async function tavilyExtract(url: string): Promise<string> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return '';

  try {
    const safeUrl = validateSafeExternalUrl(url);
    const res = await fetch('https://api.tavily.com/extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        urls: [safeUrl],
      }),
      signal: AbortSignal.timeout(18000),
    });

    if (!res.ok) {
      console.warn(`[Tavily Extract] HTTP ${res.status}`);
      return '';
    }

    const data = (await res.json()) as {
      results?: Array<{ raw_content?: string; text?: string; url?: string }>;
    };

    const first = data.results?.[0];
    const text = String(first?.raw_content || first?.text || '').trim();
    return text.slice(0, 38000);
  } catch (err) {
    console.warn('[Tavily Extract] Request failed:', err instanceof Error ? err.message : err);
    return '';
  }
}

export async function testTavilyKey(): Promise<{
  envVar: string;
  provider: string;
  status: 'ok' | 'quota_exceeded' | 'error';
  message: string;
}> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    return {
      envVar: 'TAVILY_API_KEY',
      provider: 'Tavily Search & Extract',
      status: 'error',
      message: 'Not configured.',
    };
  }

  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: 'global NGO grant funding opportunity',
        max_results: 1,
        search_depth: 'basic',
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (res.ok) {
      return {
        envVar: 'TAVILY_API_KEY',
        provider: 'Tavily Search & Extract',
        status: 'ok',
        message: 'Connected & active for live grant search and URL extraction.',
      };
    }

    if (res.status === 429 || res.status === 432) {
      return {
        envVar: 'TAVILY_API_KEY',
        provider: 'Tavily Search & Extract',
        status: 'quota_exceeded',
        message: `Tavily rate/credit limit reached (HTTP ${res.status}).`,
      };
    }

    const errBody = await res.text().catch(() => '');
    return {
      envVar: 'TAVILY_API_KEY',
      provider: 'Tavily Search & Extract',
      status: 'error',
      message: `HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 90)}` : ''}`,
    };
  } catch (err) {
    return {
      envVar: 'TAVILY_API_KEY',
      provider: 'Tavily Search & Extract',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

// ---------------------------------------------------------------------------
// 2. FIRECRAWL API (Scrape to Markdown + Metadata)
// ---------------------------------------------------------------------------

export async function firecrawlScrape(url: string): Promise<{
  text: string;
  title?: string;
  description?: string;
}> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) return { text: '' };

  try {
    const safeUrl = validateSafeExternalUrl(url);
    const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        url: safeUrl,
        formats: ['markdown'],
        onlyMainContent: true,
        timeout: 18000,
      }),
      signal: AbortSignal.timeout(22000),
    });

    if (!res.ok) {
      console.warn(`[Firecrawl Scrape] HTTP ${res.status}`);
      return { text: '' };
    }

    const payload = (await res.json()) as {
      success?: boolean;
      data?: {
        markdown?: string;
        metadata?: { title?: string; description?: string };
      };
    };

    const md = String(payload.data?.markdown || '').trim();
    const title = payload.data?.metadata?.title
      ? String(payload.data.metadata.title).trim()
      : undefined;
    const description = payload.data?.metadata?.description
      ? String(payload.data.metadata.description).trim()
      : undefined;

    if (!md) return { text: '' };

    const header = [
      title ? `Page Title: ${title}` : '',
      description ? `Meta Description: ${description}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      text: (header ? `${header}\n\n${md}` : md).slice(0, 38000),
      title,
      description,
    };
  } catch (err) {
    console.warn('[Firecrawl Scrape] Request failed:', err instanceof Error ? err.message : err);
    return { text: '' };
  }
}

export interface FirecrawlSearchResult {
  title: string;
  url: string;
  description: string;
}

export async function firecrawlSearch(params: {
  query: string;
  limit?: number;
}): Promise<FirecrawlSearchResult[]> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const res = await fetch('https://api.firecrawl.dev/v1/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: params.query.slice(0, 400),
        limit: params.limit ?? 8,
        lang: 'en',
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.warn(`[Firecrawl Search] HTTP ${res.status}`);
      return [];
    }

    const payload = (await res.json()) as {
      success?: boolean;
      data?: Array<{ title?: string; url?: string; description?: string; markdown?: string }>;
    };

    return (payload.data || [])
      .filter((r) => r.url && (r.title || r.description))
      .map((r) => ({
        title: String(r.title || r.url).trim(),
        url: String(r.url).trim(),
        description: String(r.description || r.markdown || '').trim().slice(0, 400),
      }));
  } catch (err) {
    console.warn('[Firecrawl Search] Request failed:', err instanceof Error ? err.message : err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// 2b. KEYLESS PUBLIC WEB SEARCH (Google News RSS + Wikipedia)
// ---------------------------------------------------------------------------

/**
 * Used when no keyed search provider (Tavily/Firecrawl) or Google Search
 * grounding is available. Both sources are public, keyless APIs that return
 * real, citable URLs.
 */
export interface PublicWebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function stripHtml(value: string): string {
  return decodeXmlEntities(value.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function significantResearchTokens(query: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'about', 'over', 'under',
    'current', 'latest', 'recent', 'funding', 'grant', 'grants', 'opportunity',
    'opportunities', 'priorities', 'priority', 'east', 'west', 'north', 'south',
    'africa', 'african', 'global', 'worldwide', 'international',
  ]);
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 3 && !stop.has(token))
    .slice(0, 8);
}

async function googleNewsRssSearch(
  query: string,
  limit: number
): Promise<PublicWebSearchResult[]> {
  try {
    const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query.slice(0, 300)
    )}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(feedUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      console.warn(`[Public Web Search] Google News RSS HTTP ${res.status}`);
      return [];
    }

    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit * 2);
    const results: PublicWebSearchResult[] = [];
    const seen = new Set<string>();

    for (const match of items) {
      const block = match[1];
      const pick = (tag: string): string => {
        const found = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
        return found ? decodeXmlEntities(found[1]).trim() : '';
      };

      const title = stripHtml(pick('title'));
      const link = pick('link').replace(/&amp;/g, '&').trim();
      const published = pick('pubDate');
      if (!title || !/^https?:\/\//i.test(link) || seen.has(link)) continue;

      const description = stripHtml(pick('description'));
      const sourceMatch = title.match(/\s[-–—]\s([^-–—]{2,60})$/);
      const source = sourceMatch ? sourceMatch[1].trim() : 'Google News';

      seen.add(link);
      results.push({
        title,
        url: link,
        snippet: (description || `${title}${published ? ` (${published})` : ''}`).slice(0, 500),
        source,
      });
      if (results.length >= limit) break;
    }

    return results;
  } catch (err) {
    console.warn(
      '[Public Web Search] Google News RSS failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

async function bingNewsRssSearch(
  query: string,
  limit: number
): Promise<PublicWebSearchResult[]> {
  try {
    const feedUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(
      query.slice(0, 300)
    )}&format=RSS&setlang=en&cc=US`;
    const res = await fetch(feedUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      console.warn(`[Public Web Search] Bing News RSS HTTP ${res.status}`);
      return [];
    }

    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit * 2);
    const results: PublicWebSearchResult[] = [];
    const seen = new Set<string>();

    for (const match of items) {
      const block = match[1];
      const pick = (tag: string): string => {
        const found = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
        return found ? decodeXmlEntities(found[1]).trim() : '';
      };

      const title = stripHtml(pick('title'));
      let link = pick('link').replace(/&amp;/g, '&').trim();
      if (!title || !/^https?:\/\//i.test(link)) continue;

      // Bing wraps publisher URLs: .../apiclick.aspx?...&url=<encoded publisher URL>
      try {
        const wrapped = new URL(link);
        const publisherUrl = wrapped.searchParams.get('url');
        if (publisherUrl && /^https?:\/\//i.test(publisherUrl)) {
          link = publisherUrl;
        }
      } catch {
        // Keep the original link when it cannot be parsed.
      }

      if (seen.has(link)) continue;

      const description = stripHtml(pick('description'));
      let source = 'News';
      try {
        source = new URL(link).hostname.replace(/^www\./, '');
      } catch {
        // Non-fatal: keep generic source label.
      }

      seen.add(link);
      results.push({
        title,
        url: link,
        snippet: (description || title).slice(0, 500),
        source,
      });
      if (results.length >= limit) break;
    }

    return results;
  } catch (err) {
    console.warn(
      '[Public Web Search] Bing News RSS failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

async function wikipediaSearch(
  query: string,
  limit: number
): Promise<PublicWebSearchResult[]> {
  try {
    const apiUrl =
      'https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search' +
      `&gsrsearch=${encodeURIComponent(query.slice(0, 300))}&gsrlimit=${limit}` +
      '&prop=extracts%7Cinfo&exintro=1&explaintext=1&inprop=url';
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'GrantCompass/1.0 (grant research assistant)' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      console.warn(`[Public Web Search] Wikipedia HTTP ${res.status}`);
      return [];
    }

    const payload = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { pageid?: number; title?: string; fullurl?: string; extract?: string }
        >;
      };
    };

    const tokens = significantResearchTokens(query);
    return Object.values(payload.query?.pages || {})
      .map((page) => {
        const title = String(page.title || '').trim();
        const extract = stripHtml(String(page.extract || ''));
        const url = String(page.fullurl || '').trim();
        return { title, url, extract, pageid: page.pageid };
      })
      .filter((page) => {
        if (!page.title || !page.url) return false;
        if (tokens.length === 0) return true;
        const haystack = `${page.title} ${page.extract}`.toLowerCase();
        return tokens.some((token) => haystack.includes(token));
      })
      .slice(0, limit)
      .map((page) => ({
        title: page.title,
        url: page.url,
        snippet: page.extract.slice(0, 600),
        source: 'Wikipedia',
      }));
  } catch (err) {
    console.warn(
      '[Public Web Search] Wikipedia failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

/** Keyless web search used as the last live-source fallback before model knowledge. */
export async function publicWebSearch(params: {
  query: string;
  maxResults?: number;
}): Promise<PublicWebSearchResult[]> {
  const maxResults = Math.min(10, Math.max(3, params.maxResults ?? 8));
  const [bing, news, wiki] = await Promise.all([
    bingNewsRssSearch(params.query, maxResults),
    googleNewsRssSearch(params.query, Math.max(4, maxResults)),
    wikipediaSearch(params.query, 3),
  ]);

  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  return [...bing, ...news, ...wiki]
    .filter((result) => {
      const urlKey = result.url.toLowerCase().replace(/[?#].*$/, '');
      const titleKey = result.title.toLowerCase().replace(/\s[-–—]\s[^-–—]{2,60}$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
      if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) return false;
      seenUrls.add(urlKey);
      if (titleKey) seenTitles.add(titleKey);
      return true;
    })
    .slice(0, maxResults);
}

export async function testFirecrawlKey(): Promise<{
  envVar: string;
  provider: string;
  status: 'ok' | 'quota_exceeded' | 'error';
  message: string;
}> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) {
    return {
      envVar: 'FIRECRAWL_API_KEY',
      provider: 'Firecrawl Web Scraper',
      status: 'error',
      message: 'Not configured.',
    };
  }

  for (const endpoint of [
    'https://api.firecrawl.dev/v2/team/credit-usage',
    'https://api.firecrawl.dev/v1/team/credit-usage',
  ]) {
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          data?: { remainingCredits?: number; planCredits?: number };
          remaining_credits?: number;
        };
        const remaining =
          body.data?.remainingCredits ?? body.remaining_credits;
        return {
          envVar: 'FIRECRAWL_API_KEY',
          provider: 'Firecrawl Web Scraper',
          status: 'ok',
          message:
            typeof remaining === 'number'
              ? `Connected (${remaining.toLocaleString()} credits remaining).`
              : 'Connected & ready for JS/protected page extraction.',
        };
      }

      if (res.status === 401 || res.status === 403) {
        return {
          envVar: 'FIRECRAWL_API_KEY',
          provider: 'Firecrawl Web Scraper',
          status: 'error',
          message: `Authentication failed (HTTP ${res.status}). Check your key.`,
        };
      }

      if (res.status === 402 || res.status === 429) {
        return {
          envVar: 'FIRECRAWL_API_KEY',
          provider: 'Firecrawl Web Scraper',
          status: 'quota_exceeded',
          message: `Firecrawl credits exhausted or rate limited (HTTP ${res.status}).`,
        };
      }
    } catch {
      // try next endpoint
    }
  }

  return {
    envVar: 'FIRECRAWL_API_KEY',
    provider: 'Firecrawl Web Scraper',
    status: 'error',
    message: 'Could not verify Firecrawl API key.',
  };
}

// ---------------------------------------------------------------------------
// 3. CANDID API (Essentials v3 / Grants v1)
// ---------------------------------------------------------------------------

export async function searchCandidFundersAndGrants(params: {
  query: string;
  focusAreas: string[];
  regions: string[];
}): Promise<FunderOrOpportunityItem[]> {
  const apiKey = process.env.CANDID_API_KEY?.trim();
  if (!apiKey) return [];

  const searchTerms =
    [params.query.trim(), ...params.focusAreas.slice(0, 2)].filter(Boolean).join(' ') ||
    'international development humanitarian NGO';

  const results: FunderOrOpportunityItem[] = [];

  // Attempt 1: Candid Essentials v3 (Organization / Foundation search)
  try {
    const res = await fetch('https://api.candid.org/essentials/v3', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Subscription-Key': apiKey,
      },
      body: JSON.stringify({
        search_terms: searchTerms,
        from: 0,
        size: 8,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        data?: {
          hits?: Array<{
            organization?: {
              organization_name?: string;
              ein?: string;
              city?: string;
              state?: string;
              country?: string;
              mission?: string;
              website_url?: string;
              ntee_code?: string;
              subsection_code?: string;
              organization_id?: string | number;
            };
          }>;
        };
        hits?: Array<Record<string, any>>;
      };

      const rawHits = data.data?.hits || data.hits || [];
      rawHits.forEach((hit, idx) => {
        const org = hit.organization || hit;
        const name = String(org.organization_name || org.name || '').trim();
        if (!name) return;
        const ein = String(org.ein || 'Candid Verified').trim();
        const location = [org.city, org.state, org.country].filter(Boolean).join(', ') || 'United States';
        const rawSite = String(org.website_url || '').trim();
        const websiteUrl = rawSite
          ? /^https?:\/\//i.test(rawSite)
            ? rawSite
            : `https://${rawSite}`
          : ein && /^\d{2}-?\d{7}$/.test(ein)
          ? `https://www.guidestar.org/profile/${ein.replace(/^(\d{2})(\d{7})$/, '$1-$2')}`
          : 'https://candid.org';

        results.push({
          id: `candid-ess-${org.organization_id || ein || idx}`,
          kind: 'funder',
          ein,
          name,
          funderName: name,
          funderType: 'Private Foundation',
          location,
          regions: params.regions.length > 0 ? params.regions.slice(0, 2) : ['Global'],
          focusAreas:
            params.focusAreas.length > 0 ? params.focusAreas.slice(0, 3) : ['Civil Society & Governance'],
          fundingTypes: ['Project / Restricted Grant', 'Institutional Capacity'],
          minGrant: 25000,
          maxGrant: 500000,
          avgGrant: 150000,
          deadline: null,
          deadlineLabel: 'Candid Verified Profile',
          summary: String(
            org.mission ||
              `Verified nonprofit / grantmaking organization (${ein}) indexed in Candid Essentials (${location}).`
          )
            .trim()
            .slice(0, 320),
          websiteUrl,
          einVerified: Boolean(org.ein),
        });
      });
    } else {
      console.warn(`[Candid Essentials] HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn('[Candid Essentials] Error:', err instanceof Error ? err.message : err);
  }

  // Attempt 2: Candid Grants API v1 (/funders or /transactions) if subscription includes Grants API
  if (results.length === 0) {
    try {
      const url = `https://api.candid.org/grants/v1/transactions?query=${encodeURIComponent(
        searchTerms
      )}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Subscription-Key': apiKey,
        },
        signal: AbortSignal.timeout(12000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          data?: {
            grants?: Array<{
              grant_key?: string;
              funder_name?: string;
              funder_ein?: string;
              funder_city?: string;
              funder_state?: string;
              funder_country?: string;
              grant_description?: string;
              amount_usd?: number;
              year_authorized?: number | string;
              subject_description?: string;
            }>;
          };
        };

        const seen = new Set<string>();
        for (const g of data.data?.grants || []) {
          const funderName = String(g.funder_name || '').trim();
          if (!funderName || seen.has(funderName.toLowerCase())) continue;
          seen.add(funderName.toLowerCase());

          const amt = Number(g.amount_usd) || 100000;
          const location =
            [g.funder_city, g.funder_state, g.funder_country].filter(Boolean).join(', ') || 'Global';
          results.push({
            id: `candid-grant-${g.grant_key || seen.size}`,
            kind: 'funder',
            ein: String(g.funder_ein || 'Candid Grants').trim(),
            name: funderName,
            funderName,
            funderType: 'Private Foundation',
            location,
            regions: params.regions.length > 0 ? params.regions.slice(0, 2) : ['Global'],
            focusAreas:
              params.focusAreas.length > 0 ? params.focusAreas.slice(0, 3) : ['Social & Economic Justice'],
            fundingTypes: ['Project / Restricted Grant'],
            minGrant: Math.max(5000, Math.round(amt * 0.4)),
            maxGrant: Math.max(25000, Math.round(amt * 1.5)),
            avgGrant: Math.max(15000, amt),
            deadline: null,
            deadlineLabel: g.year_authorized ? `Recent Grant (${g.year_authorized})` : 'Active Grantmaker',
            summary: String(
              g.grant_description ||
                g.subject_description ||
                `Institutional grantmaker recorded in Candid Grants API (${location}).`
            )
              .trim()
              .slice(0, 320),
            websiteUrl: 'https://candid.org',
            einVerified: Boolean(g.funder_ein),
          });
          if (results.length >= 8) break;
        }
      }
    } catch (err) {
      console.warn('[Candid Grants] Error:', err instanceof Error ? err.message : err);
    }
  }

  return results;
}

export async function testCandidKey(): Promise<{
  envVar: string;
  provider: string;
  status: 'ok' | 'quota_exceeded' | 'error';
  message: string;
}> {
  const apiKey = process.env.CANDID_API_KEY?.trim();
  if (!apiKey) {
    return {
      envVar: 'CANDID_API_KEY',
      provider: 'Candid Nonprofit & Grants API',
      status: 'error',
      message: 'Not configured.',
    };
  }

  // Probe Essentials v3, Grants v1, and Charity Check (different Candid plans subscribe to different products)
  const probes: Array<{
    name: string;
    run: () => Promise<Response>;
  }> = [
    {
      name: 'Essentials v3',
      run: () =>
        fetch('https://api.candid.org/essentials/v3', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Subscription-Key': apiKey,
          },
          body: JSON.stringify({ search_terms: 'Gates Foundation', from: 0, size: 1 }),
          signal: AbortSignal.timeout(10000),
        }),
    },
    {
      name: 'Grants v1',
      run: () =>
        fetch('https://api.candid.org/grants/v1/summary?query=education', {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Subscription-Key': apiKey,
          },
          signal: AbortSignal.timeout(10000),
        }),
    },
    {
      name: 'Premier v3',
      run: () =>
        fetch('https://api.candid.org/premier/v3/91-1663695', {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Subscription-Key': apiKey,
          },
          signal: AbortSignal.timeout(10000),
        }),
    },
  ];

  let lastStatus = 0;
  let lastBody = '';

  for (const probe of probes) {
    try {
      const res = await probe.run();
      lastStatus = res.status;
      if (res.ok) {
        return {
          envVar: 'CANDID_API_KEY',
          provider: 'Candid Nonprofit & Grants API',
          status: 'ok',
          message: `Connected (${probe.name} active).`,
        };
      }
      if (res.status === 429) {
        return {
          envVar: 'CANDID_API_KEY',
          provider: 'Candid Nonprofit & Grants API',
          status: 'quota_exceeded',
          message: 'Candid API rate limit exceeded (429).',
        };
      }
      lastBody = await res.text().catch(() => '');
    } catch (err) {
      lastBody = err instanceof Error ? err.message : 'Network error';
    }
  }

  return {
    envVar: 'CANDID_API_KEY',
    provider: 'Candid Nonprofit & Grants API',
    status: 'error',
    message:
      lastStatus === 401 || lastStatus === 403
        ? `Subscription-Key rejected or not subscribed to Essentials/Grants/Premier (HTTP ${lastStatus}).`
        : `HTTP ${lastStatus || 'ERR'}${lastBody ? `: ${lastBody.slice(0, 80)}` : ''}`,
  };
}

// ---------------------------------------------------------------------------
// 4. FLEXIBLE SECRET DISCOVERY + MULTI-PROVIDER AI & DOCUMENT INTEGRATIONS
// ---------------------------------------------------------------------------

export interface ResolvedEnvSecret {
  envVar: string;
  value: string;
}

export interface SecretEnvShapeInfo {
  envVar: string;
  normalized: string;
  masked: string;
  length: number;
  shape: string;
}

export function normalizeEnvKeyName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function maskSecretValueSafe(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  if (trimmed.length <= 10) return `${trimmed.slice(0, 2)}...${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 5)}...${trimmed.slice(-4)}`;
}

export function sanitizeSecretTokenValue(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!trimmed) return null;

  // Strip "Bearer " prefix if someone pasted it directly
  if (/^Bearer\s+/i.test(trimmed) && !trimmed.includes('\n')) {
    trimmed = trimmed.replace(/^Bearer\s+/i, '').trim();
  }

  // Extract token from a pasted curl snippet or multi-line usage example
  if (
    /^curl\b/i.test(trimmed) ||
    trimmed.includes('\n') ||
    /\s-(H|X|d)\s/i.test(trimmed) ||
    /\s--header\s/i.test(trimmed)
  ) {
    const cfAigMatch = trimmed.match(/cf-aig-authorization:\s*(?:Bearer\s+)?([A-Za-z0-9._-]{12,})/i);
    if (cfAigMatch?.[1]) return cfAigMatch[1];

    const bearerMatch = trimmed.match(/Authorization:\s*Bearer\s+([A-Za-z0-9._-]{12,})/i);
    if (bearerMatch?.[1] && !bearerMatch[1].startsWith('$')) return bearerMatch[1];

    const headerKeyMatch = trimmed.match(
      /(?:x-api-key|api-key|unstructured-api-key):\s*(?:Bearer\s+)?([A-Za-z0-9._-]{12,})/i
    );
    if (headerKeyMatch?.[1] && !headerKeyMatch[1].startsWith('$')) return headerKeyMatch[1];

    // If a standalone cfut_/sk-/pcsk_/cohere-looking token sits on its own line
    const tokenMatch = trimmed.match(/\b(cfut_[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{16,}|pcsk_[A-Za-z0-9_-]{16,}|AQ\.[A-Za-z0-9._-]{16,}|AIza[A-Za-z0-9_-]{16,})\b/);
    if (tokenMatch?.[1]) return tokenMatch[1];

    return null;
  }

  // Ignore plain URLs stored in env vars (they are endpoints, not secret tokens)
  if (/^https?:\/\//i.test(trimmed)) return null;

  // Reject values with internal spaces or control characters (invalid HTTP header chars)
  if (/[\s\r\n\t]/.test(trimmed)) return null;
  return trimmed;
}

export function findEnvSecretsMatching(
  normalizedSubstrings: string[],
  excludeNormalized: string[] = []
): ResolvedEnvSecret[] {
  const results: ResolvedEnvSecret[] = [];
  const seenValues = new Set<string>();

  for (const [envVar, rawVal] of Object.entries(process.env)) {
    const norm = normalizeEnvKeyName(envVar);
    if (excludeNormalized.some((ex) => norm.includes(ex))) continue;
    if (!normalizedSubstrings.some((sub) => norm.includes(sub))) continue;
    const cleanVal = sanitizeSecretTokenValue(rawVal);
    if (!cleanVal || seenValues.has(cleanVal)) continue;
    seenValues.add(cleanVal);
    results.push({ envVar, value: cleanVal });
  }

  return results;
}

export function extractCloudflareGatewayHintsFromEnv(): {
  gatewayUrl?: string;
  accountId?: string;
  gatewayId?: string;
} {
  for (const [envVar, rawVal] of Object.entries(process.env)) {
    if (!rawVal || typeof rawVal !== 'string') continue;
    const norm = normalizeEnvKeyName(envVar);
    if (!norm.includes('gateway') && !norm.includes('cloudflare') && !norm.includes('curl')) {
      continue;
    }

    const gwMatch = rawVal.match(
      /https:\/\/gateway\.ai\.cloudflare\.com\/v1\/([a-f0-9]{16,64})\/([A-Za-z0-9_-]+)/i
    );
    if (gwMatch) {
      return {
        gatewayUrl: `https://gateway.ai.cloudflare.com/v1/${gwMatch[1]}/${gwMatch[2]}`,
        accountId: gwMatch[1],
        gatewayId: gwMatch[2],
      };
    }

    const acctMatch = rawVal.match(/\/accounts\/([a-f0-9]{16,64})\b/i);
    if (acctMatch) {
      return { accountId: acctMatch[1] };
    }
  }
  return {};
}

export function inspectRelatedEnvShapes(): SecretEnvShapeInfo[] {
  const keywords = [
    'gemini',
    'googleapi',
    'grok',
    'groq',
    'openai',
    'cohere',
    'pinecone',
    'classifier',
    'unstructured',
    'legacy',
    'cloudflare',
    'gateway',
    'aifree',
    'tavily',
    'firecrawl',
    'candid',
  ];
  const out: SecretEnvShapeInfo[] = [];
  for (const [envVar, rawVal] of Object.entries(process.env)) {
    const norm = normalizeEnvKeyName(envVar);
    if (!keywords.some((k) => norm.includes(k))) continue;
    if (norm === 'geminimodel' || norm === 'geminifastmodel') continue;
    const raw = (rawVal || '').trim();
    const clean = sanitizeSecretTokenValue(raw);
    let shape = 'token';
    if (!raw) shape = 'empty';
    else if (/^https?:\/\//i.test(raw)) shape = 'url';
    else if (/^curl\b/i.test(raw) || raw.includes('\n')) shape = clean ? 'curl-with-token' : 'curl-no-token';
    else if (raw.startsWith('cfut_')) shape = 'cfut-cloudflare-token';
    else if (raw.startsWith('AQ.') || raw.startsWith('AIza')) shape = 'google-key';
    else if (raw.startsWith('sk-')) shape = 'sk-key';
    else if (raw.startsWith('pcsk_')) shape = 'pinecone-key';
    else if (/[\s\r\n\t]/.test(raw)) shape = 'whitespace-text';
    else if (/^[a-f0-9]{32}$/i.test(raw)) shape = '32-hex-id';
    else if (/^\d+$/.test(raw)) shape = 'numeric';

    out.push({
      envVar,
      normalized: norm,
      masked: clean ? maskSecretValueSafe(clean) : maskSecretValueSafe(raw),
      length: raw.length,
      shape,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. COHERE RERANK v2 (Semantic Grant Ranking)
// ---------------------------------------------------------------------------

let cohereRerankIdx = 0;

export async function cohereRerankDocuments(params: {
  query: string;
  documents: string[];
  topN?: number;
}): Promise<Array<{ index: number; relevanceScore: number }>> {
  if (!params.query.trim() || params.documents.length === 0) return [];
  const cohereSecrets = findEnvSecretsMatching(['cohere']);
  if (cohereSecrets.length === 0) return [];

  const start = cohereRerankIdx % cohereSecrets.length;
  cohereRerankIdx = (cohereRerankIdx + 1) % cohereSecrets.length;
  const orderedSecrets = [
    ...cohereSecrets.slice(start),
    ...cohereSecrets.slice(0, start),
  ];

  for (const secret of orderedSecrets) {
    try {
      const res = await fetch('https://api.cohere.com/v2/rerank', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret.value}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'rerank-v3.5',
          query: params.query.slice(0, 1000),
          documents: params.documents.slice(0, 40).map((d) => d.slice(0, 1500)),
          top_n: Math.min(params.topN ?? params.documents.length, params.documents.length),
        }),
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ index: number; relevance_score: number }>;
        };
        if (Array.isArray(data.results)) {
          return data.results.map((r) => ({
            index: r.index,
            relevanceScore: Number(r.relevance_score) || 0,
          }));
        }
      }
    } catch {
      // try next Cohere key
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// 6. PINECONE RERANK & INDEX DISCOVERY
// ---------------------------------------------------------------------------

export async function pineconeRerankDocuments(params: {
  query: string;
  documents: string[];
  topN?: number;
}): Promise<Array<{ index: number; score: number }>> {
  if (!params.query.trim() || params.documents.length === 0) return [];
  const pineconeSecrets = findEnvSecretsMatching(['pinecone']);
  if (pineconeSecrets.length === 0) return [];

  for (const secret of pineconeSecrets) {
    try {
      const res = await fetch('https://api.pinecone.io/rerank', {
        method: 'POST',
        headers: {
          'Api-Key': secret.value,
          'X-Pinecone-API-Version': '2025-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'bge-reranker-v2-m3',
          query: params.query.slice(0, 1000),
          documents: params.documents.slice(0, 40).map((d) => ({ text: d.slice(0, 1500) })),
          top_n: Math.min(params.topN ?? params.documents.length, params.documents.length),
          return_documents: false,
        }),
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          data?: Array<{ index: number; score: number }>;
        };
        if (Array.isArray(data.data)) {
          return data.data.map((r) => ({
            index: r.index,
            score: Number(r.score) || 0,
          }));
        }
      }
    } catch {
      // non-fatal
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// 7. UNSTRUCTURED DOCUMENT & TABLE PARTITIONING (Legacy + App endpoints)
// ---------------------------------------------------------------------------

function getUnstructuredCandidateSecrets(): ResolvedEnvSecret[] {
  const direct = findEnvSecretsMatching(['unstructured']);
  const legacy = findEnvSecretsMatching(['legacy']).filter(
    (item) =>
      !/^(AQ\.|AIza|sk-|cfut_|pcsk_)/i.test(item.value)
  );
  const combined = [...direct, ...legacy];
  const seen = new Set<string>();
  return combined.filter((s) => {
    if (seen.has(s.value)) return false;
    seen.add(s.value);
    return true;
  });
}

function getUnstructuredPartitionEndpoints(): string[] {
  const custom = process.env.UNSTRUCTURED_API_URL?.trim();
  const base = [
    'https://api.unstructured.io/general/v0/general',
    'https://api.unstructuredapp.io/general/v0/general',
  ];
  return custom ? [custom, ...base] : base;
}

export async function unstructuredPartitionDocument(params: {
  fileName: string;
  buffer: Buffer;
  mimeType?: string;
}): Promise<string> {
  const secrets = getUnstructuredCandidateSecrets();
  if (secrets.length === 0) return '';

  for (const secret of secrets) {
    for (const endpoint of getUnstructuredPartitionEndpoints()) {
      try {
        const form = new FormData();
        const blob = new Blob([new Uint8Array(params.buffer)], {
          type: params.mimeType || 'application/octet-stream',
        });
        form.append('files', blob, params.fileName);
        form.append('strategy', 'auto');
        form.append('pdf_infer_table_structure', 'true');

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'unstructured-api-key': secret.value,
            Accept: 'application/json',
          },
          body: form,
          signal: AbortSignal.timeout(22_000),
        });

        if (res.ok) {
          const elements = (await res.json()) as Array<{
            type?: string;
            text?: string;
            metadata?: { text_as_html?: string };
          }>;
          if (Array.isArray(elements) && elements.length > 0) {
            const textParts = elements
              .map((el) => {
                if (el.type === 'Table' && el.metadata?.text_as_html) {
                  return el.metadata.text_as_html
                    .replace(/<\/tr>/gi, '\n')
                    .replace(/<\/t[dh]>/gi, ' | ')
                    .replace(/<[^>]+>/g, '')
                    .replace(/\s+\|\s+/g, ' | ')
                    .trim();
                }
                return (el.text || '').trim();
              })
              .filter(Boolean);
            const combined = textParts.join('\n\n').trim();
            if (combined.length > 20) {
              return combined;
            }
          }
        }
      } catch (err) {
        console.warn('[Unstructured API] Extraction notice:', err instanceof Error ? err.message : err);
      }
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// 8. CLASSIFIER.DEV SECTOR / GRANT CLASSIFICATION
// ---------------------------------------------------------------------------

export async function classifyTextWithClassifierDev(params: {
  text: string;
  labels: string[];
}): Promise<Array<{ label: string; score: number }>> {
  const secrets = findEnvSecretsMatching(['classifier']);
  if (secrets.length === 0 || !params.text.trim() || params.labels.length === 0) return [];

  const endpoints = [
    'https://classifier.dev/v1/classify',
    'https://api.classifier.dev/v1/classify',
  ];

  for (const secret of secrets) {
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secret.value}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            inputs: [params.text.slice(0, 2000)],
            labels: params.labels.slice(0, 12),
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) {
          const data = (await res.json()) as any;
          if (Array.isArray(data)) {
            const first = data[0];
            if (first?.labels && first?.scores) {
              return first.labels.map((l: string, idx: number) => ({
                label: l,
                score: Number(first.scores[idx]) || 0,
              }));
            }
          }
          if (Array.isArray(data?.results)) return data.results;
          if (Array.isArray(data?.predictions)) return data.predictions;
          if (data?.labels && data?.scores) {
            return data.labels.map((l: string, idx: number) => ({
              label: l,
              score: Number(data.scores[idx]) || 0,
            }));
          }
        }
      } catch {
        // try next endpoint
      }
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// 9. HEALTH PROBES FOR NEWLY CONFIGURED PROVIDERS
// ---------------------------------------------------------------------------

export interface ProviderTestResult {
  envVar: string;
  provider: string;
  status: 'ok' | 'quota_exceeded' | 'error';
  message: string;
}

export async function testCohereKeyItem(envVar: string, apiKey: string): Promise<ProviderTestResult> {
  try {
    const res = await fetch('https://api.cohere.com/v2/models?page_size=1', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      return {
        envVar,
        provider: 'Cohere (Rerank + LLM Backup)',
        status: 'ok',
        message: 'Connected & active for semantic search reranking and generation.',
      };
    }
    if (res.status === 429) {
      return { envVar, provider: 'Cohere', status: 'quota_exceeded', message: 'Rate limit exceeded (429).' };
    }
    return { envVar, provider: 'Cohere', status: 'error', message: `HTTP ${res.status}` };
  } catch (err) {
    return {
      envVar,
      provider: 'Cohere',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

export async function testPineconeKeyItem(envVar: string, apiKey: string): Promise<ProviderTestResult> {
  try {
    const res = await fetch('https://api.pinecone.io/indexes', {
      method: 'GET',
      headers: {
        'Api-Key': apiKey,
        'X-Pinecone-API-Version': '2025-01',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { indexes?: Array<{ name: string }> };
      const count = Array.isArray(data.indexes) ? data.indexes.length : 0;
      return {
        envVar,
        provider: 'Pinecone (Vector & Rerank)',
        status: 'ok',
        message: `Connected (${count} index${count === 1 ? '' : 'es'}, inference reranker ready).`,
      };
    }
    if (res.status === 429) {
      return { envVar, provider: 'Pinecone', status: 'quota_exceeded', message: 'Quota exceeded (429).' };
    }
    return { envVar, provider: 'Pinecone', status: 'error', message: `HTTP ${res.status}` };
  } catch (err) {
    return {
      envVar,
      provider: 'Pinecone',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

export async function testUnstructuredKeyItem(envVar: string, apiKey: string): Promise<ProviderTestResult> {
  let lastStatus = 0;
  let lastMsg = '';

  // 1. Try both partition endpoints (legacy api.unstructured.io and api.unstructuredapp.io)
  for (const endpoint of getUnstructuredPartitionEndpoints()) {
    try {
      const form = new FormData();
      form.append('files', new Blob(['GrantCompass health check'], { type: 'text/plain' }), 'ping.txt');
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'unstructured-api-key': apiKey,
          Accept: 'application/json',
        },
        body: form,
        signal: AbortSignal.timeout(8000),
      });
      lastStatus = res.status;
      if (res.ok) {
        return {
          envVar,
          provider: 'Unstructured (PDF/Table Extraction)',
          status: 'ok',
          message: `Connected via ${new URL(endpoint).hostname} & active for complex PDF/table parsing.`,
        };
      }
      if (res.status === 429) {
        return { envVar, provider: 'Unstructured', status: 'quota_exceeded', message: 'Rate limit exceeded (429).' };
      }
    } catch (err) {
      lastMsg = err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.';
    }
  }

  // 2. Also check newer Unstructured Platform API (platform.unstructuredapp.io/api/v1/workflows)
  try {
    const platRes = await fetch('https://platform.unstructuredapp.io/api/v1/workflows', {
      method: 'GET',
      headers: {
        'unstructured-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (platRes.ok) {
      return {
        envVar,
        provider: 'Unstructured Platform API',
        status: 'ok',
        message: 'Connected via platform.unstructuredapp.io.',
      };
    }
    if (!lastStatus) lastStatus = platRes.status;
  } catch {
    // ignore
  }

  return {
    envVar,
    provider: 'Unstructured',
    status: 'error',
    message: lastStatus ? `HTTP ${lastStatus}` : lastMsg || 'Connection failed.',
  };
}

export async function testOpenAiKeyItem(envVar: string, apiKey: string): Promise<ProviderTestResult> {
  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      return {
        envVar,
        provider: 'OpenAI (GPT Backup)',
        status: 'ok',
        message: 'Connected & ready for fast fallback generation.',
      };
    }
    if (res.status === 429) {
      return { envVar, provider: 'OpenAI', status: 'quota_exceeded', message: 'Quota/rate limit exceeded (429).' };
    }
    return { envVar, provider: 'OpenAI', status: 'error', message: `HTTP ${res.status}` };
  } catch (err) {
    return {
      envVar,
      provider: 'OpenAI',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

export async function testCloudflareTokenItem(envVar: string, token: string): Promise<ProviderTestResult> {
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/user/tokens/verify', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      // Also check if Workers AI / Accounts access is active
      let extra = '';
      try {
        const acctRes = await fetch('https://api.cloudflare.com/client/v4/accounts?per_page=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(5000),
        });
        if (acctRes.ok) {
          const acctData = (await acctRes.json().catch(() => ({}))) as {
            result?: Array<{ id?: string; name?: string }>;
          };
          if (acctData.result?.[0]?.id) {
            extra = ' (Workers AI account linked)';
          }
        }
      } catch {
        // non-fatal
      }
      return {
        envVar,
        provider: 'Cloudflare API / Workers AI',
        status: 'ok',
        message: `Cloudflare token verified & active${extra}.`,
      };
    }
    return { envVar, provider: 'Cloudflare', status: 'error', message: `HTTP ${res.status}` };
  } catch (err) {
    return {
      envVar,
      provider: 'Cloudflare',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

export async function testAiGatewayKeyItem(envVar: string, token: string): Promise<ProviderTestResult> {
  // Cloudflare tokens (cfut_...) or tokens accompanied by Cloudflare gateway hints verify against Cloudflare
  if (token.startsWith('cfut_')) {
    const cfRes = await testCloudflareTokenItem(envVar, token);
    if (cfRes.status === 'ok') {
      return {
        ...cfRes,
        provider: 'Cloudflare AI Gateway',
        message: 'Cloudflare AI Gateway token verified & active.',
      };
    }
    // Try direct gateway test if URL hints are available
    const hints = extractCloudflareGatewayHintsFromEnv();
    if (hints.gatewayUrl) {
      try {
        const gwRes = await fetch(`${hints.gatewayUrl}/compat/models`, {
          method: 'GET',
          headers: { 'cf-aig-authorization': `Bearer ${token}` },
          signal: AbortSignal.timeout(6000),
        });
        if (gwRes.ok) {
          return {
            envVar,
            provider: 'Cloudflare AI Gateway',
            status: 'ok',
            message: 'Cloudflare AI Gateway endpoint connected.',
          };
        }
      } catch {
        // ignore
      }
    }
    return cfRes;
  }

  try {
    const res = await fetch('https://ai-gateway.vercel.sh/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      return {
        envVar,
        provider: 'AI Gateway',
        status: 'ok',
        message: 'Connected & ready for routed inference.',
      };
    }
    if (res.status === 429) {
      return { envVar, provider: 'AI Gateway', status: 'quota_exceeded', message: 'Rate limit exceeded (429).' };
    }
    return { envVar, provider: 'AI Gateway', status: 'error', message: `HTTP ${res.status}` };
  } catch (err) {
    return {
      envVar,
      provider: 'AI Gateway',
      status: 'error',
      message: err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.',
    };
  }
}

export async function testClassifierDevKeyItem(envVar: string, token: string): Promise<ProviderTestResult> {
  const endpoints = [
    'https://classifier.dev/v1/classify',
    'https://api.classifier.dev/v1/classify',
  ];
  let lastStatus = 0;
  let lastMsg = '';

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: ['Clean water and sanitation grant for rural schools.'],
          labels: ['WASH & Clean Water', 'Education'],
        }),
        signal: AbortSignal.timeout(7000),
      });
      lastStatus = res.status;
      if (res.ok) {
        return {
          envVar,
          provider: 'Classifier.dev',
          status: 'ok',
          message: 'Connected & active for grant sector classification.',
        };
      }
      if (res.status === 429) {
        return { envVar, provider: 'Classifier.dev', status: 'quota_exceeded', message: 'Rate limit exceeded (429).' };
      }
    } catch (err) {
      lastMsg = err instanceof Error ? err.message.slice(0, 90) : 'Connection failed.';
    }
  }

  return {
    envVar,
    provider: 'Classifier.dev',
    status: 'error',
    message: lastStatus ? `HTTP ${lastStatus}` : lastMsg || 'Connection failed.',
  };
}


