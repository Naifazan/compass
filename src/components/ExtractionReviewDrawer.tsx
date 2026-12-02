import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Trash2, X } from 'lucide-react';
import type { ProposalSection, TemplateItemType } from '../types/ngo';

interface ExtractionReviewDrawerProps {
  open: boolean;
  sections: ProposalSection[];
  onClose: () => void;
  onConfirmSections: (confirmed: ProposalSection[]) => Promise<void>;
}

const ITEM_TYPE_OPTIONS: Array<{ value: TemplateItemType; label: string }> = [
  { value: 'section', label: 'Section' },
  { value: 'subsection', label: 'Subsection' },
  { value: 'field', label: 'Field' },
  { value: 'subfield', label: 'Subfield' },
  { value: 'question', label: 'Question' },
  { value: 'sub_question', label: 'Sub-question' },
  { value: 'table', label: 'Table Grid' },
  { value: 'attachment', label: 'Attachment Slot' },
];

export const ExtractionReviewDrawer: React.FC<ExtractionReviewDrawerProps> = ({
  open,
  sections,
  onClose,
  onConfirmSections,
}) => {
  const [draftSections, setDraftSections] = useState<ProposalSection[]>(() => sections);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (open) {
      setDraftSections(sections.map((s) => ({ ...s })));
    }
  }, [open, sections]);

  if (!open) return null;

  const flaggedCount = draftSections.filter((s) => s.provenance?.needsHumanReview).length;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onConfirmSections(draftSections);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end no-print">
      <div className="bg-white w-full max-w-3xl h-full flex flex-col shadow-2xl border-l border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Human Extraction Review &amp; Completeness Check
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Inspect source citations, confidence scores, limits, or remove any non-writable header mistakenly extracted ({flaggedCount} flagged for confirmation).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {draftSections.map((sec, idx) => {
            const needsReview = Boolean(sec.provenance?.needsHumanReview);
            const confidencePct =
              typeof sec.provenance?.confidence === 'number'
                ? Math.round(sec.provenance.confidence * 100)
                : null;

            return (
              <div
                key={sec.id}
                className={`border rounded-md p-4 space-y-3 ${
                  needsReview ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-500">#{idx + 1}</span>
                    {needsReview ? (
                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                        <AlertCircle className="w-3.5 h-3.5" /> Needs Confirmation
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                      </span>
                    )}
                    {sec.provenance?.locationRef && (
                      <span className="text-slate-600 font-mono text-[11px]">
                        Source: {sec.provenance.locationRef}
                      </span>
                    )}
                    {confidencePct !== null && (
                      <span className="text-slate-500 font-mono tabular-nums text-[11px]">
                        ({confidencePct}% confidence)
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setDraftSections((prev) => prev.filter((item) => item.id !== sec.id))
                    }
                    className="px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Exclude Non-Writable
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                  <div className="md:col-span-6">
                    <label className="block font-semibold text-slate-700 mb-1">Item Title</label>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) =>
                        setDraftSections((prev) =>
                          prev.map((item) =>
                            item.id === sec.id ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block font-semibold text-slate-700 mb-1">Element Type</label>
                    <select
                      value={sec.itemType || 'section'}
                      onChange={(e) =>
                        setDraftSections((prev) =>
                          prev.map((item) =>
                            item.id === sec.id
                              ? { ...item, itemType: e.target.value as TemplateItemType }
                              : item
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                    >
                      {ITEM_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block font-semibold text-slate-700 mb-1">Word Limit</label>
                    <input
                      type="number"
                      min={0}
                      value={sec.wordLimit}
                      onChange={(e) =>
                        setDraftSections((prev) =>
                          prev.map((item) =>
                            item.id === sec.id
                              ? { ...item, wordLimit: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono"
                    />
                  </div>
                </div>

                {sec.provenance?.rawExcerpt && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2">
                    <span className="font-semibold text-slate-700">Source Excerpt: </span>
                    {sec.provenance.rawExcerpt}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sec.mandatory}
                      onChange={(e) =>
                        setDraftSections((prev) =>
                          prev.map((item) =>
                            item.id === sec.id ? { ...item, mandatory: e.target.checked } : item
                          )
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    Mandatory field
                  </label>
                  {sec.conditionalLogic && (
                    <span className="text-amber-800 text-[11px]">
                      Conditional rule: {sec.conditionalLogic}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <span className="text-xs text-slate-600 font-mono tabular-nums">
            {draftSections.length} writable items will remain active
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Confirming...' : 'Confirm Extracted Structure'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
