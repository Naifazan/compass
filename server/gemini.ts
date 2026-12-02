import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import * as XLSX from 'xlsx';
import { aiKeyManager } from './aiKeyManager.ts';
import {
  cohereRerankDocuments,
  firecrawlScrape,
  firecrawlSearch,
  pineconeRerankDocuments,
  publicWebSearch,
  tavilyExtract,
  tavilySearch,
  unstructuredPartitionDocument,
} from './services/externalApis.ts';
import {
  ExtractedDocumentResult,
  extractDocxBufferText,
  extractDocxOrPdfText,
  extractPdfBufferText,
  normalizeExtractedText,
} from './services/documentParser';
import {
  BudgetSheet,
  CANONICAL_FOCUS_AREAS,
  CANONICAL_FUNDING_TYPES,
  CANONICAL_REGIONS,
  CANONICAL_SDGS,
  DEADLINE_WINDOWS,
  EligibilityCheckItem,
  GRANT_SIZE_BUCKETS,
  FunderOrOpportunityItem,
  GrantApplicationWorkspace,
  GrantComponentGroup,
  GuidanceDossier,
  GuidanceRequirement,
  GuidanceRequirementCategory,
  IpttRow,
  MealKpiRow,
  OrganizationProfile,
  ParsedBudgetConstraint,
  ProposalSection,
  SourceProvenance,
  UrlIngestionMeta,
} from '../src/types/ngo';
import type {
  DeepResearchResponse,
  DeepResearchSection,
  DocumentAnalysisResponse,
  SmartSearchInterpretation,
} from '../src/types/aiTools.ts';
import {
  buildGuidanceDirectiveBlock,
  GUIDANCE_CATEGORY_ORDER,
  inferComponentBindingsForSection,
  parseBudgetConstraints,
  selectGuidanceRequirementsForSection,
} from '../src/utils/proposalCompliance.ts';

// Google retires dated model ids for new API keys and the "-latest" aliases are only served from
// v1beta, so pin models available on the SDK's default v1 endpoint. Flash-lite is the model served
// to new/free-tier keys; set GEMINI_MODEL / GEMINI_FAST_MODEL to a larger Flash model once the
// project's tier can call it.
const DEFAULT_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';

export function sanitizeGeminiModelName(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^models\//i, '')
    .trim();
  if (!cleaned) return fallback;
  if (
    !/^gemini-[a-z0-9][a-z0-9.-]{1,60}$/i.test(cleaned) ||
    /^gemini-(1\.5|2\.0|pro\b)/i.test(cleaned)
  ) {
    return fallback;
  }
  return cleaned;
}

export function getGeminiModel(): string {
  return sanitizeGeminiModelName(process.env.GEMINI_MODEL, DEFAULT_PRIMARY_MODEL);
}

export function getGeminiFastModel(): string {
  return sanitizeGeminiModelName(process.env.GEMINI_FAST_MODEL, DEFAULT_FAST_MODEL);
}

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 55_000,
      retryOptions: {
        attempts: 1,
        initialDelay: 0.3,
        maxDelay: 1.5,
        expBase: 2,
        jitter: 0.2,
        httpStatusCodes: [408, 429, 500, 502, 503, 504],
      },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isRateLimitOrQuotaError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status = (err as any)?.status || (err as any)?.statusCode;
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('high demand') ||
    msg.includes('exceeded your current quota')
  );
}

export function isModelFallbackEligibleError(err: unknown): boolean {
  if (!err) return false;
  if (isRateLimitOrQuotaError(err)) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status = (err as any)?.status || (err as any)?.statusCode;
  return (
    status === 404 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('unexpected model name format') ||
    msg.includes('not_found') ||
    msg.includes('is not found') ||
    msg.includes('not supported') ||
    msg.includes('model is not available') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable')
  );
}

function getFastThinkingConfig(model: string): {
  thinkingConfig?: { thinkingLevel?: ThinkingLevel; thinkingBudget?: number };
} {
  if (model.includes('lite')) {
    return {};
  }
  if (model.startsWith('gemini-4') || model.startsWith('gemini-3')) {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  if (model.startsWith('gemini-2.5-flash') && !model.includes('lite')) {
    return { thinkingConfig: { thinkingBudget: 0 } };
  }
  return {};
}

async function fetchPublicWebpageWithLinks(safeUrl: string): Promise<{
  text: string;
  fetchStrategy: string;
  discoveredPdfUrls: string[];
}> {
  const discoveredPdfUrls: string[] = [];

  // 1. Try Tavily Extract if configured
  const tavilyText = await tavilyExtract(safeUrl);
  if (tavilyText && tavilyText.trim().length > 120) {
    const pdfMatches = tavilyText.match(/https?:\/\/[^\s)"'<>]+\.pdf(?:\?[^\s)"'<>]*)?/gi) || [];
    pdfMatches.slice(0, 4).forEach((u) => {
      if (!discoveredPdfUrls.includes(u)) discoveredPdfUrls.push(u);
    });
    return {
      text: tavilyText.slice(0, 22000),
      fetchStrategy: 'Tavily Extract',
      discoveredPdfUrls,
    };
  }

  // 2. Try Firecrawl Scrape if configured
  const fc = await firecrawlScrape(safeUrl);
  if (fc.text && fc.text.trim().length > 120) {
    const pdfMatches = fc.text.match(/https?:\/\/[^\s)"'<>]+\.pdf(?:\?[^\s)"'<>]*)?/gi) || [];
    pdfMatches.slice(0, 4).forEach((u) => {
      if (!discoveredPdfUrls.includes(u)) discoveredPdfUrls.push(u);
    });
    return {
      text: fc.text.slice(0, 22000),
      fetchStrategy: 'Firecrawl Scrape',
      discoveredPdfUrls,
    };
  }

  // 3. Direct safe HTTP fetch + linked PDF discovery
  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; GrantCompassBot/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/pdf',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      return { text: '', fetchStrategy: `HTTP ${res.status}`, discoveredPdfUrls };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/pdf') || safeUrl.toLowerCase().endsWith('.pdf')) {
      const pdfBuf = Buffer.from(await res.arrayBuffer());
      const pdfText = await extractPdfBufferText(pdfBuf).catch(() => '');
      return {
        text: pdfText.slice(0, 24000),
        fetchStrategy: 'Direct PDF Fetch',
        discoveredPdfUrls: [safeUrl],
      };
    }

    const html = await res.text();
    const hrefRegex = /href\s*=\s*["']([^"']+)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = hrefRegex.exec(html)) !== null && discoveredPdfUrls.length < 5) {
      try {
        const resolved = new URL(match[1], safeUrl).toString();
        if (
          /\.pdf(\?|$)/i.test(resolved) ||
          /(rfp|guideline|guidance|call|nofo|application)/i.test(resolved)
        ) {
          if (/\.pdf(\?|$)/i.test(resolved) && !discoveredPdfUrls.includes(resolved)) {
            discoveredPdfUrls.push(resolved);
          }
        }
      } catch {
        // Ignore malformed relative hrefs
      }
    }

    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

    let combinedText = cleaned.slice(0, 18000);
    // Attempt reading first discovered RFP PDF if public
    if (discoveredPdfUrls.length > 0) {
      try {
        const safePdfUrl = validateSafeExternalUrl(discoveredPdfUrls[0]);
        const pdfRes = await fetch(safePdfUrl, { signal: AbortSignal.timeout(10_000) });
        if (pdfRes.ok) {
          const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
          const pdfText = await extractPdfBufferText(pdfBuf).catch(() => '');
          if (pdfText.length > 100) {
            combinedText += `\n\n[Linked RFP PDF: ${safePdfUrl}]\n${pdfText.slice(0, 12000)}`;
          }
        }
      } catch {
        // Ignore inaccessible PDF links
      }
    }

    return {
      text: combinedText.slice(0, 26000),
      fetchStrategy: discoveredPdfUrls.length > 0 ? 'Direct HTML + Linked PDF' : 'Direct HTML',
      discoveredPdfUrls,
    };
  } catch {
    return { text: '', fetchStrategy: 'Fetch Failed', discoveredPdfUrls };
  }
}

export async function fetchPublicWebpageText(safeUrl: string): Promise<string> {
  const result = await fetchPublicWebpageWithLinks(safeUrl);
  return result.text;
}

export async function executeGenAiWithResilience<T>(
  action: (ai: GoogleGenAI, model: string) => Promise<T>,
  options?: {
    preferredModel?: string;
    fallbackModel?: string;
    operationName?: string;
    allowGroqCooldownBypass?: boolean;
  }
): Promise<T> {
  const primaryModel = sanitizeGeminiModelName(options?.preferredModel, getGeminiModel());
  const fallbackModel = sanitizeGeminiModelName(options?.fallbackModel, getGeminiFastModel());
  const candidateModels =
    primaryModel === DEFAULT_FAST_MODEL
      ? [DEFAULT_FAST_MODEL]
      : Array.from(new Set([primaryModel, fallbackModel, DEFAULT_FAST_MODEL].filter(Boolean)));

  return aiKeyManager.executeWithGeminiFailover(
    async (ai) => {
      let lastModelErr: unknown = null;
      for (let idx = 0; idx < candidateModels.length; idx++) {
        const model = candidateModels[idx];
        try {
          return await action(ai, model);
        } catch (err: any) {
          lastModelErr = err;
          const canFallbackModel =
            idx < candidateModels.length - 1 && isModelFallbackEligibleError(err);
          if (canFallbackModel) {
            console.warn(
              `[Gemini Resilience] ${options?.operationName || 'Operation'} failed on model "${model}" (${(
                err?.message || String(err)
              ).slice(0, 120)}). Trying fallback model "${candidateModels[idx + 1]}"...`
            );
            await new Promise((r) => setTimeout(r, 150));
            continue;
          }
          throw err;
        }
      }
      throw lastModelErr;
    },
    { skipCooldownRetryIfGroqAvailable: options?.allowGroqCooldownBypass }
  );
}

export function validateSafeExternalUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Please enter a full https:// or http:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Internal or private network addresses are not permitted.');
  }
  return parsed.toString();
}

export interface ParsedUploadedFile {
  text: string;
  mimeType: string;
  base64Data: string;
  excelSheets?: BudgetSheet[];
}

export async function parseUploadedDocument(
  fileName: string,
  base64Data: string,
  mimeTypeHint?: string
): Promise<ParsedUploadedFile> {
  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buffer = Buffer.from(cleanBase64, 'base64');
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const excelSheets: BudgetSheet[] = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, {
        defval: '',
      });
      const columns =
        jsonRows.length > 0
          ? Object.keys(jsonRows[0])
          : (XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })[0] ?? [
              'Item',
              'Description',
              'Amount',
            ]).map(String);
      return {
        name: sheetName,
        divisions: [],
        columns,
        rows: jsonRows,
      };
    });

    const text = excelSheets
      .map(
        (s) =>
          `Sheet: ${s.name}\nColumns: ${s.columns.join(' | ')}\n` +
          s.rows
            .slice(0, 400)
            .map((r) => s.columns.map((c) => `${c}: ${r[c] ?? ''}`).join(' | '))
            .join('\n')
      )
      .join('\n\n');

    return {
      text,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64Data: cleanBase64,
      excelSheets,
    };
  }

  if (lower.endsWith('.docx')) {
    const text = await extractDocxBufferText(buffer);
    return {
      text,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      base64Data: cleanBase64,
    };
  }

  if (lower.endsWith('.doc')) {
    // Extract readable ASCII and UTF-16LE text runs from legacy Word .doc binary files
    const utf16Text = buffer
      .toString('utf16le')
      .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, ' ')
      .replace(/[ ]{3,}/g, '\n');
    const asciiText = buffer
      .toString('latin1')
      .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
      .replace(/[ ]{3,}/g, '\n');
    const combined = normalizeExtractedText(
      utf16Text.length > asciiText.length ? utf16Text : asciiText
    );
    return {
      text: combined,
      mimeType: 'application/msword',
      base64Data: cleanBase64,
    };
  }

  if (lower.endsWith('.pdf')) {
    let extractedText = '';
    try {
      extractedText = await extractPdfBufferText(buffer);
    } catch {
      extractedText = '';
    }
    if (extractedText.trim().length < 250) {
      const unstructuredText = await unstructuredPartitionDocument({
        fileName,
        buffer,
        mimeType: 'application/pdf',
      });
      if (unstructuredText.length > extractedText.length) {
        extractedText = normalizeExtractedText(unstructuredText);
      }
    }
    return {
      text: extractedText,
      mimeType: 'application/pdf',
      base64Data: cleanBase64,
    };
  }

  // Plain text / JSON / Markdown fallback
  return {
    text: buffer.toString('utf-8'),
    mimeType: mimeTypeHint || 'text/plain',
    base64Data: cleanBase64,
  };
}

export async function extractReferenceDocumentWithFallback(
  fileName: string,
  base64Data: string
): Promise<ExtractedDocumentResult> {
  const result = await extractDocxOrPdfText(fileName, base64Data);

  // Upgrade sparse/table PDFs via Unstructured Partition API when available
  if (result.fileType === 'pdf' && result.extractedText.length < 250) {
    try {
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const unstructuredText = await unstructuredPartitionDocument({
        fileName,
        buffer: Buffer.from(cleanBase64, 'base64'),
        mimeType: 'application/pdf',
      });
      const normalized = normalizeExtractedText(unstructuredText);
      if (normalized.length > result.extractedText.length) {
        return {
          ...result,
          extractedText: normalized,
          wordCount: normalized.split(/\s+/).filter(Boolean).length,
          charCount: normalized.length,
        };
      }
    } catch {
      // Continue to Gemini OCR fallback if needed
    }
  }

  // If scanned PDF contains little or no embedded text layer, extract via Gemini inline PDF reading
  if (
    result.fileType === 'pdf' &&
    result.extractedText.length < 40 &&
    aiKeyManager.getGeminiKeys().length > 0
  ) {
    try {
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const ocrRes = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { mimeType: 'application/pdf', data: cleanBase64 } },
                {
                  text: 'Extract all readable text, headings, tables, and numerical figures from this PDF document verbatim in clean plain text.',
                },
              ],
            },
          }),
        { preferredModel: getGeminiFastModel(), operationName: 'PDF OCR Text Extraction' }
      );
      const fallbackText = normalizeExtractedText(ocrRes.text || '');
      if (fallbackText.length > result.extractedText.length) {
        return {
          ...result,
          extractedText: fallbackText,
          wordCount: fallbackText.split(/\s+/).filter(Boolean).length,
          charCount: fallbackText.length,
        };
      }
    } catch {
      // Preserve parser result cleanly if OCR fallback is unavailable
    }
  }

  return result;
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export async function extractOrgProfileFromDocumentOrUrl(params: {
  file?: ParsedUploadedFile;
  websiteUrl?: string;
  currentProfile: OrganizationProfile;
}): Promise<Partial<OrganizationProfile>> {
  const prompt = `You are an expert NGO institutional capacity analyst. Extract and normalize organizational profile details from the provided source into a structured JSON patch matching the organization's profile fields.

Controlled vocabularies (choose ONLY matching values when applicable):
- sectors: ${CANONICAL_FOCUS_AREAS.join(', ')}
- regions: ${CANONICAL_REGIONS.join(', ')}
- typesOfFundingWanted: ${CANONICAL_FUNDING_TYPES.join(', ')}
- sustainableDevelopmentGoals: ${CANONICAL_SDGS.join(', ')}

Extract as many of these fields as present in the source:
organizationName, organizationType (array), legallyRegistered, registrationNumber, countriesOfLegalRegistration (array), headquartersCountry, taxStatus (array), yearFounded, websiteOrSocialLink, address, organizationEmail, organizationPhone, contactPerson, contactTitle, contactEmail, contactPhone, languages (array), countriesAndRegionsOfOperation (array), regions (array), scopeOfWork (array), sectors (array), populationsServed (array), beneficiaries (array), sustainableDevelopmentGoals (array), mission, theoryOfChange, strategicPlan, fundingWeNeed, smallestGrantWorthApplyingFor (number), largestGrantWeCouldAbsorb (number), typesOfFundingWanted (array), whatFundingIsFor (array), typicalProjectDuration (array), openToWorkingInConsortium, annualBudget, teamSize, largestGrantManaged, registrationsAndCompliance (array), governingBody, numberOfMembers, structure, appointment, decisionMaking, permanentStaff, fieldStaff.

Return strictly valid JSON containing only the fields supported by evidence in the source.`;

  let responseText: string | undefined;

  if (params.websiteUrl) {
    const safeUrl = validateSafeExternalUrl(params.websiteUrl);
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: `${prompt}\n\nInspect and extract the NGO organization profile from this website URL: ${safeUrl}`,
            config: {
              ...getFastThinkingConfig(model),
              tools: [{ urlContext: {} }],
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Org Profile URL Extraction' }
      );
      responseText = res.text;
    } catch (err) {
      // Fallback: fetch public webpage text directly and parse with JSON mode (avoids urlContext limits)
      const pageText = await fetchPublicWebpageText(safeUrl);
      if (pageText.length > 80) {
        const fallbackPrompt = `${prompt}\n\nWebsite URL: ${safeUrl}\nExtracted Webpage Text:\n${pageText}`;
        try {
          const res = await executeGenAiWithResilience(
            (ai, model) =>
              ai.models.generateContent({
                model,
                contents: fallbackPrompt,
                config: {
                  ...getFastThinkingConfig(model),
                  responseMimeType: 'application/json',
                },
              }),
            { preferredModel: getGeminiFastModel(), operationName: 'Org Profile URL Fallback Extraction' }
          );
          responseText = res.text;
        } catch (innerErr) {
          const groqText = await aiKeyManager.executeGroqFallback({
            systemInstruction: 'Return strictly a valid JSON object matching the requested schema.',
            prompt: fallbackPrompt,
            maxTokens: 3500,
          });
          if (!groqText) throw innerErr;
          responseText = groqText;
        }
      } else {
        throw err;
      }
    }
  } else if (params.file) {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (params.file.mimeType === 'application/pdf' && params.file.text.trim().length < 200) {
      parts.push({
        inlineData: { mimeType: 'application/pdf', data: params.file.base64Data },
      });
      parts.push({ text: prompt });
    } else {
      parts.push({
        text: `${prompt}\n\nDocument Content:\n${params.file.text.slice(0, 20000)}`,
      });
    }
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: { parts },
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Org Profile Document Extraction' }
      );
      responseText = res.text;
    } catch (err) {
      if (params.file.text.trim().length > 40) {
        const groqText = await aiKeyManager.executeGroqFallback({
          systemInstruction: 'Return strictly a valid JSON object matching the requested schema.',
          prompt: `${prompt}\n\nDocument Content:\n${params.file.text.slice(0, 18000)}`,
          maxTokens: 3500,
        });
        if (!groqText) throw err;
        responseText = groqText;
      } else {
        throw err;
      }
    }
  } else {
    throw new Error('Please provide either a document file or a website URL.');
  }

  return safeJsonParse<Partial<OrganizationProfile>>(responseText, {});
}

