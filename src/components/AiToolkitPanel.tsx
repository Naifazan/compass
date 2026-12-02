import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileSearch,
  FileText,
  Gauge,
  Globe,
  Loader2,
  PenTool,
  ShieldAlert,
  Sparkles,
  Telescope,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { readApiResponse } from '../lib/apiResponse';
import type {
  DeepResearchResponse,
  DocumentAnalysisResponse,
  SmartSearchResponse,
} from '../types/aiTools';
import type { FunderOrOpportunityItem } from '../types/ngo';
import { readFileAsBase64 } from '../utils/fileExports';

type AiTabKey = 'smart' | 'analyze' | 'research';

interface AiToolkitPanelProps {
  pipelineIds: Set<string>;
  onTogglePipelineOptimistic: (item: FunderOrOpportunityItem) => Promise<void> | void;
  onOpenInWriter: (item: FunderOrOpportunityItem) => Promise<void> | void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
  initialQuery?: string;
}

const TABS: Array<{
  key: AiTabKey;
  label: string;
  blurb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'smart',
    label: 'Smart search & match',
    blurb: 'Describe the funding you need in plain language',
    icon: Wand2,
  },
  {
    key: 'analyze',
    label: 'Analyze docs & files',
    blurb: 'Turn guidelines, RFPs, and budgets into actions',
    icon: FileSearch,
  },
  {
    key: 'research',
    label: 'Run deep research',
    blurb: 'Source-grounded briefs on donors and sectors',
    icon: Telescope,
  },
];

const SMART_EXAMPLES = [
  "Girls' education and climate resilience grants in East Africa, $100K–$500K, closing in the next 90 days",
  'WASH funding for refugee-hosting districts where we can absorb at least $1M',
  'Private foundations funding youth employment in the United States with unrestricted grants',
];

const RESEARCH_EXAMPLES = [
  'Current EU humanitarian funding priorities for WASH in East Africa',
  'Latest evidence and statistics on adolescent girls’ education in Kenya and Uganda',
  'US foundation funding trends for refugee resettlement and economic inclusion',
];

const MAX_ANALYZE_BYTES = 20 * 1024 * 1024;

function scoreTone(score: number): string {
  if (score >= 80) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (score >= 60) return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

const RichText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className={className || 'space-y-1.5'}>
      {lines.map((line, idx) => {
        const bullet = line.match(/^[-*•]\s+(.+)$/);
        if (bullet) {
          return (
            <p key={idx} className="flex gap-1.5 text-xs leading-relaxed text-slate-700">
              <span aria-hidden="true" className="text-emerald-700 mt-0.5">
                •
              </span>
              <span>{bullet[1]}</span>
            </p>
          );
        }
        return (
          <p key={idx} className="text-xs leading-relaxed text-slate-700">
            {line}
          </p>
        );
      })}
    </div>
  );
};

