import React from 'react';
import { X } from 'lucide-react';

interface WriterSpecificationViewProps {
  onClose: () => void;
}

export const WriterSpecificationView: React.FC<WriterSpecificationViewProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-lg max-w-5xl w-full max-h-[90vh] flex flex-col shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              AI Proposal &amp; Application Writer — Technical Specification Blueprint
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              10-section engineering, AI architecture, compliance, and template-adaptation specification.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-700 leading-relaxed">
          <SpecSection num="1" title="Executive Summary">
            <p>
              The AI Proposal &amp; Application Writer transforms institutional NGO profile data, field needs assessments, and heterogeneous donor templates (PDF 1.7, DOCX OOXML, XLSX spreadsheets, and HTML web forms) into submission-ready grant proposals, budgets, and MEAL deliverables. Primary user flows follow a deterministic five-stage pipeline: (1) Grant Context &amp; Guidance Ingestion, (2) AI Eligibility &amp; Donor Component Calibration via human-in-the-loop modal verification, (3) Structured Needs &amp; Target Area Grounding, (4) Constrained AI Narrative &amp; Multi-Sheet Budget Synthesis, and (5) Downstream MEAL/Logframe/IPTT Generation and Format-Preserving Export.
            </p>
          </SpecSection>

          <SpecSection num="2" title="Functional Requirements">
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Template Upload &amp; Parsing:</strong> Accepts PDF 1.7, DOCX OOXML, and XLSX/CSV files up to 25 MB per grant workspace.</li>
              <li><strong>Structure Extraction:</strong> Extracts section headings, mandatory/optional flags, character/word limits, formatting rules, eligibility gates, and budget presence flags.</li>
              <li><strong>Online Web-Form Analysis:</strong> Evaluates grant call URLs via server-side URL Context and Search Grounding without bypassing authentication gates or violating robots/ToS directives.</li>
              <li><strong>AI Content Mapping:</strong> Maps Organization Profile sections (1–12), saved Priorities/Objectives/Sub-Objectives/Outcomes/Outputs/Activities/Indicators/Budget Ceilings, Needs Assessment, and Target Area info into each donor prompt.</li>
              <li><strong>Preview, Edit &amp; Export:</strong> Inline section editing with word-count compliance meters, DOCX OOXML export, print-ready PDF, copy-ready plain text blocks for web portals, and multi-sheet XLSX budget/IPTT exports.</li>
              <li><strong>Donor Profile Repository:</strong> Maintains per-grant workspaces with DD/MM/YYYY revision timestamps and reusable donor component snapshots.</li>
            </ul>
          </SpecSection>

          <SpecSection num="3" title="Technical Architecture">
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="text-left p-2.5 font-semibold">Layer</th>
                    <th className="text-left p-2.5 font-semibold">Technology &amp; Standards</th>
                    <th className="text-left p-2.5 font-semibold">Responsibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="p-2.5 font-semibold">Document Parsing</td>
                    <td className="p-2.5 font-mono">pdf-parse, mammoth (OOXML), SheetJS (xlsx)</td>
                    <td className="p-2.5">Extracts raw text, tables, and multi-sheet workbook schemas server-side.</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-semibold">AI Reasoning &amp; Grounding</td>
                    <td className="p-2.5 font-mono">@google/genai (gemini-4-hydrogen), urlContext, googleSearch</td>
                    <td className="p-2.5">Structured JSON schema extraction, RAG over Org Profile, and constrained prose synthesis.</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-semibold">API Surface</td>
                    <td className="p-2.5 font-mono">RESTful JSON API (Express /api/applications/*)</td>
                    <td className="p-2.5">Stateless request validation, SSRF URL filtering, and atomic JSON/DB persistence.</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-semibold">Export Engine</td>
                    <td className="p-2.5 font-mono">docx (OOXML), xlsx (SheetJS), Print CSS PDF</td>
                    <td className="p-2.5">Generates multi-sheet budgets, IPTT Excel tables, and Word deliverables.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </SpecSection>

          <SpecSection num="4" title="AI Capabilities and Constraints">
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Constraint Enforcement:</strong> Strict JSON Schema (`responseSchema`) ensures extracted components and proposal sections map 1:1 to donor section IDs and word ceilings (80%–100% target utilization).</li>
              <li><strong>Tone &amp; Priority Alignment:</strong> Aligns technical vocabulary (humanitarian, Sphere/CHS, WHO WASH, OECD-DAC) to the donor’s saved priorities and indicators.</li>
              <li><strong>Iterative Coherence:</strong> “AI Improve All Sections” reconciles updated Needs Assessment, Planned Targeted Areas, and saved components across every section simultaneously so narrative, logframe, and budget never drift.</li>
              <li><strong>Unstructured Template Handling:</strong> Falls back to multimodal PDF inline-data inspection when scanned or complex layout PDFs yield sparse raw text.</li>
            </ul>
          </SpecSection>

          <SpecSection num="5" title="User Interface and User Experience">
            <p>
              Organized as an operational multi-grant workspace: (1) Grant Tab Switcher &amp; URL/Guidance Bar, (2) Interactive AI Eligibility &amp; 8-Component Modal Configurator (Save/Cancel workflow), (3) Needs Assessment &amp; Target Geography Panel, (4) Section-by-Section Proposal Editor with real-time word-limit compliance bars, (5) Sheet-Preserving Budget Builder inside “Budget summary and justification”, and (6) End-of-Page MEAL, Logframe, IPTT, Implementation Plan, and Reporting Suite.
            </p>
          </SpecSection>

          <SpecSection num="6" title="Template Handling and Donor Adaptation">
            <p>
              All PDF, DOCX, and web templates normalize into a unified internal <code>GrantApplicationWorkspace</code> schema containing <code>sections[]</code>, <code>eligibilityChecklist[]</code>, <code>grantComponents</code>, and <code>budgetSheets[]</code>. Excel budget templates preserve exact sheet counts, sheet names, column headers, and cost divisions before AI populates line-item justifications within donor caps.
            </p>
          </SpecSection>

          <SpecSection num="7" title="Quality, Accuracy, and Compliance">
            <p>
              Enforces human-in-the-loop sign-off modals on every eligibility criterion and donor component before generation; anchors all quantitative claims to Org Profile track-record rows and Needs Assessment data; enforces server-side SSRF URL allowlisting (`http:`/`https:` public hosts only); and propagates API errors transparently without simulated outputs.
            </p>
          </SpecSection>

          <SpecSection num="8" title="Deliverables and Acceptance Criteria">
            <ul className="list-disc pl-5 space-y-1">
              <li>100% of uploaded Excel budget sheets and divisions preserved on export (`exportBudgetWorkbookXlsx`).</li>
              <li>All 8 donor component modals support multi-choice dropdown selection with persistent Save/Cancel state.</li>
              <li>Every generated section stays within donor word limits with live visual compliance counters.</li>
              <li>IPTT Excel export produces a valid 14-column `.xlsx` tracking workbook derived from the active proposal.</li>
            </ul>
          </SpecSection>

          <SpecSection num="9" title="Risks and Mitigations">
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Scanned PDF Extraction Loss:</strong> Mitigated by multimodal PDF `inlineData` fallback in `@google/genai`.</li>
              <li><strong>Web Portal Scraping Restrictions:</strong> Mitigated by user-initiated URL evaluation via official `urlContext` and copy-ready web-form text blocks.</li>
              <li><strong>AI Metric Hallucination:</strong> Mitigated by injecting verified Org Profile figures, explicit Needs Assessment text, and human modal review.</li>
            </ul>
          </SpecSection>

          <SpecSection num="10" title="Creative and Future-Ready Extensions">
            <p>
              Includes one-click multi-artifact cascade (Proposal → Logical Framework → IPTT Excel → MEAL Data Collection Tools → Reporting Templates), cross-grant budget ceiling validation against organizational absorption limits, and search-to-writer pipeline telemetry.
            </p>
          </SpecSection>
        </div>

        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            Close Specification
          </button>
        </div>
      </div>
    </div>
  );
};

const SpecSection: React.FC<{ num: string; title: string; children: React.ReactNode }> = ({
  num,
  title,
  children,
}) => (
  <section className="space-y-2 border-b border-slate-100 pb-4 last:border-b-0">
    <h3 className="text-base font-bold text-slate-900">
      {num}. {title}
    </h3>
    {children}
  </section>
);
