import React, { useState } from 'react';
import { Clock, History, RotateCcw, Save, X } from 'lucide-react';
import type { GrantApplicationWorkspace } from '../types/ngo';
import { computeWordDiff } from '../utils/proposalCompliance';

interface VersionDiffModalProps {
  open: boolean;
  application: GrantApplicationWorkspace;
  onClose: () => void;
  onCreateSnapshot: (label: string) => Promise<void>;
  onRestoreSnapshot: (versionId: string) => Promise<void>;
}

export const VersionDiffModal: React.FC<VersionDiffModalProps> = ({
  open,
  application,
  onClose,
  onCreateSnapshot,
  onRestoreSnapshot,
}) => {
  const [tab, setTab] = useState<'versions' | 'audit'>('versions');
  const [selectedVersionId, setSelectedVersionId] = useState<string>(
    application.versions?.[0]?.id || ''
  );
  const [newLabel, setNewLabel] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (open && application.versions?.length) {
      setSelectedVersionId((prev) =>
        prev && application.versions?.some((v) => v.id === prev)
          ? prev
          : application.versions![0].id
      );
    }
  }, [open, application.versions]);

  if (!open) return null;

  const versions = application.versions || [];
  const auditLogs = application.auditLogs || [];
  const selectedVersion = versions.find((v) => v.id === selectedVersionId) || versions[0];

  const handleSaveSnapshot = async () => {
    setBusy(true);
    try {
      await onCreateSnapshot(newLabel.trim() || 'Manual review checkpoint');
      setNewLabel('');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (versionId: string) => {
    setBusy(true);
    try {
      await onRestoreSnapshot(versionId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-lg max-w-5xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <History className="w-4 h-4 text-emerald-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Version History, Word Diffs &amp; Audit Trail
              </h3>
              <p className="text-xs text-slate-500">
                Automatic checkpoints are saved before every AI Write / AI Improve run and can be compared or restored.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setTab('versions')}
              className={`px-3 py-1 text-xs font-medium rounded ${
                tab === 'versions' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Snapshots &amp; Diff ({versions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3 py-1 text-xs font-medium rounded ${
                tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Audit Log ({auditLogs.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Checkpoint label..."
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveSnapshot}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" /> Save Snapshot
            </button>
          </div>
        </div>

        {tab === 'versions' ? (
          <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-4 border-r border-slate-200 overflow-y-auto divide-y divide-slate-100">
              {versions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No snapshots captured yet. Click &ldquo;Save Snapshot&rdquo; or run AI Write / AI Improve.
                </div>
              ) : (
                versions.map((ver) => {
                  const isActive = selectedVersion?.id === ver.id;
                  return (
                    <div
                      key={ver.id}
                      onClick={() => setSelectedVersionId(ver.id)}
                      className={`p-3.5 cursor-pointer space-y-1 transition-colors ${
                        isActive ? 'bg-emerald-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          v{ver.versionNumber} · {ver.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(ver.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-600 flex items-center justify-between pt-1">
                        <span>
                          {ver.summaryStats?.completedCount || 0} sections ·{' '}
                          {(ver.summaryStats?.totalWords || 0).toLocaleString()} words
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRestore(ver.id);
                          }}
                          className="px-2 py-0.5 text-[10px] font-sans font-semibold text-emerald-900 bg-white border border-emerald-300 rounded hover:bg-emerald-100 inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-2.5 h-2.5" /> Restore
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="md:col-span-8 overflow-y-auto p-5 space-y-4">
              {!selectedVersion ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Select a version snapshot on the left to inspect word-level differences against current drafts.
                </div>
              ) : (
                application.sections.map((currSec) => {
                  const snapSec = selectedVersion.sections.find((s) => s.id === currSec.id);
                  const oldText = snapSec?.content || '';
                  const newText = currSec.content || '';
                  if (oldText.trim() === newText.trim()) return null;
                  const diff = computeWordDiff(oldText, newText);

                  return (
                    <div key={currSec.id} className="border border-slate-200 rounded-md p-3.5 space-y-2">
                      <div className="text-xs font-bold text-slate-900">{currSec.title}</div>
                      <div className="text-xs leading-relaxed whitespace-pre-wrap bg-slate-50 p-2.5 rounded border border-slate-100">
                        {diff.map((tok, i) =>
                          tok.type === 'equal' ? (
                            <span key={i} className="text-slate-700">
                              {tok.text}{' '}
                            </span>
                          ) : tok.type === 'remove' ? (
                            <span key={i} className="bg-red-100 text-red-900 line-through px-0.5">
                              {tok.text}{' '}
                            </span>
                          ) : (
                            <span key={i} className="bg-emerald-100 text-emerald-950 font-medium px-0.5">
                              {tok.text}{' '}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {selectedVersion &&
                application.sections.every(
                  (currSec) =>
                    (selectedVersion.sections.find((s) => s.id === currSec.id)?.content || '').trim() ===
                    (currSec.content || '').trim()
                ) && (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Current drafts match v{selectedVersion.versionNumber} with zero text differences.
                  </div>
                )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6">
            {auditLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No governance events recorded yet.
              </div>
            ) : (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="text-left p-2.5 font-semibold">Timestamp</th>
                    <th className="text-left p-2.5 font-semibold">Actor</th>
                    <th className="text-left p-2.5 font-semibold">Action</th>
                    <th className="text-left p-2.5 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="p-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="p-2.5 font-medium text-slate-900">{log.actor}</td>
                      <td className="p-2.5 font-semibold text-emerald-800">{log.action}</td>
                      <td className="p-2.5 text-slate-600">{log.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
