import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Crosshair,
  ExternalLink,
  FileText,
  FolderKanban,
  PenTool,
  Search,
  Trash2,
} from 'lucide-react';
import { GrantApplicationWorkspace, OrganizationProfile, PipelineItem } from '../types/ngo';

interface UserDashboardPageProps {
  profile: OrganizationProfile;
  pipeline: PipelineItem[];
  applications: GrantApplicationWorkspace[];
  onUpdatePipelineStage: (id: string, stage: PipelineItem['stage']) => Promise<void>;
  onDeletePipelineItem: (id: string) => Promise<void>;
  onDeleteApplication: (id: string) => Promise<void>;
  onOpenAppInWriter: (appId: string) => void;
  onOpenPipelineItemInWriter: (item: PipelineItem) => void;
  onOpenFit: (itemId: string) => void;
  onNavigate: (page: 'profile' | 'search' | 'writer' | 'dashboard' | 'owner') => void;
}

const PIPELINE_STAGES: Array<PipelineItem['stage']> = [
  'Discovery',
  'Eligibility Review',
  'Drafting',
  'Internal Review',
  'Submitted',
];

type DashboardSubPage = 'overview' | 'pipeline' | 'applications';

export const UserDashboardPage: React.FC<UserDashboardPageProps> = ({
  profile,
  pipeline,
  applications,
  onUpdatePipelineStage,
  onDeletePipelineItem,
  onDeleteApplication,
  onOpenAppInWriter,
  onOpenPipelineItemInWriter,
  onOpenFit,
  onNavigate,
}) => {
  const [subPage, setSubPage] = useState<DashboardSubPage>('overview');
  const [selectedStage, setSelectedStage] = useState<string>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredPipeline =
    selectedStage === 'all'
      ? pipeline
      : pipeline.filter((item) => item.stage === selectedStage);

  const formatCurrency = (amt: number) => {
    if (!amt) return '$0';
    if (amt >= 1_000_000) return `$${(amt / 1_000_000).toFixed(1)}M`;
    if (amt >= 1_000) return `$${(amt / 1_000).toFixed(0)}k`;
    return `$${amt.toLocaleString()}`;
  };

  const handleDeletePipeline = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeletePipelineItem(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteApp = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteApplication(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              User Workspace Dashboard
            </h1>
          </div>
          <p className="text-sm font-medium text-emerald-800 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-emerald-700" />
            {profile.organizationName || 'Organization Workspace'}
          </p>
          <p className="text-xs text-slate-500">
            Access your Saved Grants Pipeline and Active Proposal Workspaces from dedicated views below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('search')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-slate-500" /> Search Grants
          </button>
          <button
            type="button"
            onClick={() => onNavigate('writer')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <PenTool className="w-3.5 h-3.5" /> Open Proposal Writer
          </button>
        </div>
      </div>

      {/* Sub-page Navigation Strip when viewing Pipeline or Applications */}
      {subPage !== 'overview' && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-xs">
          <button
            type="button"
            onClick={() => setSubPage('overview')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard Overview
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubPage('pipeline')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                subPage === 'pipeline'
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Saved Grants Pipeline ({pipeline.length})
            </button>
            <button
              type="button"
              onClick={() => setSubPage('applications')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                subPage === 'applications'
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Active Proposal Workspaces ({applications.length})
            </button>
          </div>
        </div>
      )}

      {/* Overview: Dedicated Page Launcher Buttons */}
      {subPage === 'overview' && (
        <div className="space-y-6">
          {/* Stats Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-medium">Saved in Pipeline</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{pipeline.length}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">Tracked opportunities</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-medium">In Drafting Stage</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {pipeline.filter((p) => p.stage === 'Drafting').length}
              </div>
              <div className="text-[11px] text-blue-600 mt-0.5">Active proposals</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-medium">Proposal Workspaces</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{applications.length}</div>
              <div className="text-[11px] text-slate-600 mt-0.5">Narrative workspaces</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
              <div className="text-xs text-slate-500 font-medium">Submitted / Final</div>
              <div className="text-2xl font-bold text-emerald-800 mt-1">
                {pipeline.filter((p) => p.stage === 'Submitted').length}
              </div>
              <div className="text-[11px] text-emerald-700 mt-0.5">Ready for award</div>
            </div>
          </div>

          {/* Two Dedicated Page Buttons: Pipeline & Applications */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5 shadow-xs hover:border-emerald-300 transition-colors">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                    <FolderKanban className="w-3.5 h-3.5" /> Pipeline Page
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {pipeline.length} {pipeline.length === 1 ? 'grant' : 'grants'}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 pt-1">
                  Saved Grants Pipeline
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Open the Saved Grants Pipeline page to view all grants saved from search or grant advertisement web links in a structured table, update stages, or remove individual items.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubPage('pipeline')}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <FolderKanban className="w-4 h-4" />
                Open Saved Grants Pipeline ({pipeline.length})
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5 shadow-xs hover:border-emerald-300 transition-colors">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded">
                    <FileText className="w-3.5 h-3.5" /> Applications Page
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {applications.length} {applications.length === 1 ? 'workspace' : 'workspaces'}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 pt-1">
                  Active Proposal Workspaces
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Open the Active Proposal Workspaces page to view all grant applications in a structured table, resume drafting in Proposal Writer, or delete individual workspaces.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubPage('applications')}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4" />
                Open Active Proposal Workspaces ({applications.length})
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Page 1: Saved Grants Pipeline Table */}
      {subPage === 'pipeline' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-emerald-800" />
                Saved Grants Pipeline ({pipeline.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Structured table of saved institutional grants and web advertisement opportunities.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedStage('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  selectedStage === 'all'
                    ? 'bg-emerald-800 text-white font-semibold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All ({pipeline.length})
              </button>
              {PIPELINE_STAGES.map((stg) => {
                const count = pipeline.filter((p) => p.stage === stg).length;
                return (
                  <button
                    key={stg}
                    type="button"
                    onClick={() => setSelectedStage(stg)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      selectedStage === stg
                        ? 'bg-emerald-800 text-white font-semibold'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {stg} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {filteredPipeline.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
              <FolderKanban className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {selectedStage === 'all'
                  ? 'No saved grants in your pipeline yet.'
                  : `No grants currently in "${selectedStage}" stage.`}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Search grants or paste a grant advertisement web link in Grant Search and click Save to add them to this table.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('search')}
                className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" /> Search Grant Opportunities
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse min-w-[920px]">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="text-left p-3.5 font-semibold">Grant Opportunity</th>
                    <th className="text-left p-3.5 font-semibold">Funder / Donor</th>
                    <th className="text-left p-3.5 font-semibold">Award Range</th>
                    <th className="text-left p-3.5 font-semibold">Deadline</th>
                    <th className="text-center p-3.5 font-semibold">Fit Score</th>
                    <th className="text-left p-3.5 font-semibold">Pipeline Stage</th>
                    <th className="text-right p-3.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPipeline.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 align-middle">
                      <td className="p-3.5 max-w-[280px]">
                        <div className="font-semibold text-slate-900">{item.title}</div>
                        {item.websiteUrl && (
                          <a
                            href={item.websiteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-800 hover:underline mt-0.5"
                          >
                            <ExternalLink className="w-3 h-3" /> Official Link
                          </a>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        <div className="font-medium text-slate-800">{item.funderName || 'Institutional Donor'}</div>
                        {item.funderType && (
                          <div className="text-[11px] text-slate-500">{item.funderType}</div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatCurrency(item.minGrant)} – {formatCurrency(item.maxGrant)}
                      </td>
                      <td className="p-3.5 text-slate-700 whitespace-nowrap">
                        {item.deadlineLabel || 'Rolling / Not specified'}
                      </td>
                      <td className="p-3.5 text-center">
                        <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-semibold">
                          {item.fitScore ?? 0}%
                        </span>
                      </td>
                      <td className="p-3.5">
                        <select
                          value={item.stage}
                          onChange={(e) =>
                            onUpdatePipelineStage(item.id, e.target.value as PipelineItem['stage'])
                          }
                          className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-800 font-medium focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        >
                          {PIPELINE_STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenFit(item.itemId)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1"
                            aria-label={`Fit analysis for ${item.title}`}
                          >
                            <Crosshair className="w-3 h-3" aria-hidden="true" /> Fit Analysis
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPipelineItemInWriter(item)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 inline-flex items-center gap-1"
                          >
                            <PenTool className="w-3 h-3" /> Draft
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDeletePipeline(item.id)}
                            title="Delete saved grant from pipeline"
                            className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Sub-Page 2: Active Proposal Workspaces Table */}
      {subPage === 'applications' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-800" />
                Active Proposal Workspaces ({applications.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Structured table of all active proposal workspaces, progress, and deletion controls.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('writer')}
              className="px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 flex items-center gap-1.5"
            >
              <PenTool className="w-3.5 h-3.5" /> Open Proposal Writer
            </button>
          </div>

          {applications.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">No active proposal workspaces found.</p>
              <p className="text-xs text-slate-500">
                Open the Proposal Writer to create a new proposal workspace.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('writer')}
                className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5"
              >
                <PenTool className="w-3.5 h-3.5" /> Start New Proposal Workspace
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse min-w-[920px]">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="text-left p-3.5 font-semibold">Proposal / Grant Title</th>
                    <th className="text-left p-3.5 font-semibold">Donor</th>
                    <th className="text-left p-3.5 font-semibold">Narrative Progress</th>
                    <th className="text-left p-3.5 font-semibold">Budget &amp; MEAL</th>
                    <th className="text-left p-3.5 font-semibold">Status</th>
                    <th className="text-left p-3.5 font-semibold">Last Edited</th>
                    <th className="text-right p-3.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {applications.map((app) => {
                    const draftedSections = app.sections.filter(
                      (s) => s.content.trim().length > 0
                    ).length;
                    const hasBudget = Boolean(app.budgetSheets && app.budgetSheets.length > 0);
                    const hasMeal = Boolean(
                      app.mealPlanMarkdown || (app.logframeRows && app.logframeRows.length > 0)
                    );

                    return (
                      <tr key={app.id} className="hover:bg-slate-50/80 align-middle">
                        <td className="p-3.5 max-w-[280px]">
                          <div className="font-semibold text-slate-900">
                            {app.grantTitle || 'Untitled Proposal Workspace'}
                          </div>
                          {app.grantWebsiteUrl && (
                            <a
                              href={app.grantWebsiteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-emerald-800 hover:underline mt-0.5"
                            >
                              <ExternalLink className="w-3 h-3" /> Grant Call Link
                            </a>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-700 font-medium">
                          {app.donorName || 'Institutional Donor'}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-800">
                          {draftedSections} / {app.sections.length} sections
                        </td>
                        <td className="p-3.5 text-slate-600">
                          <div>Budget: {hasBudget ? 'Configured' : 'Pending'}</div>
                          <div>MEAL: {hasMeal ? 'Ready' : 'Pending'}</div>
                        </td>
                        <td className="p-3.5">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-medium">
                            {app.status || 'Drafting'}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {app.lastEdited}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenAppInWriter(app.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded hover:bg-emerald-900 inline-flex items-center gap-1"
                            >
                              Open <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === app.id}
                              onClick={() => handleDeleteApp(app.id)}
                              title="Delete proposal workspace"
                              className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
