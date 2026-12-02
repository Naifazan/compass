import type { FunderOrOpportunityItem } from './ngo.ts';

/**
 * Shared contracts for the three AI tools surfaced on the Grant Search page:
 * smart search & match, document analysis, and deep research.
 */

export interface SmartSearchInterpretation {
  summary: string;
  keywords: string[];
  focusAreas: string[];
  regions: string[];
  grantSizeBuckets: string[];
  grantSizeLabel: string;
  deadlineWindows: string[];
  deadlineLabel: string;
}

export interface SmartMatchResult {
  item: FunderOrOpportunityItem;
  matchScore: number;
  rationale: string;
  matchedCriteria: string[];
  watchouts: string[];
}

export interface SmartSearchResponse {
  query: string;
  interpretation: SmartSearchInterpretation;
  matches: SmartMatchResult[];
  candidateCount: number;
  aiUsed: boolean;
  notes: string[];
}

export interface DocumentAnalysisDeadline {
  label: string;
  date: string;
}

export interface DocumentAnalysisActionItem {
  task: string;
  priority: 'High' | 'Medium' | 'Low';
  owner: string;
}

export interface DocumentAnalysisFit {
  score: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
}

export interface DocumentAnalysisResponse {
  fileName: string;
  documentType: string;
  summary: string;
  keyRequirements: string[];
  eligibility: string[];
  deadlines: DocumentAnalysisDeadline[];
  budgetNotes: string[];
  risks: string[];
  actionItems: DocumentAnalysisActionItem[];
  fitAssessment: DocumentAnalysisFit;
  recommendedNextSteps: string[];
  wordCount: number;
  charCount: number;
  truncated: boolean;
  aiUsed: boolean;
}

export interface DeepResearchSection {
  heading: string;
  body: string;
}

export interface DeepResearchResponse {
  topic: string;
  title: string;
  executiveSummary: string;
  keyFindings: string[];
  sections: DeepResearchSection[];
  sources: Array<{ title: string; uri: string }>;
  /** True when the brief was built from live retrieved sources; false means model knowledge only. */
  grounded: boolean;
  generatedAt: string;
  aiUsed: boolean;
}