function extractGroundingSources(
  response: {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  }
): Array<{ title: string; uri: string }> {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seenUris = new Set<string>();
  const sources: Array<{ title: string; uri: string }> = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (uri && !seenUris.has(uri)) {
      seenUris.add(uri);
      sources.push({
        title: chunk.web?.title || uri,
        uri,
      });
    }
  }
  return sources;
}

const VALID_TEMPLATE_ITEM_TYPES = new Set<ProposalSection['itemType']>([
  'section',
  'subsection',
  'field',
  'subfield',
  'question',
  'sub_question',
  'table',
  'attachment',
]);

function extractLimitHints(text: string): { wordLimit?: number; charLimit?: number } {
  const wordMatch = text.match(/\b(?:max(?:imum)?|up to|limit(?:ed)? to)?\s*(\d{2,5})\s*(?:words?)\b/i);
  const charMatch = text.match(/\b(?:max(?:imum)?|up to|limit(?:ed)? to)?\s*(\d{2,6})\s*(?:characters?|chars?)\b/i);
  return {
    wordLimit: wordMatch ? Number(wordMatch[1]) : undefined,
    charLimit: charMatch ? Number(charMatch[1]) : undefined,
  };
}

function isReadOnlyBoilerplateHeading(text: string): boolean {
  const clean = text.replace(/^#+\s*/, '').replace(/[:\-–—]+$/, '').trim();
  if (!clean) return true;
  if (clean.includes('?')) return false;
  if (/\b(?:max(?:imum)?|up to|limit(?:ed)? to)\s*\d+\s*(?:words?|chars?|characters?)\b/i.test(clean)) {
    return false;
  }
  if (
    /^(?:for (?:official|office|donor|internal|reviewer|evaluation) use(?: only)?|do not (?:fill|write|complete)|leave blank|instructions?(?: for applicants?)?|general instructions?|applicant guidelines?|how to apply|guidance notes?|important notes?|note to applicants?|please note|disclaimer|privacy (?:notice|policy)|confidential(?:ity)?|terms(?: and conditions)?|table of contents|evaluation criteria|scoring (?:rubric|criteria)|selection criteria|review criteria|eligibility criteria|submission (?:checklist|instructions?|deadline)|about the (?:donor|grant|program)|cover page|header|footer|page \d+|draft)$/i.test(
      clean
    )
  ) {
    return true;
  }
  if (
    /^(?:note|important|instruction|tip|disclaimer|for office use|for official use|for donor use)\s*:/i.test(
      clean
    )
  ) {
    return true;
  }
  return false;
}

type ExtractedSectionInput = Partial<ProposalSection> & {
  requiresResponse?: boolean;
  locationRef?: string;
  rawExcerpt?: string;
  confidence?: number;
};

function normalizeExtractedSections(
  rawSections: ExtractedSectionInput[],
  sourceContext?: {
    sourceType: SourceProvenance['sourceType'];
    sourceName: string;
    sourceUri?: string;
  }
): ProposalSection[] {
  const candidates = rawSections
    .filter((s) => {
      if (!s) return false;
      if (s.requiresResponse === false) return false;
      const title = (s.title || '').trim();
      const prompt = (s.questionPrompt || '').trim();
      if (!title && !prompt) return false;
      if (isReadOnlyBoilerplateHeading(prompt || title)) return false;
      return true;
    })
    .map((s, idx) => {
      const itemTypeRaw = s.itemType;
      const itemType: ProposalSection['itemType'] =
        itemTypeRaw && VALID_TEMPLATE_ITEM_TYPES.has(itemTypeRaw) ? itemTypeRaw : 'section';
      const parentTitle = typeof s.parentTitle === 'string' ? s.parentTitle.trim() : '';
      const questionPrompt = typeof s.questionPrompt === 'string' ? s.questionPrompt.trim() : '';
      const title = (s.title || questionPrompt || `Item ${idx + 1}`).trim();
      const instruction = (
        s.instruction ||
        questionPrompt ||
        'Provide a thorough, donor-aligned response grounded in your organization profile and needs assessment.'
      ).trim();

      const hints = extractLimitHints(`${title} ${questionPrompt} ${instruction}`);
      const wordLimit =
        typeof s.wordLimit === 'number' && s.wordLimit >= 0
          ? s.wordLimit
          : hints.wordLimit ?? (itemType === 'field' || itemType === 'subfield' ? 150 : 400);
      const charLimit =
        typeof s.charLimit === 'number' && s.charLimit > 0 ? s.charLimit : hints.charLimit;

      const confidence =
        typeof s.confidence === 'number' && s.confidence >= 0 && s.confidence <= 1
          ? s.confidence
          : 0.9;
      const conditionalLogic =
        typeof s.conditionalLogic === 'string' && s.conditionalLogic.trim()
          ? s.conditionalLogic.trim()
          : undefined;
      const tableColumns = Array.isArray(s.tableColumns)
        ? s.tableColumns.map((c) => String(c).trim()).filter(Boolean)
        : undefined;
      const starterRows =
        itemType === 'table' && tableColumns && tableColumns.length > 0
          ? [Object.fromEntries(tableColumns.map((col) => [col, '']))]
          : undefined;

      const baseSection: ProposalSection = {
        id:
          s.id && s.id.trim()
            ? `${s.id.trim().replace(/[^a-zA-Z0-9_-]/g, '-')}-${idx + 1}`
            : `sec-tpl-${idx + 1}`,
        title,
        instruction,
        questionPrompt: questionPrompt || undefined,
        parentTitle: parentTitle || undefined,
        itemType,
        wordLimit,
        charLimit,
        mandatory: s.mandatory !== false,
        content: '',
        scoringCriteria:
          typeof s.scoringCriteria === 'string' && s.scoringCriteria.trim()
            ? s.scoringCriteria.trim()
            : undefined,
        maxPoints:
          typeof s.maxPoints === 'number' && s.maxPoints > 0 ? s.maxPoints : undefined,
        conditionalLogic,
        tableColumns,
        tableRows: starterRows,
        approvalStatus: 'draft',
        comments: [],
        provenance: sourceContext
          ? {
              sourceType: sourceContext.sourceType,
              sourceName: sourceContext.sourceName,
              sourceUri: sourceContext.sourceUri,
              locationRef:
                (typeof s.locationRef === 'string' && s.locationRef.trim()) ||
                parentTitle ||
                `Extracted Item #${idx + 1}`,
              rawExcerpt:
                (typeof s.rawExcerpt === 'string' && s.rawExcerpt.trim().slice(0, 220)) ||
                (questionPrompt || title).slice(0, 220),
              confidence,
              needsHumanReview: confidence < 0.8 || Boolean(conditionalLogic),
            }
          : undefined,
      };

      baseSection.boundComponentKeys = inferComponentBindingsForSection(baseSection);
      return baseSection;
    });

  return filterPureContainerHeadings(candidates);
}

function filterPureContainerHeadings(sections: ProposalSection[]): ProposalSection[] {
  if (sections.length <= 1) return sections;
  const referencedParents = new Set(
    sections
      .map((s) => (s.parentTitle || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const filtered = sections.filter((s, idx) => {
    const type = s.itemType || 'section';
    if (type !== 'section' && type !== 'subsection') {
      return !isReadOnlyBoilerplateHeading(s.questionPrompt || s.title);
    }

    const normTitle = s.title.trim().toLowerCase();
    const nextItem = sections[idx + 1];
    const isParentOfNext =
      nextItem &&
      (nextItem.parentTitle || '').trim().toLowerCase().includes(normTitle);
    const isReferencedParent = referencedParents.has(normTitle) || isParentOfNext;

    if (!isReferencedParent) {
      return !isReadOnlyBoilerplateHeading(s.questionPrompt || s.title);
    }

    // Even if referenced as a parent, keep only if it explicitly asks a question or specifies a response limit
    const combined = `${s.title} ${s.questionPrompt || ''}`;
    const hasOwnQuestion = combined.includes('?');
    const hasExplicitLimit = Boolean(
      extractLimitHints(`${s.title} ${s.questionPrompt || ''} ${s.instruction}`).wordLimit ||
        s.charLimit
    );
    return hasOwnQuestion || hasExplicitLimit;
  });

  return filtered.length > 0 ? filtered : sections.filter((s) => !isReadOnlyBoilerplateHeading(s.title));
}

function parseTemplateStructureDeterministically(rawText: string): ProposalSection[] {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 1 && !/^[-_=|]{3,}$/.test(l));

  const extracted: ProposalSection[] = [];
  const seenKeys = new Set<string>();
  let currentSection = '';
  let currentSubsection = '';
  let sectionHasChildren = false;
  let subsectionHasChildren = false;

  const pushItem = (item: {
    itemType: NonNullable<ProposalSection['itemType']>;
    title: string;
    questionPrompt?: string;
    instruction?: string;
    parentTitle?: string;
  }) => {
    const cleanTitle = item.title.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
    if (!cleanTitle || cleanTitle.length < 2) return;
    if (isReadOnlyBoilerplateHeading(item.questionPrompt || cleanTitle)) return;

    const dedupeKey = `${item.parentTitle || ''}::${cleanTitle.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const hints = extractLimitHints(`${cleanTitle} ${item.questionPrompt || ''} ${item.instruction || ''}`);
    extracted.push({
      id: `sec-tpl-${extracted.length + 1}`,
      itemType: item.itemType,
      parentTitle: item.parentTitle || undefined,
      title: cleanTitle.slice(0, 180),
      questionPrompt:
        item.questionPrompt?.trim() ||
        (item.itemType === 'question' || item.itemType === 'sub_question' ? cleanTitle : undefined),
      instruction:
        item.instruction?.trim() ||
        item.questionPrompt?.trim() ||
        `Complete "${cleanTitle}" according to the imported grant application template.`,
      wordLimit:
        hints.wordLimit ??
        (item.itemType === 'field' || item.itemType === 'subfield' ? 120 : 400),
      charLimit: hints.charLimit,
      mandatory: true,
      content: '',
    });
  };

  const flushPendingSubsectionIfStandalone = () => {
    if (
      currentSubsection &&
      !subsectionHasChildren &&
      !isReadOnlyBoilerplateHeading(currentSubsection) &&
      /\b(summary|overview|narrative|description|background|context|methodology|approach|sustainability|justification|plan|budget|risk|gender|safeguarding)\b/i.test(
        currentSubsection
      )
    ) {
      pushItem({
        itemType: 'subsection',
        parentTitle: currentSection,
        title: currentSubsection,
        instruction: `Provide narrative response for ${currentSubsection}.`,
      });
    }
  };

  const flushPendingSectionIfStandalone = () => {
    flushPendingSubsectionIfStandalone();
    if (
      currentSection &&
      !sectionHasChildren &&
      !subsectionHasChildren &&
      !isReadOnlyBoilerplateHeading(currentSection) &&
      /\b(summary|overview|narrative|description|background|context|methodology|approach|sustainability|justification|plan|proposal|statement|objectives?)\b/i.test(
        currentSection
      )
    ) {
      pushItem({
        itemType: 'section',
        title: currentSection,
        instruction: `Provide narrative response for ${currentSection}.`,
      });
    }
  };

  for (const line of lines) {
    if (isReadOnlyBoilerplateHeading(line)) {
      if (/^#{1,2}\s+|^(section|part|module)\s+/i.test(line)) {
        // Ignore informational sections like "Instructions" or "Eligibility Criteria" as active containers
        flushPendingSectionIfStandalone();
        currentSection = '';
        currentSubsection = '';
        sectionHasChildren = false;
        subsectionHasChildren = false;
      }
      continue;
    }

    // 1. Table row format: | Label | Guidance / Word limit / Answer |
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length === 0) continue;
      const first = cells[0];
      if (/^(section|question|field|item|no\.?|#|criteria|criterion|score|weight|max points)$/i.test(first)) continue;
      const rest = cells.slice(1).join(' — ');
      const isQuestion = first.includes('?') || rest.includes('?') || /^q\d+/i.test(first);
      const isSub = /^\d+\.\d+|^[a-z]\)|^\([a-z0-9]+\)/i.test(first);
      sectionHasChildren = true;
      subsectionHasChildren = true;
      pushItem({
        itemType: isQuestion ? (isSub ? 'sub_question' : 'question') : isSub ? 'subfield' : 'field',
        parentTitle: currentSubsection || currentSection,
        title: first,
        questionPrompt: rest.includes('?') ? rest : first.includes('?') ? first : undefined,
        instruction: rest || first,
      });
      continue;
    }

    // 2. Markdown H1 / Section / Part headings (act as grouping parent unless directly asking a question/limit)
    if (/^#\s+/.test(line) || /^(section|part|module)\s+[a-z0-9ivx]+[\s.:-]/i.test(line)) {
      flushPendingSectionIfStandalone();
      const clean = line.replace(/^#+\s*/, '').trim();
      currentSection = clean;
      currentSubsection = '';
      sectionHasChildren = false;
      subsectionHasChildren = false;
      const hints = extractLimitHints(clean);
      if (clean.includes('?') || hints.wordLimit || hints.charLimit) {
        sectionHasChildren = true;
        pushItem({
          itemType: clean.includes('?') ? 'question' : 'section',
          title: clean,
          questionPrompt: clean.includes('?') ? clean : undefined,
          instruction: `Respond to ${clean}.`,
        });
      }
      continue;
    }

    // 3. Markdown H2/H3/H4 or Subsection numbering (e.g. 1.1, 2.3, A.1)
    if (
      /^#{2,4}\s+/.test(line) ||
      /^(\d+\.\d+|[A-Z]\.\d+)[\s).:-]+\S/.test(line)
    ) {
      const clean = line.replace(/^#+\s*/, '').trim();
      const hints = extractLimitHints(clean);
      if (clean.endsWith('?') || hints.wordLimit || hints.charLimit) {
        sectionHasChildren = true;
        subsectionHasChildren = true;
        pushItem({
          itemType: clean.includes('?') ? 'sub_question' : 'subsection',
          parentTitle: currentSubsection || currentSection,
          title: clean,
          questionPrompt: clean.includes('?') ? clean : undefined,
        });
      } else {
        flushPendingSubsectionIfStandalone();
        currentSubsection = clean;
        subsectionHasChildren = false;
        sectionHasChildren = true;
      }
      continue;
    }

    // 4. Sub-questions / Subfields (1a., a., (a), (i), 1.1.1)
    if (/^(\d+\.\d+\.\d+|\d+[a-z][).]|[a-z][).]|(?:\([a-z0-9ivx]{1,4}\)))\s+\S/i.test(line)) {
      const isQ = line.includes('?') || line.length > 45;
      sectionHasChildren = true;
      subsectionHasChildren = true;
      pushItem({
        itemType: isQ ? 'sub_question' : 'subfield',
        parentTitle: currentSubsection || currentSection,
        title: line,
        questionPrompt: line.includes('?') ? line : undefined,
      });
      continue;
    }

    // 5. Top-level numbered questions or prompts (1. ..., Q1: ..., Question 1: ...)
    if (/^(Q\d+|Question\s+\d+|\d+[.)])\s+\S/i.test(line)) {
      const hints = extractLimitHints(line);
      const isQ = line.includes('?') || /^Q\d+|^Question\s+\d+/i.test(line) || Boolean(hints.wordLimit || hints.charLimit);
      if (isQ) {
        sectionHasChildren = true;
        subsectionHasChildren = true;
        pushItem({
          itemType: 'question',
          parentTitle: currentSubsection || currentSection,
          title: line,
          questionPrompt: line,
        });
      } else {
        flushPendingSectionIfStandalone();
        currentSection = line;
        currentSubsection = '';
        sectionHasChildren = false;
        subsectionHasChildren = false;
      }
      continue;
    }

    // 6. Direct questions ending in '?'
    if (line.endsWith('?') && line.length >= 12 && line.length <= 320) {
      sectionHasChildren = true;
      subsectionHasChildren = true;
      pushItem({
        itemType: currentSubsection ? 'sub_question' : 'question',
        parentTitle: currentSubsection || currentSection,
        title: line,
        questionPrompt: line,
      });
      continue;
    }

    // 7. Short form field labels ending with ':' (e.g. "Organization Name:", "Requested Budget:")
    if (/^[A-Za-z0-9][A-Za-z0-9\s/&(),'-]{2,70}:$/.test(line)) {
      const cleanLabel = line.slice(0, -1).trim();
      sectionHasChildren = true;
      subsectionHasChildren = true;
      pushItem({
        itemType: currentSubsection ? 'subfield' : 'field',
        parentTitle: currentSubsection || currentSection,
        title: cleanLabel,
        questionPrompt: cleanLabel,
        instruction: `Enter value or response for ${cleanLabel}.`,
      });
    }
  }

  flushPendingSectionIfStandalone();
  return filterPureContainerHeadings(extracted);
}

function splitTextIntoChunks(text: string, chunkSize = 22000, maxTotal = 110000): string[] {
  const capped = text.slice(0, maxTotal);
  if (capped.length <= chunkSize) return [capped];
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < capped.length) {
    let end = Math.min(capped.length, cursor + chunkSize);
    if (end < capped.length) {
      const lastBreak = capped.lastIndexOf('\n', end);
      if (lastBreak > cursor + chunkSize * 0.65) {
        end = lastBreak;
      }
    }
    const slice = capped.slice(cursor, end).trim();
    if (slice) chunks.push(slice);
    cursor = end;
  }
  return chunks;
}

async function extractTemplateSectionsFromFile(params: {
  file: ParsedUploadedFile;
  fileName?: string;
  grantTitle: string;
  donorName: string;
}): Promise<ProposalSection[]> {
  const { file, fileName, grantTitle, donorName } = params;
  const sourceContext = {
    sourceType: 'template_file' as const,
    sourceName: fileName || grantTitle || 'Imported Template',
  };
  const extractionRules = `You are a grant application form parser.
Your ONLY task is to extract EVERY item in this grant application template that REQUIRES an applicant answer, input, table entry, attachment upload, or written response, in exact document order.

CRITICAL EXTRACTION & EXCLUSION RULES:
1. ONLY extract sections, subsections, fields, subfields, questions, sub-questions, tables, and required attachment slots that require an applicant response (set requiresResponse: true).
2. DO NOT extract any item that does not need a response:
   - Skip pure grouping headings, cover titles, or section/subsection dividers (e.g., "Section A: Organization Information", "Part II: Technical Proposal") that merely introduce child fields or questions underneath them — instead, put that heading name in "parentTitle" on child items.
   - Skip read-only donor instructions, general guidance notes, disclaimers, privacy/confidentiality text, scoring rubrics, eligibility criteria, static notes, or "For office/official use only" boxes.
   - Only emit a "section" or "subsection" item itself if it directly has its own narrative answer box with no separate subfields or sub-questions underneath it.
3. DO NOT summarize into generic sections like "Executive Summary", "Needs Assessment", or "Project Objectives" unless those exact prompts appear in the uploaded template.
4. NEVER merge, collapse, or skip writable sub-questions (e.g., 1a, 1b, 1c, (i), (ii)), subfields, table form fields, or attachment requirements.
5. Set "itemType" accurately to one of: "section", "subsection", "field", "subfield", "question", "sub_question", "table", "attachment".
   - If "table", populate "tableColumns" with column headers.
   - Capture "scoringCriteria", "maxPoints", and "conditionalLogic" (e.g., "Only if Q2.1 is Yes") when stated.
   - Capture "locationRef" (e.g. "Section 2, p. 4"), "rawExcerpt" (short verbatim anchor from the document), and "confidence" (0.0 to 1.0).
6. Extract stated wordLimit / charLimit per item. If none is stated, use 150 for short fields/subfields or 400 for narrative questions.`;

  const runChunkExtraction = async (
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
    fallbackTextForGroq?: string
  ): Promise<ExtractedSectionInput[]> => {
    let rawJson: string | undefined;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: { parts },
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  sections: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        itemType: { type: Type.STRING },
                        parentTitle: { type: Type.STRING },
                        title: { type: Type.STRING },
                        questionPrompt: { type: Type.STRING },
                        instruction: { type: Type.STRING },
                        wordLimit: { type: Type.NUMBER },
                        charLimit: { type: Type.NUMBER },
                        mandatory: { type: Type.BOOLEAN },
                        requiresResponse: { type: Type.BOOLEAN },
                        scoringCriteria: { type: Type.STRING },
                        maxPoints: { type: Type.NUMBER },
                        conditionalLogic: { type: Type.STRING },
                        tableColumns: { type: Type.ARRAY, items: { type: Type.STRING } },
                        locationRef: { type: Type.STRING },
                        rawExcerpt: { type: Type.STRING },
                        confidence: { type: Type.NUMBER },
                      },
                      required: ['title', 'itemType', 'requiresResponse'],
                    },
                  },
                },
                required: ['sections'],
              },
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Template Structure Extraction' }
      );
      rawJson = res.text;
    } catch (err) {
      if (fallbackTextForGroq && fallbackTextForGroq.trim().length > 30) {
        const groqText = await aiKeyManager.executeGroqFallback({
          systemInstruction: 'Return strictly a JSON object with a "sections" array matching the schema.',
          prompt: `${extractionRules}\n\nTemplate Content:\n${fallbackTextForGroq.slice(0, 28000)}`,
          maxTokens: 7000,
        });
        if (groqText) rawJson = groqText;
        else throw err;
      } else {
        throw err;
      }
    }

    const parsed = safeJsonParse<{ sections?: ExtractedSectionInput[] }>(rawJson, {});
    return Array.isArray(parsed.sections) ? parsed.sections : [];
  };

  let allRaw: ExtractedSectionInput[] = [];
  try {
    if (file.mimeType === 'application/pdf' && file.text.trim().length < 200) {
      allRaw = await runChunkExtraction([
        { inlineData: { mimeType: 'application/pdf', data: file.base64Data } },
        { text: `${extractionRules}\n\nGrant: "${grantTitle}" (${donorName})` },
      ]);
    } else if (file.text.trim().length > 20) {
      const chunks = splitTextIntoChunks(file.text, 22000, 110000);
      const chunkResults = await Promise.all(
        chunks.map((chunk, idx) =>
          runChunkExtraction(
            [
              {
                text: `${extractionRules}\n\nGrant: "${grantTitle}" (${donorName})\nDocument Part ${idx + 1} of ${chunks.length}:\n${chunk}`,
              },
            ],
            chunk
          ).catch(() => [])
        )
      );
      allRaw = chunkResults.flat();
    }
  } catch (err) {
    console.warn('[Template Extraction] AI extraction failed, using deterministic structural parser:', err);
  }

  // Deduplicate across chunks while preserving exact order
  const dedupedRaw: ExtractedSectionInput[] = [];
  const seen = new Set<string>();
  for (const item of allRaw) {
    const key = `${(item.parentTitle || '').trim().toLowerCase()}::${(item.title || item.questionPrompt || '')
      .trim()
      .toLowerCase()}`;
    if (!key || key === '::' || seen.has(key)) continue;
    seen.add(key);
    dedupedRaw.push(item);
  }

  const aiNormalized = normalizeExtractedSections(dedupedRaw, sourceContext);
  if (aiNormalized.length > 0) {
    return aiNormalized;
  }

  // Deterministic structural parser fallback if AI failed or returned empty
  if (file.text.trim().length > 20) {
    return parseTemplateStructureDeterministically(file.text).map((s, idx) => ({
      ...s,
      boundComponentKeys: inferComponentBindingsForSection(s),
      provenance: {
        sourceType: 'template_file',
        sourceName: sourceContext.sourceName,
        locationRef: s.parentTitle || `Parsed Item #${idx + 1}`,
        rawExcerpt: (s.questionPrompt || s.title).slice(0, 220),
        confidence: 0.72,
        needsHumanReview: true,
      },
    }));
  }

  return [];
}

