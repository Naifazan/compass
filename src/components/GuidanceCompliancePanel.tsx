import { useState } from 'react';
import { FileCheck2, ChevronDown, ChevronUp, ScrollText } from 'lucide-react';
import type { GuidanceDossier, GuidanceRequirement } from '../types/ngo';
import {
  GUIDANCE_CATEGORY_LABELS,
  GUIDANCE_CATEGORY_ORDER,
} from '../utils/proposalCompliance';

interface GuidanceCompliancePanelProps {
  dossier?: GuidanceDossier;
}

export function GuidanceCompliancePanel({ dossier }: GuidanceCompliancePanelProps) {
  const [showRequirements, setShowRequirements] = useState(true);
  const [showSource, setShowSource] = useState(false);

  if (!dossier) return null;
  const requirements = dossier.requirements || [];
  const sourceText = (dossier.sourceText || '').trim();
  if (requirements.length === 0 && !sourceText) return null;

  const grouped = GUIDANCE_CATEGORY_ORDER.map((category) => ({
    category,
    label: GUIDANCE_CATEGORY_LABELS[category],
    items: requirements.filter((req) => req.category === category),
  })).filter((group) => group.items.length > 0);

  const uncategorized = requirements.filter(
    (req) => !GUIDANCE_CATEGORY_ORDER.includes(req.category)
  );

  const importedOn = dossier.importedAt
    ? new Date(dossier.importedAt).toLocaleString()
    : 'unknown date';

  const renderRequirement = (req: GuidanceRequirement) => (
    <li key={req.id} className="flex gap-2 items-start">
      <span className="shrink-0 font-mono text-[10px] font-bold text-emerald-900 bg-emerald-100 border border-emerald-200 rounded px-1 py-0.5">
        {req.id}
      </span>
      <div className="space-y-0.5">
        <p className="text-[11px] text-slate-800 leading-relaxed">{req.requirement}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
          {req.weight && (
            <span className="font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded px-1 py-0.5">
              {req.weight}
            </span>
          )}
          <span>
            {req.appliesTo && req.appliesTo.length > 0
              ? `Applies to: ${req.appliesTo.join('; ')}`
              : 'Applies to the whole application'}
          </span>
        </div>
        {req.sourceExcerpt && (
          <p className="text-[10px] text-slate-500 italic border-l-2 border-slate-200 pl-2">
            “{req.sourceExcerpt}”
          </p>
        )}
      </div>
    </li>
  );

  return (
    <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50/50">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-950">
          <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
          <span className="font-semibold">Donor Guidelines Dossier</span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span className="font-mono tabular-nums">
            {requirements.length} requirement{requirements.length === 1 ? '' : 's'}
          </span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span className="font-mono tabular-nums">
            {dossier.sourceCharCount.toLocaleString()} chars retained
          </span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span className="truncate max-w-[16rem]" title={dossier.sourceLabel}>
            {dossier.sourceLabel}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 no-print">
          {requirements.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRequirements((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-emerald-900 bg-white border border-emerald-200 rounded hover:bg-emerald-50"
              aria-expanded={showRequirements}
            >
              {showRequirements ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              AI binding rules
            </button>
          )}
          {sourceText.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSource((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-emerald-900 bg-white border border-emerald-200 rounded hover:bg-emerald-50"
              aria-expanded={showSource}
            >
              <ScrollText className="w-3 h-3" />
              {showSource ? 'Hide source text' : 'View source text'}
            </button>
          )}
        </div>
      </div>

      {showRequirements && requirements.length > 0 && (
        <div className="border-t border-emerald-200 px-3 py-2 space-y-2 bg-white/60">
          <p className="text-[10px] text-slate-600">
            Imported {importedOn} and applied to every AI write or improve run, with each rule binding
            the sections, subsections, fields, and questions it governs.
          </p>
          {grouped.map((group) => (
            <div key={group.category} className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
                {group.label}
              </p>
              <ul className="space-y-1.5">{group.items.map(renderRequirement)}</ul>
            </div>
          ))}
          {uncategorized.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
                Other
              </p>
              <ul className="space-y-1.5">{uncategorized.map(renderRequirement)}</ul>
            </div>
          )}
        </div>
      )}

      {showSource && sourceText.length > 0 && (
        <div className="border-t border-emerald-200 px-3 py-2 bg-white/60">
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-[10px] leading-relaxed text-slate-700 font-sans">
            {sourceText}
          </pre>
        </div>
      )}
    </div>
  );
}
