import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageSquare,
  Paperclip,
  Table2,
} from 'lucide-react';
import type { ProposalSection } from '../types/ngo';
import { isSectionPopulated } from '../utils/proposalCompliance';

interface TemplateOutlineSidebarProps {
  sections: ProposalSection[];
  activeSectionId: string | null;
  onSelectSection: (sectionId: string) => void;
}

type OutlineFilter = 'all' | 'mandatory' | 'review' | 'overlimit' | 'comments' | 'locked';

export const TemplateOutlineSidebar: React.FC<TemplateOutlineSidebarProps> = ({
  sections,
  activeSectionId,
  onSelectSection,
}) => {
  const [filter, setFilter] = useState<OutlineFilter>('all');

  const filtered = sections.filter((sec) => {
    const wordCount = sec.content.trim() ? sec.content.trim().split(/\s+/).length : 0;
    const overWords = sec.wordLimit > 0 && wordCount > sec.wordLimit;
    const overChars =
      typeof sec.charLimit === 'number' && sec.charLimit > 0 && sec.content.length > sec.charLimit;

    if (filter === 'mandatory') return Boolean(sec.mandatory);
    if (filter === 'review') return Boolean(sec.provenance?.needsHumanReview);
    if (filter === 'overlimit') return overWords || overChars;
    if (filter === 'comments') return (sec.comments || []).some((c) => !c.resolved);
    if (filter === 'locked') return Boolean(sec.lockedAgainstAi);
    return true;
  });

  const filterButtons: Array<{ key: OutlineFilter; label: string }> = [
    { key: 'all', label: `All (${sections.length})` },
    { key: 'mandatory', label: 'Mandatory' },
    { key: 'review', label: 'Review' },
    { key: 'overlimit', label: 'Over Limit' },
    { key: 'comments', label: 'Comments' },
    { key: 'locked', label: 'Locked' },
  ];

  return (
    <aside className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3 lg:sticky lg:top-20 max-h-[calc(100vh-7rem)] flex flex-col no-print">
      <div className="border-b border-slate-100 pb-2">
        <div className="text-xs font-bold text-slate-900">Template Outline</div>
        <p className="text-[11px] text-slate-500">
          Jump to any extracted writable item
        </p>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {filterButtons.map((btn) => (
          <button
            key={btn.key}
            type="button"
            onClick={() => setFilter(btn.key)}
            className={`px-2 py-1 text-[10px] font-medium rounded border transition-colors ${
              filter === btn.key
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>

      <div className="overflow-y-auto divide-y divide-slate-100 pr-1 flex-1">
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-[11px] text-slate-500">
            No items match this filter.
          </div>
        ) : (
          filtered.map((sec) => {
            const populated = isSectionPopulated(sec);
            const wordCount = sec.content.trim() ? sec.content.trim().split(/\s+/).length : 0;
            const overWords = sec.wordLimit > 0 && wordCount > sec.wordLimit;
            const overChars =
              typeof sec.charLimit === 'number' &&
              sec.charLimit > 0 &&
              sec.content.length > sec.charLimit;
            const overLimit = overWords || overChars;
            const openComments = (sec.comments || []).filter((c) => !c.resolved).length;
            const indent =
              sec.itemType === 'subfield' || sec.itemType === 'sub_question'
                ? 'pl-5'
                : sec.itemType === 'subsection' ||
                  sec.itemType === 'field' ||
                  sec.itemType === 'question'
                ? 'pl-3'
                : 'pl-1.5';
            const isSelected = activeSectionId === sec.id;

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onSelectSection(sec.id)}
                className={`w-full py-2 pr-2 ${indent} text-left transition-colors flex items-start justify-between gap-2 ${
                  isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[11px] font-semibold text-slate-800 line-clamp-2 leading-snug">
                    {sec.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums text-slate-500">
                    {sec.itemType === 'table' && <Table2 className="w-3 h-3 text-slate-600" />}
                    {sec.itemType === 'attachment' && (
                      <Paperclip className="w-3 h-3 text-slate-600" />
                    )}
                    <span>
                      {wordCount}
                      {sec.wordLimit > 0 ? `/${sec.wordLimit}w` : 'w'}
                    </span>
                    {sec.mandatory && <span className="text-emerald-800 font-sans">Req</span>}
                    {sec.provenance?.needsHumanReview && (
                      <span className="text-amber-700 font-sans">Review</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0 pt-0.5">
                  {sec.lockedAgainstAi && (
                    <span title="Locked against AI overwrite">
                      <Lock className="w-3 h-3 text-slate-600" />
                    </span>
                  )}
                  {openComments > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-700">
                      <MessageSquare className="w-3 h-3" />
                      {openComments}
                    </span>
                  )}
                  {overLimit ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  ) : populated ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
