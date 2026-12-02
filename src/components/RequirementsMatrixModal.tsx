import React from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, X } from 'lucide-react';
import type { GrantApplicationWorkspace } from '../types/ngo';
import {
  computeWorkspaceReadiness,
  inferComponentBindingsForSection,
  isSectionPopulated,
} from '../utils/proposalCompliance';

interface RequirementsMatrixModalProps {
  open: boolean;
  application: GrantApplicationWorkspace;
  onClose: () => void;
  onJumpToSection: (sectionId: string) => void;
}

export const RequirementsMatrixModal: React.FC<RequirementsMatrixModalProps> = ({
  open,
  application,
  onClose,
  onJumpToSection,
}) => {
  if (!open) return null;

  const readiness = computeWorkspaceReadiness(application);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-lg max-w-6xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Requirement Traceability &amp; Submission Readiness Matrix
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              End-to-end compliance audit mapping each donor requirement back to its source location, bound drivers, owner, and draft status.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">Overall Readiness</div>
            <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
              {readiness.readinessPercent}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Mandatory Complete</div>
            <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
              {readiness.completedMandatory}/{readiness.totalMandatory}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Limit Violations</div>
            <div
              className={`font-mono tabular-nums font-bold text-sm ${
                readiness.overLimitCount > 0 ? 'text-red-700' : 'text-emerald-800'
              }`}
            >
              {readiness.overLimitCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Eligibility Verified</div>
            <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
              {readiness.verifiedEligibilityCount}/{readiness.totalEligibilityCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Open Comments</div>
            <div
              className={`font-mono tabular-nums font-bold text-sm ${
                readiness.unresolvedCommentsCount > 0 ? 'text-amber-700' : 'text-emerald-800'
              }`}
            >
              {readiness.unresolvedCommentsCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Budget Ceiling Check</div>
            <div
              className={`font-semibold text-xs mt-0.5 ${
                readiness.budgetCheck.compliant ? 'text-emerald-800' : 'text-red-700'
              }`}
            >
              {readiness.budgetCheck.compliant
                ? 'Compliant'
                : `${readiness.budgetCheck.violations.length} Blocker(s)`}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6">
          <table className="w-full text-xs border-collapse min-w-[920px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="text-left p-2.5 font-semibold">Requirement / Element</th>
                <th className="text-left p-2.5 font-semibold">Source Location</th>
                <th className="text-left p-2.5 font-semibold">Bound Drivers</th>
                <th className="text-left p-2.5 font-semibold">Owner</th>
                <th className="text-left p-2.5 font-semibold">Approval</th>
                <th className="text-right p-2.5 font-semibold">Words / Limit</th>
                <th className="text-left p-2.5 font-semibold">Compliance</th>
                <th className="text-right p-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {application.sections.map((sec) => {
                const populated = isSectionPopulated(sec);
                const wordCount = sec.content.trim() ? sec.content.trim().split(/\s+/).length : 0;
                const overWords = sec.wordLimit > 0 && wordCount > sec.wordLimit;
                const overChars =
                  typeof sec.charLimit === 'number' &&
                  sec.charLimit > 0 &&
                  sec.content.length > sec.charLimit;
                const overLimit = overWords || overChars;
                const bindings = inferComponentBindingsForSection(sec);

                return (
                  <tr key={sec.id} className="hover:bg-slate-50 align-top">
                    <td className="p-2.5 max-w-xs">
                      <div className="font-semibold text-slate-900">{sec.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {sec.itemType || 'section'} {sec.mandatory ? '· Mandatory' : '· Optional'}
                        {sec.maxPoints ? ` · ${sec.maxPoints} pts` : ''}
                      </div>
                    </td>
                    <td className="p-2.5 text-[11px] text-slate-600 font-mono">
                      {sec.provenance?.locationRef || application.guidanceFileName || 'Workspace'}
                    </td>
                    <td className="p-2.5 text-[11px] text-slate-700">
                      {bindings
                        .map((k) => application.grantComponents[k]?.label)
                        .filter(Boolean)
                        .join(', ')}
                    </td>
                    <td className="p-2.5 text-slate-700">{sec.assignedTo || 'Unassigned'}</td>
                    <td className="p-2.5">
                      <span
                        className={`font-medium ${
                          sec.approvalStatus === 'approved'
                            ? 'text-emerald-800'
                            : sec.approvalStatus === 'in_review'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {sec.approvalStatus === 'approved'
                          ? 'Approved'
                          : sec.approvalStatus === 'in_review'
                          ? 'In Review'
                          : 'Draft'}
                      </span>
                    </td>
                    <td
                      className={`p-2.5 text-right font-mono tabular-nums ${
                        overLimit ? 'text-red-700 font-bold' : 'text-slate-700'
                      }`}
                    >
                      {wordCount}
                      {sec.wordLimit > 0 ? ` / ${sec.wordLimit}` : ''}
                    </td>
                    <td className="p-2.5">
                      {overLimit ? (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" /> Over Limit
                        </span>
                      ) : !populated && sec.mandatory ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" /> Missing
                        </span>
                      ) : populated ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                        </span>
                      ) : (
                        <span className="text-slate-500">Optional</span>
                      )}
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToSection(sec.id);
                          onClose();
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:underline inline-flex items-center gap-1"
                      >
                        Go <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            Close Matrix
          </button>
        </div>
      </div>
    </div>
  );
};
