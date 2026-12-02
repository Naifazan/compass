import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Info,
  Loader2,
  PenTool,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  FitCitationSource,
  FitStatus,
  PipelineFitPayload,
} from '../types/ngo';

interface FitAnalysisModalProps {
  pipelineId: string | null;
  onClose: () => void;
  onOpenWriter: (itemId: string) => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

const STATUS_STYLES: Record<FitStatus, string> = {
  Strong: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  Moderate: 'bg-amber-50 text-amber-900 border-amber-200',
  Weak: 'bg-orange-50 text-orange-900 border-orange-200',
  Poor: 'bg-red-50 text-red-900 border-red-200',
};

const STATUS_BAR: Record<FitStatus, string> = {
  Strong: 'bg-emerald-600',
  Moderate: 'bg-amber-500',
  Weak: 'bg-orange-500',
  Poor: 'bg-red-500',
};

const SOURCE_LABEL: Record<FitCitationSource, string> = {
  catalog: 'Catalog',
  org_profile: 'Org Profile',
  rfp: 'RFP',
};

const RISK_STYLES: Record<'high' | 'medium' | 'low', string> = {
  high: 'bg-red-50 text-red-900 border-red-200',
  medium: 'bg-amber-50 text-amber-900 border-amber-200',
  low: 'bg-slate-50 text-slate-700 border-slate-200',
};

function formatWhen(iso?: string): string {
  if (!iso) return 'not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

function toMarkdown(payload: PipelineFitPayload): string {
  const { grant, fit, provenance } = payload;
  const lines: string[] = [
    `# Fit Analysis — ${grant.title}`,
    '',
    `**Funder:** ${grant.funderName} (${grant.funderType})`,
    `**Award range:** ${money(grant.minGrant)} – ${money(grant.maxGrant)}`,
    `**Deadline:** ${grant.deadlineLabel || 'Rolling / not stated'}`,
    `**Overall fit:** ${fit.overall}% (${fit.status}) · **Confidence:** ${fit.confidence}%`,
    '',
    '## Fit dimensions',
  ];

  fit.dimensions.forEach((d) => {
    lines.push(`### ${d.label} — ${d.score}% (${d.status})`, d.rationale, '');
    d.citations.forEach((c) => {
      lines.push(`- ${SOURCE_LABEL[c.source]} · ${c.field}: ${c.excerpt}`);
    });
    lines.push('');
  });

  lines.push('## Grant details');
  grant.groups.forEach((g) => {
    lines.push(`### ${g.label}`);
    if (g.rows.length === 0) {
      lines.push(`_${g.gap || 'Not available.'}_`);
    } else {
      g.rows.forEach((r) => lines.push(`- ${r.label}: ${r.value} _(${SOURCE_LABEL[r.source]})_`));
    }
    lines.push('');
  });

  lines.push('## Evidence gaps');
  fit.gaps.forEach((g) => lines.push(`- **${g.label}** — ${g.detail}`));

  lines.push('', '## Risks');
  fit.risks.forEach((r) => lines.push(`- [${r.severity.toUpperCase()}] **${r.label}** — ${r.detail}`));

  lines.push('', '## Recommended next action', `**${fit.nextAction.label}** — ${fit.nextAction.reason}`);

  lines.push(
    '',
    '## Sources',
    `- Catalog record saved ${provenance.catalog.capturedAt || 'unknown'}`,
    `- Organization profile ${provenance.profile.capturedAt || 'unknown'}`,
    `- RFP: ${
      provenance.rfp
        ? `${provenance.rfp.sourceName} (${provenance.rfp.capturedAt || 'unparsed date'})`
        : 'not parsed'
    }`,
    `- Generated ${formatWhen(fit.generatedAt)} · deterministic scoring`
  );

  return lines.join('\n');
}

export const FitAnalysisModal: React.FC<FitAnalysisModalProps> = ({
  pipelineId,
  onClose,
  onOpenWriter,
  onNotify,
}) => {
  const { authFetch } = useAuth();
  const [payload, setPayload] = useState<PipelineFitPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    if (!pipelineId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/pipeline/${encodeURIComponent(pipelineId)}/fit`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Fit analysis request failed (${res.status}).`);
      }
      const data = (await res.json()) as PipelineFitPayload;
      setPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load fit analysis.');
    } finally {
      setLoading(false);
    }
  }, [pipelineId, authFetch]);

  useEffect(() => {
    if (!pipelineId) {
      setPayload(null);
      setError(null);
      return;
    }
    // Clear the previous grant's analysis so the header never shows stale content.
    setPayload(null);
    setError(null);
    load();
  }, [pipelineId, load]);

  useEffect(() => {
    if (!pipelineId) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [pipelineId, onClose]);

  const markdown = useMemo(() => (payload ? toMarkdown(payload) : ''), [payload]);

  const handleCopy = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      onNotify?.('Fit analysis copied to clipboard.', 'success');
    } catch {
      onNotify?.('Clipboard is unavailable in this browser.', 'error');
    }
  };

  const handleExport = () => {
    if (!markdown || !payload) return;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fit-analysis-${payload.grant.itemId || 'grant'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (!pipelineId) return null;

  const fit = payload?.fit;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 p-0 sm:p-4"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="fit-analysis-title"
        className="flex h-full w-full max-w-3xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-xl sm:border sm:border-slate-200 lg:max-w-4xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                <Crosshair className="h-3.5 w-3.5" /> Fit Analysis
              </p>
              <h2
                id="fit-analysis-title"
                className="mt-1 truncate text-lg font-bold leading-snug text-slate-950"
              >
                {payload?.grant.title || 'Loading fit analysis…'}
              </h2>
              {payload && (
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {payload.grant.funderName} · {payload.grant.funderType}
                </p>
              )}
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/40"
              aria-label="Close fit analysis"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {fit && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${STATUS_STYLES[fit.status]}`}
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Fit {fit.overall}% · {fit.status}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700">
                Confidence {fit.confidence}%
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700">
                Deadline {payload?.grant.deadlineLabel || 'rolling'}
              </span>
              <span className="text-slate-500">Deterministic scoring · no AI used</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5">
          {loading && !payload && (
            <div className="space-y-3" aria-busy="true" aria-live="polite">
              <span className="sr-only">Loading fit analysis</span>
              {[0, 1, 2].map((i) => (
                <div key={i} className="animate-pulse rounded-lg border border-slate-200 p-4">
                  <div className="h-3 w-1/3 rounded bg-slate-200" />
                  <div className="mt-3 h-2 w-full rounded bg-slate-100" />
                  <div className="mt-2 h-2 w-5/6 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
            >
              <p className="font-semibold">Fit analysis could not be loaded</p>
              <p className="mt-1 text-xs leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={load}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
              </button>
            </div>
          )}

          {payload && fit && (
            <div className="space-y-6">
              {/* Verdict */}
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
                {fit.nextAction.reason}
              </p>

              {/* Dimensions */}
              <section aria-labelledby="fit-dimensions-heading" className="space-y-3">
                <h3
                  id="fit-dimensions-heading"
                  className="text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Fit analysis
                </h3>
                {fit.dimensions.map((d) => (
                  <div key={d.key} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{d.label}</p>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[d.status]}`}
                      >
                        {d.score}% · {d.status}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
                      role="progressbar"
                      aria-valuenow={d.score}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${d.label} score`}
                    >
                      <div
                        className={`h-full rounded-full ${STATUS_BAR[d.status]}`}
                        style={{ width: `${d.score}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">{d.rationale}</p>
                    {d.citations.length > 0 && (
                      <details className="mt-2 group">
                        <summary className="cursor-pointer list-none text-[11px] font-semibold text-emerald-800 hover:underline">
                          Why this score ({d.citations.length})
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {d.citations.map((c, i) => (
                            <li
                              key={`${d.key}-${i}`}
                              className="rounded border border-slate-100 bg-slate-50 p-2 text-[11px] text-slate-700"
                            >
                              <span className="mr-1.5 rounded bg-white px-1.5 py-0.5 font-semibold text-slate-600 ring-1 ring-slate-200">
                                {SOURCE_LABEL[c.source]}
                              </span>
                              <span className="font-medium text-slate-800">{c.field}</span>
                              <span className="text-slate-500"> — {c.excerpt}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                ))}
              </section>

              {/* Grant details */}
              <section aria-labelledby="fit-grant-heading" className="space-y-2">
                <h3
                  id="fit-grant-heading"
                  className="text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Grant details
                </h3>
                {payload.grant.groups.map((g) => (
                  <details
                    key={g.key}
                    className="rounded-lg border border-slate-200"
                    open={g.key === 'overview' || g.key === 'eligibility'}
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-sm font-semibold text-slate-900">
                      <span>{g.label}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        {g.rows.length > 0 ? `${g.rows.length} fields` : 'source gap'}
                      </span>
                    </summary>
                    <div className="border-t border-slate-100 px-4 py-3">
                      {g.rows.length === 0 ? (
                        <p className="rounded border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
                          {g.gap}
                        </p>
                      ) : (
                        <dl className="space-y-2">
                          {g.rows.map((r, i) => (
                            <div key={`${g.key}-${i}`} className="text-xs">
                              <dt className="font-medium text-slate-500">{r.label}</dt>
                              <dd className="mt-0.5 flex flex-wrap items-start gap-1.5 text-slate-800">
                                <span className="break-words">{r.value}</span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  {SOURCE_LABEL[r.source]}
                                </span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </div>
                  </details>
                ))}
              </section>

              {/* Gaps */}
              {fit.gaps.length > 0 && (
                <section aria-labelledby="fit-gaps-heading" className="space-y-2">
                  <h3
                    id="fit-gaps-heading"
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"
                  >
                    <Info className="h-3.5 w-3.5" aria-hidden="true" /> Evidence gaps
                  </h3>
                  <ul className="space-y-2">
                    {fit.gaps.map((g, i) => (
                      <li
                        key={`gap-${i}`}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                      >
                        <p className="font-semibold text-slate-900">{g.label}</p>
                        <p className="mt-0.5 leading-relaxed text-slate-600">{g.detail}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Risks */}
              {fit.risks.length > 0 && (
                <section aria-labelledby="fit-risks-heading" className="space-y-2">
                  <h3
                    id="fit-risks-heading"
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Risks
                  </h3>
                  <ul className="space-y-2">
                    {fit.risks.map((r, i) => (
                      <li
                        key={`risk-${i}`}
                        className={`rounded-lg border p-3 text-xs ${RISK_STYLES[r.severity]}`}
                      >
                        <p className="font-semibold">
                          <span className="mr-1.5 rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                            {r.severity}
                          </span>
                          {r.label}
                        </p>
                        <p className="mt-0.5 leading-relaxed">{r.detail}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Next action */}
              <section className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-900">
                  Recommended next action
                </p>
                <p className="mt-1 text-sm font-semibold text-emerald-950">{fit.nextAction.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-emerald-900">
                  {fit.nextAction.reason}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenWriter(payload.grant.itemId)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    <PenTool className="h-3.5 w-3.5" aria-hidden="true" /> Open Proposal Writer
                  </button>
                  {payload.grant.websiteUrl && (
                    <a
                      href={payload.grant.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Official source
                    </a>
                  )}
                </div>
              </section>

              {/* Provenance */}
              <section aria-label="Sources and timestamps" className="border-t border-slate-100 pt-3">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Catalog record saved {payload.provenance.catalog.capturedAt || 'unknown'} · Profile
                  updated {payload.provenance.profile.capturedAt || 'unknown'} ·{' '}
                  {payload.provenance.rfp
                    ? `RFP ${payload.provenance.rfp.sourceName} parsed ${
                        payload.provenance.rfp.capturedAt || 'unknown'
                      }`
                    : 'RFP not parsed'}
                  . Generated {formatWhen(fit.generatedAt)}.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
          <span className="text-[11px] text-slate-500">
            {payload ? `${payload.grant.title.slice(0, 40)}${payload.grant.title.length > 40 ? '…' : ''}` : ''}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!payload || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy summary
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!payload || loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export .md
            </button>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Refresh
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