type RawGuidanceRequirement = {
  id?: string;
  category?: string;
  requirement?: string;
  appliesTo?: string[];
  weight?: string;
  sourceExcerpt?: string;
};

/**
 * Focused second pass over the full guidance text. Keeping this separate from the template/section
 * extraction stops long RFPs from truncating the compliance rules the writer must obey.
 */
async function extractGuidanceRequirementsFromText(params: {
  grantTitle: string;
  donorName: string;
  guidanceText: string;
}): Promise<RawGuidanceRequirement[]> {
  const prompt = `You are a senior institutional grants compliance officer.
Extract the binding rules that govern how an applicant must write, score, format, budget, and submit this application.
Grant: "${params.grantTitle}" by "${params.donorName}".

Return strictly valid JSON: { "requirements": [ { "id": "GR-1", "category": "eligibility | content | evaluation | formatting | budget | compliance | submission", "requirement": "...", "appliesTo": ["Exact section heading, number, field, or question"], "weight": "30% | 20 points | empty when not stated", "sourceExcerpt": "short verbatim anchor" } ] }

RULES:
1. 10-25 distinct rules; merge duplicates and skip generic funding priorities.
2. Capture every stated evaluation/scoring criterion with exact points, percentages, or weights and the evidence reviewers expect.
3. Capture mandatory content per section, required sub-headings/annexes/tables, page, word, and character limits, anonymity, language, file-format rules, budget ceilings, eligible/ineligible costs, co-financing, and cross-cutting obligations (safeguarding, gender, disability, environment, data protection).
4. "appliesTo" lists the exact headings, numbers, or field names the rule governs; use an empty array only when the rule governs the entire application.
5. Quote or closely paraphrase the donor. Never invent a requirement.

Donor guidance text:
${params.guidanceText.slice(0, 40000)}`;

  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        }),
      { preferredModel: getGeminiModel(), operationName: 'Guidance Requirements Extraction' }
    );
    const parsed = safeJsonParse<{ requirements?: RawGuidanceRequirement[] }>(res.text, {});
    return Array.isArray(parsed.requirements) ? parsed.requirements : [];
  } catch (err) {
    const groqText = await aiKeyManager.executeGroqFallback({
      systemInstruction: 'Return strictly a JSON object with a "requirements" array.',
      prompt,
      maxTokens: 4000,
    });
    if (!groqText) return [];
    const parsed = safeJsonParse<{ requirements?: RawGuidanceRequirement[] }>(groqText, {});
    return Array.isArray(parsed.requirements) ? parsed.requirements : [];
  }
}

