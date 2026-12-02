import React from 'react';
import { GrantApplicationWorkspace, OrganizationProfile, PipelineItem, SearchAnalyticsEvent, TeamMember } from '../types/ngo';

interface OwnerDashboardPageProps {
  profile: OrganizationProfile;
  pipeline: PipelineItem[];
  applications: GrantApplicationWorkspace[];
  searchAnalytics: SearchAnalyticsEvent[];
  team: TeamMember[];
  catalogStats: { totalFunders: number; totalOpportunities: number };
  onAddTeamMember: (payload: { name: string; email: string; role: TeamMember['role'] }) => Promise<void>;
  onUpdateTeamRole: (id: string, role: TeamMember['role']) => Promise<void>;
  onNavigate: (page: 'profile' | 'search' | 'writer' | 'dashboard' | 'owner') => void;
}

export const OwnerDashboardPage: React.FC<OwnerDashboardPageProps> = ({
  profile, pipeline, applications, catalogStats, onNavigate,
}) => {
  const pipelineValue = pipeline.reduce((sum, item) => sum + item.maxGrant, 0);

  return (
    <div className="w-full max-w-none mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-md overflow-hidden bg-slate-50 border border-slate-200 shrink-0 flex items-center justify-center">
            <img src="/src/assets/images/avatar_org_emblem_1795878719119.jpg" alt={profile.organizationName} referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Owner &amp; Institutional Governance Dashboard</h1>
            <p className="text-xs text-slate-600 mt-0.5">{profile.organizationName} · {profile.registrationNumber} · Annual Budget: {profile.annualBudget}</p>
          </div>
        </div>
        <button type="button" onClick={() => onNavigate('profile')} className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap">Manage 12-Section Org Profile</button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 font-medium">Total Pipeline Potential</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">${(pipelineValue / 1000000).toFixed(2)}M</div>
          <div className="text-[11px] text-slate-500">Absorption cap: ${profile.largestGrantWeCouldAbsorb.toLocaleString()} / award</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 font-medium">Indexed Funding Catalog</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">{catalogStats.totalFunders} / {catalogStats.totalOpportunities}</div>
          <div className="text-[11px] text-slate-500">Deduplicated Funders / Open Opportunities</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 font-medium">Saved Pipeline Items</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">{pipeline.length}</div>
          <div className="text-[11px] text-slate-500">Funding opportunities tracked in the workspace</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 font-medium">Institutional Due Diligence</div>
          <div className="text-2xl font-bold text-emerald-800">{profile.institutionalChecksComplete ? 'Verified' : 'Pending'}</div>
          <div className="text-[11px] text-slate-500">{profile.policiesAndCompliance.length} active policies · {applications.length} active apps</div>
        </div>
      </div>
    </div>
  );
};
