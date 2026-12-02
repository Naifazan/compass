import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  PenTool,
  Search,
  Shield,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FitAnalysisModal } from './components/FitAnalysisModal';
import { GeminiChatbotDrawer } from './components/GeminiChatbotDrawer';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DEFAULT_ORG_PROFILE } from './data/defaultProfile';
import { GrantSearchPage } from './pages/GrantSearchPage';
import { OrganizationProfilePage } from './pages/OrganizationProfilePage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { ProposalWriterPage } from './pages/ProposalWriterPage';
import { UserDashboardPage } from './pages/UserDashboardPage';
import {
  FunderOrOpportunityItem,
  GrantApplicationWorkspace,
  OrganizationProfile,
  PipelineItem,
  SearchAnalyticsEvent,
  TeamMember,
} from './types/ngo';

type PageKey = 'dashboard' | 'profile' | 'search' | 'writer' | 'owner';

const NAV_ITEMS: Array<{
  key: PageKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'dashboard', label: 'User Dashboard', icon: LayoutDashboard },
  { key: 'profile', label: 'Org Profile', icon: Building2 },
  { key: 'search', label: 'Grant Search', icon: Search },
  { key: 'writer', label: 'Proposal Writer', icon: PenTool },
  { key: 'owner', label: 'Owner Dashboard', icon: Shield },
];