const ResultList: React.FC<{ title: string; icon: React.ReactNode; items: string[] }> = ({
  title,
  icon,
  items,
}) => {
  if (!items || items.length === 0) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3.5">
      <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
        {icon}
        {title}
      </h4>
      <ul className="mt-2 space-y-1.5">
        {items.map((item, idx) => (
          <li key={idx} className="flex gap-1.5 text-xs leading-relaxed text-slate-700">
            <span aria-hidden="true" className="text-emerald-700 mt-0.5">
              •
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const AiToolkitPanel: React.FC<AiToolkitPanelProps> = ({
  pipelineIds,
  onTogglePipelineOptimistic,
  onOpenInWriter,
  onNotify,
  initialQuery,
}) => {
  const { authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<AiTabKey>('smart');

  // Smart search & match
  const [smartQuery, setSmartQuery] = useState(initialQuery || '');
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [smartResult, setSmartResult] = useState<SmartSearchResponse | null>(null);

  // Analyze docs & files
  const analyzeInputRef = useRef<HTMLInputElement>(null);
  const [analyzeFile, setAnalyzeFile] = useState<File | null>(null);
  const [analyzeFocus, setAnalyzeFocus] = useState('');
  const [analyzeLoading, setAnalyzeLoading] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeResult, setAnalyzeResult] = useState<DocumentAnalysisResponse | null>(null);

  // Deep research
  const [researchTopic, setResearchTopic] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] = useState<DeepResearchResponse | null>(null);

  const runSmartSearch = async () => {
    const query = smartQuery.trim();
    if (query.length < 3) {
      setSmartError('Describe the funding you need in at least a few words.');
      return;
    }
    setSmartLoading(true);
    setSmartError(null);
    try {
      const res = await authFetch('/api/ai/smart-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const json = await readApiResponse<SmartSearchResponse>(res);
      setSmartResult(json);
      if (!json.matches || json.matches.length === 0) {
        onNotify('No matching opportunities were found. Try a broader description.', 'error');
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Smart search failed.');
    } finally {
      setSmartLoading(false);
    }
  };

  const handleAnalyzeFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;
    if (file.size === 0) {
      setAnalyzeError(`File "${file.name}" is empty.`);
      return;
    }
    if (file.size > MAX_ANALYZE_BYTES) {
      setAnalyzeError(`File "${file.name}" exceeds the 20 MB limit.`);
      return;
    }
    setAnalyzeError(null);
    setAnalyzeResult(null);
    setAnalyzeFile(file);
  };

  const runDocumentAnalysis = async () => {
    if (!analyzeFile) {
      setAnalyzeError('Choose a document to analyze first.');
      return;
    }
    setAnalyzeLoading(true);
    setAnalyzeError(null);
    try {
      const base64Data = await readFileAsBase64(analyzeFile);
      const res = await authFetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: analyzeFile.name,
          base64Data,
          focusQuestion: analyzeFocus.trim(),
        }),
      });
      const json = await readApiResponse<DocumentAnalysisResponse>(res);
      setAnalyzeResult(json);
      if (!json.aiUsed) {
        onNotify('Document parsed, but AI analysis was unavailable. Showing heuristic extraction.', 'error');
      }
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzeLoading(false);
    }
  };

  const runResearch = async () => {
    const topic = researchTopic.trim();
    if (topic.length < 3) {
      setResearchError('Enter a research topic or question.');
      return;
    }
    setResearchLoading(true);
    setResearchError(null);
    try {
      const res = await authFetch('/api/ai/deep-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic }),
      });
      const json = await readApiResponse<DeepResearchResponse>(res);
      setResearchResult(json);
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Deep research failed.');
    } finally {
      setResearchLoading(false);
    }
  };

  const activeTabMeta = TABS.find((tab) => tab.key === activeTab) || TABS[0];

  return (
    <section
      aria-label="AI toolkit"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 bg-gradient-to-r from-emerald-50/70 via-white to-white">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-emerald-800 text-white">
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">AI Toolkit</h2>
            <p className="text-[11px] text-slate-600">{activeTabMeta.blurb}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-pressed={isActive}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  isActive
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* 1. Smart search & match */}
        {activeTab === 'smart' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="ai-smart-query" className="block text-xs font-semibold text-slate-800">
                What funding are you looking for?
              </label>
              <textarea
                id="ai-smart-query"
                value={smartQuery}
                onChange={(event) => setSmartQuery(event.target.value)}
                rows={3}
                placeholder="e.g. Find grants for girls’ education and climate resilience in East Africa, $100K–$500K, closing in the next 90 days."
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {SMART_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setSmartQuery(example)}
                      className="max-w-full truncate rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
                      title={example}
                    >
                      {example.length > 62 ? `${example.slice(0, 62)}…` : example}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void runSmartSearch()}
                  disabled={smartLoading}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {smartLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  {smartLoading ? 'Matching grants...' : 'Find best matches'}
                </button>
              </div>
              {smartError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {smartError}
                </p>
              )}
            </div>

            {smartResult && (
              <div className="space-y-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      {smartResult.interpretation.summary || 'Search interpretation'}
                    </p>
                    <span className="text-[10px] font-mono uppercase tracking-wide text-emerald-800">
                      {smartResult.aiUsed ? 'AI ranked' : 'Catalog ranked'} ·{' '}
                      {smartResult.candidateCount} candidates
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {smartResult.interpretation.focusAreas.map((focus) => (
                      <span
                        key={`focus-${focus}`}
                        className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-900"
                      >
                        {focus}
                      </span>
                    ))}
                    {smartResult.interpretation.regions.map((region) => (
                      <span
                        key={`region-${region}`}
                        className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-900"
                      >
                        {region}
                      </span>
                    ))}
                    {smartResult.interpretation.grantSizeLabel && (
                      <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-900">
                        {smartResult.interpretation.grantSizeLabel}
                      </span>
                    )}
                    {smartResult.interpretation.deadlineLabel && (
                      <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-900">
                        {smartResult.interpretation.deadlineLabel}
                      </span>
                    )}
                    {smartResult.interpretation.keywords.map((keyword) => (
                      <span
                        key={`kw-${keyword}`}
                        className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-mono text-slate-600"
                      >
                        {keyword}
                      </span>
                    ))}
                  </div>
                  {smartResult.notes.length > 0 && (
                    <p className="text-[11px] text-emerald-900/80">{smartResult.notes.join(' ')}</p>
                  )}
                </div>

                {smartResult.matches.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                    No opportunities matched this request. Try removing a filter or broadening the
                    sectors and regions you mention.
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {smartResult.matches.map((match, index) => {
                      const isSaved = pipelineIds.has(match.item.id);
                      return (
                        <li
                          key={match.item.id}
                          className="rounded-lg border border-slate-200 p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold leading-snug text-slate-900">
                                <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                                  {index + 1}.
                                </span>
                                {match.item.name}
                              </h3>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {match.item.funderName} · {match.item.funderType} ·{' '}
                                {match.item.deadlineLabel}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-1 text-[11px] font-mono font-bold tabular-nums ${scoreTone(
                                match.matchScore
                              )}`}
                              title="AI match score"
                            >
                              {match.matchScore}% match
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed text-slate-700">{match.rationale}</p>

                          {(match.matchedCriteria.length > 0 || match.watchouts.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {match.matchedCriteria.map((criterion) => (
                                <span
                                  key={criterion}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800"
                                >
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  {criterion}
                                </span>
                              ))}
                              {match.watchouts.map((watchout) => (
                                <span
                                  key={watchout}
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  {watchout}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            <span className="text-[11px] font-mono tabular-nums text-slate-700">
                              ${match.item.minGrant.toLocaleString()} – $
                              {match.item.maxGrant.toLocaleString()}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {match.item.websiteUrl && (
                                <a
                                  href={match.item.websiteUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  <Globe className="w-3 h-3" />
                                  Source
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void onOpenInWriter(match.item)}
                                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                <PenTool className="w-3 h-3" />
                                Write
                              </button>
                              <button
                                type="button"
                                onClick={() => void onTogglePipelineOptimistic(match.item)}
                                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                  isSaved
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900'
                                }`}
                              >
                                {isSaved ? (
                                  <BookmarkCheck className="w-3 h-3" />
                                ) : (
                                  <Bookmark className="w-3 h-3" />
                                )}
                                {isSaved ? 'Saved' : 'Save'}
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </div>
        )}

        {/* 2. Analyze docs & files */}
        {activeTab === 'analyze' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-7">
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Document or file
                </label>
                <input
                  ref={analyzeInputRef}
                  type="file"
                  accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md,.json"
                  onChange={handleAnalyzeFileChange}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => analyzeInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-700" />
                    {analyzeFile ? 'Choose a different file' : 'Upload PDF, Word, Excel, CSV, or text'}
                  </button>
                  {analyzeFile && (
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700">
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-[220px]">{analyzeFile.name}</span>
                      <button
                        type="button"
                        aria-label="Remove selected file"
                        onClick={() => {
                          setAnalyzeFile(null);
                          setAnalyzeResult(null);
                          if (analyzeInputRef.current) analyzeInputRef.current.value = '';
                        }}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>
              </div>
              <div className="lg:col-span-5">
                <label
                  htmlFor="ai-analyze-focus"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Focus question <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="ai-analyze-focus"
                  value={analyzeFocus}
                  onChange={(event) => setAnalyzeFocus(event.target.value)}
                  placeholder="e.g. What must we fix before submitting?"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                The file is parsed locally on the server and analyzed against your Organization
                Profile. Nothing is saved to the catalog.
              </p>
              <button
                type="button"
                onClick={() => void runDocumentAnalysis()}
                disabled={analyzeLoading || !analyzeFile}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {analyzeLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSearch className="w-3.5 h-3.5" />
                )}
                {analyzeLoading ? 'Analyzing document...' : 'Analyze document'}
              </button>
            </div>

            {analyzeError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {analyzeError}
              </p>
            )}

            {analyzeResult && (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{analyzeResult.fileName}</h3>
                      <p className="text-[11px] text-slate-500">
                        {analyzeResult.documentType} · {analyzeResult.wordCount.toLocaleString()}{' '}
                        words
                        {analyzeResult.truncated ? ' · first 24,000 characters analyzed' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-mono font-bold tabular-nums ${scoreTone(
                          analyzeResult.fitAssessment.score
                        )}`}
                      >
                        <Gauge className="w-3 h-3" />
                        {analyzeResult.fitAssessment.score}% fit
                      </span>
                      {!analyzeResult.aiUsed && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                          Heuristic only
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {analyzeResult.summary || 'No summary was generated.'}
                  </p>
                  {analyzeResult.fitAssessment.verdict && (
                    <p className="text-[11px] leading-relaxed text-emerald-900">
                      {analyzeResult.fitAssessment.verdict}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <ResultList
                    title="Key requirements"
                    icon={<ClipboardList className="w-3 h-3" />}
                    items={analyzeResult.keyRequirements}
                  />
                  <ResultList
                    title="Eligibility"
                    icon={<CheckCircle2 className="w-3 h-3" />}
                    items={analyzeResult.eligibility}
                  />
                  <ResultList
                    title="Budget notes"
                    icon={<FileText className="w-3 h-3" />}
                    items={analyzeResult.budgetNotes}
                  />
                  <ResultList
                    title="Risks to watch"
                    icon={<ShieldAlert className="w-3 h-3" />}
                    items={analyzeResult.risks}
                  />
                  <ResultList
                    title="Fit strengths"
                    icon={<CheckCircle2 className="w-3 h-3" />}
                    items={analyzeResult.fitAssessment.strengths}
                  />
                  <ResultList
                    title="Fit gaps"
                    icon={<AlertTriangle className="w-3 h-3" />}
                    items={analyzeResult.fitAssessment.gaps}
                  />
                </div>

                {analyzeResult.deadlines.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                      <CalendarDays className="w-3 h-3" />
                      Deadlines found
                    </h4>
                    <ul className="mt-2 space-y-1.5">
                      {analyzeResult.deadlines.map((deadline, idx) => (
                        <li key={idx} className="flex flex-wrap gap-x-2 text-xs text-slate-700">
                          <span>{deadline.label}</span>
                          {deadline.date && (
                            <span className="font-mono text-[11px] text-emerald-800">
                              {deadline.date}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analyzeResult.actionItems.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                      <ClipboardList className="w-3 h-3" />
                      Action items
                    </h4>
                    <ul className="mt-2 divide-y divide-slate-100">
                      {analyzeResult.actionItems.map((action, idx) => (
                        <li
                          key={idx}
                          className="flex items-start justify-between gap-3 py-2 text-xs text-slate-700"
                        >
                          <div className="min-w-0">
                            <p>{action.task}</p>
                            {action.owner && (
                              <p className="mt-0.5 text-[10px] text-slate-500">{action.owner}</p>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              action.priority === 'High'
                                ? 'bg-red-50 text-red-700'
                                : action.priority === 'Low'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {action.priority}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <ResultList
                  title="Recommended next steps"
                  icon={<ChevronRight className="w-3 h-3" />}
                  items={analyzeResult.recommendedNextSteps}
                />
              </div>
            )}
          </div>
        )}

        {/* 3. Run deep research */}
        {activeTab === 'research' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="ai-research-topic" className="block text-xs font-semibold text-slate-800">
                Research topic or question
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="ai-research-topic"
                  value={researchTopic}
                  onChange={(event) => setResearchTopic(event.target.value)}
                  placeholder="e.g. Current EU humanitarian funding priorities for WASH in East Africa"
                  className="flex-1 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                <button
                  type="button"
                  onClick={() => void runResearch()}
                  disabled={researchLoading}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {researchLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Telescope className="w-3.5 h-3.5" />
                  )}
                  {researchLoading ? 'Researching...' : 'Run deep research'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RESEARCH_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setResearchTopic(example)}
                    className="max-w-full truncate rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
                    title={example}
                  >
                    {example.length > 60 ? `${example.slice(0, 60)}…` : example}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Searches live news and reference sources, then cites them in the brief. A full
                brief typically takes 10–40 seconds.
              </p>
              {researchError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {researchError}
                </p>
              )}
            </div>

            {researchResult && (
              <article className="space-y-3">
                <header className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-950">{researchResult.title}</h3>
                  <p className="text-[11px] text-slate-500">
                    Researched{' '}
                    {new Date(researchResult.generatedAt).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    ·{' '}
                    {researchResult.grounded
                      ? `${researchResult.sources.length} live sources`
                      : 'no live sources retrieved'}
                  </p>
                  {!researchResult.grounded && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900">
                      Live web search was unavailable for this run, so this brief relies on the
                      model's existing knowledge. Verify amounts, deadlines, and donor details
                      against primary sources before using them.
                    </p>
                  )}
                  {researchResult.executiveSummary && (
                    <p className="text-xs leading-relaxed text-slate-700">
                      {researchResult.executiveSummary}
                    </p>
                  )}
                </header>

                <ResultList
                  title="Key findings"
                  icon={<Sparkles className="w-3 h-3" />}
                  items={researchResult.keyFindings}
                />

                {researchResult.sections.map((section, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <h4 className="text-xs font-bold text-slate-900">{section.heading}</h4>
                    <RichText text={section.body} className="mt-1.5 space-y-1.5" />
                  </div>
                ))}

                {researchResult.sources.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                      <Globe className="w-3 h-3" />
                      Sources
                    </h4>
                    <ul className="mt-2 space-y-1">
                      {researchResult.sources.slice(0, 10).map((source, idx) => (
                        <li key={idx}>
                          <a
                            href={source.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-emerald-800 hover:underline break-all"
                          >
                            {source.title || source.uri}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default AiToolkitPanel;
