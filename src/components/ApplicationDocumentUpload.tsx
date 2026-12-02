import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { HelpTooltip } from './HelpTooltip';
import {
  removeApplicationReferenceDocument,
  uploadApplicationReferenceDocument,
} from '../services/documentUploadService';
import {
  ApplicationReferenceDocument,
  GrantApplicationWorkspace,
} from '../types/ngo';

interface ApplicationDocumentUploadProps {
  applicationId: string;
  documents: ApplicationReferenceDocument[];
  onApplicationUpdated: (updated: GrantApplicationWorkspace) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onImportGuidance?: () => void;
  analyzingGuidance?: boolean;
}

export const ApplicationDocumentUpload: React.FC<ApplicationDocumentUploadProps> = ({
  applicationId,
  documents,
  onApplicationUpdated,
  onNotify,
  onImportGuidance,
  analyzingGuidance = false,
}) => {
  const { authFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setInlineError(null);
    setUploading(true);

    try {
      let latestWorkspace: GrantApplicationWorkspace | null = null;
      const files = Array.from(fileList);
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.docx') || lower.endsWith('.pdf')) {
          latestWorkspace = await uploadApplicationReferenceDocument(
            applicationId,
            file,
            authFetch
          );
        }
      }
      if (files[0]) {
        const { readFileAsBase64 } = await import('../utils/fileExports');
        const { readApiResponse } = await import('../lib/apiResponse');
        const base64Data = await readFileAsBase64(files[0]);
        const analyzeRes = await authFetch(`/api/applications/${applicationId}/analyze-guidance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: files[0].name,
            base64Data,
            importKind: 'template',
          }),
        });
        const analyzedData = await readApiResponse(analyzeRes);
        const { groundingSources: _unused, ...cleanApp } = analyzedData;
        latestWorkspace = {
          ...(latestWorkspace || cleanApp),
          ...cleanApp,
          referenceDocuments:
            latestWorkspace?.referenceDocuments || cleanApp.referenceDocuments,
        };
      }
      if (latestWorkspace) {
        onApplicationUpdated(latestWorkspace);
        const count = latestWorkspace.sections?.length || 0;
        onNotify(
          `Imported grant template "${files[0]?.name || 'template'}" and replaced default sections with ${count} extracted sections, subsections, fields, and questions.`,
          'success'
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not parse uploaded grant template.';
      setInlineError(message);
      onNotify(message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (docId: string) => {
    setRemovingId(docId);
    try {
      const updated = await removeApplicationReferenceDocument(
        applicationId,
        docId,
        authFetch
      );
      onApplicationUpdated(updated);
      if (expandedDocId === docId) setExpandedDocId(null);
      onNotify('Reference document removed from AI drafting context.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to remove reference document.',
        'error'
      );
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-3 pt-4 border-t border-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".docx,.pdf,.doc,.xlsx,.xls,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
        onChange={(e) => processFiles(e.target.files)}
        className="hidden"
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <span>Relevant grant documents</span>
            <HelpTooltip
              label="Relevant grant documents"
              text="Upload Word (.docx) or PDF (.pdf) files such as grant templates or guidance. Extracted text feeds directly into AI drafting."
            />
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Import Grant template or Import Grant Guidance to structure AI proposal generation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          <button
            type="button"
            disabled={uploading || analyzingGuidance}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {uploading ? 'Importing Template...' : 'Import Grant template'}
          </button>
          <button
            type="button"
            disabled={uploading || analyzingGuidance}
            onClick={() => {
              if (onImportGuidance) {
                onImportGuidance();
              } else {
                fileInputRef.current?.click();
              }
            }}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {analyzingGuidance ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {analyzingGuidance ? 'Analyzing Guidance...' : 'Import Grant Guidance'}
          </button>
        </div>
      </div>

      {inlineError && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 no-print">
          {inlineError}
        </div>
      )}

      {/* Extracted Documents List */}
      {documents.length > 0 && (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white">
          {documents.map((doc) => {
            const isExpanded = expandedDocId === doc.id;
            return (
              <div key={doc.id} className="p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {doc.fileName}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {doc.fileType.toUpperCase()} · {doc.wordCount.toLocaleString()} words ·{' '}
                        {doc.charCount.toLocaleString()} chars · Uploaded {doc.uploadedAt}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 no-print">
                    <button
                      type="button"
                      onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 inline-flex items-center gap-1"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3 h-3" /> Hide Text
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" /> Preview Extracted Text
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={removingId === doc.id}
                      onClick={() => handleDelete(doc.id)}
                      title="Remove document"
                      className="p-1.5 text-red-700 bg-red-50/60 border border-red-200 rounded hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                    {doc.extractedText || 'No selectable text extracted from this document.'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
