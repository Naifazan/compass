import React, { useCallback, useEffect, useRef, useState } from 'react';
import { readApiResponse } from '../lib/apiResponse';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eraser,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Globe,
  History,
  ListTree,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Table2,
  Trash2,
  Unlock,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { ApplicationDocumentUpload } from '../components/ApplicationDocumentUpload';
import { ContentLibraryDrawer } from '../components/ContentLibraryDrawer';
import { ExtractionReviewDrawer } from '../components/ExtractionReviewDrawer';
import { GuidanceCompliancePanel } from '../components/GuidanceCompliancePanel';
import { HelpTooltip } from '../components/HelpTooltip';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import { RequirementsMatrixModal } from '../components/RequirementsMatrixModal';
import { TemplateOutlineSidebar } from '../components/TemplateOutlineSidebar';
import { VersionDiffModal } from '../components/VersionDiffModal';
import { WriterSpecificationView } from '../components/WriterSpecificationView';
import {
  EligibilityCheckItem,
  GrantApplicationWorkspace,
  GrantComponentGroup,
  ProposalSection,
  SectionComment,
  TeamMember,
} from '../types/ngo';
import { useAuth } from '../contexts/AuthContext';
import {
  exportBudgetWorkbookXlsx,
  exportImplementationPlanXlsx,
  exportIpttWorkbookXlsx,
  exportMealKpisXlsx,
  exportMealPlanDocx,
  exportProposalDocx,
  readFileAsBase64,
} from '../utils/fileExports';
import {
  computeWordDiff,
  computeWorkspaceReadiness,
  inferComponentBindingsForSection,
  parseBudgetConstraints,
  selectGuidanceRequirementsForSection,
} from '../utils/proposalCompliance';
import {
  enqueueOfflineSectionPatch,
  flushOfflineSectionPatches,
  getOfflineQueueCount,
} from '../utils/offlineDraftQueue';

interface ProposalWriterPageProps {
  applications: GrantApplicationWorkspace[];
  activeAppId: string;
  onSelectApp: (id: string) => void;
  onCreateNewApp: (payload: {
    grantTitle: string;
    donorName: string;
    grantWebsiteUrl: string;
  }) => Promise<void>;
  onUpdateApp: (updated: GrantApplicationWorkspace) => Promise<void>;
  onSyncAppState: (updated: GrantApplicationWorkspace) => void;
  team?: TeamMember[];
  currentUserName?: string;
  onOpenAdvisor?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onNavigate?: (page: 'profile' | 'search' | 'writer' | 'dashboard' | 'owner') => void;
}

