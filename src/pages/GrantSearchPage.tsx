import React, { useCallback, useEffect, useRef, useState } from 'react';
import { readApiResponse } from '../lib/apiResponse';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  Crosshair,
  FileSpreadsheet,
  Globe,
  PenTool,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AiToolkitPanel } from '../components/AiToolkitPanel';
import { HelpTooltip } from '../components/HelpTooltip';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import {
  DEADLINE_WINDOWS,
  FunderOrOpportunityItem,
  SearchResponse,
} from '../types/ngo';
import { useAuth } from '../contexts/AuthContext';
import { parseGrantsSpreadsheet } from '../utils/fileExports';

interface GrantSearchPageProps {
  pipelineIds: Set<string>;
  onTogglePipelineOptimistic: (item: FunderOrOpportunityItem) => Promise<void>;
  onOpenInWriter: (item: FunderOrOpportunityItem) => Promise<void>;
  onOpenFit: (itemId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onNavigate?: (page: 'profile' | 'search' | 'writer' | 'dashboard' | 'owner') => void;
}

interface UrlSearchState {
  q: string;
  focus: string[];
  funderType: string[];
  region: string[];
  country: string[];
  grantSize: string[];
  deadline: string[];
  sort: string;
  tab: 'funders' | 'opportunities';
  page: number;
}


const WORLD_COUNTRY_CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW`;
const countryDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
const WORLD_COUNTRY_OPTIONS = WORLD_COUNTRY_CODES.split(' ').map((code) => {
  const label = countryDisplayNames.of(code) || code;
  return { value: label, label };
}).sort((a, b) => a.label.localeCompare(b.label));

const SORT_OPTIONS = [
  { value: 'best_match', label: 'Best Match (Relevance + Org Fit)' },
  { value: 'grant_high', label: 'Grant Size: High to Low' },
  { value: 'grant_low', label: 'Grant Size: Low to High' },
  { value: 'deadline_soon', label: 'Nearest Deadline' },
  { value: 'deadline_late', label: 'Latest Deadline' },
  { value: 'fit_high', label: 'Fit: High to Low' },
  { value: 'fit_low', label: 'Fit: Low to High' },
  { value: 'name_asc', label: 'Alphabetical (A–Z)' },
];

function parseUrlSearchState(): UrlSearchState {
  const params = new URLSearchParams(window.location.search);
  const split = (key: string) =>
    (params.get(key) || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return {
    q: params.get('q') || '',
    focus: split('focus'),
    funderType: split('funderType'),
    region: split('region'),
    country: split('country'),
    grantSize: split('grantSize'),
    deadline: split('deadline'),
    sort: params.get('sort') || '',
    tab: 'opportunities',
    page: Math.max(1, Number(params.get('page') || 1)),
  };
}

function writeUrlSearchState(state: UrlSearchState): void {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.focus.length > 0) params.set('focus', state.focus.join(','));
  if (state.funderType.length > 0) params.set('funderType', state.funderType.join(','));
  if (state.region.length > 0) params.set('region', state.region.join(','));
  if (state.country.length > 0) params.set('country', state.country.join(','));
  if (state.grantSize.length > 0) params.set('grantSize', state.grantSize.join(','));
  if (state.deadline.length > 0) params.set('deadline', state.deadline.join(','));
  if (state.sort) params.set('sort', state.sort);
  params.set('tab', 'opportunities');
  if (state.page > 1) params.set('page', String(state.page));

  const newUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, '', newUrl);
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="bg-amber-200/70 text-slate-950 px-0.5 rounded-sm">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const GrantSearchPage: React.FC<GrantSearchPageProps> = ({
  pipelineIds,
  onTogglePipelineOptimistic,
  onOpenInWriter,
  onOpenFit,
  onNotify,
  onNavigate,
}) => {
  const { authFetch } = useAuth();
  const [urlState, setUrlState] = useState<UrlSearchState>(() => parseUrlSearchState());
  const [searchInput, setSearchInput] = useState<string>(() => parseUrlSearchState().q);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [items, setItems] = useState<FunderOrOpportunityItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [lastAnalyticsId, setLastAnalyticsId] = useState<string | null>(null);
  const [selectedOpportunity, setSelectedOpportunity] = useState<FunderOrOpportunityItem | null>(null);

  // Grant Ad link AI read
  const [adLinkInput, setAdLinkInput] = useState('');
  const [aiReadingAd, setAiReadingAd] = useState(false);

  const handleAiReadAd = async () => {
    const rawLink = adLinkInput.trim();
    if (!rawLink) {
      onNotify('Please paste a grant advertisement web link first.', 'error');
      return;
    }
    setAiReadingAd(true);
    try {
      const res = await authFetch('/api/search/internet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: rawLink }),
      });
      const json = await readApiResponse(res);
      if (json.items && json.items.length > 0) {
        const normalizedItems: FunderOrOpportunityItem[] = json.items.map(
          (item: FunderOrOpportunityItem) => ({
            ...item,
            websiteUrl: item.websiteUrl || rawLink,
          })
        );
        setInternetResults(normalizedItems);
        onNotify('AI read grant advertisement link. Click Save beside the grant to save it into your pipeline table.', 'success');
      } else {
        onNotify('AI read link, but no structured grant opportunity was extracted.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI read failed.', 'error');
    } finally {
      setAiReadingAd(false);
      setAdLinkInput('');
    }
  };

  // Import Excel/CSV & Internet Search state
  const [importedDrafts, setImportedDrafts] = useState<Partial<FunderOrOpportunityItem>[]>([]);
  const [savingImported, setSavingImported] = useState(false);
  const [internetResults, setInternetResults] = useState<FunderOrOpportunityItem[]>([]);
  const [internetSources, setInternetSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [savingWeb, setSavingWeb] = useState(false);
  const [selectedImportActions, setSelectedImportActions] = useState<string[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultRefs = useRef<Array<HTMLElement | null>>([]);

  // Back/forward navigation restores URL state
  useEffect(() => {
    const onPop = () => {
      const next = parseUrlSearchState();
      setUrlState(next);
      setSearchInput(next.q);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // 250ms debounce for typing q -> URL replace
  useEffect(() => {
    const timer = setTimeout(() => {
      setUrlState((prev) => {
        if (prev.q === searchInput) return prev;
        const next = { ...prev, q: searchInput, page: 1 };
        writeUrlSearchState(next);
        return next;
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const updateState = useCallback((patch: Partial<UrlSearchState>) => {
    setUrlState((prev) => {
      const next: UrlSearchState = {
        ...prev,
        ...patch,
        page: patch.page !== undefined ? patch.page : 1,
      };
      writeUrlSearchState(next);
      return next;
    });
  }, []);

  const fetchResults = useCallback(
    async (state: UrlSearchState, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (state.q.trim()) params.set('q', state.q.trim());
        if (state.focus.length) params.set('focus', state.focus.join(','));
        if (state.funderType.length) params.set('funderType', state.funderType.join(','));
        if (state.region.length) params.set('region', state.region.join(','));
        if (state.country.length) params.set('country', state.country.join(','));
        if (state.grantSize.length) params.set('grantSize', state.grantSize.join(','));
        if (state.deadline.length) params.set('deadline', state.deadline.join(','));
        params.set('sort', state.sort);
        params.set('tab', state.tab);
        params.set('page', String(state.page));
        params.set('limit', '12');

        const res = await authFetch(`/api/search?${params.toString()}`);
        const json = (await res.json()) as SearchResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Search request failed');

        setData(json);
        setItems((prev) => (append ? [...prev, ...json.items] : json.items));

        // Instrument search query
        if (!append) {
          authFetch('/api/analytics/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: state.q.trim(),
              termLength: state.q.trim().length,
              filters: {
                focus: state.focus,
                funderType: state.funderType,
                region: state.region,
                country: state.country,
                grantSize: state.grantSize,
                deadline: state.deadline,
              },
              resultCount: json.total,
              firstResultOpened: false,
              tab: state.tab,
            }),
          })
            .then((r) => r.json())
            .then((a) => {
              if (a?.id) setLastAnalyticsId(a.id);
            })
            .catch(() => {});
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach search service.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [authFetch]
  );

  useEffect(() => {
    fetchResults(urlState, urlState.page > 1);
  }, [urlState, fetchResults]);

  // Keyboard support: `/` focuses search, `Escape` clears, ArrowUp/ArrowDown navigates results
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;

      if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (document.activeElement === searchInputRef.current) {
          setSearchInput('');
          searchInputRef.current?.blur();
        }
        setActiveIndex(-1);
      } else if (e.key === 'ArrowDown' && !isInput && items.length > 0) {
        e.preventDefault();
        const nextIdx = Math.min(items.length - 1, activeIndex + 1);
        setActiveIndex(nextIdx);
        resultRefs.current[nextIdx]?.focus();
      } else if (e.key === 'ArrowUp' && !isInput && items.length > 0) {
        e.preventDefault();
        const prevIdx = Math.max(0, activeIndex - 1);
        setActiveIndex(prevIdx);
        resultRefs.current[prevIdx]?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length, activeIndex]);

  const markFirstResultOpened = () => {
    if (lastAnalyticsId) {
      authFetch(`/api/analytics/search/${lastAnalyticsId}/opened`, { method: 'PATCH' }).catch(
        () => {}
      );
    }
  };

  const resetAllFilters = () => {
    setSearchInput('');
    updateState({
      q: '',
      focus: [],
      funderType: [],
      region: [],
      country: [],
      grantSize: [],
      deadline: [],
      sort: '',
      page: 1,
    });
  };

  const handleExcelCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseGrantsSpreadsheet(file);
      if (parsed.length === 0) {
        onNotify('No rows detected in uploaded spreadsheet.', 'error');
        return;
      }
      setImportedDrafts(parsed);
      onNotify(`Parsed ${parsed.length} grant records from ${file.name}. Review and click Save All Imported Grants.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to parse spreadsheet.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveAllImported = async () => {
    if (importedDrafts.length === 0) return;
    setSavingImported(true);
    try {
      const res = await authFetch('/api/grants/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: importedDrafts }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk save failed');
      onNotify(`Saved ${json.savedCount} imported grants to searchable catalog.`, 'success');
      setImportedDrafts([]);
      updateState({ tab: 'opportunities', page: 1 });
      fetchResults({ ...urlState, tab: 'opportunities', page: 1 }, false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save imported grants.', 'error');
    } finally {
      setSavingImported(false);
    }
  };

  const handleInternetSearch = async () => {
    setSearchingWeb(true);
    try {
      const res = await authFetch('/api/search/internet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: urlState.q || searchInput || 'NGO grant opportunities',
          focusAreas: urlState.focus,
          regions: urlState.region,
        }),
      });
      const json = await readApiResponse(res);
      setInternetResults(json.items || []);
      setInternetSources(json.sources || []);
      onNotify(`Found ${json.items?.length || 0} live grant calls from the internet.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Internet search failed.', 'error');
    } finally {
      setSearchingWeb(false);
    }
  };

  const handleSaveInternetResults = async () => {
    if (internetResults.length === 0) return;
    setSavingWeb(true);
    try {
      const res = await authFetch('/api/grants/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: internetResults }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save web grants');
      onNotify(`Saved ${json.savedCount} internet-discovered grants into catalog.`, 'success');
      setInternetResults([]);
      updateState({ tab: 'opportunities', page: 1 });
      fetchResults({ ...urlState, tab: 'opportunities', page: 1 }, false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save web grants.', 'error');
    } finally {
      setSavingWeb(false);
    }
  };

  const toggleColumnSort = (ascending: string, descending: string) => {
    updateState({ sort: urlState.sort === ascending ? descending : ascending });
  };

  const hasActiveFilters =
    Boolean(urlState.q.trim()) ||
    urlState.focus.length > 0 ||
    urlState.funderType.length > 0 ||
    urlState.region.length > 0 ||
    urlState.country.length > 0 ||
    urlState.grantSize.length > 0 ||
    urlState.deadline.length > 0;

  return (
    <div className="max-w-[1320px] mx-auto px-6 py-6 space-y-5">
      {/* Header & Discovery Tools */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Funder &amp; Grant Opportunity Search
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              URL-synced server search ranked by query relevance and live fit against your Organization Profile. Press{' '}
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-100 border border-slate-300 rounded">
                /
              </kbd>{' '}
              to search, arrow keys to navigate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelCsvImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-700" />
              Import Grants (Excel / CSV)
            </button>

            {importedDrafts.length > 0 && (
              <button
                type="button"
                onClick={handleSaveAllImported}
                disabled={savingImported}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {savingImported
                  ? 'Saving...'
                  : `Save All Imported Grants (${importedDrafts.length})`}
              </button>
            )}

            <button
              type="button"
              onClick={handleInternetSearch}
              disabled={searchingWeb}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Globe className="w-3.5 h-3.5" />
              {searchingWeb ? 'Searching Google...' : 'Search Web (Google Search)'}
            </button>
          </div>
        </div>

        {/* Grant Advertisement Web Link & AI Read */}
        <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              Grant Advertisement Web Link
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={adLinkInput}
                onChange={(e) => setAdLinkInput(e.target.value)}
                placeholder="Paste grant advertisement web link here..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleAiReadAd}
            disabled={aiReadingAd}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiReadingAd ? 'AI Reading...' : 'AI read'}
          </button>
        </div>

        {/* Search Bar + Multi-Select Dropdown Controls */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6">
              <div className="flex items-center gap-1.5 mb-0.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Keyword Query
                </label>
                <HelpTooltip
                  label="Keyword Query"
                  text="Enter funder names, IRS EINs, countries, sectors, or project themes (e.g., WASH East Africa or 95-1644052). Press / anywhere to focus."
                />
              </div>
              <p className="text-[11px] text-slate-500 mb-1">
                Matches across funder name, grant title, location, controlled focus areas, and summary.
              </p>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search funders, EINs, sectors, or Alameda County / East Africa..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="md:col-span-3">
              <MultiSelectDropdown
                label="Sort Results"
                instruction="Choose ranking or deadline priority."
                helpText="Order results by Org Profile fit + keyword match, award size ceiling, nearest deadline, or alphabetical name."
                options={SORT_OPTIONS}
                selected={urlState.sort ? [urlState.sort] : []}
                onChange={(val) => updateState({ sort: val[0] || '' })}
                multiple={false}
                compact
              />
            </div>

            <div className="md:col-span-3">
              <MultiSelectDropdown
                label="Quick Search Presets"
                instruction="Multi-select preset filters or clear all."
                helpText="Apply one-click filter presets aligned to your organization sectors, regions, or urgent 30-day deadlines."
                options={[
                  { value: 'org_sectors', label: 'Match My Org Sectors' },
                  { value: 'org_regions', label: 'Match My Org Regions' },
                  { value: 'urgent_deadlines', label: 'Due Within 30 Days' },
                ]}
                selected={selectedImportActions}
                onChange={(vals) => {
                  setSelectedImportActions(vals);
                  const patch: Partial<UrlSearchState> = {};
                  if (vals.includes('urgent_deadlines')) patch.deadline = ['14d', '30d'];
                  if (vals.includes('org_sectors')) patch.focus = ['WASH & Clean Water', 'Youth Development'];
                  if (vals.includes('org_regions')) patch.region = ['East Africa', 'Alameda County, CA'];
                  updateState(patch);
                }}
                compact
              />
            </div>
          </div>

          {/* Live Data-Derived Multi-Select Facet Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 pt-1">
            <MultiSelectDropdown
              label="Focus Area"
              instruction="Live facets (0-count hidden)"
              helpText="Filter funders and grant calls by canonical thematic sectors (only sectors with matching results are shown)."
              placeholder="All focus areas"
              options={(data?.facets.focusAreas || []).map((f) => ({
                value: f.value,
                label: `${f.label} · ${f.count}`,
                count: f.count,
              }))}
              selected={urlState.focus}
              onChange={(val) => updateState({ focus: val })}
              compact
            />

            <MultiSelectDropdown
              label="Funder Type"
              instruction="Filter by institution type"
              helpText="Narrow results by donor entity type such as Private Foundation, Bilateral Agency, UN Agency, or Corporate."
              placeholder="All funder types"
              options={(data?.facets.funderTypes || []).map((f) => ({
                value: f.value,
                label: `${f.label} · ${f.count}`,
                count: f.count,
              }))}
              selected={urlState.funderType}
              onChange={(val) => updateState({ funderType: val })}
              compact
            />

            <MultiSelectDropdown
              label="Region"
              instruction="Target geography"
              helpText="Filter by eligible target geography where funded projects can be implemented."
              placeholder="All regions"
              options={(data?.facets.regions || []).map((f) => ({
                value: f.value,
                label: `${f.label} · ${f.count}`,
                count: f.count,
              }))}
              selected={urlState.region}
              onChange={(val) => updateState({ region: val })}
              compact
            />


            <MultiSelectDropdown
              label="Country"
              instruction="Filter by country or eligible geography"
              helpText="Choose one or more countries. Records match when the country is named in their location, regions, or grant summary; worldwide records remain eligible across selections."
              placeholder="All countries"
              options={WORLD_COUNTRY_OPTIONS}
              selected={urlState.country}
              onChange={(val) => updateState({ country: val })}
              compact
            />

            <MultiSelectDropdown
              label="Grant Size Range"
              instruction="Award absorption range"
              helpText="Filter opportunities by minimum and maximum single-award funding bracket."
              placeholder="Any grant size"
              options={(data?.facets.grantSizes || []).map((f) => ({
                value: f.value,
                label: `${f.label} · ${f.count}`,
                count: f.count,
              }))}
              selected={urlState.grantSize}
              onChange={(val) => updateState({ grantSize: val })}
              compact
            />

            <MultiSelectDropdown
              label="Deadline Window"
              instruction="Submission window"
              helpText="Filter open calls by upcoming submission cutoff window (14 days, 30 days, 90 days, or rolling)."
              placeholder="Any deadline"
              options={DEADLINE_WINDOWS.map((d) => ({ value: d.id, label: d.label }))}
              selected={urlState.deadline}
              onChange={(val) => updateState({ deadline: val })}
              compact
            />
          </div>
        </div>
      </div>

      {/* AI Toolkit: smart search & match, document analysis, deep research */}
      <AiToolkitPanel
        pipelineIds={pipelineIds}
        onTogglePipelineOptimistic={onTogglePipelineOptimistic}
        onOpenInWriter={onOpenInWriter}
        onNotify={onNotify}
        initialQuery={urlState.q}
      />

      {/* Imported Spreadsheet Preview Banner */}
      {importedDrafts.length > 0 && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-emerald-950">
              {importedDrafts.length} Imported Grant Records Ready to Save
            </h3>
            <p className="text-xs text-emerald-800 mt-0.5">
              Preview: {importedDrafts.slice(0, 3).map((d) => d.name).join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportedDrafts([])}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSaveAllImported}
              disabled={savingImported}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
            >
              Save All Imported Grants
            </button>
          </div>
        </div>
      )}

      {/* Internet Search Results Drawer */}
      {internetResults.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-700" />
                Live Internet Grant Search Results ({internetResults.length})
              </h2>
              <p className="text-xs text-slate-500">
                Retrieved via Google Search grounding. Save into your local catalog or open directly in the Proposal Writer.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInternetResults([])}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleSaveInternetResults}
                disabled={savingWeb}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
              >
                {savingWeb ? 'Saving...' : 'Save All to Catalog'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {internetResults.map((item) => (
              <div key={item.id} className="p-3.5 border border-slate-200 rounded-md space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{item.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.funderName} · {item.funderType} · {item.deadlineLabel}
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-emerald-800 shrink-0">
                    {item.fitScore}% Fit
                  </span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-2">{item.summary}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-mono tabular-nums text-slate-700">
                    ${item.minGrant.toLocaleString()} – ${item.maxGrant.toLocaleString()}
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={item.websiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-slate-600 hover:text-slate-900 underline"
                    >
                      Source
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenInWriter(item)}
                      className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800"
                    >
                      Open in Writer
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePipelineOptimistic(item)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded border inline-flex items-center gap-1 ${
                        pipelineIds.has(item.id)
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-emerald-800 text-white border-emerald-800 hover:bg-emerald-900'
                      }`}
                    >
                      <Bookmark className="w-3 h-3" />
                      {pipelineIds.has(item.id) ? 'Saved' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {internetSources.length > 0 && (
            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
              <span className="font-semibold text-slate-600">Grounded Web Sources:</span>
              {internetSources.slice(0, 6).map((s, i) => (
                <a
                  key={i}
                  href={s.uri}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline text-emerald-800"
                >
                  {s.title}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Header for Results */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-950">Open Grant Opportunities</h2>
        </div>

        <div className="flex items-center gap-4">
          <div
            aria-live="polite"
            className="text-xs font-mono tabular-nums text-slate-600"
          >
            {loading
              ? 'Searching catalog...'
              : data
              ? `${data.total} of ${data.catalogTotal} ${
                  urlState.tab === 'funders' ? 'funders' : 'opportunities'
                }`
              : ''}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs font-medium text-emerald-800 hover:underline flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Reset filters
            </button>
          )}
        </div>
      </div>

      {/* State 1: Error State with Retry */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-red-900">Search Error</h3>
              <p className="text-xs text-red-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchResults(urlState, false)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 whitespace-nowrap"
          >
            Retry Search
          </button>
        </div>
      )}

      {/* State 2: Skeleton Loading Shaped Like Real Table Rows */}
      {loading && !error && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="h-4 bg-slate-200 rounded w-2/5" />
                <div className="h-3 bg-slate-100 rounded w-1/6" />
                <div className="h-3 bg-slate-100 rounded w-1/6" />
                <div className="h-7 bg-slate-200 rounded w-24" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* State 3: Empty State Distinguishing No Records vs No Filter Match */}
      {!loading && !error && items.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            {data?.catalogTotal === 0
              ? 'No funding records in catalog yet'
              : 'Nothing matches these filters'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {data?.catalogTotal === 0
              ? 'Import a grants spreadsheet or run an internet search to populate your funding catalog.'
              : 'Try broadening your focus areas, grant size window, or clearing active search terms.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleInternetSearch}
              disabled={searchingWeb}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Globe className="w-3.5 h-3.5" />
              {searchingWeb ? 'Searching Google...' : 'Search Live Grants on Google'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
              >
                Reset All Filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* State 4: Results View (Dense Table for Open Opportunities) */}
      {!loading && !error && items.length > 0 && (
        <>
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[920px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left p-3.5 font-semibold">Grant Opportunity &amp; Reason</th>
                    <th className="text-left p-3.5 font-semibold">Funder</th>
                    <th className="text-left p-3.5 font-semibold">Focus &amp; Region</th>
                    <th className="text-right p-3.5 font-semibold">
                      <button type="button" onClick={() => toggleColumnSort('grant_high', 'grant_low')} className="inline-flex items-center justify-end gap-1 hover:text-emerald-800" aria-label="Sort by award range">
                        Award Range <span aria-hidden="true">{urlState.sort === 'grant_high' ? '↓' : urlState.sort === 'grant_low' ? '↑' : '↕'}</span>
                      </button>
                    </th>
                    <th className="text-left p-3.5 font-semibold">
                      <button type="button" onClick={() => toggleColumnSort('deadline_soon', 'deadline_late')} className="inline-flex items-center gap-1 hover:text-emerald-800" aria-label="Sort by deadline">
                        Deadline <span aria-hidden="true">{urlState.sort === 'deadline_soon' ? '↑' : urlState.sort === 'deadline_late' ? '↓' : '↕'}</span>
                      </button>
                    </th>
                    <th className="text-right p-3.5 font-semibold">
                      <button type="button" onClick={() => toggleColumnSort('fit_high', 'fit_low')} className="inline-flex items-center justify-end gap-1 hover:text-emerald-800" aria-label="Sort by fit score">
                        Fit <span aria-hidden="true">{urlState.sort === 'fit_high' ? '↓' : urlState.sort === 'fit_low' ? '↑' : '↕'}</span>
                      </button>
                    </th>
                    <th className="text-right p-3.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item, idx) => {
                    const isSaved = pipelineIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        ref={(el) => {
                          resultRefs.current[idx] = el;
                        }}
                        tabIndex={0}
                        onFocus={() => setActiveIndex(idx)}
                        className={`hover:bg-slate-50/70 transition-colors focus:outline-none ${
                          activeIndex === idx ? 'bg-emerald-50/40' : ''
                        }`}
                      >
                        <td className="p-3.5 max-w-sm">
                          <button
                            type="button"
                            onClick={() => {
                              markFirstResultOpened();
                              setSelectedOpportunity(item);
                            }}
                            className="font-semibold text-slate-900 text-sm leading-snug text-left hover:text-emerald-800 hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 rounded"
                            aria-label={`View full details for ${item.name}`}
                          >
                            {highlightMatch(item.name, urlState.q)}
                          </button>
                          {item.whySurfaced && (
                            <div className="text-[11px] text-emerald-800 mt-1">
                              {item.whySurfaced}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-700">
                          <div className="font-medium">{highlightMatch(item.funderName, urlState.q)}</div>
                          <div className="text-[11px] text-slate-500">{item.funderType}</div>
                        </td>
                        <td className="p-3.5 text-slate-600">
                          <div>{highlightMatch(item.focusAreas.join(' · '), urlState.q)}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {item.regions.join(', ')}
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                          ${item.minGrant.toLocaleString()} – ${item.maxGrant.toLocaleString()}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {item.deadlineLabel}
                        </td>
                        <td className="p-3.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                          {item.fitScore ?? 75}%
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                markFirstResultOpened();
                                onTogglePipelineOptimistic(item);
                              }}
                              className={`px-2.5 py-1.5 text-xs font-medium rounded border whitespace-nowrap ${
                                isSaved
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {isSaved ? 'Saved' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                markFirstResultOpened();
                                onOpenInWriter(item);
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <PenTool className="w-3 h-3" /> Write
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Load-more footer driven by has_more */}
          {data?.has_more && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => updateState({ page: urlState.page + 1 })}
                disabled={loadingMore}
                className="px-5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-60"
              >
                <ChevronDown className="w-4 h-4" />
                {loadingMore
                  ? 'Loading more...'
                  : `Load more (${items.length} of ${data.total} shown)`}
              </button>
            </div>
          )}
        </>
      )}

      {selectedOpportunity && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setSelectedOpportunity(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="grant-opportunity-dialog-title"
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-slate-200"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Grant Opportunity Details</p>
                <h2 id="grant-opportunity-dialog-title" className="mt-1 text-lg font-bold leading-snug text-slate-950">{selectedOpportunity.name}</h2>
                <p className="mt-1 text-xs text-slate-500">{selectedOpportunity.funderName} · {selectedOpportunity.funderType}</p>
              </div>
              <button type="button" onClick={() => setSelectedOpportunity(null)} className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" aria-label="Close grant details">Close</button>
            </div>
            <div className="space-y-5 p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Award range</p><p className="mt-1 text-sm font-semibold text-slate-900">${selectedOpportunity.minGrant.toLocaleString()} – ${selectedOpportunity.maxGrant.toLocaleString()}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Average award</p><p className="mt-1 text-sm font-semibold text-slate-900">${selectedOpportunity.avgGrant.toLocaleString()}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Deadline</p><p className="mt-1 text-sm font-semibold text-slate-900">{selectedOpportunity.deadlineLabel || (selectedOpportunity.deadline ? selectedOpportunity.deadline : 'Not specified')}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Organization fit</p><p className="mt-1 text-sm font-semibold text-emerald-800">{selectedOpportunity.fitScore ?? 0}%</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Relevance score</p><p className="mt-1 text-sm font-semibold text-slate-900">{selectedOpportunity.relevanceScore ?? 'Not scored'}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Catalog record</p><p className="mt-1 text-sm font-semibold text-slate-900 break-all">{selectedOpportunity.id}</p></div>
              </div>
              <div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Opportunity summary</h3><p className="mt-2 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{selectedOpportunity.summary || 'No detailed summary is currently available in the catalog.'}</p></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Geographic eligibility</h3><p className="mt-2 text-sm text-slate-700">{selectedOpportunity.location || 'Not specified'}</p>{selectedOpportunity.regions.length > 0 && <p className="mt-1 text-xs text-slate-500">{selectedOpportunity.regions.join(' · ')}</p>}</div>
                <div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Focus areas</h3><p className="mt-2 text-sm text-slate-700">{selectedOpportunity.focusAreas.length ? selectedOpportunity.focusAreas.join(' · ') : 'Not specified'}</p></div>
                <div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Funding mechanisms</h3><p className="mt-2 text-sm text-slate-700">{selectedOpportunity.fundingTypes.length ? selectedOpportunity.fundingTypes.join(' · ') : 'Not specified'}</p></div>
                <div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Funder details</h3><p className="mt-2 text-sm text-slate-700">{selectedOpportunity.funderName}</p><p className="mt-1 text-xs text-slate-500">{selectedOpportunity.funderType}</p>{selectedOpportunity.ein && <p className="mt-1 text-xs text-slate-500">EIN / identifier: {selectedOpportunity.ein}{selectedOpportunity.einVerified ? ' · Verified' : ''}</p>}</div>
              </div>
              {selectedOpportunity.whySurfaced && <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3"><h3 className="text-xs font-bold text-emerald-900">Why this opportunity matched</h3><p className="mt-1 text-sm text-emerald-950">{selectedOpportunity.whySurfaced}</p></div>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                {selectedOpportunity.websiteUrl ? <a href={selectedOpportunity.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-emerald-800 hover:underline">Open official opportunity source ↗</a> : <span className="text-xs text-slate-400">No source URL recorded</span>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!pipelineIds.has(selectedOpportunity.id)}
                    title={
                      pipelineIds.has(selectedOpportunity.id)
                        ? `Open fit analysis for ${selectedOpportunity.name}`
                        : 'Save to pipeline to run fit analysis'
                    }
                    onClick={() => {
                      const itemId = selectedOpportunity.id;
                      setSelectedOpportunity(null);
                      onOpenFit(itemId);
                    }}
                    className="px-3 py-2 rounded-md border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" /> Fit Analysis
                  </button>
                  <button type="button" onClick={() => { const item = selectedOpportunity; setSelectedOpportunity(null); onTogglePipelineOptimistic(item); }} className="px-3 py-2 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50">{pipelineIds.has(selectedOpportunity.id) ? 'Saved' : 'Save'}</button>
                  <button type="button" onClick={() => { const item = selectedOpportunity; setSelectedOpportunity(null); onOpenInWriter(item); }} className="px-3 py-2 rounded-md bg-emerald-800 text-xs font-semibold text-white hover:bg-emerald-900">Write Proposal</button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

    </div>
  );
};