export async function analyzeGrantGuidanceOrUrl(params: {
  file?: ParsedUploadedFile;
  fileName?: string;
  websiteUrl?: string;
  manualGuidanceText?: string;
  grantTitle: string;
  donorName: string;
  orgProfile: OrganizationProfile;
  importKind?: 'template' | 'guidance';
}): Promise<{
  guidanceSummary: string;
  guidanceHasBudgetSection: boolean;
  eligibilityChecklist: EligibilityCheckItem[];
  grantComponents: Record<GrantComponentGroup['key'], GrantComponentGroup>;
  sections: ProposalSection[];
  extractedTemplateFields?: any[];
  parsedBudgetConstraints?: ParsedBudgetConstraint[];
  needsConfirmationReview?: boolean;
  urlIngestionMeta?: UrlIngestionMeta;
  guidanceDossier?: GuidanceDossier;
  sources: Array<{ title: string; uri: string }>;
}> {
  const orgSnapshot = {
    organizationName: params.orgProfile.organizationName,
    organizationType: params.orgProfile.organizationType,
    legallyRegistered: params.orgProfile.legallyRegistered,
    registrationNumber: params.orgProfile.registrationNumber,
    countriesOfLegalRegistration: params.orgProfile.countriesOfLegalRegistration,
    regions: params.orgProfile.regions,
    sectors: params.orgProfile.sectors,
    annualBudget: params.orgProfile.annualBudget,
    largestGrantManaged: params.orgProfile.largestGrantManaged,
    smallestGrantWorthApplyingFor: params.orgProfile.smallestGrantWorthApplyingFor,
    largestGrantWeCouldAbsorb: params.orgProfile.largestGrantWeCouldAbsorb,
    registrationsAndCompliance: params.orgProfile.registrationsAndCompliance,
    audit: params.orgProfile.audit,
    policies: params.orgProfile.policiesAndCompliance.map((p) => `${p.policy} (${p.status})`),
  };

  const instructions = `You are a senior institutional grants compliance officer and proposal architect.
Analyze the provided donor grant guidance (or grant call URL) for:
Grant: "${params.grantTitle}" by "${params.donorName}".
Cross-reference against the applicant NGO's Organization Profile:
${JSON.stringify(orgSnapshot, null, 2)}

Return a strictly valid JSON object with the exact shape:
{
  "guidanceSummary": "2-3 sentence summary of donor scope, call purpose, and key submission rules",
  "guidanceHasBudgetSection": boolean (true if the guidance explicitly includes a budget template/section, false if missing),
  "eligibilityChecklist": [
    {
      "id": "elig-1",
      "criterion": "Short requirement name",
      "status": "Eligible" | "Partial / Action Needed" | "Ineligible",
      "orgEvidence": "Specific proof or gap from Organization Profile",
      "processDetails": "Step-by-step verification action required before submission",
      "userNotes": "",
      "verified": boolean
    }
  ],
  "components": {
    "priorities": ["4-6 donor priority statements extracted from guidance"],
    "objectives": ["3-5 grant objectives"],
    "subObjectives": ["4-6 sub-objectives"],
    "outcomes": ["3-5 measurable outcomes"],
    "outputs": ["4-6 tangible outputs"],
    "activities": ["5-7 specific field activities"],
    "indicators": ["4-6 SMART indicators with targets"],
    "budgetCeilings": ["3-5 budget ceilings, indirect cost caps, or co-financing limits"]
  },
  "requirements": [
    {
      "id": "GR-1",
      "category": "eligibility | content | evaluation | formatting | budget | compliance | submission",
      "requirement": "One specific, binding rule the donor states for applicant responses",
      "appliesTo": ["Exact section heading, number, field name, or question this rule governs"],
      "weight": "30% | 20 points | empty string when no weight is stated",
      "sourceExcerpt": "Short verbatim anchor from the donor text"
    }
  ],
  "sections": [
    {
      "id": "sec-1",
      "itemType": "section | subsection | field | subfield | question | sub_question",
      "parentTitle": "Parent section or subsection heading (empty string for top-level)",
      "title": "Exact template heading, number, field name, or question label",
      "questionPrompt": "Exact verbatim question, sub-question, or field prompt from the template",
      "instruction": "Donor requirement, evaluation guidance, or instructions for answering this item",
      "wordLimit": 500,
      "charLimit": null,
      "mandatory": true,
      "content": ""
    }
  ]
}

CRITICAL EXTRACTION RULES FOR "sections":
1. ONLY extract sections, subsections, form fields, subfields, questions, and sub-questions that explicitly require an applicant response.
2. DO NOT extract pure grouping headings, instructions, disclaimers, "for office use only" labels, eligibility lists, or static fields that do not need a response — instead use parent headings as "parentTitle" on child writable fields/questions.
3. NEVER merge, collapse, or omit sub-questions (e.g., 1a, 1b, 1c, (i), (ii)), subfields, or individual form fields.
4. Preserve exact numbering and wording in "title" and "questionPrompt".
5. Carry the donor's detailed wording into "instruction" and "questionPrompt": if the guidance states what a response must contain, how it is scored, how long it may be, or what evidence it must cite, restate that requirement precisely on the affected item(s).

DETAILED GUIDELINES RULES FOR "requirements" (the compliance dossier the proposal writer must follow):
1. Extract 10-25 distinct, binding rules that govern how the application is written, scored, formatted, budgeted, and submitted. Skip generic funding priorities already captured in "components".
2. Capture EVERY stated evaluation/scoring criterion with its exact points, percentage, or weight, plus the evidence the reviewer will look for.
3. Capture mandatory content per section (required sub-headings, theories of change, workplans, annexes, indicator tables), page/word/character limits, anonymity rules, language and file-format rules, budget ceilings and eligible/ineligible cost rules, co-financing, and cross-cutting compliance obligations (safeguarding, gender, disability, environment, data protection).
4. Populate "appliesTo" with the exact headings, numbers, or field names the rule governs. Use an empty array ONLY when the rule applies to the entire application.
5. Never invent a requirement. Quote or closely paraphrase the donor's own wording and keep "sourceExcerpt" verbatim.
6. Number the requirements sequentially as GR-1, GR-2, GR-3, in the order they appear in the guidance.`;

  let responseText: string | undefined;
  let sources: Array<{ title: string; uri: string }> = [];
  let dedicatedTemplateSections: ProposalSection[] = [];
  let urlIngestionMeta: UrlIngestionMeta | undefined;
  let guidanceSourceText = '';
  let guidanceSourceType: GuidanceDossier['sourceType'] = 'manual';

  if (params.manualGuidanceText && params.manualGuidanceText.trim().length > 40 && !params.file) {
    const manualPrompt = `${instructions}\n\nDonor RFP / Guidance Text (Pasted Fallback):\n${params.manualGuidanceText.slice(0, 60000)}`;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: manualPrompt,
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Manual Guidance Analysis' }
      );
      responseText = res.text;
    } catch (err) {
      const groqText = await aiKeyManager.executeGroqFallback({
        systemInstruction: 'Return strictly a valid JSON object matching the requested schema.',
        prompt: manualPrompt,
        maxTokens: 5500,
      });
      if (!groqText) throw err;
      responseText = groqText;
    }
    urlIngestionMeta = {
      fetchStrategy: 'Manual RFP Text Paste',
      discoveredPdfUrls: [],
      fetchedAt: new Date().toISOString(),
      confidence: 0.9,
    };
    guidanceSourceType = 'manual';
    guidanceSourceText = params.manualGuidanceText.trim().slice(0, 60000);
  } else if (params.websiteUrl && !params.file) {
    const safeUrl = validateSafeExternalUrl(params.websiteUrl);
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: `${instructions}\n\nEvaluate this grant call website URL using URL context: ${safeUrl}`,
            config: {
              ...getFastThinkingConfig(model),
              tools: [{ urlContext: {} }],
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Grant Guidance URL Analysis' }
      );
      responseText = res.text;
      sources = extractGroundingSources(res);
      urlIngestionMeta = {
        fetchStrategy: 'Gemini URL Context',
        discoveredPdfUrls: [],
        fetchedAt: new Date().toISOString(),
        confidence: sources.length > 0 ? 0.9 : 0.78,
      };
      guidanceSourceType = 'url';
      // Best-effort capture of the full donor page so detailed rules stay available to the writer later.
      try {
        const page = await fetchPublicWebpageWithLinks(safeUrl);
        if (page.text.trim().length > 80) guidanceSourceText = page.text.trim().slice(0, 60000);
      } catch {
        guidanceSourceText = '';
      }
    } catch (err) {
      const fetched = await fetchPublicWebpageWithLinks(safeUrl);
      if (fetched.text.length > 80) {
        const fallbackPrompt = `${instructions}\n\nGrant Call URL: ${safeUrl}\nExtracted Webpage & Linked PDF Content:\n${fetched.text}`;
        try {
          const res = await executeGenAiWithResilience(
            (ai, model) =>
              ai.models.generateContent({
                model,
                contents: fallbackPrompt,
                config: {
                  ...getFastThinkingConfig(model),
                  responseMimeType: 'application/json',
                },
              }),
            { preferredModel: getGeminiFastModel(), operationName: 'Grant Guidance URL Fallback' }
          );
          responseText = res.text;
        } catch (innerErr) {
          const groqText = await aiKeyManager.executeGroqFallback({
            systemInstruction: 'Return strictly a valid JSON object matching the requested schema.',
            prompt: fallbackPrompt,
            maxTokens: 4500,
          });
          if (!groqText) throw innerErr;
          responseText = groqText;
        }
        sources = [
          { title: params.grantTitle || safeUrl, uri: safeUrl },
          ...fetched.discoveredPdfUrls.map((u, i) => ({ title: `Linked RFP PDF ${i + 1}`, uri: u })),
        ];
        urlIngestionMeta = {
          fetchStrategy: fetched.fetchStrategy,
          discoveredPdfUrls: fetched.discoveredPdfUrls,
          fetchedAt: new Date().toISOString(),
          confidence: fetched.discoveredPdfUrls.length > 0 ? 0.88 : 0.8,
        };
        guidanceSourceType = 'url';
        guidanceSourceText = fetched.text.trim().slice(0, 60000);
      } else {
        throw new Error(
          `Could not read public RFP page (${fetched.fetchStrategy}). If the donor portal requires login or blocks bots, paste the RFP text directly using the fallback recovery box or upload the RFP PDF.`
        );
      }
    }
  } else if (params.file) {
    guidanceSourceType = 'file';
    if (params.file.text.trim().length > 40) {
      guidanceSourceText = params.file.text.trim().slice(0, 60000);
    }
    const templateExtractionPromise = extractTemplateSectionsFromFile({
      file: params.file,
      fileName: params.fileName,
      grantTitle: params.grantTitle,
      donorName: params.donorName,
    });

    const guidanceAnalysisPromise = (async (): Promise<string | undefined> => {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (params.file!.mimeType === 'application/pdf' && params.file!.text.trim().length < 200) {
        parts.push({
          inlineData: { mimeType: 'application/pdf', data: params.file!.base64Data },
        });
        parts.push({ text: instructions });
      } else {
        parts.push({
          text: `${instructions}\n\nGrant Guidance / Application Template Document Content:\n${params.file!.text.slice(0, 60000)}`,
        });
      }
      try {
        const res = await executeGenAiWithResilience(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: { parts },
              config: {
                ...getFastThinkingConfig(model),
                responseMimeType: 'application/json',
              },
            }),
          { preferredModel: getGeminiModel(), operationName: 'Grant Guidance File Analysis' }
        );
        return res.text;
      } catch (err) {
        if (params.file!.text.trim().length > 40) {
          const groqText = await aiKeyManager.executeGroqFallback({
            systemInstruction: 'Return strictly a valid JSON object matching the requested schema.',
            prompt: `${instructions}\n\nGrant Guidance / Application Template Document Content:\n${params.file!.text.slice(0, 28000)}`,
            maxTokens: 5500,
          });
          if (groqText) return groqText;
        }
        return undefined;
      }
    })();

    const [extractedSecs, guidanceRaw] = await Promise.all([
      templateExtractionPromise,
      guidanceAnalysisPromise,
    ]);
    dedicatedTemplateSections = extractedSecs;
    responseText = guidanceRaw;
  } else {
    throw new Error('Provide a grant guidance file, RFP text, or a grant website URL to analyze.');
  }

  const parsed = safeJsonParse<{
    guidanceSummary?: string;
    guidanceHasBudgetSection?: boolean;
    eligibilityChecklist?: EligibilityCheckItem[];
    components?: Record<GrantComponentGroup['key'], string[]>;
    sections?: ExtractedSectionInput[];
    requirements?: RawGuidanceRequirement[];
  }>(responseText, {});

  const sourceCitationLabel = params.fileName
    ? params.fileName
    : params.websiteUrl
    ? params.websiteUrl
    : 'Manual Guidance Input';

  const compMeta: Record<GrantComponentGroup['key'], { label: string; description: string }> = {
    priorities: {
      label: 'Grant Priorities',
      description: 'Multi-select strategic priorities aligned to donor call.',
    },
    objectives: {
      label: 'Objectives',
      description: 'Multi-select primary project objectives.',
    },
    subObjectives: {
      label: 'Sub-Objectives',
      description: 'Multi-select operational sub-objectives.',
    },
    outcomes: {
      label: 'Outcomes',
      description: 'Multi-select measurable medium-term project outcomes.',
    },
    outputs: {
      label: 'Outputs',
      description: 'Multi-select tangible project deliverables.',
    },
    activities: {
      label: 'Activities',
      description: 'Multi-select core implementation activities.',
    },
    indicators: {
      label: 'Indicators',
      description: 'Multi-select SMART performance indicators.',
    },
    budgetCeilings: {
      label: 'Budget Ceilings',
      description: 'Multi-select financial caps, indirect limits, and category rules.',
    },
  };

  const grantComponents = {} as Record<GrantComponentGroup['key'], GrantComponentGroup>;
  (Object.keys(compMeta) as GrantComponentGroup['key'][]).forEach((key) => {
    const opts = parsed.components?.[key] ?? [];
    grantComponents[key] = {
      key,
      label: compMeta[key].label,
      description: compMeta[key].description,
      options: opts,
      selected: opts.slice(0, 2),
      customNotes: '',
      provenance: `Extracted from ${sourceCitationLabel}`,
      confidence: urlIngestionMeta?.confidence ?? (opts.length > 0 ? 0.88 : 0.5),
    };
  });

  const normalizedEligibility: EligibilityCheckItem[] = (parsed.eligibilityChecklist || []).map(
    (item, idx) => ({
      ...item,
      id: item.id || `elig-${idx + 1}`,
      confidence:
        typeof item.confidence === 'number'
          ? item.confidence
          : urlIngestionMeta?.confidence ?? 0.86,
      sourceCitation: item.sourceCitation || sourceCitationLabel,
    })
  );

  const normalizedFromGuidance = normalizeExtractedSections(
    Array.isArray(parsed.sections) ? parsed.sections : [],
    {
      sourceType: params.file ? 'guidance_file' : 'rfp_url',
      sourceName: sourceCitationLabel,
      sourceUri: params.websiteUrl,
    }
  );

  let sections: ProposalSection[] = [];
  if (dedicatedTemplateSections.length > 0) {
    sections = dedicatedTemplateSections;
  } else if (normalizedFromGuidance.length > 0) {
    sections = normalizedFromGuidance;
  } else if (params.file && params.file.text.trim().length > 20) {
    sections = parseTemplateStructureDeterministically(params.file.text).map((s, idx) => ({
      ...s,
      boundComponentKeys: inferComponentBindingsForSection(s),
      provenance: {
        sourceType: 'template_file',
        sourceName: sourceCitationLabel,
        locationRef: s.parentTitle || `Parsed Item #${idx + 1}`,
        rawExcerpt: (s.questionPrompt || s.title).slice(0, 220),
        confidence: 0.72,
        needsHumanReview: true,
      },
    }));
  }

  if (params.importKind === 'template' && sections.length === 0) {
    throw new Error(
      'No sections, fields, or questions requiring a response could be extracted from the imported grant template. Please upload a readable .docx, .pdf, .xlsx, or .txt grant application template.'
    );
  }

  if (sections.length === 0) {
    sections = [
      {
        id: 'sec-exec',
        title: '1. Executive Summary',
        instruction: 'Provide a concise overview of project purpose, funding ask, and donor alignment.',
        itemType: 'section',
        wordLimit: 400,
        mandatory: true,
        content: '',
        boundComponentKeys: ['priorities', 'objectives', 'budgetCeilings'],
      },
      {
        id: 'sec-need',
        title: '2. Needs Assessment & Context',
        instruction: 'Cite empirical evidence from your needs assessment and planned targeted areas.',
        itemType: 'section',
        wordLimit: 600,
        mandatory: true,
        content: '',
        boundComponentKeys: ['priorities', 'outcomes'],
      },
      {
        id: 'sec-design',
        title: '3. Project Objectives, Outputs & Activities',
        instruction: 'Map selected objectives, sub-objectives, outputs, and activities coherently.',
        itemType: 'section',
        wordLimit: 850,
        mandatory: true,
        content: '',
        boundComponentKeys: ['objectives', 'subObjectives', 'outcomes', 'outputs', 'activities'],
      },
      {
        id: 'sec-meal',
        title: '4. MEAL & Sustainability Framework',
        instruction: 'Integrate selected indicators, data collection cadence, and exit strategy.',
        itemType: 'section',
        wordLimit: 500,
        mandatory: true,
        content: '',
        boundComponentKeys: ['indicators', 'outcomes'],
      },
    ];
  }

  const parsedBudgetConstraints = parseBudgetConstraints(
    grantComponents.budgetCeilings.selected,
    grantComponents.budgetCeilings.customNotes
  );
  const needsConfirmationReview = sections.some((s) => s.provenance?.needsHumanReview);

  const extractedTemplateFields = sections.map((sec) => ({
    id: sec.id,
    title: sec.title,
    question: sec.questionPrompt || sec.instruction,
    instruction: sec.instruction,
    wordLimit: sec.wordLimit,
    charLimit: sec.charLimit,
    mandatory: sec.mandatory,
    itemType: sec.itemType,
    parentTitle: sec.parentTitle,
  }));

  let rawRequirementSeeds: RawGuidanceRequirement[] = Array.isArray(parsed.requirements)
    ? parsed.requirements
    : [];
  // Only run the focused pass when the main analysis did not already return usable rules
  // (long documents can truncate its JSON). This keeps free-tier rate limits workable.
  if (rawRequirementSeeds.length < 5 && guidanceSourceText.trim().length > 200) {
    const dedicatedRequirements = await extractGuidanceRequirementsFromText({
      grantTitle: params.grantTitle,
      donorName: params.donorName,
      guidanceText: guidanceSourceText,
    });
    if (dedicatedRequirements.length > 0) rawRequirementSeeds = dedicatedRequirements;
  }

  const validGuidanceCategories = new Set<GuidanceRequirementCategory>(GUIDANCE_CATEGORY_ORDER);
  const seenRequirementKeys = new Set<string>();
  const guidanceRequirements: GuidanceRequirement[] = [];
  for (const raw of rawRequirementSeeds) {
    const requirementText = typeof raw?.requirement === 'string' ? raw.requirement.trim() : '';
    if (requirementText.length < 8) continue;
    const dedupeKey = requirementText.toLowerCase().replace(/\s+/g, ' ');
    if (seenRequirementKeys.has(dedupeKey)) continue;
    seenRequirementKeys.add(dedupeKey);

    const rawCategory = typeof raw.category === 'string' ? raw.category.trim().toLowerCase() : '';
    const category = validGuidanceCategories.has(rawCategory as GuidanceRequirementCategory)
      ? (rawCategory as GuidanceRequirementCategory)
      : 'content';
    const appliesTo = Array.isArray(raw.appliesTo)
      ? raw.appliesTo.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [];
    const weight = typeof raw.weight === 'string' ? raw.weight.trim().slice(0, 40) : '';
    const sourceExcerpt =
      typeof raw.sourceExcerpt === 'string' ? raw.sourceExcerpt.trim().slice(0, 300) : '';

    guidanceRequirements.push({
      id: `GR-${guidanceRequirements.length + 1}`,
      category,
      requirement: requirementText.slice(0, 600),
      appliesTo: appliesTo.length > 0 ? appliesTo : undefined,
      weight: weight || undefined,
      sourceExcerpt: sourceExcerpt || undefined,
    });
  }

  const guidanceDossier: GuidanceDossier | undefined =
    guidanceRequirements.length > 0 || guidanceSourceText.trim().length > 0
      ? {
          sourceLabel: sourceCitationLabel,
          sourceType: guidanceSourceType,
          importedAt: new Date().toISOString(),
          sourceText: guidanceSourceText.trim(),
          sourceCharCount: guidanceSourceText.trim().length,
          requirements: guidanceRequirements,
        }
      : undefined;

  return {
    guidanceSummary:
      parsed.guidanceSummary ||
      `Analyzed grant template/guidance for ${params.grantTitle}. Extracted ${sections.length} writable items ready for drafting.`,
    guidanceHasBudgetSection: Boolean(parsed.guidanceHasBudgetSection),
    eligibilityChecklist: normalizedEligibility,
    guidanceDossier,
    grantComponents,
    sections,
    extractedTemplateFields,
    parsedBudgetConstraints,
    needsConfirmationReview,
    urlIngestionMeta,
    sources,
  };
}

/**
 * Builds the drafting prompt for one batch of writable items. The imported donor guidelines are
 * injected as a binding compliance dossier and each item carries only the requirements that govern
 * it, so every section, subsection, field, subfield, question, and sub-question is written against
 * the donor's detailed rules rather than the short guidance summary alone.
 */
