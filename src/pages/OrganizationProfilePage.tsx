import React, { useRef, useState } from 'react';
import { readApiResponse } from '../lib/apiResponse';
import {
  CheckCircle2,
  Eraser,
  FileDown,
  Globe,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { HelpTooltip } from '../components/HelpTooltip';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import {
  CANONICAL_FOCUS_AREAS,
  CANONICAL_FUNDING_TYPES,
  CANONICAL_REGIONS,
  CANONICAL_SDGS,
  BrandColors,
  OrganizationProfile,
  PROFILE_DROPDOWN_OPTIONS,
} from '../types/ngo';
import { useAuth } from '../contexts/AuthContext';
import { readFileAsBase64 } from '../utils/fileExports';
import { exportOrganizationProfileDocx } from '../utils/profileExports';

interface OrganizationProfilePageProps {
  profile: OrganizationProfile;
  onSaveProfile: (updated: OrganizationProfile) => Promise<void>;
  onProfileImported: (updated: OrganizationProfile, extractedFields: string[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const SECTIONS_TOC = [
  { id: 'sec-1', num: '1', title: 'Identity and legal status' },
  { id: 'sec-2', num: '2', title: 'Where we are and where we work' },
  { id: 'sec-3', num: '3', title: 'What we do and who we serve' },
  { id: 'sec-4', num: '4', title: 'The funding we are looking for' },
  { id: 'sec-5', num: '5', title: 'Capacity and compliance' },
  { id: 'sec-6', num: '6', title: 'Track record' },
  { id: 'sec-7', num: '7', title: 'Policies and compliance' },
  { id: 'sec-8', num: '8', title: 'Financial and fiduciary capacity' },
  { id: 'sec-9', num: '9', title: 'Governance and structure' },
  { id: 'sec-10', num: '10', title: 'Operational footprint' },
  { id: 'sec-11', num: '11', title: 'Sector expertise' },
  { id: 'sec-12', num: '12', title: 'Institutional facts and checks' },
];

export const OrganizationProfilePage: React.FC<OrganizationProfilePageProps> = ({
  profile,
  onSaveProfile,
  onProfileImported,
  onNotify,
}) => {
  const { authFetch } = useAuth();
  const [draft, setDraft] = useState<OrganizationProfile>(profile);
  const [websiteInput, setWebsiteInput] = useState(profile.websiteOrSocialLink || '');
  const [saving, setSaving] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [readingWeb, setReadingWeb] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createEmptyOrgProfile = (brandColors: BrandColors): OrganizationProfile => {
    const now = new Date();
    const lastUpdated = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()}`;
    return {
      brandColors,
      organizationName: '',
      organizationType: [],
      legallyRegistered: '',
      registrationNumber: '',
      countriesOfLegalRegistration: [],
      headquartersCountry: '',
      taxStatus: [],
      yearFounded: '',
      websiteOrSocialLink: '',
      address: '',
      organizationEmail: '',
      organizationPhone: '',
      contactPerson: '',
      contactTitle: '',
      contactEmail: '',
      contactPhone: '',
      languages: [],
      countriesAndRegionsOfOperation: [],
      regions: [],
      scopeOfWork: [],
      sectors: [],
      populationsServed: [],
      beneficiaries: [],
      sustainableDevelopmentGoals: [],
      mission: '',
      theoryOfChange: '',
      strategicPlan: '',
      fundingWeNeed: '',
      smallestGrantWorthApplyingFor: 0,
      largestGrantWeCouldAbsorb: 0,
      typesOfFundingWanted: [],
      whatFundingIsFor: [],
      typicalProjectDuration: [],
      openToWorkingInConsortium: '',
      annualBudget: '',
      teamSize: '',
      largestGrantManaged: '',
      registrationsAndCompliance: [],
      pastFundingAndKeyResults: [],
      projectsDelivered: [],
      policiesAndCompliance: [],
      annualBudgets: [],
      accountingSoftware: [],
      accountingBasis: [],
      financialReporting: [],
      financialMonitoring: [],
      reconciliation: [],
      responsibilities: [],
      internalControls: [],
      audit: [],
      internalAudit: [],
      externalAudit: [],
      auditFrequency: '',
      selfAssessmentOfFinancialControls: [],
      governingBody: '',
      numberOfMembers: '',
      structure: '',
      governanceResponsibilities: [],
      appointment: '',
      oversight: [],
      decisionMaking: '',
      policiesApprovedByBody: [],
      managementPositions: [],
      officesAndProjectPlaces: [],
      permanentStaff: '',
      fieldStaff: '',
      technicalCapacity: [],
      teams: [],
      networks: [],
      logistics: [],
      procurement: [],
      infrastructure: [],
      sectorExpertise: [],
      institutionalChecksComplete: false,
      lastUpdated,
    };
  };

  const handleConfirmClearProfile = async () => {
    const cleared = createEmptyOrgProfile(
      draft.brandColors || {
        primary: '#065f46',
        secondary: '#047857',
        title: '#0f172a',
        subtitle: '#475569',
      }
    );
    setDraft(cleared);
    setWebsiteInput('');
    setConfirmClearOpen(false);
    setSaving(true);
    try {
      await onSaveProfile(cleared);
      onNotify('Organization profile cleared.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cleared locally, but save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Sync if parent profile changes from outside
  React.useEffect(() => {
    let base = profile;
    try {
      const saved = localStorage.getItem('grantcompass_brand_colors');
      if (saved) {
        const parsed = JSON.parse(saved);
        base = {
          ...base,
          brandColors: { ...(base.brandColors || {}), ...parsed },
        };
      }
    } catch {}
    setDraft(base);
    setWebsiteInput(base.websiteOrSocialLink || '');
  }, [profile]);

  const updateField = <K extends keyof OrganizationProfile>(
    key: K,
    value: OrganizationProfile[K]
  ) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'brandColors') {
        try {
          localStorage.setItem('grantcompass_brand_colors', JSON.stringify(value));
        } catch {}
      }
      return next;
    });
  };

  const handleBrandColorChange = (colorKey: keyof BrandColors, value: string) => {
    const current = draft.brandColors || {
      primary: '#065f46',
      secondary: '#047857',
      title: '#0f172a',
      subtitle: '#475569',
    };
    const nextBrand: BrandColors = { ...current, [colorKey]: value };
    const nextDraft = { ...draft, brandColors: nextBrand };
    setDraft(nextDraft);
    try {
      localStorage.setItem('grantcompass_brand_colors', JSON.stringify(nextBrand));
      document.documentElement.style.setProperty('--brand-primary', nextBrand.primary);
      document.documentElement.style.setProperty('--brand-secondary', nextBrand.secondary);
      document.documentElement.style.setProperty('--brand-title', nextBrand.title);
      document.documentElement.style.setProperty('--brand-subtitle', nextBrand.subtitle);
    } catch {}
    onSaveProfile(nextDraft).catch(() => {});
  };

  const handleExportWord = async () => {
    try {
      await exportOrganizationProfileDocx(draft);
      onNotify('Organization Profile exported to Word.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Word export failed.', 'error');
    }
  };

  const handleExportPdf = () => {
    // Use the browser's native print-to-PDF flow; profile print styles hide controls
    // and keep section text readable on A4 pages.
    window.print();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveProfile(draft);
      onNotify('Organization profile saved and search fit scores updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingFile(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await authFetch('/api/profile/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const data = await readApiResponse(res);
      setDraft(data.profile);
      onProfileImported(data.profile, data.extractedFields || []);
      onNotify(
        `Extracted ${data.extractedFields?.length || 0} fields from ${file.name} into Organization Profile.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import profile file.', 'error');
    } finally {
      setImportingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReadWebsite = async () => {
    if (!websiteInput.trim()) {
      onNotify('Enter an organization website URL first.', 'error');
      return;
    }
    setReadingWeb(true);
    try {
      const res = await authFetch('/api/profile/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ websiteUrl: websiteInput.trim() }),
      });
      const data = await readApiResponse(res);
      setDraft(data.profile);
      onProfileImported(data.profile, data.extractedFields || []);
      onNotify(
        `AI populated ${data.extractedFields?.length || 0} profile fields from ${websiteInput}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not read organization website.', 'error');
    } finally {
      setReadingWeb(false);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="w-full max-w-none min-h-[calc(100vh-8rem)] mx-auto px-4 sm:px-6 py-5 space-y-5 overflow-x-hidden">
      {/* Top Action & AI Auto-Fill Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Organization Profile &amp; Institutional Due Diligence
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl">
              Complete all 12 institutional sections using controlled multi-select dropdowns, or auto-fill directly from an annual report, capability statement, or organization website. Last updated: {draft.lastUpdated}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            <button
              type="button"
              onClick={handleExportWord}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-700" /> Export Word
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-700" /> Export PDF
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt"
              onChange={handleFileImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importingFile}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-700" />
              {importingFile ? 'Extracting Document...' : 'Import Profile (PDF / Word / Excel)'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Organization Profile'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              disabled={saving}
              className="px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end gap-3 no-print">
          <div className="flex-1">
            <div className="flex items-center gap-1.5 mb-0.5">
              <label className="block text-xs font-semibold text-slate-800">
                AI Website Auto-Fill
              </label>
              <HelpTooltip
                label="AI Website Auto-Fill"
                text="Enter your organization's public website URL (e.g., https://your-ngo.org). AI scans public pages to populate legal registration, mission, sectors, and track record."
              />
            </div>
            <p className="text-xs text-slate-500 mb-1.5">
              Paste your NGO’s public website URL and let AI extract legal, sector, geography, and program details automatically.
            </p>
            <input
              type="url"
              value={websiteInput}
              onChange={(e) => setWebsiteInput(e.target.value)}
              placeholder="https://your-organization.org"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
          <button
            type="button"
            onClick={handleReadWebsite}
            disabled={readingWeb}
            className="px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Globe className="w-3.5 h-3.5" />
            {readingWeb ? 'Reading Website...' : 'AI Read from Org Website'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Sticky TOC Rail + 12 Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print-stack">
        <aside className="lg:col-span-3 lg:sticky lg:top-4 bg-white border border-slate-200 rounded-lg p-4 no-print">
          <h2 className="text-xs font-semibold text-slate-500 tracking-wide mb-3">
            Table of Contents (12 Sections)
          </h2>
          <nav className="space-y-1">
            {SECTIONS_TOC.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-950 rounded-md transition-colors"
              >
                <span className="truncate">
                  <span className="font-mono text-slate-400 mr-1.5">{sec.num}.</span>
                  {sec.title}
                </span>
                <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                  {sec.id === 'sec-12'
                    ? draft.institutionalChecksComplete
                      ? 'Complete'
                      : 'Pending'
                    : 'Ready'}
                </span>
              </button>
            ))}
          </nav>
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {/* SECTION 1: Identity and legal status */}
          <section id="sec-1" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">1. Identity and legal status</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Core legal registration identifiers, tax status, and official focal-point contacts verified by donors during due diligence.
              </p>
            </div>

            {/* Brand Color Customizer for Exports & UI */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">Export &amp; UI Brand Color Palette</h3>
                  <p className="text-[11px] text-slate-500">Selected colors are saved automatically across sessions, applied to exported Word, PDF, and Excel reports.</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 font-medium">Presets:</span>
                  {[
                    { name: 'Emerald', p: '#065f46', s: '#047857', t: '#0f172a', sub: '#475569' },
                    { name: 'UN Blue', p: '#0369a1', s: '#0284c7', t: '#082f49', sub: '#334155' },
                    { name: 'Crimson', p: '#991b1b', s: '#b91c1c', t: '#450a0a', sub: '#475569' },
                    { name: 'Corporate', p: '#1e293b', s: '#334155', t: '#0f172a', sub: '#64748b' },
                  ].map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        const newBrand: BrandColors = { primary: preset.p, secondary: preset.s, title: preset.t, subtitle: preset.sub };
                        const nextDraft = { ...draft, brandColors: newBrand };
                        setDraft(nextDraft);
                        try {
                          localStorage.setItem('grantcompass_brand_colors', JSON.stringify(newBrand));
                          document.documentElement.style.setProperty('--brand-primary', newBrand.primary);
                          document.documentElement.style.setProperty('--brand-secondary', newBrand.secondary);
                          document.documentElement.style.setProperty('--brand-title', newBrand.title);
                          document.documentElement.style.setProperty('--brand-subtitle', newBrand.subtitle);
                        } catch {}
                        onSaveProfile(nextDraft).catch(() => {});
                      }}
                      className="px-2 py-0.5 text-[10px] font-medium bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Primary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.brandColors?.primary || '#065f46'}
                      onChange={(e) => handleBrandColorChange('primary', e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0"
                    />
                    <input
                      type="text"
                      value={draft.brandColors?.primary || '#065f46'}
                      onChange={(e) => handleBrandColorChange('primary', e.target.value)}
                      className="w-24 text-xs font-mono p-1.5 border border-slate-200 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Secondary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.brandColors?.secondary || '#047857'}
                      onChange={(e) => handleBrandColorChange('secondary', e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0"
                    />
                    <input
                      type="text"
                      value={draft.brandColors?.secondary || '#047857'}
                      onChange={(e) => handleBrandColorChange('secondary', e.target.value)}
                      className="w-24 text-xs font-mono p-1.5 border border-slate-200 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Title Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.brandColors?.title || '#0f172a'}
                      onChange={(e) => handleBrandColorChange('title', e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0"
                    />
                    <input
                      type="text"
                      value={draft.brandColors?.title || '#0f172a'}
                      onChange={(e) => handleBrandColorChange('title', e.target.value)}
                      className="w-24 text-xs font-mono p-1.5 border border-slate-200 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Subtitle Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.brandColors?.subtitle || '#475569'}
                      onChange={(e) => handleBrandColorChange('subtitle', e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0"
                    />
                    <input
                      type="text"
                      value={draft.brandColors?.subtitle || '#475569'}
                      onChange={(e) => handleBrandColorChange('subtitle', e.target.value)}
                      className="w-24 text-xs font-mono p-1.5 border border-slate-200 rounded"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <tbody className="divide-y divide-slate-100">
                  <FieldRow
                    label="Organization name"
                    instruction="Full registered legal name matching incorporation certificate."
                  >
                    <input
                      type="text"
                      value={draft.organizationName}
                      onChange={(e) => updateField('organizationName', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Organization type"
                    instruction="Select all applicable legal entity classifications."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.organizationType]}
                      selected={draft.organizationType}
                      onChange={(val) => updateField('organizationType', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow
                    label="Legally registered"
                    instruction="Confirm active legal registration or fiscal sponsorship status."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.legallyRegistered]}
                      selected={draft.legallyRegistered ? [draft.legallyRegistered] : []}
                      onChange={(val) => updateField('legallyRegistered', val[0] || '')}
                      multiple={false}
                      compact
                    />
                  </FieldRow>
                  <FieldRow
                    label="Registration number"
                    instruction="Enter EIN, charity commission ID, or national NGO registration numbers."
                  >
                    <input
                      type="text"
                      value={draft.registrationNumber}
                      onChange={(e) => updateField('registrationNumber', e.target.value)}
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Countries of legal registration"
                    instruction="Multi-select every country where the organization holds active legal standing."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.countries]}
                      selected={draft.countriesOfLegalRegistration}
                      onChange={(val) => updateField('countriesOfLegalRegistration', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow
                    label="Headquarters country"
                    instruction="Primary country of incorporation and executive headquarters."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.countries]}
                      selected={draft.headquartersCountry ? [draft.headquartersCountry] : []}
                      onChange={(val) => updateField('headquartersCountry', val[0] || '')}
                      multiple={false}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow
                    label="Tax status"
                    instruction="Select all applicable charitable tax exemptions or equivalency determinations."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.taxStatus]}
                      selected={draft.taxStatus}
                      onChange={(val) => updateField('taxStatus', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow
                    label="Year founded"
                    instruction="Four-digit year of legal establishment."
                  >
                    <input
                      type="text"
                      value={draft.yearFounded}
                      onChange={(e) => updateField('yearFounded', e.target.value)}
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Website or social link"
                    instruction="Official institutional website or verified organizational portal."
                  >
                    <input
                      type="url"
                      value={draft.websiteOrSocialLink}
                      onChange={(e) => updateField('websiteOrSocialLink', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Address"
                    instruction="Physical street address of global or national headquarters."
                  >
                    <input
                      type="text"
                      value={draft.address}
                      onChange={(e) => updateField('address', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Organization email"
                    instruction="Central institutional grants or general inquiry email."
                  >
                    <input
                      type="email"
                      value={draft.organizationEmail}
                      onChange={(e) => updateField('organizationEmail', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Organization phone"
                    instruction="Primary telephone line with country code."
                  >
                    <input
                      type="text"
                      value={draft.organizationPhone}
                      onChange={(e) => updateField('organizationPhone', e.target.value)}
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Contact person"
                    instruction="Authorized signatory or lead institutional funding contact."
                  >
                    <input
                      type="text"
                      value={draft.contactPerson}
                      onChange={(e) => updateField('contactPerson', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Contact title"
                    instruction="Official job title of the designated contact person."
                  >
                    <input
                      type="text"
                      value={draft.contactTitle}
                      onChange={(e) => updateField('contactTitle', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Contact email"
                    instruction="Direct email address for donor clarifications."
                  >
                    <input
                      type="email"
                      value={draft.contactEmail}
                      onChange={(e) => updateField('contactEmail', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Contact phone"
                    instruction="Direct telephone number for the designated contact person."
                  >
                    <input
                      type="text"
                      value={draft.contactPhone}
                      onChange={(e) => updateField('contactPhone', e.target.value)}
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Languages"
                    instruction="Select all working languages for proposal writing and field delivery."
                  >
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.languages]}
                      selected={draft.languages}
                      onChange={(val) => updateField('languages', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 2: Where we are and where we work */}
          <section id="sec-2" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">2. Where we are and where we work</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Geographic presence used directly to calculate regional fit scores during grant search.
              </p>
            </div>
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <FieldRow
                  label="Headquarters country"
                  instruction="Primary country housing executive management and central finance."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.countries]}
                    selected={draft.headquartersCountry ? [draft.headquartersCountry] : []}
                    onChange={(val) => updateField('headquartersCountry', val[0] || '')}
                    multiple={false}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Countries and regions of operation"
                  instruction="Select all countries where your organization runs active programs."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.countries]}
                    selected={draft.countriesAndRegionsOfOperation}
                    onChange={(val) => updateField('countriesAndRegionsOfOperation', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Regions"
                  instruction="Normalized macro-regions matched against donor geography filters."
                >
                  <MultiSelectDropdown
                    options={[...CANONICAL_REGIONS]}
                    selected={draft.regions}
                    onChange={(val) => updateField('regions', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Scope of work"
                  instruction="Select all primary operational modalities your teams execute."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.scopeOfWork]}
                    selected={draft.scopeOfWork}
                    onChange={(val) => updateField('scopeOfWork', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
              </tbody>
            </table>
          </section>

          {/* SECTION 3: What we do and who we serve */}
          <section id="sec-3" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">3. What we do and who we serve</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Controlled thematic sectors, beneficiary profiles, and strategic narrative used in AI proposal drafting.
              </p>
            </div>
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <FieldRow
                  label="Sectors"
                  instruction="Normalized focus areas synced across Search, Matching, and Proposals."
                >
                  <MultiSelectDropdown
                    options={[...CANONICAL_FOCUS_AREAS]}
                    selected={draft.sectors}
                    onChange={(val) => updateField('sectors', val)}
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Populations served"
                  instruction="Select priority demographic groups targeted by your programs."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.populationsServed]}
                    selected={draft.populationsServed}
                    onChange={(val) => updateField('populationsServed', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Beneficiaries"
                  instruction="Direct and indirect beneficiary categories and scale."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.beneficiaries]}
                    selected={draft.beneficiaries}
                    onChange={(val) => updateField('beneficiaries', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Sustainable Development Goals"
                  instruction="Multi-select all UN SDGs directly addressed by your interventions."
                >
                  <MultiSelectDropdown
                    options={[...CANONICAL_SDGS]}
                    selected={draft.sustainableDevelopmentGoals}
                    onChange={(val) => updateField('sustainableDevelopmentGoals', val)}
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Mission"
                  instruction="Concise 1–2 sentence institutional mission statement."
                >
                  <textarea
                    rows={2}
                    value={draft.mission}
                    onChange={(e) => updateField('mission', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow
                  label="Theory of change"
                  instruction="Causal pathway explaining how activities produce long-term impact."
                >
                  <textarea
                    rows={3}
                    value={draft.theoryOfChange}
                    onChange={(e) => updateField('theoryOfChange', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow
                  label="Strategic plan"
                  instruction="Current multi-year institutional strategic plan title and period."
                >
                  <input
                    type="text"
                    value={draft.strategicPlan}
                    onChange={(e) => updateField('strategicPlan', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
              </tbody>
            </table>
          </section>

          {/* SECTION 4: The funding we are looking for */}
          <section id="sec-4" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">4. The funding we are looking for</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Target grant thresholds and funding structures used to rank donor opportunities by absorption capacity.
              </p>
            </div>
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <FieldRow
                  label="Funding we need"
                  instruction="Annual or multi-year institutional funding target and pipeline context."
                >
                  <input
                    type="text"
                    value={draft.fundingWeNeed}
                    onChange={(e) => updateField('fundingWeNeed', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow
                  label="Smallest grant worth applying for"
                  instruction="Minimum USD grant amount justifying proposal effort."
                >
                  <input
                    type="number"
                    value={draft.smallestGrantWorthApplyingFor}
                    onChange={(e) =>
                      updateField('smallestGrantWorthApplyingFor', Number(e.target.value) || 0)
                    }
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </FieldRow>
                <FieldRow
                  label="Largest grant we could absorb"
                  instruction="Maximum single-award USD value manageable within fiduciary limits."
                >
                  <input
                    type="number"
                    value={draft.largestGrantWeCouldAbsorb}
                    onChange={(e) =>
                      updateField('largestGrantWeCouldAbsorb', Number(e.target.value) || 0)
                    }
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </FieldRow>
                <FieldRow
                  label="Types of funding wanted"
                  instruction="Select all preferred grant instruments."
                >
                  <MultiSelectDropdown
                    options={[...CANONICAL_FUNDING_TYPES]}
                    selected={draft.typesOfFundingWanted}
                    onChange={(val) => updateField('typesOfFundingWanted', val)}
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="What funding is for"
                  instruction="Select eligible cost categories you seek donor support for."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.whatFundingIsFor]}
                    selected={draft.whatFundingIsFor}
                    onChange={(val) => updateField('whatFundingIsFor', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Typical project duration"
                  instruction="Select standard implementation horizons."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.typicalProjectDuration]}
                    selected={draft.typicalProjectDuration}
                    onChange={(val) => updateField('typicalProjectDuration', val)}
                    compact
                  />
                </FieldRow>
                <FieldRow
                  label="Open to working in a consortium"
                  instruction="Specify willingness to partner as prime lead or sub-recipient."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.consortiumOpenness]}
                    selected={draft.openToWorkingInConsortium ? [draft.openToWorkingInConsortium] : []}
                    onChange={(val) => updateField('openToWorkingInConsortium', val[0] || '')}
                    multiple={false}
                    compact
                  />
                </FieldRow>
              </tbody>
            </table>
          </section>

          {/* SECTION 5: Capacity and compliance */}
          <section id="sec-5" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">5. Capacity and compliance</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Organizational scale and donor portal pre-vetting registrations checked by the AI Eligibility tool.
              </p>
            </div>
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <FieldRow
                  label="Annual budget"
                  instruction="Current fiscal year approved operating budget."
                >
                  <input
                    type="text"
                    value={draft.annualBudget}
                    onChange={(e) => updateField('annualBudget', e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </FieldRow>
                <FieldRow
                  label="Team size"
                  instruction="Total full-time and field personnel count."
                >
                  <input
                    type="text"
                    value={draft.teamSize}
                    onChange={(e) => updateField('teamSize', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow
                  label="Largest grant managed"
                  instruction="Highest single institutional award successfully managed."
                >
                  <input
                    type="text"
                    value={draft.largestGrantManaged}
                    onChange={(e) => updateField('largestGrantManaged', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow
                  label="Registrations and compliance"
                  instruction="Multi-select all active donor portals and compliance credentials."
                >
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.complianceRegistrations]}
                    selected={draft.registrationsAndCompliance}
                    onChange={(val) => updateField('registrationsAndCompliance', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
              </tbody>
            </table>
          </section>

          {/* SECTION 6: Track record */}
          <section id="sec-6" className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">6. Track record</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Documented past awards and delivered projects cited automatically as evidence in proposals.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    Past funding and key results
                    <HelpTooltip
                      label="Past funding and key results"
                      text="Record prior institutional grants with funder name, award value, year, and quantified deliverables. AI cites these in proposal capability sections."
                    />
                  </h3>
                  <p className="text-xs text-slate-500">
                    Format: [Funder Name], [Amount], [Year], [Result/Deliverable]
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('pastFundingAndKeyResults', [
                      ...draft.pastFundingAndKeyResults,
                      {
                        id: `pf-${Date.now()}`,
                        funderName: '[Funder Name]',
                        amount: '[Amount]',
                        year: '[Year]',
                        resultDeliverable: '[Result/Deliverable]',
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Result
                </button>
              </div>
              <div className="hidden md:grid md:grid-cols-12 gap-2 px-2.5 pb-1 text-[11px] font-semibold text-slate-600">
                <div className="md:col-span-3 flex items-center gap-1">
                  Funder Name
                  <HelpTooltip label="Funder Name" text="Official donor agency or foundation name (e.g., USAID, Conrad N. Hilton Foundation)." />
                </div>
                <div className="md:col-span-2 flex items-center gap-1">
                  Amount
                  <HelpTooltip label="Award Amount" text="Total grant award value with currency (e.g., $750,000 or €500,000)." />
                </div>
                <div className="md:col-span-1 flex items-center gap-1">
                  Year
                  <HelpTooltip label="Award Year" text="4-digit start or completion year (e.g., 2025)." />
                </div>
                <div className="md:col-span-5 flex items-center gap-1">
                  Result / Deliverable
                  <HelpTooltip label="Key Result / Deliverable" text="Quantified impact achieved (e.g., 18 solarized boreholes serving 42,000 people)." />
                </div>
              </div>
              <ul className="space-y-2">
                {draft.pastFundingAndKeyResults.map((item, idx) => (
                  <li
                    key={item.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 border border-slate-200 rounded-md"
                  >
                    <input
                      type="text"
                      value={item.funderName}
                      placeholder="[Funder Name]"
                      onChange={(e) => {
                        const next = [...draft.pastFundingAndKeyResults];
                        next[idx] = { ...item, funderName: e.target.value };
                        updateField('pastFundingAndKeyResults', next);
                      }}
                      className={`${inputCls} md:col-span-3`}
                    />
                    <input
                      type="text"
                      value={item.amount}
                      placeholder="[Amount]"
                      onChange={(e) => {
                        const next = [...draft.pastFundingAndKeyResults];
                        next[idx] = { ...item, amount: e.target.value };
                        updateField('pastFundingAndKeyResults', next);
                      }}
                      className={`${inputCls} md:col-span-2 font-mono tabular-nums`}
                    />
                    <input
                      type="text"
                      value={item.year}
                      placeholder="[Year]"
                      onChange={(e) => {
                        const next = [...draft.pastFundingAndKeyResults];
                        next[idx] = { ...item, year: e.target.value };
                        updateField('pastFundingAndKeyResults', next);
                      }}
                      className={`${inputCls} md:col-span-1 font-mono tabular-nums`}
                    />
                    <input
                      type="text"
                      value={item.resultDeliverable}
                      placeholder="[Result/Deliverable]"
                      onChange={(e) => {
                        const next = [...draft.pastFundingAndKeyResults];
                        next[idx] = { ...item, resultDeliverable: e.target.value };
                        updateField('pastFundingAndKeyResults', next);
                      }}
                      className={`${inputCls} md:col-span-5`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          'pastFundingAndKeyResults',
                          draft.pastFundingAndKeyResults.filter((x) => x.id !== item.id)
                        )
                      }
                      className="md:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
                      title="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Projects delivered</h3>
                  <p className="text-xs text-slate-500">
                    Detailed project portfolio table with donor, location, period, budget, and normalized outcomes/sectors.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('projectsDelivered', [
                      ...draft.projectsDelivered,
                      {
                        id: `proj-${Date.now()}`,
                        project: '',
                        donor: '',
                        place: [],
                        period: '',
                        budget: '',
                        outcomesOrSectors: [],
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Project
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Project <HelpTooltip label="Project Title" text="Official title of the implemented grant or humanitarian program." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Donor <HelpTooltip label="Donor" text="Funding agency, foundation, or bilateral partner." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Place <HelpTooltip label="Implementation Place" text="Countries, regions, or counties where activities occurred." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Period <HelpTooltip label="Implementation Period" text="Start and end dates or years (e.g., 2023–2025)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Budget <HelpTooltip label="Project Budget" text="Total delivered project budget with currency (e.g., $1,200,000)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Outcomes or sectors <HelpTooltip label="Outcomes or Sectors" text="Select canonical focus areas or primary achieved outcomes." />
                        </span>
                      </th>
                      <th className="w-8 p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.projectsDelivered.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.project}
                            onChange={(e) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, project: e.target.value };
                              updateField('projectsDelivered', next);
                            }}
                            className={cellInputCls}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.donor}
                            onChange={(e) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, donor: e.target.value };
                              updateField('projectsDelivered', next);
                            }}
                            className={cellInputCls}
                          />
                        </td>
                        <td className="p-2 min-w-[160px]">
                          <MultiSelectDropdown
                            options={[...CANONICAL_REGIONS, ...PROFILE_DROPDOWN_OPTIONS.countries]}
                            selected={row.place}
                            onChange={(val) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, place: val };
                              updateField('projectsDelivered', next);
                            }}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.period}
                            onChange={(e) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, period: e.target.value };
                              updateField('projectsDelivered', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.budget}
                            onChange={(e) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, budget: e.target.value };
                              updateField('projectsDelivered', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2 min-w-[180px]">
                          <MultiSelectDropdown
                            options={[...CANONICAL_FOCUS_AREAS]}
                            selected={row.outcomesOrSectors}
                            onChange={(val) => {
                              const next = [...draft.projectsDelivered];
                              next[idx] = { ...row, outcomesOrSectors: val };
                              updateField('projectsDelivered', next);
                            }}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'projectsDelivered',
                                draft.projectsDelivered.filter((x) => x.id !== row.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* SECTION 7: Policies and compliance */}
          <section id="sec-7" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">7. Policies and compliance</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mandatory safeguarding, anti-fraud, procurement, and governance policies with review schedules.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateField('policiesAndCompliance', [
                    ...draft.policiesAndCompliance,
                    {
                      id: `pol-${Date.now()}`,
                      policy: PROFILE_DROPDOWN_OPTIONS.policyNames[0],
                      status: 'Active & Enforced',
                      version: 'v1.0',
                      approvedBy: 'Board of Directors',
                      reviewAndExpiry: 'Next review: 01/01/2027',
                      use: ['Donor Due Diligence Pack'],
                    },
                  ])
                }
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add Policy
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse min-w-[820px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Policy <HelpTooltip label="Policy Name" text="Institutional governance, safeguarding, procurement, or anti-fraud policy." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Status <HelpTooltip label="Policy Status" text="Indicate whether the policy is active, under review, or pending board sign-off." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Version <HelpTooltip label="Policy Version" text="Current version identifier (e.g., v2.1 or 2026-Rev)." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Approved by <HelpTooltip label="Approved By" text="Body or officer who formally ratified the policy (e.g., Board of Directors)." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Review and expiry <HelpTooltip label="Review & Expiry" text="Next scheduled policy review or renewal date." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Use <HelpTooltip label="Policy Use" text="Where this policy is applied (e.g., Donor Due Diligence, Staff Onboarding)." />
                      </span>
                    </th>
                    <th className="w-8 p-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.policiesAndCompliance.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="p-2 min-w-[200px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.policyNames]}
                          selected={row.policy ? [row.policy] : []}
                          onChange={(val) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, policy: val[0] || '' };
                            updateField('policiesAndCompliance', next);
                          }}
                          multiple={false}
                          allowCustom
                          compact
                        />
                      </td>
                      <td className="p-2 min-w-[145px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.policyStatuses]}
                          selected={row.status ? [row.status] : []}
                          onChange={(val) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, status: val[0] || '' };
                            updateField('policiesAndCompliance', next);
                          }}
                          multiple={false}
                          compact
                        />
                      </td>
                      <td className="p-2 w-24">
                        <input
                          type="text"
                          value={row.version}
                          onChange={(e) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, version: e.target.value };
                            updateField('policiesAndCompliance', next);
                          }}
                          className={`${cellInputCls} font-mono`}
                        />
                      </td>
                      <td className="p-2 min-w-[160px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.approvedByOptions]}
                          selected={row.approvedBy ? [row.approvedBy] : []}
                          onChange={(val) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, approvedBy: val[0] || '' };
                            updateField('policiesAndCompliance', next);
                          }}
                          multiple={false}
                          allowCustom
                          compact
                        />
                      </td>
                      <td className="p-2 min-w-[160px]">
                        <input
                          type="text"
                          value={row.reviewAndExpiry}
                          onChange={(e) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, reviewAndExpiry: e.target.value };
                            updateField('policiesAndCompliance', next);
                          }}
                          className={cellInputCls}
                        />
                      </td>
                      <td className="p-2 min-w-[180px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.policyUseOptions]}
                          selected={row.use}
                          onChange={(val) => {
                            const next = [...draft.policiesAndCompliance];
                            next[idx] = { ...row, use: val };
                            updateField('policiesAndCompliance', next);
                          }}
                          allowCustom
                          compact
                        />
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'policiesAndCompliance',
                              draft.policiesAndCompliance.filter((x) => x.id !== row.id)
                            )
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 8: Financial and fiduciary capacity */}
          <section id="sec-8" className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                8. Financial and fiduciary capacity
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-year financial history, accounting systems, internal controls, audit status, and control self-assessments.
              </p>
            </div>

            {/* Subsection: Annual budgets */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Annual budgets</h3>
                  <p className="text-xs text-slate-500">
                    Historical and current fiscal year budgets, actuals, and revenue sources.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('annualBudgets', [
                      ...draft.annualBudgets,
                      {
                        id: `ab-${Date.now()}`,
                        year: '2027',
                        budget: '',
                        actual: '',
                        donorFunds: '',
                        restrictedUnrestricted: 'Mixed (Restricted + Unrestricted)',
                        sources: [],
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Fiscal Year
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Year <HelpTooltip label="Fiscal Year" text="4-digit fiscal year (e.g., 2025 or FY2026)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Budget <HelpTooltip label="Approved Budget" text="Board-approved total organizational operating budget for the year." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Actual <HelpTooltip label="Actual Expenditure" text="Audited or realized total expenditure for that fiscal year." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Donor funds <HelpTooltip label="Donor Funds" text="Portion of annual revenue received from institutional grants." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Restricted / unrestricted <HelpTooltip label="Restriction Status" text="Whether annual funds are donor-restricted, unrestricted, or mixed." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Sources <HelpTooltip label="Funding Sources" text="Select primary revenue channels (e.g., Foundations, Bilaterals, UN)." />
                        </span>
                      </th>
                      <th className="w-8 p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.annualBudgets.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-2 w-24">
                          <input
                            type="text"
                            value={row.year}
                            onChange={(e) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, year: e.target.value };
                              updateField('annualBudgets', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.budget}
                            onChange={(e) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, budget: e.target.value };
                              updateField('annualBudgets', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.actual}
                            onChange={(e) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, actual: e.target.value };
                              updateField('annualBudgets', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.donorFunds}
                            onChange={(e) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, donorFunds: e.target.value };
                              updateField('annualBudgets', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2 min-w-[175px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.restrictedStatus]}
                            selected={row.restrictedUnrestricted ? [row.restrictedUnrestricted] : []}
                            onChange={(val) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, restrictedUnrestricted: val[0] || '' };
                              updateField('annualBudgets', next);
                            }}
                            multiple={false}
                            compact
                          />
                        </td>
                        <td className="p-2 min-w-[180px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.fundingSources]}
                            selected={row.sources}
                            onChange={(val) => {
                              const next = [...draft.annualBudgets];
                              next[idx] = { ...row, sources: val };
                              updateField('annualBudgets', next);
                            }}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'annualBudgets',
                                draft.annualBudgets.filter((x) => x.id !== row.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Accounting & Fiduciary Details */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Accounting &amp; Fiduciary Details
              </h3>
              <table className="w-full text-sm border-collapse">
                <tbody className="divide-y divide-slate-100">
                  <FieldRow label="Accounting software" instruction="Select ERP or accounting systems in active use.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.accountingSoftware]}
                      selected={draft.accountingSoftware}
                      onChange={(val) => updateField('accountingSoftware', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Accounting basis" instruction="Accounting standard used for ledger and reporting.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.accountingBasis]}
                      selected={draft.accountingBasis}
                      onChange={(val) => updateField('accountingBasis', val)}
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Financial reporting" instruction="Select all regular management and donor financial reports produced.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.financialReporting]}
                      selected={draft.financialReporting}
                      onChange={(val) => updateField('financialReporting', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Financial monitoring" instruction="Controls used to monitor burn rates and budget variances.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.financialMonitoring]}
                      selected={draft.financialMonitoring}
                      onChange={(val) => updateField('financialMonitoring', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Reconciliation" instruction="Bank, cash, and payroll reconciliation practices.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.reconciliation]}
                      selected={draft.reconciliation}
                      onChange={(val) => updateField('reconciliation', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Responsibilities" instruction="Segregation of duties and authorization matrix.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.fiduciaryResponsibilities]}
                      selected={draft.responsibilities}
                      onChange={(val) => updateField('responsibilities', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Internal controls" instruction="Procurement, fixed asset, and risk safeguards.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.internalControls]}
                      selected={draft.internalControls}
                      onChange={(val) => updateField('internalControls', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Audit" instruction="Overall statutory and donor audit standing.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.auditOptions]}
                      selected={draft.audit}
                      onChange={(val) => updateField('audit', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Internal audit" instruction="Internal compliance verification mechanisms.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.internalAudit]}
                      selected={draft.internalAudit}
                      onChange={(val) => updateField('internalAudit', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="External audit" instruction="Independent external auditing firm category.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.externalAudit]}
                      selected={draft.externalAudit}
                      onChange={(val) => updateField('externalAudit', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Audit frequency" instruction="Cadence of external and internal audits.">
                    <MultiSelectDropdown
                      options={[...PROFILE_DROPDOWN_OPTIONS.auditFrequency]}
                      selected={draft.auditFrequency ? [draft.auditFrequency] : []}
                      onChange={(val) => updateField('auditFrequency', val[0] || '')}
                      multiple={false}
                      compact
                    />
                  </FieldRow>
                </tbody>
              </table>
            </div>

            {/* Subsection: Self-assessment of financial controls */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Self-assessment of financial controls
                  </h3>
                  <p className="text-xs text-slate-500">
                    Internal control ratings backed by verifiable audit evidence.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('selfAssessmentOfFinancialControls', [
                      ...draft.selfAssessmentOfFinancialControls,
                      {
                        id: `fc-${Date.now()}`,
                        area: PROFILE_DROPDOWN_OPTIONS.controlAreas[0],
                        selfAssessedRating: 'Strong / Fully Compliant',
                        evidence: [],
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Control Area
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[650px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Area <HelpTooltip label="Control Area" text="Specific internal control domain (e.g., Procurement, Cash Management, Sub-Grants)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Self-assessed rating <HelpTooltip label="Self-Assessed Rating" text="Current compliance maturity level evaluated internally." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Evidence <HelpTooltip label="Control Evidence" text="Verifiable records proving compliance (e.g., Audit Management Letter, ERP Logs)." />
                        </span>
                      </th>
                      <th className="w-8 p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.selfAssessmentOfFinancialControls.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-2 min-w-[180px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.controlAreas]}
                            selected={row.area ? [row.area] : []}
                            onChange={(val) => {
                              const next = [...draft.selfAssessmentOfFinancialControls];
                              next[idx] = { ...row, area: val[0] || '' };
                              updateField('selfAssessmentOfFinancialControls', next);
                            }}
                            multiple={false}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2 min-w-[180px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.controlRatings]}
                            selected={row.selfAssessedRating ? [row.selfAssessedRating] : []}
                            onChange={(val) => {
                              const next = [...draft.selfAssessmentOfFinancialControls];
                              next[idx] = { ...row, selfAssessedRating: val[0] || '' };
                              updateField('selfAssessmentOfFinancialControls', next);
                            }}
                            multiple={false}
                            compact
                          />
                        </td>
                        <td className="p-2 min-w-[240px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.controlEvidence]}
                            selected={row.evidence}
                            onChange={(val) => {
                              const next = [...draft.selfAssessmentOfFinancialControls];
                              next[idx] = { ...row, evidence: val };
                              updateField('selfAssessmentOfFinancialControls', next);
                            }}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'selfAssessmentOfFinancialControls',
                                draft.selfAssessmentOfFinancialControls.filter(
                                  (x) => x.id !== row.id
                                )
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* SECTION 9: Governance and structure */}
          <section id="sec-9" className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">9. Governance and structure</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Board oversight mechanics and senior leadership accountability chart.
              </p>
            </div>

            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                <FieldRow label="Governing body" instruction="Primary legal oversight body.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.governingBodyTypes]}
                    selected={draft.governingBody ? [draft.governingBody] : []}
                    onChange={(val) => updateField('governingBody', val[0] || '')}
                    multiple={false}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Number of members" instruction="Voting board size and composition.">
                  <input
                    type="text"
                    value={draft.numberOfMembers}
                    onChange={(e) => updateField('numberOfMembers', e.target.value)}
                    className={inputCls}
                  />
                </FieldRow>
                <FieldRow label="Structure" instruction="Board committee architecture.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.governanceStructure]}
                    selected={draft.structure ? [draft.structure] : []}
                    onChange={(val) => updateField('structure', val[0] || '')}
                    multiple={false}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Responsibilities" instruction="Core board duties.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.governanceResponsibilities]}
                    selected={draft.governanceResponsibilities}
                    onChange={(val) => updateField('governanceResponsibilities', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Appointment" instruction="Board nomination and term-limit process.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.appointmentProcess]}
                    selected={draft.appointment ? [draft.appointment] : []}
                    onChange={(val) => updateField('appointment', val[0] || '')}
                    multiple={false}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Oversight" instruction="Mechanisms for executive and financial oversight.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.oversightMechanisms]}
                    selected={draft.oversight}
                    onChange={(val) => updateField('oversight', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Decision making" instruction="Quorum and conflict-of-interest recusal rules.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.decisionMaking]}
                    selected={draft.decisionMaking ? [draft.decisionMaking] : []}
                    onChange={(val) => updateField('decisionMaking', val[0] || '')}
                    multiple={false}
                    allowCustom
                    compact
                  />
                </FieldRow>
                <FieldRow label="Policies approved by the body" instruction="Policies formally ratified by the governing board.">
                  <MultiSelectDropdown
                    options={[...PROFILE_DROPDOWN_OPTIONS.policyNames]}
                    selected={draft.policiesApprovedByBody}
                    onChange={(val) => updateField('policiesApprovedByBody', val)}
                    allowCustom
                    compact
                  />
                </FieldRow>
              </tbody>
            </table>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Management positions</h3>
                  <p className="text-xs text-slate-500">
                    Key executive, finance, and grants leadership personnel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('managementPositions', [
                      ...draft.managementPositions,
                      {
                        id: `mp-${Date.now()}`,
                        position: '',
                        name: '',
                        unit: '',
                        reportsTo: '',
                        function: '',
                        duties: '',
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Position
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[780px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Position <HelpTooltip label="Management Position" text="Official leadership title (e.g., Executive Director, Head of Finance)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Name <HelpTooltip label="Incumbent Name" text="Full name of the person currently holding this role." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Unit <HelpTooltip label="Department / Unit" text="Organizational division overseen (e.g., Programs, Finance & Grants)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Reports to <HelpTooltip label="Reporting Line" text="Direct supervisor or governing body (e.g., Board Chair, CEO)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Function <HelpTooltip label="Core Function" text="Primary governance or operational mandate." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Duties <HelpTooltip label="Key Duties" text="Brief summary of grant sign-off, fiduciary, or delivery responsibilities." />
                        </span>
                      </th>
                      <th className="w-8 p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.managementPositions.map((row, idx) => (
                      <tr key={row.id}>
                        {(['position', 'name', 'unit', 'reportsTo', 'function', 'duties'] as const).map(
                          (col) => (
                            <td key={col} className="p-2">
                              <input
                                type="text"
                                value={row[col]}
                                onChange={(e) => {
                                  const next = [...draft.managementPositions];
                                  next[idx] = { ...row, [col]: e.target.value };
                                  updateField('managementPositions', next);
                                }}
                                className={cellInputCls}
                              />
                            </td>
                          )
                        )}
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'managementPositions',
                                draft.managementPositions.filter((x) => x.id !== row.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* SECTION 10: Operational footprint */}
          <section id="sec-10" className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">10. Operational footprint</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Physical offices, field hubs, logistics capacity, and technical infrastructure.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Offices and project places
                  </h3>
                  <p className="text-xs text-slate-500">
                    Active headquarters, regional hubs, and field implementation offices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField('officesAndProjectPlaces', [
                      ...draft.officesAndProjectPlaces,
                      {
                        id: `off-${Date.now()}`,
                        place: 'East Africa',
                        type: 'Field Sub-Office',
                        status: 'Active — Permanent Lease',
                        period: '2026 – Present',
                        sectors: [],
                      },
                    ])
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Office / Place
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse min-w-[740px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Place <HelpTooltip label="Office Location" text="Country, region, or field base where the office operates." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Type <HelpTooltip label="Office Type" text="Headquarters, Country Office, or Field Sub-Office." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Status <HelpTooltip label="Office Status" text="Active lease, host agreement, or mobile hub status." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Period <HelpTooltip label="Operating Period" text="Years active at this location (e.g., 2019 – Present)." />
                        </span>
                      </th>
                      <th className="text-left p-2.5 font-semibold">
                        <span className="inline-flex items-center gap-1">
                          Sectors <HelpTooltip label="Active Sectors" text="Programmatic sectors run from this operational hub." />
                        </span>
                      </th>
                      <th className="w-8 p-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.officesAndProjectPlaces.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="p-2 min-w-[150px]">
                          <MultiSelectDropdown
                            options={[...CANONICAL_REGIONS, ...PROFILE_DROPDOWN_OPTIONS.countries]}
                            selected={row.place ? [row.place] : []}
                            onChange={(val) => {
                              const next = [...draft.officesAndProjectPlaces];
                              next[idx] = { ...row, place: val[0] || '' };
                              updateField('officesAndProjectPlaces', next);
                            }}
                            multiple={false}
                            allowCustom
                            compact
                          />
                        </td>
                        <td className="p-2 min-w-[150px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.officeTypes]}
                            selected={row.type ? [row.type] : []}
                            onChange={(val) => {
                              const next = [...draft.officesAndProjectPlaces];
                              next[idx] = { ...row, type: val[0] || '' };
                              updateField('officesAndProjectPlaces', next);
                            }}
                            multiple={false}
                            compact
                          />
                        </td>
                        <td className="p-2 min-w-[165px]">
                          <MultiSelectDropdown
                            options={[...PROFILE_DROPDOWN_OPTIONS.officeStatuses]}
                            selected={row.status ? [row.status] : []}
                            onChange={(val) => {
                              const next = [...draft.officesAndProjectPlaces];
                              next[idx] = { ...row, status: val[0] || '' };
                              updateField('officesAndProjectPlaces', next);
                            }}
                            multiple={false}
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.period}
                            onChange={(e) => {
                              const next = [...draft.officesAndProjectPlaces];
                              next[idx] = { ...row, period: e.target.value };
                              updateField('officesAndProjectPlaces', next);
                            }}
                            className={`${cellInputCls} font-mono tabular-nums`}
                          />
                        </td>
                        <td className="p-2 min-w-[180px]">
                          <MultiSelectDropdown
                            options={[...CANONICAL_FOCUS_AREAS]}
                            selected={row.sectors}
                            onChange={(val) => {
                              const next = [...draft.officesAndProjectPlaces];
                              next[idx] = { ...row, sectors: val };
                              updateField('officesAndProjectPlaces', next);
                            }}
                            compact
                          />
                        </td>
                        <td className="p-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'officesAndProjectPlaces',
                                draft.officesAndProjectPlaces.filter((x) => x.id !== row.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Capacity &amp; Infrastructure Details
              </h3>
              <table className="w-full text-sm border-collapse">
                <tbody className="divide-y divide-slate-100">
                  <FieldRow label="Permanent staff" instruction="Headcount of core salaried personnel.">
                    <input
                      type="text"
                      value={draft.permanentStaff}
                      onChange={(e) => updateField('permanentStaff', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow label="Field staff" instruction="Community-based technical and outreach staff.">
                    <input
                      type="text"
                      value={draft.fieldStaff}
                      onChange={(e) => updateField('fieldStaff', e.target.value)}
                      className={inputCls}
                    />
                  </FieldRow>
                  <FieldRow label="Technical capacity" instruction="Specialized engineering, health, or MEAL capabilities.">
                    <MultiSelectDropdown
                      options={draft.technicalCapacity}
                      selected={draft.technicalCapacity}
                      onChange={(val) => updateField('technicalCapacity', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Teams" instruction="Functional delivery departments.">
                    <MultiSelectDropdown
                      options={draft.teams}
                      selected={draft.teams}
                      onChange={(val) => updateField('teams', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Networks" instruction="Humanitarian clusters, consortia, and coalition memberships.">
                    <MultiSelectDropdown
                      options={draft.networks}
                      selected={draft.networks}
                      onChange={(val) => updateField('networks', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Logistics" instruction="Fleet, warehousing, and last-mile distribution assets.">
                    <MultiSelectDropdown
                      options={draft.logistics}
                      selected={draft.logistics}
                      onChange={(val) => updateField('logistics', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Procurement" instruction="Procurement thresholds, vetting, and vendor rosters.">
                    <MultiSelectDropdown
                      options={draft.procurement}
                      selected={draft.procurement}
                      onChange={(val) => updateField('procurement', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                  <FieldRow label="Infrastructure" instruction="IT, ERP, communications, and solar field office systems.">
                    <MultiSelectDropdown
                      options={draft.infrastructure}
                      selected={draft.infrastructure}
                      onChange={(val) => updateField('infrastructure', val)}
                      allowCustom
                      compact
                    />
                  </FieldRow>
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 11: Sector expertise */}
          <section id="sec-11" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">11. Sector expertise</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Normalized thematic competence tiers and verifiable proof referenced in technical proposals.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateField('sectorExpertise', [
                    ...draft.sectorExpertise,
                    {
                      id: `se-${Date.now()}`,
                      sector: CANONICAL_FOCUS_AREAS[0],
                      level: PROFILE_DROPDOWN_OPTIONS.expertiseLevels[0],
                      experience: '',
                      proof: [],
                      details: '',
                    },
                  ])
                }
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add Sector Expertise
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse min-w-[780px]">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Sector <HelpTooltip label="Sector" text="Normalized thematic sector aligned with donor taxonomy." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Level <HelpTooltip label="Expertise Level" text="Organizational competence tier (e.g., Core Lead Specialty, Established)." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Experience <HelpTooltip label="Years & Scale" text="Years active and reach (e.g., 11 years across 42 sites)." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Proof <HelpTooltip label="Verifiable Proof" text="Evidence types backing expertise (e.g., Independent Evaluations, Donor Audits)." />
                      </span>
                    </th>
                    <th className="text-left p-2.5 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Details <HelpTooltip label="Technical Details" text="Specific methodologies, certifications, or flagship deliverables." />
                      </span>
                    </th>
                    <th className="w-8 p-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.sectorExpertise.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="p-2 min-w-[170px]">
                        <MultiSelectDropdown
                          options={[...CANONICAL_FOCUS_AREAS]}
                          selected={row.sector ? [row.sector] : []}
                          onChange={(val) => {
                            const next = [...draft.sectorExpertise];
                            next[idx] = { ...row, sector: val[0] || '' };
                            updateField('sectorExpertise', next);
                          }}
                          multiple={false}
                          compact
                        />
                      </td>
                      <td className="p-2 min-w-[180px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.expertiseLevels]}
                          selected={row.level ? [row.level] : []}
                          onChange={(val) => {
                            const next = [...draft.sectorExpertise];
                            next[idx] = { ...row, level: val[0] || '' };
                            updateField('sectorExpertise', next);
                          }}
                          multiple={false}
                          compact
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={row.experience}
                          onChange={(e) => {
                            const next = [...draft.sectorExpertise];
                            next[idx] = { ...row, experience: e.target.value };
                            updateField('sectorExpertise', next);
                          }}
                          className={cellInputCls}
                        />
                      </td>
                      <td className="p-2 min-w-[180px]">
                        <MultiSelectDropdown
                          options={[...PROFILE_DROPDOWN_OPTIONS.proofTypes]}
                          selected={row.proof}
                          onChange={(val) => {
                            const next = [...draft.sectorExpertise];
                            next[idx] = { ...row, proof: val };
                            updateField('sectorExpertise', next);
                          }}
                          allowCustom
                          compact
                        />
                      </td>
                      <td className="p-2 min-w-[180px]">
                        <input
                          type="text"
                          value={row.details}
                          onChange={(e) => {
                            const next = [...draft.sectorExpertise];
                            next[idx] = { ...row, details: e.target.value };
                            updateField('sectorExpertise', next);
                          }}
                          className={cellInputCls}
                        />
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'sectorExpertise',
                              draft.sectorExpertise.filter((x) => x.id !== row.id)
                            )
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 12: Institutional facts and checks */}
          <section id="sec-12" className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  12. Institutional facts and checks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated institutional completeness verification across all 11 prior profile sections.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {draft.institutionalChecksComplete ? 'Complete' : 'Verification Pending'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500">Legal &amp; Portal Readiness</div>
                <div className="text-sm font-semibold text-slate-900 mt-1">
                  {draft.registrationsAndCompliance.length} Active Registrations
                </div>
                <div className="text-slate-600 mt-0.5">{draft.legallyRegistered}</div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500">Fiduciary &amp; Policy Status</div>
                <div className="text-sm font-semibold text-slate-900 mt-1">
                  {draft.policiesAndCompliance.length} Enforced Policies
                </div>
                <div className="text-slate-600 mt-0.5">{draft.audit[0] || 'Audited'}</div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500">Absorption Window</div>
                <div className="text-sm font-semibold text-slate-900 mt-1 font-mono tabular-nums">
                  ${draft.smallestGrantWorthApplyingFor.toLocaleString()} – $
                  {draft.largestGrantWeCouldAbsorb.toLocaleString()}
                </div>
                <div className="text-slate-600 mt-0.5">{draft.openToWorkingInConsortium}</div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.institutionalChecksComplete}
                    onChange={(e) => updateField('institutionalChecksComplete', e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  Attest that institutional facts and due-diligence checks are complete and verified
                </label>
                <HelpTooltip
                  label="Due-Diligence Attestation"
                  text="Check this box once all 11 prior profile sections have been reviewed for accuracy so AI Eligibility checks mark your profile as verified."
                />
              </div>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors"
              >
                {saving ? 'Saving...' : 'Save Complete Profile'}
              </button>
            </div>
          </section>
        </div>
      </div>

      {confirmClearOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Clear Organization Profile?</h3>
            </div>
            <div className="p-5 text-xs text-slate-600 leading-relaxed space-y-2">
              <p>
                This will clear all 12 institutional profile sections (identity, track record, policies, financial controls, governance, offices, and sector expertise) and reset fields to blank.
              </p>
              <p className="text-slate-500">
                Your selected Brand Colors will remain preserved.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearProfile}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
              >
                Clear All Fields
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const inputCls =
  'w-full px-2.5 py-1.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700';

const cellInputCls =
  'w-full px-2 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-700';

const FieldRow: React.FC<{
  label: string;
  instruction: string;
  helpText?: string;
  children: React.ReactNode;
}> = ({ label, instruction, helpText, children }) => (
  <tr className="align-top border-b border-slate-100 last:border-b-0">
    <td className="py-3 pr-4 w-52 sm:w-64 min-w-[170px] max-w-[260px] shrink-0 align-top">
      <div className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-normal">
        <span>{label}</span>
        <HelpTooltip label={label} text={helpText || instruction} />
      </div>
      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug whitespace-normal">{instruction}</div>
    </td>
    <td className="py-2.5 align-top min-w-0">{children}</td>
  </tr>
);