function GrantCompassShell() {
  const { user, loading: authLoading, authError, authErrorCode, clearAuthError, signInWithGoogle, signOutUser, authFetch } =
    useAuth();

  const [activePage, setActivePage] = useState<PageKey>(() => {
    const params = new URLSearchParams(window.location.search);
    const pageParam = params.get('page') as PageKey;
    if (pageParam && ['dashboard', 'profile', 'search', 'writer', 'owner'].includes(pageParam)) {
      return pageParam;
    }
    if (params.has('q') || params.has('tab') || params.has('focus')) return 'search';
    return 'dashboard';
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set('page', activePage);
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', newUrl);
  }, [activePage]);

  const [profile, setProfile] = useState<OrganizationProfile>(() => {
    let base = DEFAULT_ORG_PROFILE;
    try {
      const savedBrand = localStorage.getItem('grantcompass_brand_colors');
      if (savedBrand) {
        const parsed = JSON.parse(savedBrand);
        base = {
          ...base,
          brandColors: { ...(base.brandColors || {}), ...parsed },
        };
      }
    } catch {}
    return base;
  });

  useEffect(() => {
    const brand = profile.brandColors || {
      primary: '#065f46',
      secondary: '#047857',
      title: '#0f172a',
      subtitle: '#475569',
    };
    try {
      localStorage.setItem('grantcompass_brand_colors', JSON.stringify(brand));
      document.documentElement.style.setProperty('--brand-primary', brand.primary);
      document.documentElement.style.setProperty('--brand-secondary', brand.secondary);
      document.documentElement.style.setProperty('--brand-title', brand.title);
      document.documentElement.style.setProperty('--brand-subtitle', brand.subtitle);
    } catch {}
  }, [profile.brandColors]);

  const [pipeline, setPipeline] = useState<PipelineItem[]>([]);
  const [applications, setApplications] = useState<GrantApplicationWorkspace[]>([]);
  const [activeAppId, setActiveAppId] = useState<string>('');
  const [searchAnalytics, setSearchAnalytics] = useState<SearchAnalyticsEvent[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [catalogStats, setCatalogStats] = useState({ totalFunders: 212, totalOpportunities: 160 });
  const [chatOpen, setChatOpen] = useState(false);
  const [fitItemId, setFitItemId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  // Firebase refuses Google sign-in from hosts missing from its authorized-domain list.
  // That failure gets a persistent notice (with the exact host to allowlist) instead of a toast.
  const unauthorizedDomain = authErrorCode === 'auth/unauthorized-domain';
  const allowlistHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const [copiedHost, setCopiedHost] = useState(false);

  const copyAllowlistHost = useCallback(async () => {
    if (!allowlistHost) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(allowlistHost);
      } else {
        const el = document.createElement('textarea');
        el.value = allowlistHost;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2500);
    } catch {
      setCopiedHost(false);
    }
  }, [allowlistHost]);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.type === 'error' ? 10000 : 4500;
    const t = setTimeout(() => setToast(null), duration);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (authError && authErrorCode !== 'auth/unauthorized-domain') {
      notify(authError, 'error');
    }
  }, [authError, authErrorCode, notify]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) {
      setProfile((prev) => {
        let brand = prev.brandColors;
        try {
          const savedBrand = localStorage.getItem('grantcompass_brand_colors');
          if (savedBrand) brand = JSON.parse(savedBrand);
        } catch {}
        return { ...DEFAULT_ORG_PROFILE, brandColors: brand || DEFAULT_ORG_PROFILE.brandColors };
      });
      setPipeline([]);
      setApplications([]);
      setActiveAppId('');
      setSearchAnalytics([]);
      setTeam([]);
      return;
    }

    try {
      const res = await authFetch('/api/dashboard/summary');
      if (!res.ok) return;
      const data = await res.json();
      if (data.profile) {
        let brandColors = data.profile.brandColors;
        try {
          const savedBrand = localStorage.getItem('grantcompass_brand_colors');
          if (savedBrand) {
            brandColors = {
              ...DEFAULT_ORG_PROFILE.brandColors,
              ...data.profile.brandColors,
              ...JSON.parse(savedBrand),
            };
          }
        } catch {}
        setProfile({
          ...data.profile,
          brandColors: brandColors || DEFAULT_ORG_PROFILE.brandColors,
        });
      }
      if (data.pipeline) setPipeline(data.pipeline);
      if (data.applications) {
        setApplications(data.applications);
        setActiveAppId((prev) =>
          prev && data.applications.some((a: GrantApplicationWorkspace) => a.id === prev)
            ? prev
            : ''
        );
      }
      if (data.searchAnalytics) setSearchAnalytics(data.searchAnalytics);
      if (data.team) setTeam(data.team);
      if (data.catalogStats) setCatalogStats(data.catalogStats);
    } catch {
      // Non-fatal load warning handled gracefully in page views
    }
  }, [user, authFetch]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const pipelineIds = new Set(pipeline.map((p) => p.itemId));

  const requireSignedInAction = (): boolean => {
    if (!user) {
      notify('Please sign in with Google to save changes to your organization workspace.', 'error');
      return false;
    }
    return true;
  };

  const handleSaveProfile = async (updated: OrganizationProfile) => {
    if (updated.brandColors) {
      try {
        localStorage.setItem('grantcompass_brand_colors', JSON.stringify(updated.brandColors));
      } catch {}
    }
    setProfile(updated);
    if (!user) return;
    const res = await authFetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    if (!res.ok) throw new Error('Failed to save profile.');
    const saved = await res.json();
    setProfile((prev) => ({
      ...saved,
      brandColors: updated.brandColors || saved.brandColors || prev.brandColors,
    }));
  };

  // Optimistic pipeline toggle with rollback toast on failure
  const handleTogglePipelineOptimistic = async (item: FunderOrOpportunityItem) => {
    if (!requireSignedInAction()) return;
    const prevPipeline = [...pipeline];
    const exists = prevPipeline.some((p) => p.itemId === item.id);

    if (exists) {
      setPipeline((curr) => curr.filter((p) => p.itemId !== item.id));
    } else {
      const optimistic: PipelineItem = {
        id: `temp-${Date.now()}`,
        itemId: item.id,
        kind: item.kind,
        title: item.name,
        funderName: item.funderName,
        funderType: item.funderType,
        minGrant: item.minGrant,
        maxGrant: item.maxGrant,
        deadlineLabel: item.deadlineLabel,
        websiteUrl: item.websiteUrl,
        focusAreas: item.focusAreas,
        fitScore: item.fitScore ?? 80,
        stage: 'Discovery',
        assignedTo: profile.contactPerson || 'Elena Vance',
        addedAt: '28/11/2026',
      };
      setPipeline((curr) => [optimistic, ...curr]);
    }

    try {
      const res = await authFetch('/api/pipeline/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item }),
      });
      if (!res.ok) throw new Error('Could not update pipeline.');
      const data = await res.json();
      setPipeline(data.pipeline);
      notify(
        data.inPipeline
          ? `Added "${item.name.slice(0, 42)}" to pipeline.`
          : `Removed "${item.name.slice(0, 42)}" from pipeline.`,
        'success'
      );
    } catch {
      setPipeline(prevPipeline);
      notify('Pipeline update failed — rolled back previous state.', 'error');
    }
  };

  const handleOpenInWriter = async (item: FunderOrOpportunityItem) => {
    if (!requireSignedInAction()) return;
    try {
      const res = await authFetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grantId: item.id,
          grantTitle: item.name,
          donorName: item.funderName,
          grantWebsiteUrl: item.websiteUrl,
        }),
      });
      if (!res.ok) throw new Error('Could not open application workspace.');
      const app: GrantApplicationWorkspace = await res.json();
      setApplications((prev) => (prev.some((a) => a.id === app.id) ? prev : [app, ...prev]));
      setActiveAppId(app.id);
      setActivePage('writer');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to open writer.', 'error');
    }
  };

  const handleOpenSavedPipelineItemInWriter = (item: PipelineItem) =>
    handleOpenInWriter({
      id: item.itemId,
      kind: item.kind,
      ein: '',
      name: item.title,
      funderName: item.funderName,
      funderType: item.funderType,
      location: '',
      regions: [],
      focusAreas: item.focusAreas,
      fundingTypes: [],
      minGrant: item.minGrant,
      maxGrant: item.maxGrant,
      avgGrant: Math.round((item.minGrant + item.maxGrant) / 2),
      deadline: null,
      deadlineLabel: item.deadlineLabel,
      summary: '',
      websiteUrl: item.websiteUrl,
    });

  const handleOpenFit = useCallback(
    (itemId: string) => {
      if (!user) {
        notify('Please sign in with Google to run a fit analysis.', 'error');
        return;
      }
      if (!pipeline.some((p) => p.itemId === itemId)) {
        notify('Save this grant to your pipeline before running a fit analysis.', 'error');
        return;
      }
      setFitItemId(itemId);
    },
    [user, pipeline, notify]
  );

  const handleCreateNewApp = async (payload: {
    grantTitle: string;
    donorName: string;
    grantWebsiteUrl: string;
  }) => {
    if (!requireSignedInAction()) return;
    const res = await authFetch('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Failed to create application.');
    const created: GrantApplicationWorkspace = await res.json();
    setApplications((prev) => [created, ...prev]);
    setActiveAppId(created.id);
    notify(`Created application workspace for "${created.grantTitle}".`, 'success');
  };

  const handleUpdateApp = async (updated: GrantApplicationWorkspace) => {
    if (!requireSignedInAction()) return;
    const res = await authFetch(`/api/applications/${updated.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    if (!res.ok) throw new Error('Failed to save application.');
    const saved: GrantApplicationWorkspace = await res.json();
    setApplications((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
    notify('Application saved.', 'success');
  };

  const handleSyncAppState = (updated: GrantApplicationWorkspace) => {
    setApplications((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleUpdatePipelineStage = async (id: string, stage: PipelineItem['stage']) => {
    if (!requireSignedInAction()) return;
    const res = await authFetch(`/api/pipeline/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    if (res.ok) {
      const updated = await res.json();
      setPipeline((prev) => prev.map((p) => (p.id === id ? updated : p)));
      notify(`Stage updated to ${stage}.`, 'success');
    }
  };

  const handleDeletePipelineItem = async (id: string) => {
    if (!requireSignedInAction()) return;
    const prevPipeline = [...pipeline];
    setPipeline((prev) => prev.filter((p) => p.id !== id));
    try {
      const res = await authFetch(`/api/pipeline/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete grant from pipeline.');
      notify('Removed grant from Saved Grants Pipeline.', 'success');
    } catch (err) {
      setPipeline(prevPipeline);
      notify(err instanceof Error ? err.message : 'Failed to delete pipeline grant.', 'error');
    }
  };

  const handleDeleteApplication = async (id: string) => {
    if (!requireSignedInAction()) return;
    const prevApps = [...applications];
    setApplications((prev) => prev.filter((a) => a.id !== id));
    if (activeAppId === id) {
      setActiveAppId('');
    }
    try {
      const res = await authFetch(`/api/applications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete application workspace.');
      notify('Deleted proposal workspace.', 'success');
    } catch (err) {
      setApplications(prevApps);
      notify(err instanceof Error ? err.message : 'Failed to delete workspace.', 'error');
    }
  };

  const handleAddTeamMember = async (payload: {
    name: string;
    email: string;
    role: TeamMember['role'];
  }) => {
    if (!requireSignedInAction()) return;
    const res = await authFetch('/api/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const next = await res.json();
      setTeam(next);
      notify(`Invited ${payload.name} as ${payload.role}.`, 'success');
    }
  };

  const handleUpdateTeamRole = async (id: string, role: TeamMember['role']) => {
    if (!requireSignedInAction()) return;
    const res = await authFetch(`/api/team/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      const next = await res.json();
      setTeam(next);
      notify('Team role updated.', 'success');
    }
  };

  const activeNavTitle = NAV_ITEMS.find((n) => n.key === activePage)?.label || 'Workspace';
  const activeApp = applications.find((a) => a.id === activeAppId) || applications[0];

  const renderAuthGate = (sectionLabel: string) => (
    <div className="max-w-lg mx-auto my-16 px-6">
      <div className="bg-white border border-slate-200 rounded-lg p-7 text-center space-y-4">
        <Shield className="w-8 h-8 text-emerald-700 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">
          Sign in to access {sectionLabel}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Sign in with Google to synchronize your 12-section Organization Profile, grant pipeline, AI proposal workspaces, and saved review notes securely across sessions.
        </p>
        {authError && authErrorCode !== 'auth/unauthorized-domain' && (
          <div className="text-left text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5 flex items-start justify-between gap-2">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-red-600 hover:text-red-900 font-bold shrink-0"
              aria-label="Dismiss sign-in error"
            >
              ×
            </button>
          </div>
        )}
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={authLoading}
            onClick={() => void signInWithGoogle()}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <LogIn className="w-3.5 h-3.5" /> {authLoading ? 'Signing in...' : 'Sign in with Google'}
          </button>
          <button
            type="button"
            onClick={() => setActivePage('search')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Browse Grant Search
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones (1-line Brand wordmark — 5 nav links — Auth & Primary Action) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-6 no-print">
        <a
          href="#search"
          onClick={(e) => {
            e.preventDefault();
            setActivePage('search');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          GrantCompass
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActivePage(item.key);
                  if (item.key === 'dashboard' || item.key === 'owner') {
                    loadWorkspaceData();
                  }
                }}
                className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-emerald-800 text-slate-950 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-950'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <div className="flex items-center gap-2 border border-slate-200 rounded-md px-2.5 py-1 bg-slate-50">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              )}
              <span className="text-xs font-medium text-slate-700 max-w-[130px] truncate hidden sm:inline">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={signOutUser}
                title="Sign out"
                className="text-slate-500 hover:text-slate-900 p-0.5"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void signInWithGoogle()}
              className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5" /> {authLoading ? 'Signing in...' : 'Sign in'}
            </button>
          )}

        </div>
      </header>

      {/* Persistent notice for auth/unauthorized-domain — stays until dismissed, unlike a toast */}
      {unauthorizedDomain && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-300 px-6 py-3 flex items-start gap-3 no-print"
        >
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-xs font-semibold text-amber-950">
              Google sign-in is blocked because this domain is not authorized for the Firebase project.
            </p>
            <p className="text-[11px] leading-relaxed text-amber-900">
              Add this exact hostname in Firebase Console → Authentication → Settings → Authorized domains, then reload this page:
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <code className="px-2 py-1 rounded border border-amber-300 bg-white font-mono text-[11px] text-amber-950 break-all">
                {allowlistHost}
              </code>
              <button
                type="button"
                onClick={() => void copyAllowlistHost()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400 bg-white text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedHost ? 'Copied' : 'Copy hostname'}
              </button>
              <span aria-live="polite" className="sr-only">
                {copiedHost ? 'Hostname copied to clipboard' : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={clearAuthError}
            aria-label="Dismiss domain notice"
            className="text-amber-700 hover:text-amber-950 text-base leading-none shrink-0"
          >
            ×
          </button>
        </div>
      )}

      {/* Mobile Navigation Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto no-print">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setActivePage(item.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activePage === item.key
                ? 'bg-emerald-800 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Breadcrumb Bar + Grant Advisor Trigger */}
      <div className="bg-white/60 border-b border-slate-200/70 px-6 py-2 text-xs text-slate-500 flex items-center justify-between gap-4 no-print">
        <div className="truncate">
          <span>{profile.organizationName}</span>
          <span className="mx-1.5">/</span>
          <span className="text-slate-800 font-medium">{activeNavTitle}</span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <div className="font-mono tabular-nums text-[11px] text-slate-500 hidden sm:block">
            Pipeline: {pipeline.length} saved · Applications: {applications.length}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {activePage === 'search' && (
          <GrantSearchPage
            pipelineIds={pipelineIds}
            onTogglePipelineOptimistic={handleTogglePipelineOptimistic}
            onOpenInWriter={handleOpenInWriter}
            onOpenFit={handleOpenFit}
            onNotify={notify}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'profile' &&
          (!user
            ? renderAuthGate('Organization Profile')
            : (
              <OrganizationProfilePage
                profile={profile}
                onSaveProfile={handleSaveProfile}
                onProfileImported={(updated) => setProfile(updated)}
                onNotify={notify}
              />
            ))}

        {activePage === 'writer' &&
          (!user
            ? renderAuthGate('Proposal Writer')
            : (
              <ProposalWriterPage
                applications={applications}
                activeAppId={activeAppId}
                onSelectApp={setActiveAppId}
                onCreateNewApp={handleCreateNewApp}
                onUpdateApp={handleUpdateApp}
                onSyncAppState={handleSyncAppState}
                team={team}
                currentUserName={user?.displayName || user?.email || profile.contactPerson || 'Lead Writer'}
                onNotify={notify}
                onNavigate={setActivePage}
              />
            ))}

        {activePage === 'dashboard' && (
          <UserDashboardPage
            profile={profile}
            pipeline={pipeline}
            applications={applications}
            onUpdatePipelineStage={handleUpdatePipelineStage}
            onDeletePipelineItem={handleDeletePipelineItem}
                            onDeleteApplication={handleDeleteApplication}
                onOpenFit={handleOpenFit}
                onOpenAppInWriter={(appId) => {
              setActiveAppId(appId);
              setActivePage('writer');
            }}
            onOpenPipelineItemInWriter={handleOpenSavedPipelineItemInWriter}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'owner' &&
          (!user
            ? renderAuthGate('Owner Dashboard')
            : (
              <OwnerDashboardPage
                profile={profile}
                pipeline={pipeline}
                applications={applications}
                searchAnalytics={searchAnalytics}
                team={team}
                catalogStats={catalogStats}
                onAddTeamMember={handleAddTeamMember}
                onUpdateTeamRole={handleUpdateTeamRole}
                onNavigate={setActivePage}
              />
            ))}
      </main>

      {/* Floating Gemini Advisor Launcher */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label="Open Grant Advisor Chatbot"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md shadow-lg border border-emerald-700 inline-flex items-center gap-2 no-print transition-colors"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Grant Advisor</span>
        </button>
      )}

      {/* Multi-Turn Gemini Grant & Proposal Advisor Drawer */}
      <GeminiChatbotDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        activeAppId={activeApp?.id}
        activeGrantTitle={activeApp?.grantTitle}
        onNotify={notify}
      />

      {/* Deterministic Fit Analysis for a saved pipeline grant */}
      <FitAnalysisModal
        pipelineId={pipeline.find((p) => p.itemId === fitItemId)?.id ?? null}
        onClose={() => setFitItemId(null)}
        onOpenWriter={(itemId) => {
          const item = pipeline.find((p) => p.itemId === itemId);
          setFitItemId(null);
          if (item) handleOpenSavedPipelineItemInWriter(item);
        }}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 right-5 z-50 px-4 py-3 rounded-lg shadow-lg border text-xs font-medium flex items-start gap-2.5 max-w-md no-print ${
            toast.type === 'error'
              ? 'bg-red-950 text-white border-red-800'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white ml-1 shrink-0"
          >
            ×
          </button>
        </div>
      )}
      {/* Global Footer */}
      <footer className="w-full py-4 text-center text-xs text-slate-500 border-t border-slate-200 bg-white mt-auto no-print">
        Designed by: Naif Azan, 2026
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <GrantCompassShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