export function buildSectionWritePrompt(params: {
  mode: 'generate' | 'improve';
  application: GrantApplicationWorkspace;
  orgProfile: OrganizationProfile;
  sections: ProposalSection[];
}): string {
  const { mode, application, orgProfile, sections } = params;

  const selectedComponentsSummary = Object.values(application.grantComponents).map((g) => ({
    key: g.key,
    component: g.label,
    selectedItems: g.selected,
    notes: g.customNotes,
  }));

  const activeCeilings = parseBudgetConstraints(
    application.grantComponents?.budgetCeilings?.selected || [],
    application.grantComponents?.budgetCeilings?.customNotes || ''
  );

  const lockedSections = application.sections.filter((s) => s.lockedAgainstAi);
  const lockedContextText =
    lockedSections.length > 0
      ? lockedSections
          .map((s) => `- [LOCKED] ${s.title}: ${s.content.slice(0, 600)}`)
          .join('\n')
      : 'None.';

  const referenceDocsSummary =
    application.referenceDocuments && application.referenceDocuments.length > 0
      ? application.referenceDocuments
          .map(
            (doc) =>
              `### Reference File: ${doc.fileName} (${doc.fileType.toUpperCase()}, ${doc.wordCount} words)\n${doc.extractedText.slice(0, 6000)}`
          )
          .join('\n\n')
          .slice(0, 18000)
      : 'None uploaded.';

  const guidanceDirectives = buildGuidanceDirectiveBlock(application.guidanceDossier, {
    maxSourceChars: 20000,
  });

  const baseContext = `Application Metadata:
- Grant Title: ${application.grantTitle}
- Donor: ${application.donorName}
- Guidance Summary: ${application.guidanceSummary}
- Needs Assessment: ${application.needsAssessmentText.slice(0, 6000)}
- Planned Targeted Areas: ${application.plannedTargetedAreas.join(', ')}
- Primary Target Area Info: ${application.primaryTargetInfo.slice(0, 3000)}
- Organization Profile: ${orgProfile.organizationName} (${orgProfile.organizationType}), HQ: ${orgProfile.headquartersCountry}, Registered: ${orgProfile.legallyRegistered}, Registration #: ${orgProfile.registrationNumber}, Annual Budget: ${orgProfile.annualBudget}, Team: ${orgProfile.teamSize}
- Organization Track Record: ${JSON.stringify(orgProfile.pastFundingAndKeyResults)}
- Saved Grant Components: ${JSON.stringify(selectedComponentsSummary, null, 2)}
- Hard Budget Ceilings & Constraints (MUST NEVER VIOLATE): ${JSON.stringify(activeCeilings)}
- Human-Locked Approved Commitments (Stay strictly consistent with these figures/commitments):
${lockedContextText}

Uploaded Supporting Reference Documents (Extracted DOCX/PDF Text):
${referenceDocsSummary}

${guidanceDirectives}`;

  return `You are a lead international NGO grant proposal writer.
Task: ${
    mode === 'improve'
      ? 'REWRITE AND COHERENTLY IMPROVE ALL ITEMS below so they reflect all latest updates in the Needs Assessment, Planned Targeted Areas, Primary Target Info, Uploaded Reference Documents, Eligibility Notes, Saved Grant Components, and the imported donor guidelines dossier.'
      : 'GENERATE comprehensive, precise, donor-aligned responses for EVERY item below.'
  }

CRITICAL REQUIREMENTS:
- Return a response object for EVERY SINGLE item id in the list below.
- DONOR GUIDELINES ARE BINDING: the imported guidelines dossier above is the authoritative source for how each answer is judged. Every response MUST comply with the numbered requirements [GR-…] that apply to its item and with the verbatim donor guidance. If a donor rule conflicts with general grant-writing practice, the donor rule wins.
- For EVERY item, satisfy that item's "applicableRequirements": explicitly cover each scoring/evaluation dimension it names, in the donor's own wording and scoring order, and supply the evidence the reviewer will look for.
- Allocate depth by donor evaluation weight: higher-weighted criteria and sections receive the fullest, most specific treatment.
- Reproduce donor-mandated headings, label names, indicator formats, annex references, and terminology exactly; obey formatting, page/word/character, anonymity, language, and file-format rules stated in the dossier.
- Respect each item's boundDrivers (specific selected Grant Priorities, Objectives, Indicators, and Budget Ceilings assigned to that item) and weave them explicitly into the answer.
- Strictly enforce Hard Budget Ceilings (financial caps, indirect % caps, disallowed costs) in all financial figures and narratives.
- ANTI-HALLUCINATION GUARDRAIL: Ground claims in the Needs Assessment, Planned Targeted Areas (${application.plannedTargetedAreas.join(', ')}), Primary Target Area Info, Uploaded Documents, and Organization Profile track record. NEVER invent statistics, partner MoUs, or beneficiary counts; if a required quantitative figure is missing, write [VERIFY METRIC: brief description] inline.
- Never quote the guidelines, cite requirement IDs, or mention the dossier inside the answer text: every response must read as submission-ready proposal prose.
- For itemType="table", format "content" as clean pipe-delimited Markdown table rows matching the item's tableColumns.
- Respect each item's wordLimit (and charLimit if provided) strictly without exceeding it.

${baseContext}

Items to write (return JSON array of { "id": string, "content": string }):
${JSON.stringify(
  sections.map((s) => {
    const boundKeys = inferComponentBindingsForSection(s);
    const boundDrivers = boundKeys.reduce<Record<string, string[]>>((acc, key) => {
      const grp = application.grantComponents[key];
      if (grp && grp.selected.length > 0) acc[grp.label] = grp.selected;
      return acc;
    }, {});
    const applicableRequirements = selectGuidanceRequirementsForSection(
      application.guidanceDossier,
      s
    ).map((req) => ({
      id: req.id,
      category: req.category,
      requirement: req.requirement,
      weight: req.weight,
      donorText: req.sourceExcerpt,
    }));
    return {
      id: s.id,
      itemType: s.itemType || 'section',
      parentTitle: s.parentTitle || '',
      title: s.title,
      questionPrompt: s.questionPrompt || '',
      instruction: s.instruction,
      scoringCriteria: s.scoringCriteria || '',
      maxPoints: s.maxPoints ?? null,
      conditionalLogic: s.conditionalLogic || '',
      tableColumns: s.tableColumns || null,
      boundDrivers,
      applicableRequirements,
      wordLimit: s.wordLimit,
      charLimit: s.charLimit ?? null,
      existingDraft: mode === 'improve' ? s.content : '',
    };
  }),
  null,
  2
)}`;
}

export async function generateOrImproveProposal(params: {
  mode: 'generate' | 'improve';
  application: GrantApplicationWorkspace;
  orgProfile: OrganizationProfile;
  targetSectionId?: string;
}): Promise<ProposalSection[]> {
  const { application, orgProfile, targetSectionId } = params;

  const sectionsToWrite = application.sections.filter((sec) => {
    if (sec.lockedAgainstAi) return false;
    if (targetSectionId) return sec.id === targetSectionId;
    return true;
  });

  if (sectionsToWrite.length === 0) {
    return application.sections;
  }

  const writeBatch = async (batch: ProposalSection[]): Promise<Array<{ id: string; content: string }>> => {
    const prompt = buildSectionWritePrompt({
      mode: params.mode,
      application,
      orgProfile,
      sections: batch,
    });

    let rawText: string | undefined;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                  required: ['id', 'content'],
                },
              },
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Proposal Drafting' }
      );
      rawText = res.text;
    } catch (err) {
      const groqText = await aiKeyManager.executeGroqFallback({
        systemInstruction: 'Return strictly a JSON array of objects with "id" and "content" keys.',
        prompt,
        maxTokens: 6000,
      });
      if (!groqText) throw err;
      rawText = groqText;
    }

    return safeJsonParse<Array<{ id: string; content: string }>>(rawText, []);
  };

  const BATCH_SIZE = 8;
  const batches: ProposalSection[][] = [];
  for (let i = 0; i < sectionsToWrite.length; i += BATCH_SIZE) {
    batches.push(sectionsToWrite.slice(i, i + BATCH_SIZE));
  }

  // Sequential batches: parallel drafting bursts exceed low-tier Gemini requests-per-minute limits
  // and would drop sections with 429s.
  const batchResults: Array<Array<{ id: string; content: string }>> = [];
  for (const batch of batches) {
    batchResults.push(await writeBatch(batch));
  }
  const generated = batchResults.flat();
  const map = new Map(generated.map((g) => [g.id, g.content]));

  return application.sections.map((sec) => {
    if (sec.lockedAgainstAi || (targetSectionId && sec.id !== targetSectionId)) {
      return sec;
    }
    const nextContent = map.get(sec.id);
    if (!nextContent) return sec;

    // Parse pipe table into tableRows when itemType === 'table'
    let nextTableRows = sec.tableRows;
    if (sec.itemType === 'table' && sec.tableColumns && sec.tableColumns.length > 0) {
      const lines = nextContent
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith('|') && l.endsWith('|'));
      const dataLines = lines
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim())
        )
        .filter((cols) => !cols.every((c) => /^[-:\s]+$/.test(c)))
        .slice(1);
      if (dataLines.length > 0) {
        nextTableRows = dataLines.map((cols) =>
          Object.fromEntries(sec.tableColumns!.map((col, idx) => [col, cols[idx] || '']))
        );
      }
    }

    return {
      ...sec,
      lastAiDraftSnapshot: sec.content.trim() ? sec.content : sec.lastAiDraftSnapshot,
      content: nextContent,
      tableRows: nextTableRows,
    };
  });
}

export async function prepareBudgetFromUploadedTemplate(params: {
  file: ParsedUploadedFile;
  application: GrantApplicationWorkspace;
}): Promise<BudgetSheet[]> {
  const ceilings = params.application.grantComponents.budgetCeilings.selected;
  const activities = params.application.grantComponents.activities.selected;

  const excelContext = params.file.excelSheets
    ? `Uploaded Excel Workbook has EXACTLY ${params.file.excelSheets.length} sheet(s): ${params.file.excelSheets
        .map((s) => `"${s.name}" (Columns: ${s.columns.join(', ')})`)
        .join('; ')}.`
    : 'Uploaded Word/PDF budget template.';

  const budgetGuidance = buildGuidanceDirectiveBlock(params.application.guidanceDossier, {
    maxSourceChars: 8000,
  });

  const prompt = `You are an NGO grant finance director preparing a donor-compliant budget from an imported template.
${excelContext}
CRITICAL RULE:
- Preserve the EXACT number of sheets, exact sheet names, exact column headers, and exact structural divisions from the uploaded budget template!
- Populate realistic, mathematically consistent numeric unit costs and totals aligned with:
  - Grant: ${params.application.grantTitle}
  - Budget Ceilings: ${ceilings.join(' | ')}
  - Activities: ${activities.join(' | ')}
  - Proposal Summary: ${params.application.sections.map((s) => s.content.slice(0, 250)).join(' ')}

DONOR BUDGET & FINANCIAL GUIDELINES (BINDING — every cost line, rate, category, and total must comply):
${budgetGuidance}

Uploaded Template Content:
${params.file.text.slice(0, 22000)}

Return JSON array of sheets:
[
  {
    "name": "Exact Sheet Name",
    "divisions": ["Division 1", "Division 2"],
    "columns": ["Col1", "Col2", ...],
    "rows": [ { "Col1": "Value", "Col2": 1000 } ]
  }
]`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (params.file.mimeType === 'application/pdf' && params.file.text.trim().length < 200) {
    parts.push({ inlineData: { mimeType: 'application/pdf', data: params.file.base64Data } });
  }
  parts.push({ text: prompt });

  let budgetRawText: string | undefined;
  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        }),
      { preferredModel: getGeminiModel(), operationName: 'Budget Preparation' }
    );
    budgetRawText = res.text;
  } catch (err) {
    const groqText = await aiKeyManager.executeGroqFallback({
      systemInstruction: 'Return strictly a JSON array of budget sheets.',
      prompt,
      maxTokens: 4500,
    });
    if (!groqText) throw err;
    budgetRawText = groqText;
  }

  const parsed = safeJsonParse<BudgetSheet[]>(budgetRawText, []);
  if (parsed.length > 0) {
    // Enforce exact sheet count & names if Excel was uploaded
    if (params.file.excelSheets && params.file.excelSheets.length > 0) {
      return params.file.excelSheets.map((orig, idx) => {
        const aiSheet = parsed[idx] || parsed.find((p) => p.name === orig.name);
        return {
          name: orig.name,
          divisions: aiSheet?.divisions || orig.divisions,
          columns: orig.columns.length > 0 ? orig.columns : aiSheet?.columns || ['Item', 'Cost'],
          rows: aiSheet?.rows && aiSheet.rows.length > 0 ? aiSheet.rows : orig.rows,
        };
      });
    }
    return parsed;
  }

  return params.file.excelSheets || params.application.budgetSheets;
}

export async function generateProjectFrameworkArtifact(params: {
  kind: 'meal_plan' | 'meal_tool' | 'logframe' | 'implementation_plan' | 'reporting_template';
  subType?: string;
  application: GrantApplicationWorkspace;
  orgProfile: OrganizationProfile;
}): Promise<{
  markdown?: string;
  mealPlanKpis?: MealKpiRow[];
  logframeRows?: GrantApplicationWorkspace['logframeRows'];
  ipttRows?: IpttRow[];
  implementationPlanRows?: GrantApplicationWorkspace['implementationPlanRows'];
}> {
  const { application, orgProfile } = params;
  const proposalText = application.sections.map((s) => `## ${s.title}\n${s.content}`).join('\n\n');
  const referenceDocsText =
    application.referenceDocuments && application.referenceDocuments.length > 0
      ? application.referenceDocuments
          .map((d) => `### ${d.fileName}\n${d.extractedText.slice(0, 2500)}`)
          .join('\n\n')
      : 'None';

  const contextBlock = `Grant: ${application.grantTitle} (${application.donorName})
Organization: ${orgProfile.organizationName} (Team size: ${orgProfile.teamSize}, Annual Budget: ${orgProfile.annualBudget})
Guidance Summary: ${application.guidanceSummary}
Target Areas: ${application.plannedTargetedAreas.join(', ')}
Primary Target Info: ${application.primaryTargetInfo}
Needs Assessment Evidence: ${application.needsAssessmentText.slice(0, 3000)}
Selected Priorities: ${application.grantComponents.priorities.selected.join(' | ')}
Selected Objectives: ${application.grantComponents.objectives.selected.join(' | ')}
Selected Sub-Objectives: ${application.grantComponents.subObjectives.selected.join(' | ')}
Selected Outcomes: ${application.grantComponents.outcomes.selected.join(' | ')}
Selected Outputs: ${application.grantComponents.outputs.selected.join(' | ')}
Selected Activities: ${application.grantComponents.activities.selected.join(' | ')}
Selected Indicators: ${application.grantComponents.indicators.selected.join(' | ')}
Budget Ceilings: ${application.grantComponents.budgetCeilings.selected.join(' | ')}

Donor Guidelines & Evaluation Requirements (binding):
${buildGuidanceDirectiveBlock(application.guidanceDossier, { maxSourceChars: 8000 })}

Reference Documents:
${referenceDocsText}

Generated Project Proposal Sections:
${proposalText.slice(0, 14000)}`;

  if (params.kind === 'meal_plan') {
    interface StructuredMealPlan {
      executiveOverview: string;
      mealObjectives: string[];
      kpis: MealKpiRow[];
      dataCollectionCadence: string;
      dataQualityAssurance: string;
      accountabilityAndLearning: string;
      rolesAndBudget: string;
    }

    const mealPrompt = `You are a senior international NGO MEAL (Monitoring, Evaluation, Accountability, and Learning) Architect.
Create a comprehensive, donor-ready Project MEAL Plan grounded directly in the current project proposal data below.

Requirements:
1. Synthesize the exact objectives, outcomes, outputs, activities, targeted geographies, needs assessment baselines, and donor indicators from the proposal.
2. Produce 8 to 14 specific, SMART Key Performance Indicators (KPIs) across Goal, Outcome, Output, and Process / Activity levels.
3. For EVERY KPI, provide realistic baseline values (derived from the Needs Assessment where available), clear numeric targets, exact data sources, field collection methods/tools (e.g., KoboToolbox Household Survey, IoT Pump Telemetry, Clinic Registers, FGD), explicit data collection frequency (e.g., Monthly, Quarterly, Semi-Annual, Baseline & Endline, Continuous), disaggregation dimensions (e.g., Sex, Age, Disability, Ward), and responsible staff role.
4. Provide actionable Data Quality Assurance (DQA), CHS-aligned Community Feedback & Accountability mechanisms (CFRM), Learning & Adaptive Management cadence, and MEAL staffing/budget guidance.

${contextBlock}`;

    let mealRawText: string | undefined;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: mealPrompt,
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  executiveOverview: { type: Type.STRING },
                  mealObjectives: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  kpis: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        kpiCode: { type: Type.STRING },
                        level: { type: Type.STRING },
                        kpiName: { type: Type.STRING },
                        definition: { type: Type.STRING },
                        baseline: { type: Type.STRING },
                        target: { type: Type.STRING },
                        dataSource: { type: Type.STRING },
                        collectionMethod: { type: Type.STRING },
                        collectionFrequency: { type: Type.STRING },
                        disaggregation: { type: Type.STRING },
                        responsibleRole: { type: Type.STRING },
                      },
                      required: [
                        'kpiCode',
                        'level',
                        'kpiName',
                        'definition',
                        'baseline',
                        'target',
                        'dataSource',
                        'collectionMethod',
                        'collectionFrequency',
                        'disaggregation',
                        'responsibleRole',
                      ],
                    },
                  },
                  dataCollectionCadence: { type: Type.STRING },
                  dataQualityAssurance: { type: Type.STRING },
                  accountabilityAndLearning: { type: Type.STRING },
                  rolesAndBudget: { type: Type.STRING },
                },
                required: [
                  'executiveOverview',
                  'mealObjectives',
                  'kpis',
                  'dataCollectionCadence',
                  'dataQualityAssurance',
                  'accountabilityAndLearning',
                  'rolesAndBudget',
                ],
              },
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'MEAL Plan Generation' }
      );
      mealRawText = res.text;
    } catch (err) {
      const groqText = await aiKeyManager.executeGroqFallback({
        systemInstruction:
          'Return strictly valid JSON with keys: executiveOverview, mealObjectives (string[]), kpis (array of {kpiCode, level, kpiName, definition, baseline, target, dataSource, collectionMethod, collectionFrequency, disaggregation, responsibleRole}), dataCollectionCadence, dataQualityAssurance, accountabilityAndLearning, rolesAndBudget.',
        prompt: mealPrompt,
        maxTokens: 5000,
      });
      if (!groqText) throw err;
      mealRawText = groqText;
    }

    const parsed = safeJsonParse<StructuredMealPlan | null>(mealRawText, null);
    if (parsed && Array.isArray(parsed.kpis) && parsed.kpis.length > 0) {
      const objectivesBlock = (parsed.mealObjectives || [])
        .map((obj, idx) => `${idx + 1}. ${obj}`)
        .join('\n');

      const compiledMarkdown = [
        `MEAL Plan — ${application.grantTitle} (${application.donorName})`,
        '',
        '1. MEAL Executive Overview & Scope',
        parsed.executiveOverview,
        '',
        '2. Core MEAL Objectives',
        objectivesBlock,
        '',
        '3. Data Collection Cadence & Evaluation Schedule',
        parsed.dataCollectionCadence,
        '',
        '4. Data Quality Assurance (DQA) & Verification Protocols',
        parsed.dataQualityAssurance,
        '',
        '5. Accountability, Safeguarding & Learning Cadence (CHS-Aligned)',
        parsed.accountabilityAndLearning,
        '',
        '6. MEAL Roles, Responsibilities & Dedicated Budget Allocation',
        parsed.rolesAndBudget,
      ]
        .filter(Boolean)
        .join('\n');

      return {
        markdown: compiledMarkdown,
        mealPlanKpis: parsed.kpis,
      };
    }

    throw new Error('Failed to generate structured MEAL plan and KPIs. Please retry.');
  }

  if (params.kind === 'logframe') {
    const logframePrompt = `Based on the project proposal below, generate strictly valid JSON:
1) A complete donor-grade Logical Framework ("logframeRows": array of { level, narrative, indicators, meansOfVerification, assumptions }) covering Goal, Purpose/Outcome, Outputs, and Key Activities.
2) A complete Indicator Project Tracking Table ("ipttRows": array of { indicatorId, level, indicatorStatement, baseline, target, q1, q2, q3, q4, totalAchieved, percentProgress, dataSource, frequency, responsible }) suitable for direct Excel export.

${contextBlock}`;
    let logframeRaw: string | undefined;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: logframePrompt,
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Logframe & IPTT Generation' }
      );
      logframeRaw = res.text;
    } catch (err) {
      const groqText = await aiKeyManager.executeGroqFallback({
        systemInstruction: 'Return strictly valid JSON with keys "logframeRows" and "ipttRows".',
        prompt: logframePrompt,
        maxTokens: 5000,
      });
      if (!groqText) throw err;
      logframeRaw = groqText;
    }
    return safeJsonParse(logframeRaw, { logframeRows: [], ipttRows: [] });
  }

  if (params.kind === 'implementation_plan') {
    const implPrompt = `Based on the project proposal below, generate a structured Project Implementation Plan (workplan) as JSON:
{ "implementationPlanRows": [ { "activity": "...", "timeline": "M1 – M4", "lead": "Role", "milestone": "...", "deliverable": "..." } ] }
Include 10-14 phased rows covering mobilization, baseline, core technical delivery, monitoring, and closeout.

${contextBlock}`;
    let implRaw: string | undefined;
    try {
      const res = await executeGenAiWithResilience(
        (ai, model) =>
          ai.models.generateContent({
            model,
            contents: implPrompt,
            config: {
              ...getFastThinkingConfig(model),
              responseMimeType: 'application/json',
            },
          }),
        { preferredModel: getGeminiModel(), operationName: 'Implementation Plan Generation' }
      );
      implRaw = res.text;
    } catch (err) {
      const groqText = await aiKeyManager.executeGroqFallback({
        systemInstruction: 'Return strictly valid JSON with key "implementationPlanRows".',
        prompt: implPrompt,
        maxTokens: 4000,
      });
      if (!groqText) throw err;
      implRaw = groqText;
    }
    return safeJsonParse(implRaw, { implementationPlanRows: [] });
  }

  let taskDescription = '';
  if (params.kind === 'meal_tool') {
    taskDescription = `Generate a field-ready MEAL Data Collection Tool specifically for: "${params.subType || 'Household Survey Questionnaire'}" in clean Markdown with coded question IDs, response options, skip logic notes, enumerator instructions, and informed consent script grounded in the project proposal.`;
  } else if (params.kind === 'reporting_template') {
    taskDescription = `Generate a donor-ready Project Reporting Template specifically for: "${params.subType || 'Donor Narrative Progress Report'}" in clean Markdown with structured sections, guidance prompts, indicator variance table placeholders, and financial narrative checkboxes aligned to ${application.donorName}.`;
  }

  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: `${taskDescription}\n\n${contextBlock}`,
          config: getFastThinkingConfig(model),
        }),
      { preferredModel: getGeminiModel(), operationName: 'MEAL Tool / Reporting Template' }
    );
    return { markdown: res.text || '' };
  } catch (err) {
    const groqText = await aiKeyManager.executeGroqFallback({
      prompt: `${taskDescription}\n\n${contextBlock}`,
      maxTokens: 4500,
    });
    if (!groqText) throw err;
    return { markdown: groqText };
  }
}