const WORLD_COUNTRY_CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GD GD GE GF GG GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW`;
const countryDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
const WORLD_COUNTRY_OPTIONS = WORLD_COUNTRY_CODES.split(' ').map((code) => {
  const label = countryDisplayNames.of(code) || code;
  return { value: label, label };
}).sort((a, b) => a.label.localeCompare(b.label));

const MEAL_TOOL_OPTIONS = [
  'Household Survey Questionnaire',
  'Focus Group Discussion (FGD) Guide',
  'Key Informant Interview (KII) Guide',
  'Site Observation & Quality Checklist',
  'Post-Distribution Monitoring (PDM) Form',
  'Indicator Project Tracking Table (IPTT) in Excel',
];

const REPORTING_TEMPLATE_OPTIONS = [
  'Donor Narrative Progress Report',
  'Monthly Financial & Variance Report',
  'Quarterly IPTT Update Report',
  'Final Project Closeout & Impact Report',
];

const COMPONENT_KEY_LABELS: Array<{ key: GrantComponentGroup['key']; label: string }> = [
  { key: 'priorities', label: 'Priorities' },
  { key: 'objectives', label: 'Objectives' },
  { key: 'subObjectives', label: 'Sub-Objectives' },
  { key: 'outcomes', label: 'Outcomes' },
  { key: 'outputs', label: 'Outputs' },
  { key: 'activities', label: 'Activities' },
  { key: 'indicators', label: 'Indicators' },
  { key: 'budgetCeilings', label: 'Budget Ceilings' },
];

export const ProposalWriterPage: React.FC<ProposalWriterPageProps> = ({
  applications,
  activeAppId,
  onSelectApp,
  onCreateNewApp,
  onUpdateApp,
  onSyncAppState,
  team = [],
  currentUserName = 'Lead Writer',
  onOpenAdvisor,
  onNotify,
  onNavigate,
}) => {
  const { authFetch } = useAuth();
  const activeApp = applications.find((a) => a.id === activeAppId) || applications[0];

  const [showSpec, setShowSpec] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newGrantTitle, setNewGrantTitle] = useState('');
  const [newDonorName, setNewDonorName] = useState('');
  const [newGrantUrl, setNewGrantUrl] = useState('');

  // Loading states
  const [analyzingGuidance, setAnalyzingGuidance] = useState(false);
  const [evaluatingUrl, setEvaluatingUrl] = useState(false);
  const [urlEvalError, setUrlEvalError] = useState<string | null>(null);
  const [showManualRfpFallback, setShowManualRfpFallback] = useState(false);
  const [manualRfpText, setManualRfpText] = useState('');
  const [guidanceSources, setGuidanceSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [generatingProposal, setGeneratingProposal] = useState(false);
  const [improvingAll, setImprovingAll] = useState(false);
  const [activeWritingSectionId, setActiveWritingSectionId] = useState<string | null>(null);
  const [writingStatusMessage, setWritingStatusMessage] = useState<string | null>(null);
  const [importingBudget, setImportingBudget] = useState(false);
  const [generatingFramework, setGeneratingFramework] = useState<string | null>(null);
  const [activeBudgetSheetIdx, setActiveBudgetSheetIdx] = useState(0);
  const [confirmClearMode, setConfirmClearMode] = useState<'workspace' | 'sections' | null>(null);

  // Blueprint governance, outline, diff, library & collaboration states
  const [showOutline, setShowOutline] = useState(true);
  const [focusedSectionId, setFocusedSectionId] = useState<string | null>(null);
  const [showExtractionReview, setShowExtractionReview] = useState(false);
  const [showRequirementsMatrix, setShowRequirementsMatrix] = useState(false);
  const [showVersionDiff, setShowVersionDiff] = useState(false);
  const [contentLibraryTargetId, setContentLibraryTargetId] = useState<string | null>(null);
  const [bindingEditorSectionId, setBindingEditorSectionId] = useState<string | null>(null);
  const [openCommentsSectionId, setOpenCommentsSectionId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [openDiffSectionIds, setOpenDiffSectionIds] = useState<Record<string, boolean>>({});
  const [openProvenanceSectionIds, setOpenProvenanceSectionIds] = useState<Record<string, boolean>>({});
  const [savingSectionIds, setSavingSectionIds] = useState<Record<string, boolean>>({});
  const [offlineQueuedCount, setOfflineQueuedCount] = useState<number>(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const syncOfflineQueue = useCallback(async () => {
    if (!activeApp) return;
    const count = getOfflineQueueCount(activeApp.id);
    setOfflineQueuedCount(count);
    if (count === 0) return;
    setSyncingOffline(true);
    try {
      const result = await flushOfflineSectionPatches(authFetch, activeApp.id);
      setOfflineQueuedCount(getOfflineQueueCount(activeApp.id));
      if (result.syncedCount > 0) {
        onNotify(`Synced ${result.syncedCount} offline section edit(s) to cloud workspace.`, 'success');
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [activeApp, authFetch, onNotify]);

  useEffect(() => {
    setOfflineQueuedCount(getOfflineQueueCount(activeApp?.id));
    const handleOnline = () => {
      setIsOffline(false);
      void syncOfflineQueue();
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [activeApp?.id, syncOfflineQueue]);

  const handleConfirmClear = async () => {
    if (!confirmClearMode || !activeApp) return;
    if (confirmClearMode === 'sections') {
      const clearedSections = activeApp.sections.map((s) => ({ ...s, content: '' }));
      const nextApp: GrantApplicationWorkspace = {
        ...activeApp,
        sections: clearedSections,
      };
      setConfirmClearMode(null);
      onSyncAppState(nextApp);
      try {
        await onUpdateApp(nextApp);
        onNotify('Cleared all drafted proposal section text.', 'success');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to clear proposal sections.', 'error');
      }
      return;
    }

    const clearedComponents = { ...activeApp.grantComponents };
    (Object.keys(clearedComponents) as Array<keyof typeof clearedComponents>).forEach((k) => {
      clearedComponents[k] = {
        ...clearedComponents[k],
        options: [],
        selected: [],
        customNotes: '',
      };
    });

    const clearedApp: GrantApplicationWorkspace = {
      ...activeApp,
      grantWebsiteUrl: '',
      guidanceSummary: '',
      guidanceFileName: '',
      eligibilityChecklist: [],
      grantComponents: clearedComponents,
      needsAssessmentFileName: '',
      needsAssessmentText: '',
      plannedTargetedAreas: [],
      primaryTargetInfo: '',
      referenceDocuments: [],
      sections: activeApp.sections.map((s) => ({ ...s, content: '' })),
      budgetTemplateFileName: '',
      budgetSheets: [],
      mealPlanMarkdown: '',
      mealPlanKpis: [],
      mealPlanGeneratedAt: '',
      mealDataTools: {},
      logframeRows: [],
      ipttRows: [],
      implementationPlanRows: [],
      reportingTemplates: {},
    };

    setGuidanceSources([]);
    setUrlEvalError(null);
    setManualRfpText('');
    setActiveBudgetSheetIdx(0);
    setConfirmClearMode(null);
    onSyncAppState(clearedApp);
    try {
      await onUpdateApp(clearedApp);
      onNotify('Cleared active proposal workspace.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cleared locally, but save failed.', 'error');
    }
  };

  // Pop-up Modal state for Eligibility Checklist items
  const [editingEligibility, setEditingEligibility] = useState<EligibilityCheckItem | null>(null);

  // Pop-up Modal state for Grant Components (Priorities, Objectives, Sub-Objectives, Outcomes, Outputs, Activities, Indicators, Budget Ceilings)
  const [editingComponent, setEditingComponent] = useState<GrantComponentGroup | null>(null);

  // Dropdown menus at bottom
  const [mealToolsOpen, setMealToolsOpen] = useState(false);
  const [activeArtifactTab, setActiveArtifactTab] = useState<
    'meal_plan' | 'meal_tools' | 'logframe' | 'implementation' | 'reporting'
  >('meal_plan');

  const guidanceInputRef = useRef<HTMLInputElement>(null);
  const needsInputRef = useRef<HTMLInputElement>(null);
  const budgetInputRef = useRef<HTMLInputElement>(null);
  const mealSuiteRef = useRef<HTMLElement>(null);

  if (!activeApp) {
    return (
      <>
        <div className="max-w-[1200px] mx-auto px-6 py-12">
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-4">
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h1 className="text-xl font-bold text-slate-900">AI Proposal &amp; Application Writer</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                No pre-loaded grants are shown here. Start a blank proposal workspace or configure a custom grant title, donor link, or uploaded guidance template to begin drafting.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Start New Proposal
              </button>
              <button
                type="button"
                onClick={() =>
                  onCreateNewApp({
                    grantTitle: 'Untitled Proposal Workspace',
                    donorName: 'Institutional Donor',
                    grantWebsiteUrl: '',
                  })
                }
                className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> Open Blank Workspace
              </button>
              <button
                type="button"
                onClick={() => setShowSpec(true)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5 text-emerald-700" /> 10-Section Specification
              </button>
            </div>
          </div>
        </div>

        {showNewModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
            <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Start New Proposal Workspace</h3>
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Proposal / Project Title</label>
                  <input
                    type="text"
                    value={newGrantTitle}
                    onChange={(e) => setNewGrantTitle(e.target.value)}
                    placeholder="e.g., East Africa Climate-Resilient WASH Initiative"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Donor / Funder Name</label>
                  <input
                    type="text"
                    value={newDonorName}
                    onChange={(e) => setNewDonorName(e.target.value)}
                    placeholder="e.g., Institutional Donor"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">Grant Website Link (Optional)</label>
                  <input
                    type="url"
                    value={newGrantUrl}
                    onChange={(e) => setNewGrantUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onCreateNewApp({
                      grantTitle: newGrantTitle.trim() || 'Untitled Proposal Workspace',
                      donorName: newDonorName.trim() || 'Institutional Donor',
                      grantWebsiteUrl: newGrantUrl.trim(),
                    });
                    setNewGrantTitle('');
                    setNewDonorName('');
                    setNewGrantUrl('');
                    setShowNewModal(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
                >
                  Create Workspace
                </button>
              </div>
            </div>
          </div>
        )}

        {showSpec && <WriterSpecificationView onClose={() => setShowSpec(false)} />}
      </>
    );
  }

  const patchLocalAndSave = async (patch: Partial<GrantApplicationWorkspace>) => {
    const updated: GrantApplicationWorkspace = {
      ...activeApp,
      ...patch,
    };
    await onUpdateApp(updated);
  };

  const handleImportGuidance = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzingGuidance(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await authFetch(`/api/applications/${activeApp.id}/analyze-guidance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          base64Data,
          websiteUrl: activeApp.grantWebsiteUrl,
          importKind: 'guidance',
        }),
      });
      const data = await readApiResponse(res);
      const { groundingSources, ...cleanApp } = data;
      onSyncAppState(cleanApp);
      if (Array.isArray(groundingSources)) {
        setGuidanceSources(groundingSources);
      }
      onNotify(
        `Analyzed ${file.name}: AI Eligibility Checklist and Grant Components ready.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Guidance analysis failed.', 'error');
    } finally {
      setAnalyzingGuidance(false);
      if (guidanceInputRef.current) guidanceInputRef.current.value = '';
    }
  };

  const handleEvaluateGrantUrl = async (overrideManualText?: string) => {
    const manual = overrideManualText?.trim() || '';
    if (!manual && !activeApp.grantWebsiteUrl.trim()) {
      onNotify('Enter a grant website link or paste RFP text first.', 'error');
      return;
    }
    setUrlEvalError(null);
    setEvaluatingUrl(true);
    try {
      const res = await authFetch(`/api/applications/${activeApp.id}/analyze-guidance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteUrl: activeApp.grantWebsiteUrl.trim() || undefined,
          manualGuidanceText: manual || undefined,
        }),
      });
      const data = await readApiResponse(res);
      const { groundingSources, ...cleanApp } = data;
      onSyncAppState(cleanApp);
      setGuidanceSources(Array.isArray(groundingSources) ? groundingSources : []);
      if (manual) {
        setShowManualRfpFallback(false);
        setManualRfpText('');
      }
      onNotify(
        manual
          ? 'Manual RFP guidance text evaluated for Eligibility Checklist and Drivers.'
          : 'Grant website evaluated for AI Eligibility Checklist and Priorities/Objectives/Ceilings.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'URL evaluation failed.';
      setUrlEvalError(msg);
      setShowManualRfpFallback(true);
      onNotify(msg, 'error');
    } finally {
      setEvaluatingUrl(false);
    }
  };

  const patchSingleSection = async (
    sectionId: string,
    sectionPatch: Partial<ProposalSection>,
    toastMessage?: string
  ) => {
    const nextSections = activeApp.sections.map((s) =>
      s.id === sectionId ? { ...s, ...sectionPatch } : s
    );
    onSyncAppState({ ...activeApp, sections: nextSections });
    setSavingSectionIds((prev) => ({ ...prev, [sectionId]: true }));
    try {
      const res = await authFetch(
        `/api/applications/${activeApp.id}/sections/${encodeURIComponent(sectionId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sectionPatch),
        }
      );
      const updatedApp = await readApiResponse(res);
      onSyncAppState(updatedApp);
      if (toastMessage) onNotify(toastMessage, 'success');
    } catch {
      enqueueOfflineSectionPatch(activeApp.id, sectionId, sectionPatch as Record<string, unknown>);
      setOfflineQueuedCount(getOfflineQueueCount(activeApp.id));
      onNotify(
        'Saved locally to offline queue — click Sync Now when connectivity stabilizes.',
        'error'
      );
    } finally {
      setSavingSectionIds((prev) => ({ ...prev, [sectionId]: false }));
    }
  };

  const handleConfirmExtractionReview = async (confirmedSections: ProposalSection[]) => {
    const res = await authFetch(`/api/applications/${activeApp.id}/confirm-extraction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sections: confirmedSections }),
    });
    const updated = await readApiResponse(res);
    onSyncAppState(updated);
    onNotify(
      `Confirmed ${confirmedSections.length} extracted writable template item(s).`,
      'success'
    );
  };

  const handleCreateSnapshot = async (label: string) => {
    const res = await authFetch(`/api/applications/${activeApp.id}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    const updated = await readApiResponse(res);
    onSyncAppState(updated);
    onNotify(`Saved checkpoint snapshot "${label}".`, 'success');
  };

  const handleRestoreSnapshot = async (versionId: string) => {
    const res = await authFetch(
      `/api/applications/${activeApp.id}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: 'POST' }
    );
    const updated = await readApiResponse(res);
    onSyncAppState(updated);
    onNotify('Restored proposal drafts from selected checkpoint (safety backup saved).', 'success');
  };

  const scrollToSection = (sectionId: string) => {
    setFocusedSectionId(sectionId);
    const el = document.getElementById(`proposal-section-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleImportNeedsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await authFetch(`/api/applications/${activeApp.id}/parse-needs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const data = await readApiResponse(res);
      await patchLocalAndSave({
        needsAssessmentFileName: file.name,
        needsAssessmentText: data.text,
      });
      onNotify(`Imported Needs Assessment from ${file.name}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Needs import failed.', 'error');
    } finally {
      if (needsInputRef.current) needsInputRef.current.value = '';
    }
  };

  const streamSectionsWordByWord = async (newSections: Array<{ id: string; content: string }>) => {
    let currentSections = [...activeApp.sections];
    for (let i = 0; i < newSections.length; i++) {
      const target = newSections[i];
      const match = currentSections.find((s) => s.id === target.id);
      if (!match || match.lockedAgainstAi) continue;
      setActiveWritingSectionId(target.id);
      setWritingStatusMessage(`AI drafting "${match.title}" (Section ${i + 1} of ${newSections.length})...`);

      const words = (target.content || '').split(/(\s+)/);
      let accumulated = '';
      for (let w = 0; w < words.length; w++) {
        accumulated += words[w];
        currentSections = currentSections.map((s) =>
          s.id === target.id ? { ...s, content: accumulated } : s
        );
        onSyncAppState({ ...activeApp, sections: currentSections });
        if (words[w].trim()) {
          await new Promise((r) => setTimeout(r, 10));
        }
      }
    }
    setActiveWritingSectionId(null);
    setWritingStatusMessage(null);
  };

  const handleGenerateOrImprove = async (
    mode: 'generate' | 'improve',
    targetSectionId?: string
  ) => {
    if (mode === 'improve') setImprovingAll(true);
    else setGeneratingProposal(true);
    setWritingStatusMessage(
      targetSectionId
        ? mode === 'improve'
          ? 'AI refining selected section against saved donor drivers & field evidence...'
          : 'AI drafting selected section from bound donor drivers...'
        : mode === 'improve'
        ? 'AI analyzing field data and preparing unlocked section improvements...'
        : 'AI evaluating donor criteria and generating unlocked proposal sections...'
    );

    try {
      const res = await authFetch(`/api/applications/${activeApp.id}/generate-proposal-stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, targetSectionId, applicationPatch: activeApp }),
      });

      if (!res.ok || !res.body) {
        const fallbackRes = await authFetch(`/api/applications/${activeApp.id}/generate-proposal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, targetSectionId, applicationPatch: activeApp }),
        });
        const data = await readApiResponse(fallbackRes);
        if (data.sections) {
          await streamSectionsWordByWord(data.sections);
        }
        onSyncAppState(data);
        onNotify(
          mode === 'improve'
            ? 'Proposal sections updated coherently (checkpoint saved).'
            : 'Proposal sections generated from saved donor components.',
          'success'
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let latestApp = activeApp;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const trimmed = evt.trim();
          if (!trimmed.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(trimmed.slice(6));
            if (data.type === 'section_start') {
              setActiveWritingSectionId(data.sectionId);
              setWritingStatusMessage(`AI drafting "${data.title}" (Section ${data.index + 1} of ${data.total})...`);
            } else if (data.type === 'section_delta') {
              setActiveWritingSectionId(data.sectionId);
              latestApp = {
                ...latestApp,
                sections: latestApp.sections.map((s) =>
                  s.id === data.sectionId ? { ...s, content: data.content } : s
                ),
              };
              onSyncAppState(latestApp);
            } else if (data.type === 'section_done') {
              latestApp = {
                ...latestApp,
                sections: latestApp.sections.map((s) =>
                  s.id === data.sectionId ? { ...s, content: data.content } : s
                ),
              };
              onSyncAppState(latestApp);
            } else if (data.type === 'done') {
              if (data.application) {
                latestApp = data.application;
                onSyncAppState(data.application);
              }
            }
          } catch {}
        }
      }

      setActiveWritingSectionId(null);
      setWritingStatusMessage(null);
      onNotify(
        mode === 'improve'
          ? 'Proposal updated coherently word by word (pre-run snapshot saved).'
          : 'Proposal drafted word by word from bound donor components.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Proposal generation failed.', 'error');
    } finally {
      setActiveWritingSectionId(null);
      setWritingStatusMessage(null);
      setGeneratingProposal(false);
      setImprovingAll(false);
    }
  };

  const handleImportBudgetTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingBudget(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await authFetch(`/api/applications/${activeApp.id}/import-budget`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const data = await readApiResponse(res);
      onSyncAppState(data);
      setActiveBudgetSheetIdx(0);
      onNotify(
        `Prepared ${data.budgetSheets?.length || 1}-sheet budget matching ${file.name} divisions and grant ceilings.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Budget template import failed.', 'error');
    } finally {
      setImportingBudget(false);
      if (budgetInputRef.current) budgetInputRef.current.value = '';
    }
  };

  const handleGenerateFramework = async (
    kind: 'meal_plan' | 'meal_tool' | 'logframe' | 'implementation_plan' | 'reporting_template',
    subType?: string
  ) => {
    if (subType === 'Indicator Project Tracking Table (IPTT) in Excel') {
      if (activeApp.ipttRows.length > 0) {
        exportIpttWorkbookXlsx(activeApp.ipttRows, activeApp.grantTitle);
        onNotify('Downloaded IPTT Excel workbook.', 'success');
        return;
      }
      kind = 'logframe';
    }

    setGeneratingFramework(subType || kind);
    try {
      const res = await authFetch(`/api/applications/${activeApp.id}/generate-framework`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, subType, applicationPatch: activeApp }),
      });
      const data = await readApiResponse(res);
      onSyncAppState(data);

      if (kind === 'meal_plan') setActiveArtifactTab('meal_plan');
      else if (kind === 'meal_tool') setActiveArtifactTab('meal_tools');
      else if (kind === 'logframe') {
        setActiveArtifactTab('logframe');
        if (subType === 'Indicator Project Tracking Table (IPTT) in Excel' && data.ipttRows?.length) {
          exportIpttWorkbookXlsx(data.ipttRows, data.grantTitle);
        }
      } else if (kind === 'implementation_plan') setActiveArtifactTab('implementation');
      else if (kind === 'reporting_template') setActiveArtifactTab('reporting');

      onNotify(
        kind === 'meal_plan'
          ? `Generated comprehensive MEAL Plan with ${data.mealPlanKpis?.length || 0} KPIs and data collection frequencies.`
          : `Generated ${subType || kind.replace('_', ' ')} from active proposal.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Framework generation failed.', 'error');
    } finally {
      setGeneratingFramework(null);
      setMealToolsOpen(false);
    }
  };

  const handleGenerateMealPlan = async (scrollIntoView = false) => {
    await handleGenerateFramework('meal_plan');
    if (scrollIntoView && mealSuiteRef.current) {
      mealSuiteRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopyWebFormText = () => {
    const compiled = activeApp.sections
      .map((s) => `${s.title}\n${'='.repeat(s.title.length)}\n${s.content}\n`)
      .join('\n');
    navigator.clipboard.writeText(compiled);
    onNotify('Copied web-form ready proposal text to clipboard.', 'success');
  };

  const saveEligibilityModal = async () => {
    if (!editingEligibility) return;
    const next = activeApp.eligibilityChecklist.map((item) =>
      item.id === editingEligibility.id ? editingEligibility : item
    );
    await patchLocalAndSave({ eligibilityChecklist: next });
    setEditingEligibility(null);
    onNotify('Eligibility check item saved.', 'success');
  };

  const saveComponentModal = async () => {
    if (!editingComponent) return;
    const next = {
      ...activeApp.grantComponents,
      [editingComponent.key]: editingComponent,
    };
    await patchLocalAndSave({ grantComponents: next });
    setEditingComponent(null);
    onNotify(
      `Saved ${editingComponent.label} (${editingComponent.selected.length} selected) for proposal writing.`,
      'success'
    );
  };

  const activeSheet = activeApp.budgetSheets[activeBudgetSheetIdx] || activeApp.budgetSheets[0];

  const handleDownloadPdf = () => {
    const previousTitle = document.title;
    const cleanTitle = `${activeApp.donorName} - ${activeApp.grantTitle}`
      .replace(/[\\/:*?"<>|]/g, '')
      .trim()
      .slice(0, 90);
    document.title = cleanTitle || 'Grant-Proposal';

    const restoreTitle = () => {
      document.title = previousTitle;
    };
    window.addEventListener('afterprint', restoreTitle, { once: true });
    window.print();
    setTimeout(restoreTitle, 60000);
  };

  const readiness = computeWorkspaceReadiness(activeApp);
  const parsedBudgetRules =
    activeApp.parsedBudgetConstraints && activeApp.parsedBudgetConstraints.length > 0
      ? activeApp.parsedBudgetConstraints
      : parseBudgetConstraints(
          activeApp.grantComponents.budgetCeilings.selected,
          activeApp.grantComponents.budgetCeilings.customNotes
        );

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      {/* Sticky Readiness & Governance Command Bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Readiness:</span>
            <span className="font-mono tabular-nums font-bold text-emerald-800">
              {readiness.readinessPercent}%
            </span>
          </div>
          <div className="font-mono tabular-nums text-slate-700">
            Mandatory: {readiness.completedMandatory}/{readiness.totalMandatory}
          </div>
          <div
            className={`font-mono tabular-nums ${
              readiness.overLimitCount > 0 ? 'text-red-700 font-bold' : 'text-slate-700'
            }`}
          >
            Limits: {readiness.overLimitCount > 0 ? `${readiness.overLimitCount} over` : 'OK'}
          </div>
          <div className="font-mono tabular-nums text-slate-700">
            Eligibility: {readiness.verifiedEligibilityCount}/{readiness.totalEligibilityCount}
          </div>
          <div
            className={`font-medium ${
              readiness.budgetCheck.compliant ? 'text-emerald-800' : 'text-red-700 font-semibold'
            }`}
          >
            Budget: {readiness.budgetCheck.compliant ? 'Compliant' : `${readiness.budgetCheck.violations.length} Blocker(s)`}
          </div>
          {(isOffline || offlineQueuedCount > 0) && (
            <button
              type="button"
              onClick={syncOfflineQueue}
              disabled={syncingOffline}
              className="px-2 py-0.5 text-[11px] font-medium bg-amber-50 border border-amber-300 text-amber-900 rounded inline-flex items-center gap-1"
            >
              <WifiOff className="w-3 h-3" />
              {syncingOffline
                ? 'Syncing...'
                : offlineQueuedCount > 0
                ? `${offlineQueuedCount} Offline Pending · Sync Now`
                : 'Offline Mode'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Workflow status"
            value={activeApp.status}
            onChange={async (e) => {
              const nextStatus = e.target.value as GrantApplicationWorkspace['status'];
              if (nextStatus === 'Submitted' && !readiness.canSubmit) {
                onNotify(
                  'Cannot mark Submitted until all mandatory items are filled, word/char limits pass, budget ceilings comply, and open comments are resolved.',
                  'error'
                );
                return;
              }
              await patchLocalAndSave({ status: nextStatus });
              onNotify(`Workflow stage updated to "${nextStatus}".`, 'success');
            }}
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md"
          >
            <option value="Drafting">Stage: Drafting</option>
            <option value="Eligibility Checked">Stage: Eligibility Checked</option>
            <option value="Ready for Review">Stage: Ready for Review</option>
            <option value="Submitted">Stage: Submitted</option>
          </select>

          <button
            type="button"
            onClick={() => setShowOutline((o) => !o)}
            className={`px-2.5 py-1.5 text-xs font-medium border rounded-md inline-flex items-center gap-1 ${
              showOutline
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ListTree className="w-3.5 h-3.5" /> Outline
          </button>

          <button
            type="button"
            onClick={() => setShowExtractionReview(true)}
            className={`px-2.5 py-1.5 text-xs font-medium border rounded-md inline-flex items-center gap-1 ${
              readiness.ambiguousReviewCount > 0 || activeApp.needsConfirmationReview
                ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Review Extraction
            {readiness.ambiguousReviewCount > 0 && ` (${readiness.ambiguousReviewCount})`}
          </button>

          <button
            type="button"
            onClick={() => setShowRequirementsMatrix(true)}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <Table2 className="w-3.5 h-3.5 text-emerald-700" /> Requirements Matrix
          </button>

          <button
            type="button"
            onClick={() => setShowVersionDiff(true)}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <History className="w-3.5 h-3.5 text-emerald-700" /> Versions ({(activeApp.versions || []).length})
          </button>

          <button
            type="button"
            onClick={() => setContentLibraryTargetId(activeApp.sections[0]?.id || 'default')}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <BookMarked className="w-3.5 h-3.5 text-emerald-700" /> Content Library
          </button>
        </div>
      </div>

      {/* Active Grant Application Header + Guidance Import + Website Evaluation */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700">{activeApp.donorName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Last edited: {activeApp.lastEdited}
              </span>
              <span aria-hidden="true">·</span>
              <span>Status: {activeApp.status}</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {activeApp.grantTitle}
            </h1>
            {activeApp.guidanceSummary && (
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                {activeApp.guidanceSummary}
              </p>
            )}
            <GuidanceCompliancePanel dossier={activeApp.guidanceDossier} />
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <input
              ref={guidanceInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.xlsx,.xls,.txt"
              onChange={handleImportGuidance}
              className="hidden"
            />
            {onOpenAdvisor && (
              <button
                type="button"
                onClick={onOpenAdvisor}
                className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                AI Advisor
              </button>
            )}
            <button
              type="button"
              onClick={() => onUpdateApp(activeApp)}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" /> Save Application
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearMode('workspace')}
              className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" /> Clear
            </button>
            <button
              type="button"
              onClick={() => setShowSpec(true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
              10-Section Specification
            </button>
          </div>
        </div>

        {/* Grant Website Link Evaluation Bar */}
        <div className="pt-4 border-t border-slate-100 space-y-3 no-print">
          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Grant Website Link
                </label>
                <HelpTooltip
                  label="Grant Website Link"
                  text="Paste the official donor RFP or funding announcement URL (https://...). Clicking Evaluate crawls HTML/linked PDFs and extracts eligibility criteria, priorities, indicators, and budget ceilings."
                />
              </div>
              <p className="text-xs text-slate-500 mb-1.5">
                Paste the official donor RFP webpage URL to run AI Eligibility Checklist verification and extract Grant Priorities, Objectives, and Budget Ceilings.
              </p>
              <input
                type="url"
                value={activeApp.grantWebsiteUrl}
                onChange={(e) =>
                  onSyncAppState({ ...activeApp, grantWebsiteUrl: e.target.value })
                }
                placeholder="https://donor-foundation.org/funding-call"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleEvaluateGrantUrl()}
                disabled={evaluatingUrl}
                className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Globe className="w-3.5 h-3.5" />
                {evaluatingUrl
                  ? 'Evaluating Link...'
                  : 'Evaluate Grant Link (Eligibility & Priorities)'}
              </button>
              <button
                type="button"
                onClick={() => setShowManualRfpFallback((s) => !s)}
                className="px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                {showManualRfpFallback ? 'Hide Manual RFP Paste' : 'Paste RFP Text Fallback'}
              </button>
            </div>
          </div>

          {urlEvalError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
              <span className="font-semibold">Portal Fetch Fallback Triggered:</span> {urlEvalError}
            </div>
          )}

          {showManualRfpFallback && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Manual RFP Text Recovery (for Paywalled, Login-Gated, or Multi-Page Calls)
              </div>
              <textarea
                rows={4}
                value={manualRfpText}
                onChange={(e) => setManualRfpText(e.target.value)}
                placeholder="Copy & paste donor RFP text, eligibility rules, priorities, indicators, and budget ceiling notes directly from the portal..."
                className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-md"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleEvaluateGrantUrl(manualRfpText)}
                  disabled={evaluatingUrl || !manualRfpText.trim()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-60"
                >
                  {evaluatingUrl ? 'Analyzing RFP Text...' : 'Analyze Pasted RFP Text'}
                </button>
              </div>
            </div>
          )}

          {activeApp.urlIngestionMeta && (
            <div className="pt-1 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono font-semibold text-emerald-800">
                Strategy: {activeApp.urlIngestionMeta.fetchStrategy} ·{' '}
                {Math.round((activeApp.urlIngestionMeta.confidence || 0.8) * 100)}% confidence
              </span>
              {(activeApp.urlIngestionMeta.discoveredPdfUrls || []).map((pdfUrl, i) => (
                <a
                  key={`${pdfUrl}-${i}`}
                  href={pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-800 hover:underline inline-flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" /> Discovered RFP PDF {i + 1}
                </a>
              ))}
            </div>
          )}
        </div>

        {guidanceSources.length > 0 && (
          <div className="pt-2 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1 no-print">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <Globe className="w-3 h-3 text-emerald-700" /> Grounded Web Sources:
            </span>
            {guidanceSources.slice(0, 6).map((s, i) => (
              <a
                key={`${s.uri}-${i}`}
                href={s.uri}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-800 hover:underline inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> {s.title}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Step 2: AI Eligibility Grant Checklist & Grant Priorities / Objectives / Ceilings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print-stack">
        {/* AI Eligibility Checklist */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="border-b border-slate-100 pb-2.5">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-emerald-700" />
              AI Eligibility Grant Checklist
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cross-referenced against your Organization Profile. Click any item to inspect verification evidence, citation, and saved notes.
            </p>
          </div>

          {activeApp.eligibilityChecklist.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Import grant guidance or evaluate the grant website link to generate the AI Eligibility Checklist.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeApp.eligibilityChecklist.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEditingEligibility({ ...item })}
                  className="w-full py-3 px-2 text-left hover:bg-slate-50 rounded transition-colors flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      {item.verified && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
                      <span>{item.criterion}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 line-clamp-2">
                      {item.orgEvidence}
                    </div>
                    {(item.sourceCitation || item.confidence) && (
                      <div className="text-[10px] font-mono text-slate-400">
                        {item.sourceCitation ? `Source: ${item.sourceCitation}` : ''}
                        {item.confidence ? ` · ${Math.round(item.confidence * 100)}% conf.` : ''}
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      item.status === 'Eligible'
                        ? 'text-emerald-700'
                        : item.status === 'Partial / Action Needed'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {item.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Grant Priorities, Objectives, Sub-Objectives, Outcomes, Outputs, Activities, Indicators, Budget Ceilings */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="border-b border-slate-100 pb-2.5">
            <h2 className="text-base font-bold text-slate-900">
              Grant Priorities, Objectives, Indicators &amp; Budget Ceilings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any component below to open its multi-choice dropdown selector. Saved selections bind to proposal sections and constrain AI generation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(Object.values(activeApp.grantComponents) as GrantComponentGroup[]).map((group) => (
              <button
                key={group.key}
                type="button"
                onClick={() => setEditingComponent({ ...group })}
                className="p-3.5 text-left bg-slate-50 hover:bg-emerald-50/40 border border-slate-200 hover:border-emerald-300 rounded-md transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{group.label}</span>
                  <span className="text-[11px] font-mono tabular-nums text-emerald-800 font-semibold">
                    {group.selected.length}/{group.options.length} saved
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 line-clamp-2">
                  {group.selected.length > 0
                    ? group.selected.join(' · ')
                    : group.description}
                </p>
                {group.key === 'budgetCeilings' && parsedBudgetRules.length > 0 && (
                  <div className="text-[10px] font-mono text-amber-800">
                    {parsedBudgetRules.length} enforceable ceiling rule(s) active
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Step 3: Needs Assessment, Planned Targeted Areas & Primary Target Information */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-lg font-bold text-slate-900">
            Field Evidence &amp; Target Area Inputs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Provide needs assessment data, planned targeted areas, and primary field knowledge. Updating these fields works seamlessly with “AI Improve”.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-stack">
          {/* Needs Assessment (Import File or Text) */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <label className="block text-xs font-semibold text-slate-800">
                    Needs Assessment (Import File or Enter Text)
                  </label>
                  <HelpTooltip
                    label="Needs Assessment"
                    text="Provide quantitative baseline survey findings, vulnerability metrics, sample sizes, and service gaps, or import a Word, Excel, or PDF needs report."
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Upload a Word/Excel/PDF assessment report or paste baseline survey findings directly.
                </p>
              </div>
              <input
                ref={needsInputRef}
                type="file"
                accept=".docx,.doc,.xlsx,.xls,.pdf,.txt"
                onChange={handleImportNeedsFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => needsInputRef.current?.click()}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded flex items-center gap-1 whitespace-nowrap shrink-0 no-print"
              >
                <Upload className="w-3 h-3" /> Import File
              </button>
            </div>
            {activeApp.needsAssessmentFileName && (
              <div className="text-[11px] text-emerald-800 font-medium">
                Attached source: {activeApp.needsAssessmentFileName}
              </div>
            )}
            <textarea
              rows={5}
              value={activeApp.needsAssessmentText}
              onChange={(e) =>
                onSyncAppState({ ...activeApp, needsAssessmentText: e.target.value })
              }
              placeholder="Summarize baseline statistics, household vulnerabilities, service gaps, and community consultation findings..."
              className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 print:hidden"
            />
            <div className="hidden print:block text-sm text-slate-900 leading-relaxed whitespace-pre-wrap pt-1">
              {activeApp.needsAssessmentText || 'No needs assessment text entered.'}
            </div>
          </div>

          {/* Planned Targeted Areas + Primary Info */}
          <div className="lg:col-span-6 space-y-4">
            <div className="print:hidden">
              <MultiSelectDropdown
                label="Planned Targeted Areas of the Project"
                instruction="Select countries for selecting the target area."
                helpText="Choose target countries for project implementation."
                options={WORLD_COUNTRY_OPTIONS}
                selected={activeApp.plannedTargetedAreas}
                onChange={(val) =>
                  onSyncAppState({ ...activeApp, plannedTargetedAreas: val })
                }
              />
            </div>
            <div className="hidden print:block space-y-1">
              <div className="text-xs font-semibold text-slate-800">
                Planned Targeted Areas of the Project
              </div>
              <div className="text-sm text-slate-900">
                {activeApp.plannedTargetedAreas.join(', ') || 'None selected'}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <label className="block text-xs font-semibold text-slate-800">
                  Primary Information about Planned Targeted Areas
                </label>
                <HelpTooltip
                  label="Primary Target Area Info"
                  text="Include firsthand operational context: target wards or villages, estimated beneficiary population, clinic/school counts, and active local authority MoUs."
                />
              </div>
              <p className="text-[11px] text-slate-500 mb-1.5 no-print">
                Write firsthand field context: target wards/villages, population figures, partner MoUs, and operational presence.
              </p>
              <textarea
                rows={4}
                value={activeApp.primaryTargetInfo}
                onChange={(e) =>
                  onSyncAppState({ ...activeApp, primaryTargetInfo: e.target.value })
                }
                placeholder="Enter primary local details (e.g., sub-counties, clinic counts, host/refugee demographics, local authority MoUs)..."
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 print:hidden"
              />
              <div className="hidden print:block text-sm text-slate-900 leading-relaxed whitespace-pre-wrap pt-1">
                {activeApp.primaryTargetInfo || 'No primary target information entered.'}
              </div>
            </div>
          </div>
        </div>

        <ApplicationDocumentUpload
          applicationId={activeApp.id}
          documents={activeApp.referenceDocuments || []}
          onApplicationUpdated={onSyncAppState}
          onNotify={onNotify}
          onImportGuidance={() => guidanceInputRef.current?.click()}
          analyzingGuidance={analyzingGuidance}
        />

      </section>

      {/* Step 4: Collapsible Template Outline + Donor-Adapted Polymorphic Proposal Editor */}
      <div
        className={`grid grid-cols-1 ${
          showOutline ? 'lg:grid-cols-[260px_1fr]' : ''
        } gap-5 items-start`}
      >
        {showOutline && (
          <TemplateOutlineSidebar
            sections={activeApp.sections}
            activeSectionId={focusedSectionId || activeWritingSectionId}
            onSelectSection={scrollToSection}
          />
        )}

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Donor-Adapted Proposal Sections &amp; Template Fields ({activeApp.sections.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Reflects every extracted section, subsection, field, subfield, question, table, and attachment slot requiring a response. Locked items remain untouched by AI runs.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => handleGenerateOrImprove('generate')}
                disabled={generatingProposal || improvingAll}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generatingProposal ? 'AI Writing...' : 'AI Write'}
              </button>

              <button
                type="button"
                onClick={() => handleGenerateOrImprove('improve')}
                disabled={improvingAll || generatingProposal}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${improvingAll ? 'animate-spin' : ''}`} />
                {improvingAll ? 'AI Improving...' : 'AI Improve'}
              </button>

              <button
                type="button"
                onClick={() => exportProposalDocx(activeApp)}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Word (.docx)
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" /> Download as PDF
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearMode('sections')}
                disabled={generatingProposal || improvingAll}
                className="px-3 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
              >
                <Eraser className="w-3.5 h-3.5" /> Clear Drafts
              </button>
            </div>
          </div>

          {writingStatusMessage && (
            <div className="flex items-center gap-2.5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-md text-emerald-900 text-xs font-medium animate-pulse">
              <Sparkles className="w-4 h-4 text-emerald-700 animate-spin shrink-0" />
              <span>{writingStatusMessage}</span>
            </div>
          )}

          <div className="space-y-4">
            {activeApp.sections.map((sec, idx) => {
              const isActivelyWriting = activeWritingSectionId === sec.id;
              const wordCount = sec.content.trim()
                ? sec.content.trim().split(/\s+/).length
                : 0;
              const charCount = sec.content.length;
              const hasWordLimit = sec.wordLimit > 0;
              const hasCharLimit = typeof sec.charLimit === 'number' && sec.charLimit > 0;
              const overWordLimit = hasWordLimit && wordCount > sec.wordLimit;
              const overCharLimit = hasCharLimit && charCount > (sec.charLimit || 0);
              const overLimit = overWordLimit || overCharLimit;

              const wordRatio = hasWordLimit ? wordCount / sec.wordLimit : 0;
              const charRatio = hasCharLimit && sec.charLimit ? charCount / sec.charLimit : 0;
              const activeRatio = Math.max(wordRatio, charRatio);
              const meterPercent = Math.min(100, Math.round(activeRatio * 100));
              const nearLimit = !overLimit && activeRatio >= 0.9;

              const itemType = sec.itemType || 'section';
              const indentClass =
                itemType === 'subfield' || itemType === 'sub_question'
                  ? 'sm:ml-8 border-l-4 border-l-emerald-700/60'
                  : itemType === 'subsection' || itemType === 'field' || itemType === 'question'
                  ? 'sm:ml-4 border-l-4 border-l-emerald-600/35'
                  : '';
              const typeBadgeLabel =
                itemType === 'table'
                  ? 'Table Grid'
                  : itemType === 'attachment'
                  ? 'Attachment Slot'
                  : itemType === 'sub_question'
                  ? 'Sub-question'
                  : itemType === 'question'
                  ? 'Question'
                  : itemType === 'subfield'
                  ? 'Subfield'
                  : itemType === 'field'
                  ? 'Field'
                  : itemType === 'subsection'
                  ? 'Subsection'
                  : 'Section';

              const boundKeys = inferComponentBindingsForSection(sec);
              const sectionGuidance = selectGuidanceRequirementsForSection(
                activeApp.guidanceDossier,
                sec
              );
              const isBindingOpen = bindingEditorSectionId === sec.id;
              const isCommentsOpen = openCommentsSectionId === sec.id;
              const isDiffOpen = Boolean(openDiffSectionIds[sec.id]);
              const isProvenanceOpen = Boolean(openProvenanceSectionIds[sec.id]);
              const hasVerifyMetric = sec.content.includes('[VERIFY METRIC:');
              const openCommentCount = (sec.comments || []).filter((c) => !c.resolved).length;

              const tableCols =
                sec.tableColumns && sec.tableColumns.length > 0
                  ? sec.tableColumns
                  : ['Category / Item', 'Description', 'Target / Value'];
              const tableRows =
                sec.tableRows && sec.tableRows.length > 0
                  ? sec.tableRows
                  : [Object.fromEntries(tableCols.map((c) => [c, '']))];

              const syncTableChange = (nextRows: Record<string, string>[]) => {
                const headerLine = `| ${tableCols.join(' | ')} |`;
                const dividerLine = `| ${tableCols.map(() => '---').join(' | ')} |`;
                const bodyLines = nextRows.map(
                  (r) => `| ${tableCols.map((c) => (r[c] || '').replace(/\n/g, ' ')).join(' | ')} |`
                );
                const pipeMarkdown = [headerLine, dividerLine, ...bodyLines].join('\n');
                const nextSections = [...activeApp.sections];
                nextSections[idx] = { ...sec, tableColumns: tableCols, tableRows: nextRows, content: pipeMarkdown };
                onSyncAppState({ ...activeApp, sections: nextSections });
              };

              return (
                <div
                  id={`proposal-section-${sec.id}`}
                  key={sec.id}
                  className={`border rounded-md p-4 space-y-2.5 transition-all duration-200 ${indentClass} ${
                    isActivelyWriting
                      ? 'border-emerald-500 bg-emerald-50/30 ring-2 ring-emerald-500/20'
                      : sec.lockedAgainstAi
                      ? 'border-slate-300 bg-slate-50/40'
                      : overLimit
                      ? 'border-red-300 bg-red-50/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="uppercase font-mono font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {typeBadgeLabel}
                        </span>
                        {sec.parentTitle && (
                          <span className="text-emerald-800 font-medium">{sec.parentTitle}</span>
                        )}
                        {typeof sec.maxPoints === 'number' && sec.maxPoints > 0 && (
                          <span className="font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                            {sec.maxPoints} pts
                          </span>
                        )}
                        {sec.lockedAgainstAi && (
                          <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                            <Lock className="w-2.5 h-2.5" /> Locked vs AI
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>{sec.title}</span>
                        {isActivelyWriting && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 bg-emerald-100 rounded-full animate-pulse">
                            <Sparkles className="w-2.5 h-2.5" /> AI writing word-by-word...
                          </span>
                        )}
                        <HelpTooltip
                          label={sec.title}
                          text={`${sec.instruction}${
                            sec.scoringCriteria ? ` Scoring focus: ${sec.scoringCriteria}.` : ''
                          }${
                            hasWordLimit ? ` Target limit: up to ${sec.wordLimit.toLocaleString()} words.` : ''
                          }${
                            hasCharLimit && sec.charLimit ? ` Max ${sec.charLimit.toLocaleString()} characters.` : ''
                          }`}
                        />
                      </h3>
                      {sec.questionPrompt && sec.questionPrompt !== sec.title && (
                        <p className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-1.5">
                          {sec.questionPrompt}
                        </p>
                      )}
                      {sec.instruction && sec.instruction !== sec.questionPrompt && (
                        <p className="text-[11px] text-slate-500">{sec.instruction}</p>
                      )}
                      {sec.conditionalLogic && (
                        <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200 rounded px-2 py-1">
                          Conditional Rule: {sec.conditionalLogic}
                        </p>
                      )}
                      {sectionGuidance.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] text-slate-500">Donor requirements:</span>
                          {sectionGuidance.slice(0, 5).map((req) => (
                            <span
                              key={req.id}
                              title={req.requirement}
                              className="font-mono text-[10px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-1 py-0.5"
                            >
                              {req.id}
                            </span>
                          ))}
                          {sectionGuidance.length > 5 && (
                            <span
                              className="text-[10px] text-slate-500"
                              title={sectionGuidance
                                .slice(5)
                                .map((req) => `${req.id}: ${req.requirement}`)
                                .join('\n')}
                            >
                              +{sectionGuidance.length - 5} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-xs font-mono tabular-nums flex flex-wrap items-center gap-2 shrink-0">
                      <span className={overWordLimit || overLimit ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                        {wordCount.toLocaleString()}
                        {hasWordLimit ? ` / ${sec.wordLimit.toLocaleString()}` : ''} words
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className={overCharLimit || overLimit ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        {charCount.toLocaleString()}
                        {hasCharLimit && sec.charLimit ? ` / ${sec.charLimit.toLocaleString()}` : ''} chars
                      </span>
                      {sec.mandatory && (
                        <span className="text-[11px] text-emerald-800 font-sans font-medium">
                          Required
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bound Drivers + Collaboration & Governance Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1 border-y border-slate-100 text-[11px] no-print">
                    <div className="flex flex-wrap items-center gap-1.5 relative">
                      <span className="font-semibold text-slate-600">Bound Drivers:</span>
                      {boundKeys.map((k) => (
                        <span
                          key={k}
                          className="px-1.5 py-0.5 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded text-[10px] font-medium"
                        >
                          {COMPONENT_KEY_LABELS.find((c) => c.key === k)?.label || k}
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setBindingEditorSectionId(isBindingOpen ? null : sec.id)
                        }
                        className="px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded bg-white"
                      >
                        {isBindingOpen ? 'Done' : '+ Bind'}
                      </button>

                      {isBindingOpen && (
                        <div className="absolute left-0 top-7 z-20 bg-white border border-slate-200 rounded-md shadow-lg p-2.5 w-64 grid grid-cols-2 gap-1.5">
                          {COMPONENT_KEY_LABELS.map((item) => {
                            const active = boundKeys.includes(item.key);
                            return (
                              <label
                                key={item.key}
                                className="flex items-center gap-1.5 text-[11px] text-slate-800 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={active}
                                  onChange={() => {
                                    const nextKeys = active
                                      ? boundKeys.filter((k) => k !== item.key)
                                      : [...boundKeys, item.key];
                                    void patchSingleSection(sec.id, {
                                      boundComponentKeys: nextKeys,
                                    });
                                  }}
                                  className="rounded border-slate-300"
                                />
                                {item.label}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label={`Assign ${sec.title}`}
                        value={sec.assignedTo || ''}
                        onChange={(e) =>
                          void patchSingleSection(sec.id, { assignedTo: e.target.value })
                        }
                        className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded"
                      >
                        <option value="">Unassigned</option>
                        <option value={currentUserName}>{currentUserName}</option>
                        {team.map((tm) => (
                          <option key={tm.id} value={tm.name}>
                            {tm.name} ({tm.role})
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={`Approval status for ${sec.title}`}
                        value={sec.approvalStatus || 'draft'}
                        onChange={(e) =>
                          void patchSingleSection(sec.id, {
                            approvalStatus: e.target.value as ProposalSection['approvalStatus'],
                          })
                        }
                        className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded"
                      >
                        <option value="draft">Draft</option>
                        <option value="in_review">In Review</option>
                        <option value="approved">Approved</option>
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          void patchSingleSection(
                            sec.id,
                            { lockedAgainstAi: !sec.lockedAgainstAi },
                            sec.lockedAgainstAi ? 'Unlocked for AI runs.' : 'Locked against AI edits.'
                          )
                        }
                        className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                          sec.lockedAgainstAi
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {sec.lockedAgainstAi ? (
                          <>
                            <Lock className="w-3 h-3" /> Unlock
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" /> Lock
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={sec.lockedAgainstAi || generatingProposal || improvingAll}
                        onClick={() =>
                          handleGenerateOrImprove(sec.content.trim() ? 'improve' : 'generate', sec.id)
                        }
                        className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        {sec.content.trim() ? 'AI Improve' : 'AI Write'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setContentLibraryTargetId(sec.id)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <BookMarked className="w-3 h-3" /> Library
                      </button>

                      {sec.lastAiDraftSnapshot && (
                        <button
                          type="button"
                          onClick={() =>
                            setOpenDiffSectionIds((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                          }
                          className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                            isDiffOpen
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <GitCompare className="w-3 h-3" /> Diff
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenCommentsSectionId(isCommentsOpen ? null : sec.id)
                        }
                        className={`px-2 py-1 rounded border inline-flex items-center gap-1 ${
                          openCommentCount > 0
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <MessageSquare className="w-3 h-3" />
                        {(sec.comments || []).length}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(savingSectionIds[sec.id])}
                        onClick={() =>
                          void patchSingleSection(
                            sec.id,
                            {
                              content: sec.content,
                              tableRows: sec.tableRows,
                              attachmentFileName: sec.attachmentFileName,
                              attachmentNotes: sec.attachmentNotes,
                            },
                            `Saved "${sec.title}".`
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <Save className="w-3 h-3" />
                        {savingSectionIds[sec.id] ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {/* Polymorphic Body: Table Grid, Attachment Slot, or Narrative Textarea */}
                  {itemType === 'table' ? (
                    <div className="space-y-2 print:hidden">
                      <div className="overflow-x-auto border border-slate-200 rounded-md">
                        <table className="w-full text-xs border-collapse min-w-[600px]">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                            <tr>
                              {tableCols.map((col) => (
                                <th key={col} className="text-left p-2 font-semibold">
                                  {col}
                                </th>
                              ))}
                              <th className="w-10 p-2" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {tableRows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {tableCols.map((col) => (
                                  <td key={col} className="p-1.5">
                                    <input
                                      type="text"
                                      value={row[col] || ''}
                                      onChange={(e) => {
                                        const nextRows = tableRows.map((item, i) =>
                                          i === rIdx ? { ...item, [col]: e.target.value } : item
                                        );
                                        syncTableChange(nextRows);
                                      }}
                                      placeholder={`Enter ${col}...`}
                                      className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                                    />
                                  </td>
                                ))}
                                <td className="p-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextRows = tableRows.filter((_, i) => i !== rIdx);
                                      syncTableChange(
                                        nextRows.length > 0
                                          ? nextRows
                                          : [Object.fromEntries(tableCols.map((c) => [c, '']))]
                                      );
                                    }}
                                    title="Delete row"
                                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          syncTableChange([
                            ...tableRows,
                            Object.fromEntries(tableCols.map((c) => [c, ''])),
                          ])
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> Add Table Row
                      </button>
                    </div>
                  ) : itemType === 'attachment' ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5 print:hidden">
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <Paperclip className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div className="flex-1 min-w-[200px]">
                          <label className="block font-semibold text-slate-800 mb-1">
                            Attached / Referenced File Name
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={sec.attachmentFileName || ''}
                              onChange={(e) => {
                                const nextSections = [...activeApp.sections];
                                nextSections[idx] = {
                                  ...sec,
                                  attachmentFileName: e.target.value,
                                  content: `Attachment: ${e.target.value}${
                                    sec.attachmentNotes ? `\n${sec.attachmentNotes}` : ''
                                  }`,
                                };
                                onSyncAppState({ ...activeApp, sections: nextSections });
                              }}
                              placeholder="e.g., Audited_FS_2025.pdf or select uploaded doc..."
                              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                            {(activeApp.referenceDocuments || []).length > 0 && (
                              <select
                                value=""
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  const nextSections = [...activeApp.sections];
                                  nextSections[idx] = {
                                    ...sec,
                                    attachmentFileName: e.target.value,
                                    content: `Attachment: ${e.target.value}${
                                      sec.attachmentNotes ? `\n${sec.attachmentNotes}` : ''
                                    }`,
                                  };
                                  onSyncAppState({ ...activeApp, sections: nextSections });
                                }}
                                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                              >
                                <option value="">Link Uploaded Doc...</option>
                                {(activeApp.referenceDocuments || []).map((doc) => (
                                  <option key={doc.id} value={doc.fileName}>
                                    {doc.fileName}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={sec.attachmentNotes || ''}
                        onChange={(e) => {
                          const notes = e.target.value;
                          const nextSections = [...activeApp.sections];
                          nextSections[idx] = {
                            ...sec,
                            attachmentNotes: notes,
                            content: `${sec.attachmentFileName ? `Attachment: ${sec.attachmentFileName}\n` : ''}${notes}`,
                          };
                          onSyncAppState({ ...activeApp, sections: nextSections });
                        }}
                        placeholder="Verification notes or summary of what this annex satisfies..."
                        className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded"
                      />
                    </div>
                  ) : (
                    <textarea
                      rows={6}
                      value={sec.content}
                      onChange={(e) => {
                        const nextSections = [...activeApp.sections];
                        nextSections[idx] = { ...sec, content: e.target.value };
                        onSyncAppState({ ...activeApp, sections: nextSections });
                      }}
                      placeholder={`Write or generate content for ${sec.title}...`}
                      className={`w-full p-3 text-sm text-slate-900 bg-slate-50/50 border rounded-md focus:bg-white focus:outline-none focus:ring-2 leading-relaxed print:hidden ${
                        overLimit
                          ? 'border-red-400 focus:ring-red-600/20 focus:border-red-600'
                          : 'border-slate-200 focus:ring-emerald-700/20 focus:border-emerald-700'
                      }`}
                    />
                  )}

                  {hasVerifyMetric && (
                    <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 flex items-center gap-1.5 no-print">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        Contains <span className="font-mono font-semibold">[VERIFY METRIC: ...]</span> placeholder added to prevent fabricated figures—confirm with field data before submission.
                      </span>
                    </div>
                  )}

                  {/* Inline Word-Level Diff Viewer (current vs previous AI draft snapshot) */}
                  {isDiffOpen && sec.lastAiDraftSnapshot && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5 no-print">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-800">
                          Diff vs Prior Draft Snapshot
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void patchSingleSection(
                              sec.id,
                              { content: sec.lastAiDraftSnapshot || '' },
                              'Reverted section to prior draft snapshot.'
                            )
                          }
                          className="text-emerald-800 hover:underline font-semibold"
                        >
                          Revert to Prior Draft
                        </button>
                      </div>
                      <div className="text-xs leading-relaxed whitespace-pre-wrap">
                        {computeWordDiff(sec.lastAiDraftSnapshot, sec.content).map((tok, i) =>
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
                  )}

                  {/* Inline Reviewer Comments Thread */}
                  {isCommentsOpen && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5 no-print text-xs">
                      <div className="font-bold text-slate-800">
                        Reviewer Comments ({(sec.comments || []).length})
                      </div>
                      {(sec.comments || []).length > 0 && (
                        <div className="space-y-1.5">
                          {(sec.comments || []).map((c) => (
                            <div
                              key={c.id}
                              className={`p-2 rounded border ${
                                c.resolved
                                  ? 'bg-white border-slate-200 opacity-65'
                                  : 'bg-white border-amber-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-slate-900">
                                  {c.authorName} · <span className="text-slate-500">{c.authorRole}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextComments = (sec.comments || []).map((item) =>
                                      item.id === c.id
                                        ? { ...item, resolved: !item.resolved }
                                        : item
                                    );
                                    void patchSingleSection(sec.id, { comments: nextComments });
                                  }}
                                  className="text-emerald-800 hover:underline font-medium"
                                >
                                  {c.resolved ? 'Reopen' : 'Resolve'}
                                </button>
                              </div>
                              <p className="text-slate-700 mt-1">{c.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentDrafts[sec.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [sec.id]: e.target.value }))
                          }
                          placeholder="Add review note or @mention feedback..."
                          className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const body = (commentDrafts[sec.id] || '').trim();
                            if (!body) return;
                            const newComment: SectionComment = {
                              id: `cmt-${Date.now()}`,
                              authorName: currentUserName,
                              authorRole: 'Reviewer',
                              body,
                              createdAt: new Date().toISOString(),
                              resolved: false,
                            };
                            setCommentDrafts((prev) => ({ ...prev, [sec.id]: '' }));
                            void patchSingleSection(sec.id, {
                              comments: [...(sec.comments || []), newComment],
                            });
                          }}
                          className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded hover:bg-slate-800"
                        >
                          Post
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Real-time Word/Character Count Meter */}
                  <div className="space-y-1 no-print">
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          overLimit
                            ? 'bg-red-600'
                            : nearLimit
                            ? 'bg-amber-500'
                            : 'bg-emerald-700'
                        }`}
                        style={{ width: `${meterPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className={overLimit ? 'text-red-700 font-semibold' : 'text-slate-500'}>
                        {overLimit
                          ? overWordLimit
                            ? `Exceeds donor limit by ${(wordCount - sec.wordLimit).toLocaleString()} words`
                            : `Exceeds donor limit by ${(charCount - (sec.charLimit || 0)).toLocaleString()} characters`
                          : hasWordLimit || hasCharLimit
                          ? `${meterPercent}% of donor template limit used`
                          : `${wordCount.toLocaleString()} words · ${charCount.toLocaleString()} chars`}
                      </span>
                      <div className="flex items-center gap-3">
                        {sec.provenance && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenProvenanceSectionIds((prev) => ({
                                ...prev,
                                [sec.id]: !prev[sec.id],
                              }))
                            }
                            className="font-sans text-[11px] text-slate-500 hover:text-emerald-800 hover:underline"
                          >
                            Source: {sec.provenance.locationRef} (
                            {Math.round(sec.provenance.confidence * 100)}%)
                          </button>
                        )}
                        <span className={overLimit ? 'text-red-700 font-semibold' : 'text-slate-400'}>
                          {wordCount.toLocaleString()}w · {charCount.toLocaleString()}c
                        </span>
                      </div>
                    </div>
                    {isProvenanceOpen && sec.provenance?.rawExcerpt && (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          Extracted from {sec.provenance.sourceName} ({sec.provenance.locationRef}):{' '}
                        </span>
                        {sec.provenance.rawExcerpt}
                      </div>
                    )}
                  </div>

                  <div className="hidden print:block text-sm text-slate-900 leading-relaxed whitespace-pre-wrap pt-1">
                    {sec.content.trim() || 'No narrative drafted for this section yet.'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Step 5: Budget summary and justification (with Import Budget Template + Budget Ceiling Guard) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Budget summary and justification
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Import a donor budget template (Excel, Word, or PDF) to auto-prepare realistic figures preserving the exact number of sheets, divisions, and enforceable donor ceilings.
            </p>
            {activeApp.budgetTemplateFileName && (
              <p className="text-xs text-emerald-800 font-medium mt-1">
                Active template: {activeApp.budgetTemplateFileName} ({activeApp.budgetSheets.length}{' '}
                {activeApp.budgetSheets.length === 1 ? 'sheet' : 'sheets'})
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <input
              ref={budgetInputRef}
              type="file"
              accept=".xlsx,.xls,.docx,.doc,.pdf"
              onChange={handleImportBudgetTemplate}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => budgetInputRef.current?.click()}
              disabled={importingBudget}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {importingBudget ? 'Preparing Budget...' : 'Import Budget Template'}
            </button>
            <button
              type="button"
              onClick={() =>
                exportBudgetWorkbookXlsx(
                  activeApp.budgetSheets,
                  `${activeApp.donorName}_Budget_Prepared.xlsx`
                )
              }
              className="px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Budget Template
            </button>
          </div>
        </div>

        {/* Budget Ceiling Guard Banner */}
        {(parsedBudgetRules.length > 0 || readiness.budgetCheck.totalAmount > 0) && (
          <div
            className={`p-3.5 rounded-md border text-xs space-y-1.5 ${
              readiness.budgetCheck.compliant
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5">
                {readiness.budgetCheck.compliant ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Budget Ceiling Guard: Compliant with Saved Rules
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-red-700" />
                    Budget Ceiling Guard: {readiness.budgetCheck.violations.length} Rule Violation(s) Detected
                  </>
                )}
              </div>
              <div className="font-mono tabular-nums text-[11px]">
                Computed Total: ${readiness.budgetCheck.totalAmount.toLocaleString()} · Indirect:{' '}
                {readiness.budgetCheck.indirectPct}%
              </div>
            </div>
            {readiness.budgetCheck.violations.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5">
                {readiness.budgetCheck.violations.map((v, i) => (
                  <li key={i}>{v.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Sheet Switcher */}
        {activeApp.budgetSheets.length > 0 && (
          <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto no-print">
            {activeApp.budgetSheets.map((sh, i) => (
              <button
                key={sh.name + i}
                type="button"
                onClick={() => setActiveBudgetSheetIdx(i)}
                className={`px-3 py-1.5 text-xs font-mono rounded-md whitespace-nowrap ${
                  activeBudgetSheetIdx === i
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {sh.name}
              </button>
            ))}
          </div>
        )}

        {activeSheet && (
          <div className="space-y-2">
            {activeSheet.divisions.length > 0 && (
              <div className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Divisions:</span>{' '}
                {activeSheet.divisions.join(' · ')}
              </div>
            )}
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse min-w-[700px]">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    {activeSheet.columns.map((col) => (
                      <th key={col} className="text-left p-2.5 font-semibold">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSheet.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeSheet.columns.length}
                        className="p-6 text-center text-slate-500"
                      >
                        Import a donor budget template to populate structured budget rows.
                      </td>
                    </tr>
                  ) : (
                    activeSheet.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70">
                        {activeSheet.columns.map((col) => {
                          const val = row[col] ?? '';
                          const isNumeric = typeof val === 'number';
                          return (
                            <td
                              key={col}
                              className={`p-2.5 text-slate-800 ${
                                isNumeric ? 'font-mono tabular-nums font-medium' : ''
                              }`}
                            >
                              {isNumeric ? val.toLocaleString() : String(val)}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Step 6: End-of-Page Frameworks, MEAL Plan, Tools, Logframe, IPTT, Implementation Plan & Reporting Templates */}
      <section ref={mealSuiteRef} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="border-b border-slate-100 pb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Project MEAL, Logframe, IPTT, Implementation &amp; Reporting Suite
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All operational frameworks below are generated by AI directly from your active generated project proposal.
            </p>
          </div>

          {!activeApp.guidanceHasBudgetSection && (
            <button
              type="button"
              onClick={() => budgetInputRef.current?.click()}
              className="px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 flex items-center gap-1.5 whitespace-nowrap no-print"
            >
              <Upload className="w-3.5 h-3.5" />
              Import grant budget template
            </button>
          )}
        </div>

        {/* Single Drop List Button for MEAL, Logframe, IPTT, Implementation & Reporting Suite */}
        <div className="relative inline-block no-print">
          <button
            type="button"
            onClick={() => setMealToolsOpen((o) => !o)}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 flex items-center gap-2"
          >
            MEAL, Logframe, IPTT, Implementation &amp; Reporting Suite ▾
          </button>
          {mealToolsOpen && (
            <div className="absolute left-0 mt-2 w-80 bg-white border border-slate-200 rounded-lg shadow-xl z-30 py-2 space-y-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMealToolsOpen(false);
                  handleGenerateMealPlan(false);
                }}
                className="w-full px-4 py-2 text-left font-semibold text-slate-900 hover:bg-emerald-50"
              >
                Generate Project MEAL Plan
              </button>
              <div className="px-4 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">MEAL Tools</div>
              {MEAL_TOOL_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setMealToolsOpen(false);
                    handleGenerateFramework('meal_tool', opt);
                  }}
                  className="w-full px-4 py-1.5 text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-950"
                >
                  {opt}
                </button>
              ))}
              <div className="border-t border-slate-100 my-1" />
              <button
                type="button"
                onClick={() => {
                  setMealToolsOpen(false);
                  handleGenerateFramework('logframe');
                }}
                className="w-full px-4 py-2 text-left font-semibold text-slate-900 hover:bg-emerald-50"
              >
                Generate Project Logical Framework &amp; IPTT
              </button>
              <button
                type="button"
                onClick={() => {
                  setMealToolsOpen(false);
                  handleGenerateFramework('implementation_plan');
                }}
                className="w-full px-4 py-2 text-left font-semibold text-slate-900 hover:bg-emerald-50"
              >
                Generate Project Implementation Plan
              </button>
              <div className="border-t border-slate-100 my-1" />
              <div className="px-4 py-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Reporting Templates</div>
              {REPORTING_TEMPLATE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setMealToolsOpen(false);
                    handleGenerateFramework('reporting_template', opt);
                  }}
                  className="w-full px-4 py-1.5 text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-950"
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Generated Artifacts Viewer Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg no-print">
          {[
            { id: 'meal_plan', label: 'MEAL Plan' },
            { id: 'meal_tools', label: `MEAL Tools (${Object.keys(activeApp.mealDataTools).length})` },
            { id: 'logframe', label: 'Logical Framework & IPTT' },
            { id: 'implementation', label: 'Implementation Plan' },
            {
              id: 'reporting',
              label: `Reporting Templates (${Object.keys(activeApp.reportingTemplates).length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveArtifactTab(tab.id as typeof activeArtifactTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeArtifactTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        {activeArtifactTab === 'meal_plan' && (
          <div className="space-y-5">
            {activeApp.mealPlanMarkdown || (activeApp.mealPlanKpis && activeApp.mealPlanKpis.length > 0) ? (
              <>
                {/* Summary & Export Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/60 border border-emerald-200 rounded-md px-4 py-3 no-print">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                      <span>Comprehensive Project MEAL Plan Ready</span>
                      <HelpTooltip
                        label="Project MEAL Plan"
                        text="Synthesized directly from your proposal narrative, needs assessment baselines, target areas, and donor indicators."
                      />
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-emerald-800">
                      {(activeApp.mealPlanKpis || []).length} structured KPIs · Generated{' '}
                      {activeApp.mealPlanGeneratedAt || activeApp.lastEdited}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportMealPlanDocx(activeApp)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" /> Export MEAL Plan (.docx)
                    </button>
                    {activeApp.mealPlanKpis && activeApp.mealPlanKpis.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          exportMealKpisXlsx(activeApp.mealPlanKpis!, activeApp.grantTitle)
                        }
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded hover:bg-emerald-900 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Export KPI Matrix (Excel)
                      </button>
                    )}
                  </div>
                </div>

                {/* Structured KPI & Data Collection Frequency Table */}
                {activeApp.mealPlanKpis && activeApp.mealPlanKpis.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <span>Key Performance Indicators (KPIs) &amp; Data Collection Frequency</span>
                        <HelpTooltip
                          label="KPI & Data Collection Matrix"
                          text="Tracks every Goal, Outcome, Output, and Process KPI with baseline, target, collection method, cadence, disaggregation, and lead role."
                        />
                      </h3>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-xs border-collapse min-w-[980px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                          <tr>
                            <th className="text-left p-2.5 font-semibold">KPI Code</th>
                            <th className="text-left p-2.5 font-semibold">Level</th>
                            <th className="text-left p-2.5 font-semibold">Indicator &amp; Definition</th>
                            <th className="text-right p-2.5 font-semibold">Baseline</th>
                            <th className="text-right p-2.5 font-semibold">Target</th>
                            <th className="text-left p-2.5 font-semibold">Method &amp; Source</th>
                            <th className="text-left p-2.5 font-semibold">Collection Frequency</th>
                            <th className="text-left p-2.5 font-semibold">Disaggregation</th>
                            <th className="text-left p-2.5 font-semibold">Responsible</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeApp.mealPlanKpis.map((kpi, i) => (
                            <tr key={`${kpi.kpiCode}-${i}`} className="hover:bg-slate-50/70 align-top">
                              <td className="p-2.5 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {kpi.kpiCode}
                              </td>
                              <td className="p-2.5 font-medium text-emerald-800 whitespace-nowrap">
                                {kpi.level}
                              </td>
                              <td className="p-2.5 max-w-xs">
                                <div className="font-semibold text-slate-900">{kpi.kpiName}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                  {kpi.definition}
                                </div>
                              </td>
                              <td className="p-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {kpi.baseline}
                              </td>
                              <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {kpi.target}
                              </td>
                              <td className="p-2.5 text-slate-700">
                                <div className="font-medium">{kpi.collectionMethod}</div>
                                <div className="text-[11px] text-slate-500">{kpi.dataSource}</div>
                              </td>
                              <td className="p-2.5 font-semibold text-slate-900 whitespace-nowrap">
                                {kpi.collectionFrequency}
                              </td>
                              <td className="p-2.5 text-slate-600">{kpi.disaggregation}</td>
                              <td className="p-2.5 text-slate-700">{kpi.responsibleRole}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* MEAL Plan Operational Narrative */}
                {activeApp.mealPlanMarkdown && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
                    {activeApp.mealPlanMarkdown.split('\n').map((line, idx) => {
                      const trimmed = line.trim();
                      if (!trimmed) return null;
                      if (idx === 0 && trimmed.startsWith('MEAL Plan')) {
                        return (
                          <h3 key={idx} className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-2">
                            {trimmed}
                          </h3>
                        );
                      }
                      if (/^\d+\.\s+/.test(trimmed) || trimmed.startsWith('## ')) {
                        return (
                          <h4 key={idx} className="text-xs font-bold text-slate-900 pt-2">
                            {trimmed.replace(/^#+\s*/, '')}
                          </h4>
                        );
                      }
                      return (
                        <p key={idx} className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                          {trimmed}
                        </p>
                      );
                    })}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {activeArtifactTab === 'meal_tools' && (
          <div className="space-y-3">
            {Object.keys(activeApp.mealDataTools).length === 0 ? (
              <p className="text-xs text-slate-500 p-4 bg-slate-50 border border-slate-200 rounded-md">
                Use the “Generate Project MEAL Data Collection Tools” dropdown above to generate surveys, FGD/KII guides, PDM forms, or IPTT spreadsheets.
              </p>
            ) : (
              Object.entries(activeApp.mealDataTools).map(([toolName, body]) => (
                <div key={toolName} className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                  <div className="text-xs font-bold text-slate-900">{toolName}</div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                    {body}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}

        {activeArtifactTab === 'logframe' && (
          <div className="space-y-4">
            {activeApp.ipttRows.length > 0 && (
              <div className="flex items-center justify-between bg-emerald-50/60 border border-emerald-200 rounded-md px-4 py-2.5 no-print">
                <div className="text-xs text-emerald-950 font-medium">
                  Indicator Project Tracking Table (IPTT) generated ({activeApp.ipttRows.length} indicators)
                </div>
                <button
                  type="button"
                  onClick={() => exportIpttWorkbookXlsx(activeApp.ipttRows, activeApp.grantTitle)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded hover:bg-emerald-900 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export IPTT Excel Table
                </button>
              </div>
            )}

            {activeApp.logframeRows.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">Level</th>
                      <th className="text-left p-2.5 font-semibold">Narrative Summary</th>
                      <th className="text-left p-2.5 font-semibold">Objectively Verifiable Indicators</th>
                      <th className="text-left p-2.5 font-semibold">Means of Verification</th>
                      <th className="text-left p-2.5 font-semibold">Assumptions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeApp.logframeRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-semibold text-slate-900">{row.level}</td>
                        <td className="p-2.5 text-slate-700">{row.narrative}</td>
                        <td className="p-2.5 text-slate-700">{row.indicators}</td>
                        <td className="p-2.5 text-slate-700">{row.meansOfVerification}</td>
                        <td className="p-2.5 text-slate-600">{row.assumptions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 p-4 bg-slate-50 border border-slate-200 rounded-md">
                Click “Generate Project Logical Framework” above to build the Logframe matrix and IPTT Excel table.
              </p>
            )}

            {activeApp.ipttRows.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-[11px] border-collapse min-w-[900px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="text-left p-2 font-semibold">ID</th>
                      <th className="text-left p-2 font-semibold">Level</th>
                      <th className="text-left p-2 font-semibold">Indicator Statement</th>
                      <th className="text-right p-2 font-semibold">Baseline</th>
                      <th className="text-right p-2 font-semibold">Target</th>
                      <th className="text-right p-2 font-semibold">Q1</th>
                      <th className="text-right p-2 font-semibold">Q2</th>
                      <th className="text-right p-2 font-semibold">Q3</th>
                      <th className="text-right p-2 font-semibold">Q4</th>
                      <th className="text-left p-2 font-semibold">Data Source</th>
                      <th className="text-left p-2 font-semibold">Responsible</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {activeApp.ipttRows.map((r, i) => (
                      <tr key={i}>
                        <td className="p-2 font-semibold">{r.indicatorId}</td>
                        <td className="p-2 font-sans">{r.level}</td>
                        <td className="p-2 font-sans">{r.indicatorStatement}</td>
                        <td className="p-2 text-right">{r.baseline}</td>
                        <td className="p-2 text-right">{r.target}</td>
                        <td className="p-2 text-right">{r.q1}</td>
                        <td className="p-2 text-right">{r.q2}</td>
                        <td className="p-2 text-right">{r.q3}</td>
                        <td className="p-2 text-right">{r.q4}</td>
                        <td className="p-2 font-sans">{r.dataSource}</td>
                        <td className="p-2 font-sans">{r.responsible}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeArtifactTab === 'implementation' && (
          <div className="space-y-3">
            {activeApp.implementationPlanRows.length > 0 && (
              <div className="flex justify-end no-print">
                <button
                  type="button"
                  onClick={() =>
                    exportImplementationPlanXlsx(
                      activeApp.implementationPlanRows,
                      activeApp.grantTitle
                    )
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Workplan (Excel)
                </button>
              </div>
            )}
            {activeApp.implementationPlanRows.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[740px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">Activity</th>
                      <th className="text-left p-2.5 font-semibold">Timeline</th>
                      <th className="text-left p-2.5 font-semibold">Responsible Lead</th>
                      <th className="text-left p-2.5 font-semibold">Milestone</th>
                      <th className="text-left p-2.5 font-semibold">Deliverable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeApp.implementationPlanRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-medium text-slate-900">{row.activity}</td>
                        <td className="p-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {row.timeline}
                        </td>
                        <td className="p-2.5 text-slate-700">{row.lead}</td>
                        <td className="p-2.5 text-slate-700">{row.milestone}</td>
                        <td className="p-2.5 text-slate-600">{row.deliverable}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 p-4 bg-slate-50 border border-slate-200 rounded-md">
                Click “Generate Project Implementation Plan” above to generate a phased workplan table.
              </p>
            )}
          </div>
        )}

        {activeArtifactTab === 'reporting' && (
          <div className="space-y-3">
            {Object.keys(activeApp.reportingTemplates).length === 0 ? (
              <p className="text-xs text-slate-500 p-4 bg-slate-50 border border-slate-200 rounded-md">
                Use the “Generate Project Reporting Templates” dropdown above to build donor narrative, variance, IPTT, or closeout reporting templates.
              </p>
            ) : (
              Object.entries(activeApp.reportingTemplates).map(([tplName, body]) => (
                <div key={tplName} className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <FileText className="w-3.5 h-3.5 text-emerald-700" />
                    {tplName}
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                    {body}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* POP-UP MODAL 1: Eligibility Checklist Item (Save & Cancel at bottom) */}
      {editingEligibility && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Eligibility Verification Process
              </h3>
              <button
                type="button"
                onClick={() => setEditingEligibility(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <div className="font-semibold text-slate-800">Requirement Criterion</div>
                <p className="text-slate-900 mt-1 text-sm font-medium">
                  {editingEligibility.criterion}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                <div className="font-semibold text-slate-800">Verification Process</div>
                <p className="text-slate-600 leading-relaxed">
                  {editingEligibility.processDetails}
                </p>
                <div className="font-semibold text-slate-800 pt-1">
                  Organization Profile Cross-Check
                </div>
                <p className="text-emerald-900">{editingEligibility.orgEvidence}</p>
                {(editingEligibility.sourceCitation || editingEligibility.confidence) && (
                  <div className="pt-1 text-[11px] font-mono text-slate-500">
                    {editingEligibility.sourceCitation && (
                      <span>Source: {editingEligibility.sourceCitation}</span>
                    )}
                    {editingEligibility.confidence && (
                      <span> · AI Confidence: {Math.round(editingEligibility.confidence * 100)}%</span>
                    )}
                  </div>
                )}
              </div>

              <MultiSelectDropdown
                label="Eligibility Status"
                instruction="Confirm current eligibility standing."
                helpText="Select Eligible if all donor criteria are met, Partial / Action Needed if gaps exist, or Ineligible if disqualified."
                options={['Eligible', 'Partial / Action Needed', 'Ineligible']}
                selected={[editingEligibility.status]}
                onChange={(val) =>
                  setEditingEligibility({
                    ...editingEligibility,
                    status: (val[0] as EligibilityCheckItem['status']) || 'Eligible',
                  })
                }
                multiple={false}
                compact
              />

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block font-semibold text-slate-800">
                    Compliance Notes &amp; Attached Evidence Reference
                  </label>
                  <HelpTooltip
                    label="Compliance Notes"
                    text="Document supporting registration IDs, audit file references, consortium agreements, or steps required to close partial gaps."
                  />
                </div>
                <textarea
                  rows={3}
                  value={editingEligibility.userNotes}
                  onChange={(e) =>
                    setEditingEligibility({ ...editingEligibility, userNotes: e.target.value })
                  }
                  className="w-full p-2.5 border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingEligibility.verified}
                    onChange={(e) =>
                      setEditingEligibility({
                        ...editingEligibility,
                        verified: e.target.checked,
                        verifiedBy: e.target.checked ? currentUserName : undefined,
                        verifiedAt: e.target.checked ? new Date().toISOString() : undefined,
                      })
                    }
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  Mark criterion verified for submission
                </label>
                {editingEligibility.verified && editingEligibility.verifiedBy && (
                  <span className="text-[10px] font-mono text-slate-500">
                    Verified by {editingEligibility.verifiedBy}
                  </span>
                )}
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEligibility(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEligibilityModal}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POP-UP MODAL 2: Grant Component Multi-Choice Dropdown Selector (Save & Cancel at bottom) */}
      {editingComponent && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{editingComponent.label}</h3>
              <button
                type="button"
                onClick={() => setEditingComponent(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600">{editingComponent.description}</p>
              {editingComponent.provenance && (
                <div className="text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                  {editingComponent.provenance}
                  {editingComponent.confidence
                    ? ` · ${Math.round(editingComponent.confidence * 100)}% confidence`
                    : ''}
                </div>
              )}

              <MultiSelectDropdown
                label={`Select ${editingComponent.label} (Multi-Choice)`}
                instruction="Saved items bind explicitly to template sections and steer AI proposal drafting."
                helpText={`Select one or more donor-aligned ${editingComponent.label.toLowerCase()} or add custom entries to steer AI proposal drafting.`}
                options={editingComponent.options}
                selected={editingComponent.selected}
                onChange={(val) =>
                  setEditingComponent({
                    ...editingComponent,
                    selected: val,
                    options: Array.from(new Set([...editingComponent.options, ...val])),
                  })
                }
                allowCustom
              />

              {editingComponent.key === 'budgetCeilings' && (
                <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded text-[11px] text-amber-950 space-y-1">
                  <div className="font-semibold">Detected Enforceable Rules:</div>
                  {parseBudgetConstraints(
                    editingComponent.selected,
                    editingComponent.customNotes
                  ).map((rule) => (
                    <div key={rule.id} className="font-mono">
                      • [{rule.constraintType}] {rule.label}
                    </div>
                  ))}
                </div>
              )}

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    Additional Technical Notes / Parameters
                  </label>
                  <HelpTooltip
                    label="Technical Notes"
                    text="Add specific sub-targets, geographic constraints, or cost-cap rules for AI to enforce when drafting."
                  />
                </div>
                <textarea
                  rows={3}
                  value={editingComponent.customNotes}
                  onChange={(e) =>
                    setEditingComponent({ ...editingComponent, customNotes: e.target.value })
                  }
                  placeholder="Optional donor constraints, sub-targets, or justification instructions..."
                  className="w-full p-2.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingComponent(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveComponentModal}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Grant Application Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Open New Grant Application</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block font-semibold text-slate-800">Grant Call Title</label>
                  <HelpTooltip
                    label="Grant Call Title"
                    text="Official title of the funding opportunity or RFP you are applying to."
                  />
                </div>
                <input
                  type="text"
                  value={newGrantTitle}
                  onChange={(e) => setNewGrantTitle(e.target.value)}
                  placeholder="e.g., East Africa Climate-Resilient WASH Call 2027"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block font-semibold text-slate-800">Donor / Funder Name</label>
                  <HelpTooltip
                    label="Donor / Funder Name"
                    text="Name of the funding foundation, bilateral agency, or multilateral donor."
                  />
                </div>
                <input
                  type="text"
                  value={newDonorName}
                  onChange={(e) => setNewDonorName(e.target.value)}
                  placeholder="e.g., USAID / BHA or Packard Foundation"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block font-semibold text-slate-800">Grant Website Link (Optional)</label>
                  <HelpTooltip
                    label="Grant Website Link"
                    text="Optional URL to the donor RFP page so AI can immediately scan eligibility and guidelines."
                  />
                </div>
                <input
                  type="url"
                  value={newGrantUrl}
                  onChange={(e) => setNewGrantUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newGrantTitle.trim()) return;
                  await onCreateNewApp({
                    grantTitle: newGrantTitle.trim(),
                    donorName: newDonorName.trim() || 'Institutional Donor',
                    grantWebsiteUrl: newGrantUrl.trim(),
                  });
                  setNewGrantTitle('');
                  setNewDonorName('');
                  setNewGrantUrl('');
                  setShowNewModal(false);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900"
              >
                Create Application
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmClearMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {confirmClearMode === 'sections'
                  ? 'Clear All Proposal Section Drafts?'
                  : 'Clear Proposal Workspace?'}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmClearMode(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-600 leading-relaxed space-y-2">
              {confirmClearMode === 'sections' ? (
                <p>
                  This will clear the narrative text inside all proposal sections for{' '}
                  <span className="font-semibold text-slate-900">{activeApp.grantTitle}</span> while keeping your guidance checklist, grant components, needs assessment, budget, and MEAL artifacts intact.
                </p>
              ) : (
                <p>
                  This will clear the grant URL, AI guidance summary, eligibility checklist, grant components, needs assessment, target areas, reference files, proposal drafts, budget sheets, and MEAL/Logframe outputs for{' '}
                  <span className="font-semibold text-slate-900">{activeApp.grantTitle}</span>.
                </p>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearMode(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
              >
                {confirmClearMode === 'sections' ? 'Clear Drafts' : 'Clear Workspace'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSpec && <WriterSpecificationView onClose={() => setShowSpec(false)} />}

      <ExtractionReviewDrawer
        open={showExtractionReview}
        sections={activeApp.sections}
        onClose={() => setShowExtractionReview(false)}
        onConfirmSections={handleConfirmExtractionReview}
      />

      <RequirementsMatrixModal
        open={showRequirementsMatrix}
        application={activeApp}
        onClose={() => setShowRequirementsMatrix(false)}
        onJumpToSection={scrollToSection}
      />

      <VersionDiffModal
        open={showVersionDiff}
        application={activeApp}
        onClose={() => setShowVersionDiff(false)}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
      />

      <ContentLibraryDrawer
        open={contentLibraryTargetId !== null}
        targetSectionTitle={
          activeApp.sections.find((s) => s.id === contentLibraryTargetId)?.title
        }
        onClose={() => setContentLibraryTargetId(null)}
        onInsertContent={(text) => {
          const targetId = contentLibraryTargetId || activeApp.sections[0]?.id;
          const target = activeApp.sections.find((s) => s.id === targetId);
          if (!target) return;
          const nextContent = target.content.trim()
            ? `${target.content.trim()}\n\n${text}`
            : text;
          void patchSingleSection(
            target.id,
            { content: nextContent },
            `Inserted verified library block into "${target.title}".`
          );
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
