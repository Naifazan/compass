import React, { useEffect, useState } from 'react';
import { BookMarked, CheckCircle2, Plus, Search, Trash2, X } from 'lucide-react';
import type { ContentLibraryBlock } from '../types/ngo';
import { useAuth } from '../contexts/AuthContext';
import { readApiResponse } from '../lib/apiResponse';

interface ContentLibraryDrawerProps {
  open: boolean;
  targetSectionTitle?: string;
  onClose: () => void;
  onInsertContent: (text: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORIES: ContentLibraryBlock['category'][] = [
  'Organizational History',
  'Safeguarding & PSEA',
  'MEAL Methodology',
  'Financial Controls',
  'Past Results',
  'Custom Evidence',
];

export const ContentLibraryDrawer: React.FC<ContentLibraryDrawerProps> = ({
  open,
  targetSectionTitle,
  onClose,
  onInsertContent,
  onNotify,
}) => {
  const { authFetch } = useAuth();
  const [blocks, setBlocks] = useState<ContentLibraryBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<ContentLibraryBlock['category']>('Past Results');
  const [newContent, setNewContent] = useState('');
  const [newCitation, setNewCitation] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    authFetch('/api/content-library')
      .then(readApiResponse)
      .then((data) => {
        if (active && Array.isArray(data)) setBlocks(data);
      })
      .catch((err) => {
        if (active) onNotify(err instanceof Error ? err.message : 'Failed to load library.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, authFetch, onNotify]);

  if (!open) return null;

  const filtered = blocks.filter((b) => {
    const matchesCategory = categoryFilter === 'All' || b.category === categoryFilter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      b.title.toLowerCase().includes(q) ||
      b.content.toLowerCase().includes(q) ||
      b.tags.some((t) => t.toLowerCase().includes(q));
    return matchesCategory && matchesQuery;
  });

  const handleCreate = async () => {
    if (!newTitle.trim() || !newContent.trim()) {
      onNotify('Provide a block title and verified evidence text.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/content-library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory,
          content: newContent.trim(),
          sourceCitation: newCitation.trim(),
          tags: [newCategory],
          verified: true,
        }),
      });
      const created = await readApiResponse(res);
      setBlocks((prev) => [created, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewCitation('');
      setShowCreateForm(false);
      onNotify('Saved reusable block to Organization Content Library.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save library block.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (blockId: string) => {
    try {
      const res = await authFetch(`/api/content-library/${blockId}`, { method: 'DELETE' });
      await readApiResponse(res);
      setBlocks((prev) => prev.filter((b) => b.id !== blockId));
      onNotify('Removed block from Content Library.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete block.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end no-print">
      <div className="bg-white w-full max-w-2xl h-full flex flex-col shadow-2xl border-l border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookMarked className="w-4 h-4 text-emerald-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Reusable NGO Content &amp; Evidence Library
              </h3>
              <p className="text-xs text-slate-500">
                {targetSectionTitle
                  ? `Inserting into: ${targetSectionTitle}`
                  : 'Insert vetted policies, track record, or MEAL prose directly into any proposal field.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search boilerplate, track record, safeguarding..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowCreateForm((s) => !s)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> New Block
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {showCreateForm && (
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-md p-4 space-y-3 text-xs">
              <div className="font-bold text-slate-900">Add Reusable Evidence Block</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Block title (e.g., Turkana Solar Borehole Track Record)"
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                />
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as ContentLibraryBlock['category'])
                  }
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={4}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Write reusable narrative paragraph, verified data points, or policy text..."
                className="w-full p-2.5 bg-white border border-slate-200 rounded"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={newCitation}
                  onChange={(e) => setNewCitation(e.target.value)}
                  placeholder="Source citation (e.g., 2025 Final Evaluation Report)"
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="px-3 py-1.5 border border-slate-300 bg-white rounded text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCreate}
                    className="px-3 py-1.5 bg-emerald-800 text-white font-semibold rounded hover:bg-emerald-900"
                  >
                    {saving ? 'Saving...' : 'Save Block'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Loading organization content library...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No matching content blocks found.
            </div>
          ) : (
            filtered.map((block) => (
              <div key={block.id} className="border border-slate-200 rounded-md p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wide text-emerald-800 font-semibold">
                      {block.category}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <span>{block.title}</span>
                      {block.verified && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      )}
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onInsertContent(block.content);
                        onClose();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800"
                    >
                      Insert Into Section
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(block.id)}
                      title="Delete block"
                      className="p-1.5 text-red-700 hover:bg-red-50 rounded border border-slate-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {block.content}
                </p>
                {block.sourceCitation && (
                  <div className="text-[11px] text-slate-500">
                    Citation: {block.sourceCitation} · Updated {block.updatedAt}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