// Free-tier Gemini keys can have zero Google Search grounding quota, so every
// grounded call fails with a 429. Remember that briefly and route later calls
// straight to the configured web search backends instead of paying the latency.
let googleGroundingBlockedUntil = 0;
const GOOGLE_GROUNDING_COOLDOWN_MS = 30 * 60 * 1000;

export function isGoogleGroundingBlocked(): boolean {
  return Date.now() < googleGroundingBlockedUntil;
}

function noteGroundingQuotaFailure(err: unknown): void {
  if (isRateLimitOrQuotaError(err)) {
    googleGroundingBlockedUntil = Date.now() + GOOGLE_GROUNDING_COOLDOWN_MS;
  }
}

/** Builds a citable brief directly from retrieved sources when no model is available. */
function buildSourceDigestMarkdown(
  topic: string,
  sources: Array<{ title: string; uri: string }>
): string {
  const sourceLines = sources.map((source, idx) => `- [${idx + 1}] ${source.title} (${source.uri})`);
  return [
    `# Live source digest: ${topic}`,
    '## Executive summary',
    `Live web search returned ${sources.length} source(s) for this topic. The AI synthesis step was unavailable (Gemini quota), so this digest lists the retrieved sources verbatim for manual review.`,
    '## Key findings',
    ...sourceLines.slice(0, 6),
    '## Retrieved sources',
    ...sourceLines,
    '## Risks and considerations',
    '- These are unsummarized search results; verify dates, figures, and eligibility directly on each source before relying on them.',
    '## Recommended next steps',
    '- Open each source, note the funding priorities or deadlines that apply, and retry the deep research brief when the Gemini quota resets.',
  ].join('\n');
}

export async function searchGrantsFromInternet(params: {
  query: string;
  focusAreas: string[];
  regions: string[];
  funderTypes?: string[];
  grantSizes?: string[];
  deadlines?: string[];
  orgProfile: OrganizationProfile;
}): Promise<{
  funders: FunderOrOpportunityItem[];
  opportunities: FunderOrOpportunityItem[];
  items: FunderOrOpportunityItem[];
  sources: Array<{ title: string; uri: string }>;
  methodsUsed: string[];
}> {
  const focusLabel = params.focusAreas.length > 0 ? params.focusAreas.join(', ') : params.orgProfile.sectors.join(', ');
  const regionLabel = params.regions.length > 0 ? params.regions.join(', ') : params.orgProfile.regions.join(', ');
  const searchPrompt = `Search the internet for active or upcoming NGO grant funding calls, foundation RFPs, and institutional grants matching:
Query: "${params.query || 'NGO humanitarian and development grants'}"
Focus Areas: ${focusLabel}
Target Regions: ${regionLabel}

Return strictly valid JSON:
{
  "opportunities": [
    {
      "name": "Grant Call Title",
      "funderName": "Foundation or Agency Name",
      "funderType": "Private Foundation" | "Bilateral Agency" | "Multilateral / UN" | "Corporate Foundation" | "Community Foundation" | "Pooled Humanitarian Fund",
      "location": "City / Country",
      "regions": ["matching region from: ${CANONICAL_REGIONS.join(', ')}"],
      "focusAreas": ["matching focus from: ${CANONICAL_FOCUS_AREAS.join(', ')}"],
      "minGrant": 50000,
      "maxGrant": 500000,
      "deadlineLabel": "DD/MM/YYYY or Rolling",
      "websiteUrl": "https://...",
      "summary": "2-sentence summary of eligibility and funding call scope"
    }
  ]
}
Provide 5-8 real, verifiable funding opportunities found on the web.`;

  let rawText: string | undefined;
  let sources: Array<{ title: string; uri: string }> = [];
  let methodsUsed: string[] = ['Google Search Grounding'];

  try {
    if (isGoogleGroundingBlocked()) {
      throw new Error('Google Search grounding is cooling down after a quota error.');
    }
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: searchPrompt,
          config: {
            ...getFastThinkingConfig(model),
            tools: [{ googleSearch: {} }],
          },
        }),
      { preferredModel: getGeminiModel(), operationName: 'Live Internet Grant Search' }
    );
    rawText = res.text;
    sources = extractGroundingSources(res);
  } catch (err) {
    noteGroundingQuotaFailure(err);
    const searchQuery = `${params.query || 'NGO grant funding opportunities'} ${focusLabel} ${regionLabel}`.trim();
    // Fallback 1: Tavily Web Search
    const tavilyRes = await tavilySearch({
      query: searchQuery,
      maxResults: 8,
      searchDepth: 'advanced',
    });

    let webSnippets = '';
    if (tavilyRes.results.length > 0) {
      methodsUsed = ['Tavily Web Search'];
      sources = tavilyRes.results.map((r) => ({ title: r.title, uri: r.url }));
      webSnippets = tavilyRes.results
        .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.content.slice(0, 500)}`)
        .join('\n\n');
    } else {
      // Fallback 2: Firecrawl Web Search
      const fcResults = await firecrawlSearch({
        query: searchQuery,
        limit: 8,
      });
      if (fcResults.length > 0) {
        methodsUsed = ['Firecrawl Web Search'];
        sources = fcResults.map((r) => ({ title: r.title, uri: r.url }));
        webSnippets = fcResults
          .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.description}`)
          .join('\n\n');
      }
    }

    // Fallback 3: keyless public web search (Bing News RSS + Google News + Wikipedia).
    if (!webSnippets) {
      const publicResults = await publicWebSearch({ query: searchQuery, maxResults: 8 });
      if (publicResults.length > 0) {
        methodsUsed = ['Live Web Search (keyless)'];
        sources = publicResults.map((r) => ({ title: r.title, uri: r.url }));
        webSnippets = publicResults
          .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.snippet}`)
          .join('\n\n');
      }
    }

    if (webSnippets) {
      const synthPrompt = `${searchPrompt}\n\nSynthesize ONLY from these retrieved live search results:\n${webSnippets}`;
      try {
        const parseRes = await executeGenAiWithResilience(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: synthPrompt,
              config: {
                ...getFastThinkingConfig(model),
                responseMimeType: 'application/json',
              },
            }),
          {
            preferredModel: getGeminiFastModel(),
            operationName: 'Web Grant Search Formatting',
            allowGroqCooldownBypass: true,
          }
        );
        rawText = parseRes.text;
      } catch (innerErr) {
        const groqText = await aiKeyManager.executeGroqFallback({
          systemInstruction: 'Return strictly valid JSON with key "opportunities".',
          prompt: synthPrompt,
          maxTokens: 3500,
        });
        if (groqText) {
          rawText = groqText;
        } else {
          // No model is available (quota exhausted). Return the retrieved results
          // as grant rows so the feature still surfaces real, linked opportunities.
          rawText = JSON.stringify({
            opportunities: sources.slice(0, 8).map((s) => ({
              name: s.title.replace(/\s[-–—]\s[^-–—]{2,60}$/, '').trim() || s.title,
              funderName: s.title.split(/[-|–:]/)[1]?.trim() || 'Institutional Funder',
              funderType: 'Private Foundation',
              location: params.regions.length > 0 ? params.regions.join(', ') : 'Global',
              regions: params.regions.length > 0 ? params.regions : params.orgProfile.regions,
              focusAreas:
                params.focusAreas.length > 0 ? params.focusAreas : params.orgProfile.sectors,
              deadlineLabel: 'Rolling / See source',
              websiteUrl: s.uri,
              summary: `Live web result: ${s.title}. Open the source to confirm eligibility, deadline, and award range.`,
            })),
          });
          methodsUsed = [...methodsUsed, 'Unverified result list'];
        }
      }
    } else {
      throw err;
    }
  }

  type ParsedOpportunityShape = {
    name?: string;
    funderName?: string;
    funderType?: string;
    location?: string;
    regions?: string[];
    focusAreas?: string[];
    minGrant?: number;
    maxGrant?: number;
    deadlineLabel?: string;
    websiteUrl?: string;
    summary?: string;
  };

  const parsed = safeJsonParse<
    { opportunities?: ParsedOpportunityShape[] } | ParsedOpportunityShape[]
  >(rawText, { opportunities: [] });

  const parsedOpportunities: ParsedOpportunityShape[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.opportunities)
    ? parsed.opportunities
    : [];

  const normalizedOpportunities: ParsedOpportunityShape[] =
    parsedOpportunities.length > 0
      ? parsedOpportunities
      : sources.map(
          (s): ParsedOpportunityShape => ({
            name: s.title,
            funderName: s.title.split(/[-|–:]/)[0]?.trim() || 'Institutional Funder',
            websiteUrl: s.uri,
            summary: `Live grant funding result retrieved from web search: ${s.title}`,
          })
        );

  let opportunities: FunderOrOpportunityItem[] = normalizedOpportunities.map((o, idx) => {
    const minGrant = Number(o.minGrant) || 50000;
    const maxGrant = Number(o.maxGrant) || 500000;
    return {
      id: `web-opp-${Date.now()}-${idx}`,
      kind: 'opportunity',
      ein: 'Web-Discovered',
      name: o.name || 'Web Funding Call',
      funderName: o.funderName || 'Institutional Funder',
      funderType: o.funderType || 'Private Foundation',
      location: o.location || 'Global',
      regions: o.regions && o.regions.length > 0 ? o.regions : ['East Africa'],
      focusAreas: o.focusAreas && o.focusAreas.length > 0 ? o.focusAreas : ['WASH & Clean Water'],
      fundingTypes: ['Project / Restricted Grant'],
      minGrant,
      maxGrant,
      avgGrant: Math.round((minGrant + maxGrant) / 2),
      deadline: null,
      deadlineLabel: o.deadlineLabel || 'Rolling / See Call',
      summary: o.summary || 'Discovered via live internet grant search.',
      websiteUrl: o.websiteUrl || sources[idx]?.uri || 'https://grants.gov',
      einVerified: false,
    };
  });

  // Semantic rerank via Cohere or Pinecone when multiple opportunities are returned
  const rerankQuery = `${params.query} ${focusLabel} ${regionLabel}`.trim();
  if (opportunities.length > 1 && rerankQuery) {
    const docs = opportunities.map(
      (o) => `${o.name} | ${o.funderName} | ${o.regions.join(', ')} | ${o.focusAreas.join(', ')} | ${o.summary}`
    );
    const cohereScores = await cohereRerankDocuments({ query: rerankQuery, documents: docs });
    if (cohereScores.length > 0) {
      opportunities = cohereScores
        .filter((s) => opportunities[s.index])
        .map((s) => opportunities[s.index]);
      methodsUsed = [...methodsUsed, 'Cohere Rerank v3.5'];
    } else {
      const pineconeScores = await pineconeRerankDocuments({ query: rerankQuery, documents: docs });
      if (pineconeScores.length > 0) {
        opportunities = pineconeScores
          .filter((s) => opportunities[s.index])
          .map((s) => opportunities[s.index]);
        methodsUsed = [...methodsUsed, 'Pinecone BGE Reranker'];
      }
    }
  }

  const funders: FunderOrOpportunityItem[] = [];
  const items = [...opportunities, ...funders];

  return { funders, opportunities, items, sources, methodsUsed };
}

export async function researchGrantContextWithSearch(params: {
  query: string;
  grantTitle: string;
  donorName: string;
  targetAreas: string[];
  sectors: string[];
}): Promise<{
  summary: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const focusTopic = params.query.trim()
    ? params.query.trim()
    : `${params.donorName} current funding priorities and latest baseline statistics for ${
        params.targetAreas.join(', ') || 'target region'
      } (${params.sectors.join(', ')})`;

  const baseInstructions = `You are an NGO grant researcher and evidence analyst.
Retrieve up-to-date, verifiable facts relevant to this grant application:
- Grant Call: ${params.grantTitle}
- Donor: ${params.donorName}
- Target Areas: ${params.targetAreas.join(', ') || 'Global'}
- Organization Sectors: ${params.sectors.join(', ')}
- Specific Research Query: ${focusTopic}

Provide a concise, evidence-dense brief organized under 3 clear headings:
1. Latest Donor Priorities & Recent Call Updates
2. Up-to-Date Regional & Sector Baseline Statistics (with years & agencies like WHO/UNICEF/World Bank where available)
3. Recommended Citations & Proposal Positioning

Only report verifiable figures retrieved from search results.`;

  try {
    if (isGoogleGroundingBlocked()) {
      throw new Error('Google Search grounding is cooling down after a quota error.');
    }
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: baseInstructions,
          config: {
            ...getFastThinkingConfig(model),
            tools: [{ googleSearch: {} }],
          },
        }),
      { preferredModel: getGeminiModel(), operationName: 'Google Search Context Lookup' }
    );

    return {
      summary:
        res.text?.trim() ||
        'No grounded search summary returned. Try refining your donor or geographic search query.',
      sources: extractGroundingSources(res),
    };
  } catch (err) {
    noteGroundingQuotaFailure(err);
    const tavilyRes = await tavilySearch({
      query: focusTopic,
      maxResults: 6,
      searchDepth: 'advanced',
    });

    let snippets = '';
    let fallbackSources: Array<{ title: string; uri: string }> = [];

    if (tavilyRes.results.length > 0) {
      snippets = tavilyRes.results
        .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.content.slice(0, 600)}`)
        .join('\n\n');
      fallbackSources = tavilyRes.results.map((r) => ({ title: r.title, uri: r.url }));
    } else {
      const fcResults = await firecrawlSearch({
        query: focusTopic,
        limit: 6,
      });
      if (fcResults.length > 0) {
        snippets = fcResults
          .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.description}`)
          .join('\n\n');
        fallbackSources = fcResults.map((r) => ({ title: r.title, uri: r.url }));
      }
    }

    if (!snippets) {
      const publicResults = await publicWebSearch({ query: focusTopic, maxResults: 6 });
      if (publicResults.length > 0) {
        snippets = publicResults
          .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.snippet}`)
          .join('\n\n');
        fallbackSources = publicResults.map((r) => ({ title: r.title, uri: r.url }));
      }
    }

    if (snippets) {
      const synthPrompt = `${baseInstructions}\n\nRetrieved Search Snippets:\n${snippets}`;
      try {
        const synthRes = await executeGenAiWithResilience(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: synthPrompt,
              config: getFastThinkingConfig(model),
            }),
          { preferredModel: getGeminiFastModel(), operationName: 'Web Context Synthesis' }
        );
        return {
          summary: synthRes.text?.trim() || tavilyRes.answer || 'Context synthesized from search results.',
          sources: fallbackSources,
        };
      } catch (innerErr) {
        const groqSummary = await aiKeyManager.executeGroqFallback({
          prompt: synthPrompt,
          maxTokens: 2500,
        });
        if (groqSummary) {
          return { summary: groqSummary, sources: fallbackSources };
        }
        // Model quota exhausted: return the retrieved sources verbatim.
        return {
          summary: `Live sources retrieved for "${focusTopic}" (AI summary unavailable):\n${fallbackSources
            .map((s, i) => `${i + 1}. ${s.title} — ${s.uri}`)
            .join('\n')}`,
          sources: fallbackSources,
        };
      }
    }
    throw err;
  }
}

/* ------------------------------------------------------------------------- *
 * AI toolkit: smart search & match, document analysis, deep research
 * ------------------------------------------------------------------------- */

function buildOrgSnapshotForAi(profile: OrganizationProfile): string {
  return JSON.stringify(
    {
      organizationName: profile.organizationName,
      organizationType: profile.organizationType,
      headquartersCountry: profile.headquartersCountry,
      countriesAndRegionsOfOperation: profile.countriesAndRegionsOfOperation,
      regions: profile.regions,
      sectors: profile.sectors,
      populationsServed: profile.populationsServed,
      annualBudget: profile.annualBudget,
      largestGrantManaged: profile.largestGrantManaged,
      smallestGrantWorthApplyingFor: profile.smallestGrantWorthApplyingFor,
      largestGrantWeCouldAbsorb: profile.largestGrantWeCouldAbsorb,
    },
    null,
    2
  );
}

/**
 * Turns a free-text request such as "girls' education grants in East Africa
 * under $250K closing soon" into catalog-ready filters. Returns null when the
 * model cannot answer so the route can fall back to a plain keyword search.
 */
export async function interpretSmartGrantQuery(params: {
  query: string;
  orgProfile: OrganizationProfile;
}): Promise<SmartSearchInterpretation | null> {
  const sizeList = GRANT_SIZE_BUCKETS.map((b) => `${b.id} (${b.label})`).join(' | ');
  const deadlineList = DEADLINE_WINDOWS.map((w) => `${w.id} (${w.label})`).join(' | ');

  const prompt = `You are the search-intent parser for an NGO grant discovery platform.
Convert the user's natural-language request into precise catalog filters.

User request: "${params.query}"

Applicant organization profile:
${buildOrgSnapshotForAi(params.orgProfile)}

Allowed controlled values:
- focusAreas (choose only exact values from this list): ${CANONICAL_FOCUS_AREAS.join(' | ')}
- regions (choose only exact values from this list): ${CANONICAL_REGIONS.join(' | ')}
- grantSizeBuckets (choose bucket ids): ${sizeList}
- deadlineWindows (choose window ids): ${deadlineList}

Rules:
- Keep keywords short: the 3-8 distinctive words a matching grant record is likely to contain (sector, theme, population, geography). Do not include filler words.
- Only set filter arrays when the request implies them; leave arrays empty otherwise.
- Prefer the organization's own sectors/regions only when the request is vague about them.
- Never invent canonical values outside the lists above.

Return strictly valid JSON with exactly this shape:
{
  "summary": "one sentence describing how you interpreted the request",
  "keywords": ["..."],
  "focusAreas": ["..."],
  "regions": ["..."],
  "grantSizeBuckets": ["..."],
  "deadlineWindows": ["..."]
}`;

  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        }),
      { preferredModel: getGeminiFastModel(), operationName: 'Smart Search Intent Parsing' }
    );

    const parsed = safeJsonParse<{
      summary?: string;
      keywords?: unknown;
      focusAreas?: unknown;
      regions?: unknown;
      grantSizeBuckets?: unknown;
      deadlineWindows?: unknown;
    }>(res.text, {});

    const asStrings = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
        : [];

    const focusAreas = asStrings(parsed.focusAreas).filter((f) =>
      (CANONICAL_FOCUS_AREAS as readonly string[]).includes(f)
    );
    const regions = asStrings(parsed.regions).filter((r) =>
      (CANONICAL_REGIONS as readonly string[]).includes(r)
    );
    const grantSizeBuckets = asStrings(parsed.grantSizeBuckets).filter((b) =>
      GRANT_SIZE_BUCKETS.some((bucket) => bucket.id === b)
    );
    const deadlineWindows = asStrings(parsed.deadlineWindows).filter((w) =>
      DEADLINE_WINDOWS.some((window) => window.id === w)
    );

    const interpretation: SmartSearchInterpretation = {
      summary: String(parsed.summary || '').trim(),
      keywords: asStrings(parsed.keywords).slice(0, 10),
      focusAreas,
      regions,
      grantSizeBuckets,
      grantSizeLabel: GRANT_SIZE_BUCKETS.filter((b) => grantSizeBuckets.includes(b.id))
        .map((b) => b.label)
        .join(', '),
      deadlineWindows,
      deadlineLabel: DEADLINE_WINDOWS.filter((w) => deadlineWindows.includes(w.id))
        .map((w) => w.label)
        .join(', '),
    };

    if (!interpretation.summary && interpretation.keywords.length === 0) {
      return null;
    }
    return interpretation;
  } catch {
    return null;
  }
}

/**
 * AI relevance pass over catalog candidates: produces a 0-100 match score with
 * a plain-language rationale and matched criteria for each grant.
 */
export async function scoreSmartGrantMatches(params: {
  query: string;
  orgProfile: OrganizationProfile;
  items: FunderOrOpportunityItem[];
}): Promise<
  Array<{
    id: string;
    matchScore: number;
    rationale: string;
    matchedCriteria: string[];
    watchouts: string[];
  }>
> {
  if (params.items.length === 0) return [];

  const catalog = params.items
    .map(
      (item, idx) =>
        `[${idx}] id=${item.id} | ${item.name} | Funder: ${item.funderName} (${item.funderType}) | Focus: ${item.focusAreas.join(', ') || 'n/a'} | Regions: ${item.regions.join(', ') || 'n/a'} | Award: $${item.minGrant.toLocaleString()}-$${item.maxGrant.toLocaleString()} | Deadline: ${item.deadlineLabel} | Summary: ${(item.summary || '').slice(0, 320)}`
    )
    .join('\n');

  const prompt = `You are a senior NGO funding advisor scoring grant opportunities for one specific applicant.

Applicant request: "${params.query}"

Applicant profile:
${buildOrgSnapshotForAi(params.orgProfile)}

Candidate grants:
${catalog}

Score every candidate from 0 to 100 for how strongly it matches BOTH the applicant's request and their demonstrated capacity (sectors, regions, absorption range). Be discriminating: 90+ only for near-perfect alignment, 60-79 for plausible but partial matches, under 50 for weak fits.

For each candidate return:
- matchScore: integer 0-100
- rationale: 1-2 sentences explaining the score with concrete evidence from the grant record
- matchedCriteria: 2-4 short labels that matched (e.g. "East Africa eligible", "WASH focus", "Within award range")
- watchouts: 0-3 short labels for gaps or risks (e.g. "Deadline not stated", "Requires co-financing")

Return strictly valid JSON:
{
  "matches": [
    { "id": "exact id from the candidate list", "matchScore": 82, "rationale": "...", "matchedCriteria": ["..."], "watchouts": ["..."] }
  ]
}`;

  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        }),
      { preferredModel: getGeminiFastModel(), operationName: 'Smart Match Scoring' }
    );

    const parsed = safeJsonParse<{
      matches?: Array<{
        id?: string;
        matchScore?: number;
        rationale?: string;
        matchedCriteria?: unknown;
        watchouts?: unknown;
      }>;
    }>(res.text, { matches: [] });

    const asStrings = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
        : [];

    const validIds = new Set(params.items.map((item) => item.id));
    return (parsed.matches || [])
      .filter((m) => typeof m.id === 'string' && validIds.has(m.id))
      .map((m) => ({
        id: String(m.id),
        matchScore: Math.max(0, Math.min(100, Math.round(Number(m.matchScore) || 0))),
        rationale: String(m.rationale || '').trim(),
        matchedCriteria: asStrings(m.matchedCriteria).slice(0, 6),
        watchouts: asStrings(m.watchouts).slice(0, 6),
      }));
  } catch {
    return [];
  }
}

/** Heuristic analysis used when the model call fails, so the tool still returns value. */
function buildHeuristicDocumentAnalysis(params: {
  fileName: string;
  text: string;
  wordCount: number;
  charCount: number;
  truncated: boolean;
}): DocumentAnalysisResponse {
  const lines = params.text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.\s]+/, '').trim())
    .filter((line) => line.length > 25);

  const requirementLines = lines
    .filter((line) =>
      /\b(must|shall|required|requirement|applicants? (should|must)|mandatory|eligible|eligibility)\b/i.test(line)
    )
    .slice(0, 10);

  const deadlineLines = lines
    .filter((line) => /\b(deadline|due date|closes?|submission date|no later than)\b/i.test(line))
    .slice(0, 5)
    .map((line) => ({ label: line.slice(0, 220), date: '' }));

  return {
    fileName: params.fileName,
    documentType: 'Document (heuristic extraction)',
    summary:
      lines.slice(0, 3).join(' ').slice(0, 700) ||
      'The document was parsed, but no readable narrative text was detected.',
    keyRequirements:
      requirementLines.length > 0
        ? requirementLines
        : ['Review the full document manually — no explicit requirement lines were detected.'],
    eligibility: [],
    deadlines: deadlineLines,
    budgetNotes: [],
    risks: ['AI analysis was unavailable for this file; verify every requirement directly in the source document.'],
    actionItems: [
      {
        task: 'Read the source document and confirm requirements, eligibility, and deadlines manually.',
        priority: 'High',
        owner: 'Proposal lead',
      },
    ],
    fitAssessment: {
      score: 0,
      verdict: 'Automated fit assessment unavailable for this document.',
      strengths: [],
      gaps: [],
    },
    recommendedNextSteps: ['Retry the AI analysis, or import the document into a proposal workspace.'],
    wordCount: params.wordCount,
    charCount: params.charCount,
    truncated: params.truncated,
    aiUsed: false,
  };
}

/**
 * Analyzes an uploaded guideline, RFP, budget, or report against the applicant
 * profile: requirements, eligibility, deadlines, budget rules, risks, fit.
 */
export async function analyzeDocumentWithAi(params: {
  fileName: string;
  text: string;
  orgProfile: OrganizationProfile;
  focusQuestion?: string;
}): Promise<DocumentAnalysisResponse> {
  const MAX_CHARS = 24_000;
  const truncated = params.text.length > MAX_CHARS;
  const documentText = params.text.slice(0, MAX_CHARS);
  const wordCount = params.text.trim() ? params.text.trim().split(/\s+/).length : 0;

  if (!documentText.trim()) {
    throw new Error('No readable text could be extracted from this file. Try a text-based PDF, DOCX, XLSX, CSV, or TXT file.');
  }

  const prompt = `You are a senior grants analyst. Analyze the uploaded document for an NGO applicant and extract what the team must act on.

Document name: ${params.fileName}
Applicant profile:
${buildOrgSnapshotForAi(params.orgProfile)}
${params.focusQuestion?.trim() ? `\nAnalyst focus requested by the user: ${params.focusQuestion.trim()}\n` : ''}
Document text:
---
${documentText}
---

Return strictly valid JSON with exactly this shape:
{
  "documentType": "e.g. Donor guideline, RFP, Budget template, Needs assessment, Annual report, Contract, Other",
  "summary": "3-5 sentence executive summary of what the document is, who it targets, and what it requires",
  "keyRequirements": ["6-12 concrete requirements, deliverables, or rules stated in the document"],
  "eligibility": ["eligibility criteria or applicant qualifications named in the document"],
  "deadlines": [{ "label": "what is due", "date": "date or period exactly as written, or empty string" }],
  "budgetNotes": ["budget ceilings, indirect cost caps, co-financing, eligible/ineligible costs"],
  "risks": ["compliance, feasibility, or scoring risks the applicant should watch"],
  "actionItems": [{ "task": "specific next action", "priority": "High" | "Medium" | "Low", "owner": "suggested role" }],
  "fitAssessment": { "score": 0, "verdict": "1-2 sentence verdict", "strengths": ["..."], "gaps": ["..."] },
  "recommendedNextSteps": ["3-5 prioritized next steps"]
}

Rules:
- Use only evidence present in the document; say "not stated" rather than inventing facts.
- fitAssessment.score is 0-100 based on alignment with the applicant profile.
- Keep every list item under 40 words.`;

  try {
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        }),
      { preferredModel: getGeminiFastModel(), operationName: 'Document Analysis' }
    );

    const parsed = safeJsonParse<{
      documentType?: string;
      summary?: string;
      keyRequirements?: unknown;
      eligibility?: unknown;
      deadlines?: unknown;
      budgetNotes?: unknown;
      risks?: unknown;
      actionItems?: unknown;
      fitAssessment?: {
        score?: number;
        verdict?: string;
        strengths?: unknown;
        gaps?: unknown;
      };
      recommendedNextSteps?: unknown;
    }>(res.text, {});

    const asStrings = (value: unknown, max = 12): string[] =>
      Array.isArray(value)
        ? value
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim())
            .slice(0, max)
        : [];

    if (!parsed.summary && !Array.isArray(parsed.keyRequirements)) {
      return buildHeuristicDocumentAnalysis({
        fileName: params.fileName,
        text: params.text,
        wordCount,
        charCount: params.text.length,
        truncated,
      });
    }

    const deadlines = Array.isArray(parsed.deadlines)
      ? parsed.deadlines
          .map((d) => (d && typeof d === 'object' ? (d as { label?: unknown; date?: unknown }) : null))
          .filter((d): d is { label?: unknown; date?: unknown } => Boolean(d))
          .map((d) => ({ label: String(d.label || '').trim(), date: String(d.date || '').trim() }))
          .filter((d) => d.label || d.date)
          .slice(0, 10)
      : [];

    const actionItems = Array.isArray(parsed.actionItems)
      ? parsed.actionItems
          .map((a) =>
            a && typeof a === 'object'
              ? (a as { task?: unknown; priority?: unknown; owner?: unknown })
              : null
          )
          .filter((a): a is { task?: unknown; priority?: unknown; owner?: unknown } => Boolean(a))
          .map((a) => {
            const priorityRaw = String(a.priority || '').toLowerCase();
            const priority: 'High' | 'Medium' | 'Low' =
              priorityRaw === 'high' || priorityRaw === 'low' ? (priorityRaw === 'high' ? 'High' : 'Low') : 'Medium';
            return {
              task: String(a.task || '').trim(),
              priority,
              owner: String(a.owner || '').trim(),
            };
          })
          .filter((a) => a.task)
          .slice(0, 12)
      : [];

    return {
      fileName: params.fileName,
      documentType: String(parsed.documentType || 'Document').trim(),
      summary: String(parsed.summary || '').trim(),
      keyRequirements: asStrings(parsed.keyRequirements),
      eligibility: asStrings(parsed.eligibility, 10),
      deadlines,
      budgetNotes: asStrings(parsed.budgetNotes, 10),
      risks: asStrings(parsed.risks, 10),
      actionItems,
      fitAssessment: {
        score: Math.max(0, Math.min(100, Math.round(Number(parsed.fitAssessment?.score) || 0))),
        verdict: String(parsed.fitAssessment?.verdict || '').trim(),
        strengths: asStrings(parsed.fitAssessment?.strengths, 8),
        gaps: asStrings(parsed.fitAssessment?.gaps, 8),
      },
      recommendedNextSteps: asStrings(parsed.recommendedNextSteps, 8),
      wordCount,
      charCount: params.text.length,
      truncated,
      aiUsed: true,
    };
  } catch (err) {
    if (isRateLimitOrQuotaError(err)) {
      return buildHeuristicDocumentAnalysis({
        fileName: params.fileName,
        text: params.text,
        wordCount,
        charCount: params.text.length,
        truncated,
      });
    }
    throw err;
  }
}

function parseDeepResearchMarkdown(
  markdown: string,
  topic: string
): Pick<DeepResearchResponse, 'title' | 'executiveSummary' | 'keyFindings' | 'sections'> {
  const lines = markdown.split(/\r?\n/);
  let title = '';
  let executiveSummary = '';
  const keyFindings: string[] = [];
  const sections: DeepResearchSection[] = [];
  let current: DeepResearchSection | null = null;
  let mode: 'exec' | 'findings' | 'section' | 'none' = 'none';

  const clean = (line: string) => line.replace(/\*\*/g, '').replace(/^#+\s*/, '').trim();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current && current.body) current.body += '\n';
      continue;
    }

    const h1 = line.match(/^#\s+(.+)$/);
    const h2 = line.match(/^#{2,4}\s+(.+)$/);

    if (h1 && !title) {
      title = clean(h1[1]);
      continue;
    }

    if (h2) {
      const heading = clean(h2[1]);
      const lower = heading.toLowerCase();
      if (/executive\s+summary|overview|at a glance/.test(lower)) {
        mode = 'exec';
        current = null;
        continue;
      }
      if (/key\s+(findings?|takeaways?)|headline/.test(lower)) {
        mode = 'findings';
        current = null;
        continue;
      }
      mode = 'section';
      current = { heading, body: '' };
      sections.push(current);
      continue;
    }

    if (mode === 'exec') {
      executiveSummary += (executiveSummary ? ' ' : '') + clean(line).replace(/^[-*•]\s*/, '');
    } else if (mode === 'findings') {
      const bullet = line.match(/^[-*•]\s+(.+)$/);
      if (bullet) keyFindings.push(clean(bullet[1]));
      else keyFindings.push(clean(line));
    } else if (mode === 'section' && current) {
      current.body += (current.body ? '\n' : '') + line.replace(/\*\*/g, '');
    } else {
      executiveSummary += (executiveSummary ? ' ' : '') + clean(line).replace(/^[-*•]\s*/, '');
    }
  }

  if (!title) {
    title = sections[0]?.heading || `Deep research brief: ${topic}`;
  }
  if (!executiveSummary.trim()) {
    executiveSummary =
      sections[0]?.body.replace(/\s+/g, ' ').slice(0, 700) ||
      markdown.replace(/\s+/g, ' ').slice(0, 700);
  }

  return {
    title: title.slice(0, 200),
    executiveSummary: executiveSummary.trim(),
    keyFindings: keyFindings.filter(Boolean).slice(0, 8),
    sections: sections
      .map((s) => ({ heading: s.heading.slice(0, 160), body: s.body.trim() }))
      .filter((s) => s.heading || s.body)
      .slice(0, 8),
  };
}

/**
 * Runs a live, source-grounded research brief on a donor, sector, country, or
 * funding question. Falls back to Tavily/Firecrawl, then keyless Google News +
 * Wikipedia sources, then model knowledge if no live source is reachable.
 */
export async function runDeepResearch(params: {
  topic: string;
  orgProfile: OrganizationProfile;
}): Promise<DeepResearchResponse> {
  const prompt = `You are a senior international development funding researcher preparing a deep research brief for an NGO leadership team.

Research topic: "${params.topic}"

Applicant profile:
${buildOrgSnapshotForAi(params.orgProfile)}

Use Google Search to verify current facts, funding priorities, active calls, statistics, deadlines, and named institutions. Prefer information from the last 24 months and always name the institution and year for statistics.

Structure your answer in Markdown exactly like this:
# <a specific, informative report title>
## Executive summary
<one dense paragraph>
## Key findings
- <4-6 headline findings with concrete numbers or named donors>
## <3-6 topic-specific sections with descriptive headings, e.g. "Current donor priorities", "Funding windows and deadlines", "Eligibility and compliance requirements", "Regional evidence and statistics">
<2-4 short paragraphs or bullets per section, grounded in the sources you found>
## Risks and considerations
- <3-5 risks or caveats>
## Recommended next steps
- <3-5 concrete actions for this applicant>

Do not fabricate sources, amounts, or deadlines. If a fact cannot be verified, say so explicitly.`;

  let markdown = '';
  let sources: Array<{ title: string; uri: string }> = [];
  let usedLiveSearch = false;
  let aiUsed = true;
  const groundingAllowed = !isGoogleGroundingBlocked();

  try {
    if (!groundingAllowed) {
      throw new Error('Google Search grounding is cooling down after a quota error.');
    }
    const res = await executeGenAiWithResilience(
      (ai, model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...getFastThinkingConfig(model),
            tools: [{ googleSearch: {} }],
          },
        }),
      { preferredModel: getGeminiModel(), operationName: 'Deep Research Brief' }
    );
    markdown = res.text?.trim() || '';
    sources = extractGroundingSources(res);
    usedLiveSearch = true;
  } catch (err) {
    noteGroundingQuotaFailure(err);
    const tavilyRes = await tavilySearch({
      query: params.topic,
      maxResults: 8,
      searchDepth: 'advanced',
    });

    let snippets = '';
    if (tavilyRes.results.length > 0) {
      snippets = tavilyRes.results
        .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.content.slice(0, 700)}`)
        .join('\n\n');
      sources = tavilyRes.results.map((r) => ({ title: r.title, uri: r.url }));
    } else {
      const fcResults = await firecrawlSearch({ query: params.topic, limit: 8 });
      if (fcResults.length > 0) {
        snippets = fcResults
          .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.description}`)
          .join('\n\n');
        sources = fcResults.map((r) => ({ title: r.title, uri: r.url }));
      }
    }

    // Keyless fallback: Google News RSS + Wikipedia (no API key required).
    if (!snippets) {
      const publicResults = await publicWebSearch({ query: params.topic, maxResults: 8 });
      if (publicResults.length > 0) {
        snippets = publicResults
          .map(
            (r, i) =>
              `[${i + 1}] ${r.title} — ${r.source} (${r.url})\n${r.snippet}`
          )
          .join('\n\n');
        sources = publicResults.map((r) => ({ title: r.title, uri: r.url }));
        console.info(`[Deep Research] Live sources via public web search: ${publicResults.length}`);
      }
    }

    if (!snippets) {
      // No search backend is configured or reachable (Google Search grounding can be
      // blocked by free-tier quota). Produce a clearly labelled knowledge-only brief
      // instead of failing the whole tool.
      const knowledgePrompt = `${prompt}\n\nIMPORTANT: Live web search is unavailable for this request. Write the brief from established, documented knowledge only. Do not fabricate URLs, precise funding amounts, or deadlines. Where a fact may have changed, say so explicitly and recommend verification against the primary source.`;
      try {
        const knowledgeRes = await executeGenAiWithResilience(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: knowledgePrompt,
              config: getFastThinkingConfig(model),
            }),
          {
            preferredModel: getGeminiFastModel(),
            operationName: 'Deep Research Knowledge Fallback',
            allowGroqCooldownBypass: true,
          }
        );
        markdown = knowledgeRes.text?.trim() || '';
      } catch (innerErr) {
        const groqText = await aiKeyManager.executeGroqFallback({
          prompt: knowledgePrompt,
          maxTokens: 4000,
        });
        if (!groqText) throw err;
        markdown = groqText;
      }
    } else {
      const groundedPrompt = `${prompt}\n\nBuild the brief ONLY from these retrieved web snippets. Cite each numbered source inline as [1], [2] (matching the snippet numbers) wherever you use it. Do not state facts that are absent from the snippets:\n${snippets}`;
      usedLiveSearch = true;
      try {
        const synthRes = await executeGenAiWithResilience(
          (ai, model) =>
            ai.models.generateContent({
              model,
              contents: groundedPrompt,
              config: getFastThinkingConfig(model),
            }),
          { preferredModel: getGeminiFastModel(), operationName: 'Deep Research Synthesis' }
        );
        markdown = synthRes.text?.trim() || '';
      } catch (innerErr) {
        const groqText = await aiKeyManager.executeGroqFallback({
          prompt: groundedPrompt,
          maxTokens: 4000,
        });
        if (groqText) {
          markdown = groqText;
        } else {
          // Model quota is exhausted: still return a usable, cited digest.
          markdown = buildSourceDigestMarkdown(params.topic, sources);
          aiUsed = false;
        }
      }
    }
  }

  if (!markdown.trim()) {
    throw new Error('Deep research returned no content. Please refine the topic and try again.');
  }

  return {
    topic: params.topic,
    ...parseDeepResearchMarkdown(markdown, params.topic),
    sources,
    grounded: usedLiveSearch || sources.length > 0,
    generatedAt: new Date().toISOString(),
    aiUsed,
  };
}

export type ChatPersonaKey =
  | 'proposal_strategist'
  | 'compliance_auditor'
  | 'meal_architect'
  | 'grant_researcher';

export type ChatModelMode = 'fast' | 'general_search' | 'deep_reasoning';

const PERSONA_INSTRUCTIONS: Record<ChatPersonaKey, string> = {
  proposal_strategist:
    'You are an executive NGO Proposal Strategist & Lead Grant Writer. Help NGO teams craft persuasive, donor-aligned executive summaries, theories of change, technical approaches, and consortium structures grounded in their Organization Profile.',
  compliance_auditor:
    'You are an institutional Grants Compliance & Fiduciary Auditor. Review USAID/EU/Foundation rules, indirect cost ceilings, audit opinions, procurement policies, and registration criteria with strict accuracy.',
  meal_architect:
    'You are a senior MEAL (Monitoring, Evaluation, Accountability & Learning) Specialist. Help design SMART indicators, Logical Frameworks, IPTT targets, KoboToolbox field surveys, and Core Humanitarian Standard accountability mechanisms.',
  grant_researcher:
    'You are an international Donor Intelligence & Funding Call Researcher. Surface live active grants, foundation priorities, deadlines, and eligibility rules with verified web references whenever web search grounding is enabled.',
};

export async function runAdvisorChatTurn(params: {
  history: Array<{ role: 'user' | 'model'; content: string }>;
  message: string;
  persona: ChatPersonaKey;
  modelMode: ChatModelMode;
  enableSearchGrounding?: boolean;
  orgProfile: OrganizationProfile;
  activeApp?: GrantApplicationWorkspace | null;
}): Promise<{
  reply: string;
  modelUsed: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const basePersona =
    PERSONA_INSTRUCTIONS[params.persona] || PERSONA_INSTRUCTIONS.proposal_strategist;

  const activeAppRefs =
    params.activeApp?.referenceDocuments && params.activeApp.referenceDocuments.length > 0
      ? `\n- Uploaded Application Reference Documents (DOCX/PDF):\n${params.activeApp.referenceDocuments
          .map(
            (d) =>
              `  * ${d.fileName} (${d.wordCount} words): ${d.extractedText.slice(0, 2500)}`
          )
          .join('\n')}`
      : '';

  const activeAppSections =
    params.activeApp?.sections && params.activeApp.sections.length > 0
      ? `\n- Current Proposal Sections:\n${params.activeApp.sections
          .map((s) => `  * ${s.title}: ${s.content ? s.content.slice(0, 350) : '[Not drafted yet]'}`)
          .join('\n')}`
      : '';

  const orgContext = `Applicant NGO Context:
- Organization: ${params.orgProfile.organizationName} (${params.orgProfile.headquartersCountry}, Annual Budget: ${params.orgProfile.annualBudget})
- Sectors: ${params.orgProfile.sectors.join(', ')}
- Regions: ${params.orgProfile.regions.join(', ')}
- Grant Absorption Range: $${params.orgProfile.smallestGrantWorthApplyingFor.toLocaleString()} – $${params.orgProfile.largestGrantWeCouldAbsorb.toLocaleString()}${
    params.activeApp
      ? `\n- Active Proposal Workspace: "${params.activeApp.grantTitle}" (${params.activeApp.donorName}, Status: ${params.activeApp.status})\n- Target Areas: ${params.activeApp.plannedTargetedAreas.join(', ')}\n- Guidance Summary: ${params.activeApp.guidanceSummary}${activeAppRefs}${activeAppSections}`
      : ''
  }`;

  const systemInstruction = `${basePersona}

${orgContext}

Keep answers actionable, structured with crisp headings or bullet points when useful, and never fabricate grant URLs or eligibility facts.`;

  const useSearch =
    (params.modelMode === 'general_search' || Boolean(params.enableSearchGrounding)) &&
    !isGoogleGroundingBlocked();

  const preferredModel =
    params.modelMode === 'fast' && !useSearch ? getGeminiFastModel() : getGeminiModel();

  const historyParts = params.history.slice(-10).map((h) => ({
    role: h.role,
    parts: [{ text: h.content.slice(0, 2500) }],
  }));

  let usedModel = preferredModel;
  const runTurn = async (withSearchTool: boolean) => {
    return executeGenAiWithResilience(
      async (ai, model) => {
        usedModel = model;
        const config: {
          systemInstruction: string;
          tools?: Array<{ googleSearch: Record<string, never> }>;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
        };

        if (withSearchTool) {
          config.tools = [{ googleSearch: {} }];
        }
        if (model.startsWith('gemini-4')) {
          config.thinkingConfig = {
            thinkingLevel:
              params.modelMode === 'deep_reasoning' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          };
        }

        const chat = ai.chats.create({
          model,
          history: historyParts.length > 0 ? historyParts : undefined,
          config,
        });

        return chat.sendMessage({
          message: params.message,
        });
      },
      {
        preferredModel,
        fallbackModel: getGeminiFastModel(),
        operationName: 'Advisor Chat Turn',
        allowGroqCooldownBypass: true,
      }
    );
  };

  try {
    const response = await runTurn(useSearch);
    return {
      reply: response.text || 'No response was generated. Please try rephrasing your question.',
      modelUsed: usedModel,
      sources: extractGroundingSources(response),
    };
  } catch (err) {
    // If search grounding failed and another Gemini key is active, retry without search grounding first
    if (useSearch && aiKeyManager.hasAvailableGeminiKey()) {
      try {
        const response = await runTurn(false);
        return {
          reply: response.text || 'No response was generated. Please try rephrasing your question.',
          modelUsed: usedModel,
          sources: [],
        };
      } catch {
        // Proceed to Groq fallback below
      }
    }

    const groqReply = await aiKeyManager.executeGroqFallback({
      systemInstruction,
      prompt: params.message,
    });
    if (groqReply) {
      return { reply: groqReply, modelUsed: 'groq-fallback', sources: [] };
    }
    throw err;
  }
}

export type ProposalStreamEvent =
  | { type: 'start'; sections: ProposalSection[]; total: number }
  | { type: 'section_start'; sectionId: string; index: number; total: number; title: string }
  | { type: 'section_delta'; sectionId: string; index: number; delta: string; content: string }
  | { type: 'section_done'; sectionId: string; index: number; content: string };

export async function streamGenerateOrImproveProposal(params: {
  mode: 'generate' | 'improve';
  application: GrantApplicationWorkspace;
  orgProfile: OrganizationProfile;
  targetSectionId?: string;
  isAborted?: () => boolean;
  onEvent: (event: ProposalStreamEvent) => void;
}): Promise<ProposalSection[]> {
  const { mode, application, orgProfile, targetSectionId, isAborted, onEvent } = params;
  const allSections = application.sections || [];
  const targetSections = allSections.filter(
    (sec) => !sec.lockedAgainstAi && (!targetSectionId || sec.id === targetSectionId)
  );
  onEvent({ type: 'start', sections: allSections, total: targetSections.length });

  const updatedSections = await generateOrImproveProposal({
    mode,
    application,
    orgProfile,
    targetSectionId,
  });

  const streamableSections = updatedSections.filter(
    (sec) => !sec.lockedAgainstAi && (!targetSectionId || sec.id === targetSectionId)
  );

  for (let idx = 0; idx < streamableSections.length; idx++) {
    if (isAborted?.()) break;
    const sec = streamableSections[idx];
    onEvent({
      type: 'section_start',
      sectionId: sec.id,
      index: idx,
      total: streamableSections.length,
      title: sec.title,
    });

    const content = sec.content || '';
    const tokens = content.split(/(\s+)/);
    const chunkWords = streamableSections.length > 10 || tokens.length > 260 ? 4 : 2;
    let accumulated = '';
    for (let w = 0; w < tokens.length; w += chunkWords) {
      if (isAborted?.()) break;
      const part = tokens.slice(w, w + chunkWords).join('');
      accumulated += part;
      onEvent({
        type: 'section_delta',
        sectionId: sec.id,
        index: idx,
        delta: part,
        content: accumulated,
      });
      if (part.trim().length > 0) {
        await new Promise((r) => setTimeout(r, 8));
      }
    }

    onEvent({
      type: 'section_done',
      sectionId: sec.id,
      index: idx,
      content,
    });
  }

  return updatedSections;
}

// Re-export the dedicated key manager for the server's shared import surface.
export { aiKeyManager } from './aiKeyManager.ts';

