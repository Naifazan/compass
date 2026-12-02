import 'dotenv/config';
import express, { type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  analyzeDocumentWithAi,
  analyzeGrantGuidanceOrUrl,
  interpretSmartGrantQuery,
  runDeepResearch,
  scoreSmartGrantMatches,
  type ChatModelMode,
  type ChatPersonaKey,
  extractOrgProfileFromDocumentOrUrl,
  extractReferenceDocumentWithFallback,
  generateOrImproveProposal,
  generateProjectFrameworkArtifact,
  parseUploadedDocument,
  prepareBudgetFromUploadedTemplate,
  researchGrantContextWithSearch,
  runAdvisorChatTurn,
  searchGrantsFromInternet,
  streamGenerateOrImproveProposal,
  validateSafeExternalUrl,
  aiKeyManager,
} from './server/gemini.ts';
import {
  cohereRerankDocuments,
  pineconeRerankDocuments,
} from './server/services/externalApis.ts';
import { buildPipelineFit } from './server/fitAnalysis.ts';
import { DEFAULT_ORG_PROFILE } from './src/data/defaultProfile.ts';
import {
  addUserTeamMember,
  appendAuditEntry,
  appendChatTurnSql,
  buildVersionSnapshot,
  bulkInsertGrantsSql,
  clearUserChatMessages,
  computeFitAndWhy,
  createUserApplication,
  createUserApplicationSnapshot,
  deleteUserApplication,
  deleteUserContentLibraryBlock,
  deleteUserPipelineEntry,
  getCatalogItemById,
  getCatalogStats,
  getUserApplicationById,
  getUserApplications,
  getUserChatMessages,
  getUserContentLibrary,
  getUserOrgProfile,
  getUserPipeline,
  getUserSearchAnalytics,
  getUserTeam,
  markSearchResultOpenedSql,
  patchUserApplicationSection,
  recordSearchAnalyticsSql,
  restoreUserApplicationSnapshot,
  saveUserOrgProfile,
  searchCatalogSql,
  toggleUserPipeline,
  updateUserApplication,
  updateUserPipelineStage,
  updateUserTeamRole,
  upsertUserContentLibraryBlock,
} from './src/db/repository.ts';
import { type AuthRequest, optionalAuth, requireAuth } from './src/middleware/auth.ts';
import type {
  ContentLibraryBlock,
  FunderOrOpportunityItem,
  GrantApplicationWorkspace,
  OrganizationProfile,
  PipelineItem,
  ProposalSection,
  TeamMember,
} from './src/types/ngo.ts';

function serializeErrorForClassification(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: unknown }).cause;
    let causeText = '';
    if (cause instanceof Error) causeText = `${cause.name}: ${cause.message}`;
    else if (cause !== undefined) {
      try {
        causeText = typeof cause === 'string' ? cause : JSON.stringify(cause);
      } catch {
        causeText = String(cause);
      }
    }
    return `${err.name}: ${err.message} ${causeText}`;
  }
  try {
    return typeof err === 'string' ? err : JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function getProviderStatusCode(err: unknown): number | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const record = current as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'code']) {
      const value = record[key];
      if (typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599) {
        return value;
      }
      if (typeof value === 'string' && /^[0-9]{3}$/.test(value)) {
        const parsed = Number(value);
        if (parsed >= 100 && parsed <= 599) return parsed;
      }
    }
    current = record.cause;
  }
  return undefined;
}

function isGeminiQuotaError(err: unknown): boolean {
  const detail = serializeErrorForClassification(err);
  return getProviderStatusCode(err) === 429 ||
    /429|RESOURCE_EXHAUSTED/i.test(detail);
}

function isGeminiPrepaymentError(err: unknown): boolean {
  const detail = serializeErrorForClassification(err);
  return getProviderStatusCode(err) === 402 ||
    (/402/i.test(detail) && /prepay|credit|balance|payment/i.test(detail));
}

function isGeminiAccessError(err: unknown): boolean {
  const detail = serializeErrorForClassification(err);
  return /PERMISSION_DENIED/i.test(detail) ||
    (getProviderStatusCode(err) === 403 &&
      /Gemini|generativelanguage|API key|model/i.test(detail));
}

function handleRouteError(res: Response, err: unknown, fallbackMessage: string, status = 500) {
  console.error(fallbackMessage, err);

  if (isGeminiPrepaymentError(err)) {
    res.status(402).json({
      code: 'GEMINI_PREPAYMENT_REQUIRED',
      error:
        'Gemini API prepayment credits appear to be depleted. Review the billing and prepayment balance for the Google Cloud project associated with GEMINI_API_KEY. Restoring Cloud Run or changing the API key will not restore a depleted project balance.',
    });
    return;
  }

  if (isGeminiQuotaError(err)) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({
      code: 'GEMINI_QUOTA_EXCEEDED',
      retryAfterSeconds: 60,
      error:
        'Gemini is temporarily rate-limited on this project. Wait about a minute and retry — search, document analysis, and deep research already fall back to live web sources in the meantime. If this keeps happening today, review your quota at https://aistudio.google.com/usage, or add a GROQ_API_KEY under Settings → Project settings → Secrets so text generation can fail over automatically.',
    });
    return;
  }

  if (isGeminiAccessError(err)) {
    res.status(403).json({
      code: 'GEMINI_PROJECT_ACCESS_DENIED',
      error:
        'Google Gemini denied access for this project, API key, model, or feature. Verify that GEMINI_API_KEY belongs to the intended AI Studio project, the requested model is available to that project, and the Gemini API is enabled for its billing and access tier.',
    });
    return;
  }

  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(status).json({ error: message });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '25mb' }));

  // 1. Organization Profile APIs (Protected, Cloud SQL PostgreSQL)
  app.get('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const profile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      res.json(profile);
    } catch (err) {
      handleRouteError(res, err, 'Failed to load organization profile.');
    }
  });

  app.put('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const updated = await saveUserOrgProfile(dbUser.id, req.body as Partial<OrganizationProfile>);
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save organization profile.');
    }
  });

  app.post('/api/profile/import', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const { fileName, base64Data, websiteUrl } = req.body as {
        fileName?: string;
        base64Data?: string;
        websiteUrl?: string;
      };
      const currentProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      let parsedFile;
      if (fileName && base64Data) {
        parsedFile = await parseUploadedDocument(fileName, base64Data);
      }
      const patch = await extractOrgProfileFromDocumentOrUrl({
        file: parsedFile,
        websiteUrl,
        currentProfile,
      });
      const updated = await saveUserOrgProfile(dbUser.id, patch);
      res.json({ profile: updated, extractedFields: Object.keys(patch) });
    } catch (err) {
      handleRouteError(res, err, 'Failed to extract organization profile.', 400);
    }
  });

  // 2. Server-Side Grant & Funder Search API (Cloud SQL + Optional Auth personalization)
  app.get('/api/search', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parseArr = (val: unknown): string[] => {
        if (typeof val !== 'string' || !val.trim()) return [];
        return val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      };

      const result = await searchCatalogSql(
        {
          q: typeof req.query.q === 'string' ? req.query.q : '',
          focus: parseArr(req.query.focus),
          funderType: parseArr(req.query.funderType),
          region: parseArr(req.query.region),
          country: parseArr(req.query.country),
          grantSize: parseArr(req.query.grantSize),
          deadline: parseArr(req.query.deadline),
          sort: typeof req.query.sort === 'string' ? req.query.sort : 'best_match',
          tab: req.query.tab === 'opportunities' ? 'opportunities' : 'funders',
          page: Number(req.query.page || 1),
          limit: Number(req.query.limit || 12),
        },
        req.dbUser?.id
      );

      if (
        result.items.length > 1 &&
        typeof req.query.q === 'string' &&
        req.query.q.trim().length >= 3 &&
        (!req.query.sort || req.query.sort === 'best_match')
      ) {
        const docs = result.items.map(
          (item) =>
            `${item.name} | ${item.funderName} | ${item.regions.join(', ')} | ${item.focusAreas.join(', ')} | ${item.summary}`
        );
        const cohereRanked = await cohereRerankDocuments({
          query: req.query.q.trim(),
          documents: docs,
        });
        if (cohereRanked.length > 0) {
          result.items = cohereRanked
            .filter((r) => result.items[r.index])
            .map((r) => result.items[r.index]);
        } else {
          const pineconeRanked = await pineconeRerankDocuments({
            query: req.query.q.trim(),
            documents: docs,
          });
          if (pineconeRanked.length > 0) {
            result.items = pineconeRanked
              .filter((r) => result.items[r.index])
              .map((r) => result.items[r.index]);
          }
        }
      }

      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Search query failed.');
    }
  });

  app.post('/api/search/internet', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { query, focusAreas, regions, funderTypes, grantSizes, deadlines } = req.body as {
        query?: string;
        focusAreas?: string[];
        regions?: string[];
        funderTypes?: string[];
        grantSizes?: string[];
        deadlines?: string[];
      };
      const orgProfile = req.dbUser
        ? await getUserOrgProfile(req.dbUser.id, req.dbUser.email, req.dbUser.displayName)
        : DEFAULT_ORG_PROFILE;

      const result = await searchGrantsFromInternet({
        query: query || '',
        focusAreas: focusAreas || [],
        regions: regions || [],
        funderTypes: funderTypes || [],
        grantSizes: grantSizes || [],
        deadlines: deadlines || [],
        orgProfile,
      });

      const enrichItem = (item: FunderOrOpportunityItem) => {
        const { fitScore, whySurfaced } = computeFitAndWhy(item, orgProfile);
        return { ...item, fitScore, whySurfaced };
      };

      const enrichedFunders = result.funders.map(enrichItem);
      const enrichedOpportunities = result.opportunities.map(enrichItem);
      const enrichedItems = [...enrichedFunders, ...enrichedOpportunities];

      res.json({
        funders: enrichedFunders,
        opportunities: enrichedOpportunities,
        items: enrichedItems,
        sources: result.sources,
        methodsUsed: result.methodsUsed,
      });
    } catch (err) {
      handleRouteError(res, err, 'Internet grant search failed.');
    }
  });

  // -------------------------------------------------------------------------
  // AI toolkit: smart search & match, document analysis, deep research
  // -------------------------------------------------------------------------

  app.post('/api/ai/smart-search', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const query = String(req.body?.query || '').trim();
      if (query.length < 3) {
        res.status(400).json({ error: 'Describe what you are looking for in at least a few words.' });
        return;
      }

      const orgProfile = req.dbUser
        ? await getUserOrgProfile(req.dbUser.id, req.dbUser.email, req.dbUser.displayName)
        : DEFAULT_ORG_PROFILE;

      const interpretation = await interpretSmartGrantQuery({ query, orgProfile });
      const notes: string[] = [];
      const keywordQuery =
        interpretation && interpretation.keywords.length > 0
          ? interpretation.keywords.join(' ')
          : query;

      const filters = {
        focus: interpretation?.focusAreas ?? [],
        funderType: [] as string[],
        region: interpretation?.regions ?? [],
        country: [] as string[],
        grantSize: interpretation?.grantSizeBuckets ?? [],
        deadline: interpretation?.deadlineWindows ?? [],
        sort: 'best_match',
        tab: 'opportunities' as const,
        page: 1,
        limit: 18,
      };

      let searchResult = await searchCatalogSql({ ...filters, q: keywordQuery }, req.dbUser?.id);

      if (
        searchResult.items.length === 0 &&
        (filters.focus.length > 0 ||
          filters.region.length > 0 ||
          filters.grantSize.length > 0 ||
          filters.deadline.length > 0)
      ) {
        notes.push('No record matched every AI-derived filter, so the search was widened.');
        searchResult = await searchCatalogSql(
          { ...filters, q: keywordQuery, focus: [], region: [], grantSize: [], deadline: [] },
          req.dbUser?.id
        );
      }

      if (searchResult.items.length === 0) {
        notes.push('No keyword match was found, so the best-fit open opportunities were returned.');
        searchResult = await searchCatalogSql(
          { ...filters, q: '', focus: [], region: [], grantSize: [], deadline: [] },
          req.dbUser?.id
        );
      }

      const candidates = searchResult.items.slice(0, 10);
      const scored = await scoreSmartGrantMatches({ query, orgProfile, items: candidates });
      const scoreById = new Map(scored.map((entry) => [entry.id, entry]));

      const matches = candidates
        .map((item) => {
          const ai = scoreById.get(item.id);
          const matchedCriteria = ai?.matchedCriteria?.length
            ? ai.matchedCriteria
            : [
                ...item.focusAreas.filter((f) => (interpretation?.focusAreas ?? []).includes(f)),
                ...item.regions.filter((r) => (interpretation?.regions ?? []).includes(r)),
              ].slice(0, 4);
          return {
            item,
            matchScore:
              ai?.matchScore ??
              Math.max(0, Math.min(100, Math.round(Number(item.fitScore) || 70))),
            rationale:
              ai?.rationale ||
              item.whySurfaced ||
              (item.summary || '').slice(0, 240) ||
              'Matches your request based on catalog relevance and organization fit.',
            matchedCriteria,
            watchouts: ai?.watchouts ?? [],
          };
        })
        .sort((a, b) => b.matchScore - a.matchScore);

      res.json({
        query,
        interpretation: interpretation ?? {
          summary: `Keyword search for “${query}” ranked by catalog relevance and organization fit.`,
          keywords: [],
          focusAreas: [],
          regions: [],
          grantSizeBuckets: [],
          grantSizeLabel: '',
          deadlineWindows: [],
          deadlineLabel: '',
        },
        matches,
        candidateCount: searchResult.total,
        aiUsed: Boolean(interpretation) && scored.length > 0,
        notes,
      });
    } catch (err) {
      handleRouteError(res, err, 'Smart search failed.');
    }
  });

  app.post('/api/ai/analyze-document', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const fileName = String(req.body?.fileName || '').trim();
      const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
      const focusQuestion = String(req.body?.focusQuestion || '').trim();
      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'Choose a document to analyze.' });
        return;
      }

      const orgProfile = req.dbUser
        ? await getUserOrgProfile(req.dbUser.id, req.dbUser.email, req.dbUser.displayName)
        : DEFAULT_ORG_PROFILE;

      const parsed = await parseUploadedDocument(fileName, base64Data);
      const analysis = await analyzeDocumentWithAi({
        fileName,
        text: parsed.text,
        orgProfile,
        focusQuestion,
      });
      res.json(analysis);
    } catch (err) {
      handleRouteError(res, err, 'Document analysis failed.', 400);
    }
  });

  app.post('/api/ai/deep-research', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const topic = String(req.body?.topic || '').trim();
      if (topic.length < 3) {
        res.status(400).json({ error: 'Enter a research topic or question.' });
        return;
      }

      const orgProfile = req.dbUser
        ? await getUserOrgProfile(req.dbUser.id, req.dbUser.email, req.dbUser.displayName)
        : DEFAULT_ORG_PROFILE;

      const report = await runDeepResearch({ topic, orgProfile });
      res.json(report);
    } catch (err) {
      handleRouteError(res, err, 'Deep research failed.');
    }
  });

  app.post('/api/grants/bulk', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { items } = req.body as { items: Partial<FunderOrOpportunityItem>[] };
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'No grant rows provided to save.' });
        return;
      }
      const result = await bulkInsertGrantsSql(items);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save imported grants.');
    }
  });

  // Search instrumentation analytics
  app.post('/api/analytics/search', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = await recordSearchAnalyticsSql(
        {
          query: String(req.body.query || ''),
          termLength: Number(req.body.termLength || 0),
          filters: req.body.filters || {},
          resultCount: Number(req.body.resultCount || 0),
          firstResultOpened: Boolean(req.body.firstResultOpened),
          tab: req.body.tab === 'opportunities' ? 'opportunities' : 'funders',
        },
        req.dbUser?.id
      );
      res.json({ ok: true, id });
    } catch (err) {
      handleRouteError(res, err, 'Failed to record search analytics.');
    }
  });

  app.patch('/api/analytics/search/:id/opened', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      await markSearchResultOpenedSql(String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Failed to update search analytics.');
    }
  });

  // 3. Pipeline APIs (Protected, Cloud SQL PostgreSQL)
  app.get('/api/pipeline', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const pipeline = await getUserPipeline(req.dbUser!.id);
      res.json(pipeline);
    } catch (err) {
      handleRouteError(res, err, 'Failed to load pipeline.');
    }
  });

  app.post('/api/pipeline/toggle', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { item } = req.body as { item: FunderOrOpportunityItem };
      if (!item?.id) {
        res.status(400).json({ error: 'Invalid item payload.' });
        return;
      }
      const result = await toggleUserPipeline(req.dbUser!.id, item);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Failed to update grant pipeline.');
    }
  });

  app.patch('/api/pipeline/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateUserPipelineStage(
        req.dbUser!.id,
        String(req.params.id),
        req.body as Partial<PipelineItem>
      );
      if (!updated) {
        res.status(404).json({ error: 'Pipeline record not found.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err, 'Failed to update pipeline stage.');
    }
  });

  app.delete('/api/pipeline/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteUserPipelineEntry(req.dbUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Pipeline record not found.' });
        return;
      }
      res.json({ ok: true, id: String(req.params.id) });
    } catch (err) {
      handleRouteError(res, err, 'Failed to delete pipeline record.');
    }
  });

  // Deterministic fit analysis for a saved pipeline grant (catalog + profile + parsed RFP)
  app.get('/api/pipeline/:id/fit', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const pipeline = await getUserPipeline(dbUser.id);
      const entry = pipeline.find((item) => item.id === String(req.params.id));
      if (!entry) {
        res.status(404).json({ error: 'Pipeline record not found.' });
        return;
      }

      const [catalogItem, applications, profile] = await Promise.all([
        getCatalogItemById(entry.itemId),
        getUserApplications(dbUser.id),
        getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName),
      ]);

      const workspace =
        applications.find((record) => record.id === entry.applicationId) ||
        applications.find((record) => record.grantId === entry.itemId) ||
        null;

      res.setHeader('Cache-Control', 'private, no-store');
      res.json(
        buildPipelineFit({
          pipelineItem: entry,
          catalogItem,
          profile,
          workspace,
        })
      );
    } catch (err) {
      handleRouteError(res, err, 'Failed to load fit analysis.');
    }
  });

  // 4. Grant Application Writer APIs (Protected, Cloud SQL PostgreSQL)
  app.get('/api/applications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const apps = await getUserApplications(req.dbUser!.id);
      res.json(apps);
    } catch (err) {
      handleRouteError(res, err, 'Failed to load applications.');
    }
  });

  app.post('/api/applications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { grantId, grantTitle, donorName, grantWebsiteUrl } = req.body as {
        grantId?: string;
        grantTitle: string;
        donorName: string;
        grantWebsiteUrl?: string;
      };
      const created = await createUserApplication(req.dbUser!.id, {
        grantId,
        grantTitle,
        donorName,
        grantWebsiteUrl,
      });
      res.json(created);
    } catch (err) {
      handleRouteError(res, err, 'Failed to create grant application.');
    }
  });

  app.put('/api/applications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateUserApplication(
        req.dbUser!.id,
        String(req.params.id),
        req.body as Partial<GrantApplicationWorkspace>
      );
      if (!updated) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save grant application.');
    }
  });

  app.delete('/api/applications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteUserApplication(req.dbUser!.id, String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ ok: true, id: String(req.params.id) });
    } catch (err) {
      handleRouteError(res, err, 'Failed to delete grant application.');
    }
  });

  app.patch('/api/applications/:id/sections/:sectionId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const updated = await patchUserApplicationSection(
        dbUser.id,
        String(req.params.id),
        String(req.params.sectionId),
        req.body as Partial<ProposalSection>,
        dbUser.displayName || dbUser.email
      );
      if (!updated) {
        res.status(404).json({ error: 'Application or section not found.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save section update.');
    }
  });

  app.post('/api/applications/:id/confirm-extraction', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const { sections } = req.body as { sections: ProposalSection[] };
      if (!Array.isArray(sections)) {
        res.status(400).json({ error: 'Sections array is required.' });
        return;
      }
      const confirmedSections: ProposalSection[] = sections.map((sec) => ({
        ...sec,
        provenance: sec.provenance ? { ...sec.provenance, needsHumanReview: false } : undefined,
      }));
      const nextAudit = appendAuditEntry(
        appRecord.auditLogs,
        dbUser.displayName || dbUser.email,
        'Extraction Reviewed & Confirmed',
        `Confirmed ${confirmedSections.length} extracted template items`
      );
      const saved = await updateUserApplication(dbUser.id, appId, {
        sections: confirmedSections,
        needsConfirmationReview: false,
        auditLogs: nextAudit,
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to confirm extracted template structure.');
    }
  });

  app.post('/api/applications/:id/versions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const { summary, label } = req.body as { summary?: string; label?: string };
      const saved = await createUserApplicationSnapshot(
        dbUser.id,
        String(req.params.id),
        dbUser.displayName || dbUser.email,
        'manual',
        label?.trim() || summary?.trim() || 'Manual checkpoint snapshot'
      );
      if (!saved) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save version snapshot.');
    }
  });

  app.post('/api/applications/:id/versions/:versionId/restore', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const saved = await restoreUserApplicationSnapshot(
        dbUser.id,
        String(req.params.id),
        String(req.params.versionId),
        dbUser.displayName || dbUser.email
      );
      if (!saved) {
        res.status(404).json({ error: 'Application or snapshot version not found.' });
        return;
      }
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to restore snapshot version.');
    }
  });

  app.post('/api/applications/:id/analyze-guidance', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const { fileName, base64Data, websiteUrl, importKind, manualGuidanceText } = req.body as {
        fileName?: string;
        base64Data?: string;
        websiteUrl?: string;
        importKind?: 'template' | 'guidance';
        manualGuidanceText?: string;
      };

      let parsedFile;
      if (fileName && base64Data) {
        parsedFile = await parseUploadedDocument(fileName, base64Data);
      }

      const rawWebsiteUrl = (websiteUrl ?? appRecord.grantWebsiteUrl ?? '').trim();
      const normalizedWebsiteUrl = rawWebsiteUrl
        ? validateSafeExternalUrl(rawWebsiteUrl)
        : '';

      const effectiveImportKind: 'template' | 'guidance' =
        importKind === 'template'
          ? 'template'
          : importKind === 'guidance'
          ? 'guidance'
          : parsedFile
          ? 'template'
          : 'guidance';

      const orgProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      const analysis = await analyzeGrantGuidanceOrUrl({
        file: parsedFile,
        fileName,
        websiteUrl: normalizedWebsiteUrl || undefined,
        manualGuidanceText: manualGuidanceText?.trim() || undefined,
        grantTitle: appRecord.grantTitle,
        donorName: appRecord.donorName,
        orgProfile,
        importKind: effectiveImportKind,
      });

      const DEFAULT_STARTER_IDS = new Set(['sec-exec', 'sec-need', 'sec-design', 'sec-meal']);
      const currentIsDefaultStarter =
        Array.isArray(appRecord.sections) &&
        appRecord.sections.length <= 4 &&
        appRecord.sections.every((s) => DEFAULT_STARTER_IDS.has(s.id) && !s.content?.trim());
      const extractedIsOnlyDefaultFallback =
        analysis.sections.length <= 4 &&
        analysis.sections.every((s) => DEFAULT_STARTER_IDS.has(s.id));

      const shouldReplaceSections =
        (effectiveImportKind === 'template' && Boolean(parsedFile)) ||
        (currentIsDefaultStarter &&
          analysis.sections.length > 0 &&
          !extractedIsOnlyDefaultFallback);

      const nextAudit = appendAuditEntry(
        appRecord.auditLogs,
        dbUser.displayName || dbUser.email,
        parsedFile
          ? `Imported ${effectiveImportKind === 'template' ? 'Grant Template' : 'Guidance'}`
          : manualGuidanceText?.trim()
          ? 'Analyzed Manual RFP Text'
          : 'Evaluated Grant URL',
        fileName || normalizedWebsiteUrl || 'Manual text'
      );

      const updated = await updateUserApplication(dbUser.id, appId, {
        guidanceFileName: fileName || appRecord.guidanceFileName,
        grantWebsiteUrl: normalizedWebsiteUrl || appRecord.grantWebsiteUrl,
        guidanceSummary: analysis.guidanceSummary,
        guidanceHasBudgetSection: analysis.guidanceHasBudgetSection,
        guidanceDossier: analysis.guidanceDossier || appRecord.guidanceDossier,
        eligibilityChecklist: analysis.eligibilityChecklist,
        grantComponents: analysis.grantComponents,
        sections: shouldReplaceSections ? analysis.sections : appRecord.sections,
        extractedTemplateFields: shouldReplaceSections
          ? analysis.extractedTemplateFields
          : appRecord.extractedTemplateFields,
        parsedBudgetConstraints: analysis.parsedBudgetConstraints,
        needsConfirmationReview: shouldReplaceSections ? analysis.needsConfirmationReview : appRecord.needsConfirmationReview,
        urlIngestionMeta: analysis.urlIngestionMeta || appRecord.urlIngestionMeta,
        auditLogs: nextAudit,
      });

      res.json({ ...updated, groundingSources: analysis.sources });
    } catch (err) {
      handleRouteError(res, err, 'Failed to analyze grant guidance.', 400);
    }
  });

  app.post('/api/applications/:id/search-context', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const { query, targetAreas } = req.body as {
        query?: string;
        targetAreas?: string[];
      };

      const orgProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      const result = await researchGrantContextWithSearch({
        query: String(query || ''),
        grantTitle: appRecord.grantTitle,
        donorName: appRecord.donorName,
        targetAreas:
          Array.isArray(targetAreas) && targetAreas.length > 0
            ? targetAreas
            : appRecord.plannedTargetedAreas,
        sectors: orgProfile.sectors,
      });

      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Google Search context lookup failed.');
    }
  });

  app.post('/api/applications/:id/parse-needs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const appRecord = await getUserApplicationById(req.dbUser!.id, String(req.params.id));
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const { fileName, base64Data } = req.body as { fileName: string; base64Data: string };
      const parsed = await parseUploadedDocument(fileName, base64Data);
      res.json({ fileName, text: parsed.text.slice(0, 12000) });
    } catch (err) {
      handleRouteError(res, err, 'Failed to parse needs assessment file.', 400);
    }
  });

  // Parse standalone Word (DOCX) or PDF file into extracted text
  app.post('/api/documents/parse', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { fileName, base64Data } = req.body as { fileName: string; base64Data: string };
      const parsed = await extractReferenceDocumentWithFallback(fileName, base64Data);
      res.json(parsed);
    } catch (err) {
      handleRouteError(res, err, 'Failed to parse DOCX/PDF document.', 400);
    }
  });

  // Upload & extract Word (DOCX) or PDF reference document into active Grant Application workspace
  app.post('/api/applications/:id/reference-docs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const { fileName, base64Data } = req.body as { fileName: string; base64Data: string };
      const parsed = await extractReferenceDocumentWithFallback(fileName, base64Data);

      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();

      const nextDoc = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        extractedText: parsed.extractedText.slice(0, 45000),
        wordCount: parsed.wordCount,
        charCount: parsed.charCount,
        uploadedAt: `${dd}/${mm}/${yyyy}`,
      };

      const existingDocs = Array.isArray(appRecord.referenceDocuments)
        ? appRecord.referenceDocuments
        : [];
      const saved = await updateUserApplication(dbUser.id, appId, {
        referenceDocuments: [nextDoc, ...existingDocs],
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to process reference document.', 400);
    }
  });

  app.delete('/api/applications/:id/reference-docs/:docId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const docId = String(req.params.docId);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const existingDocs = Array.isArray(appRecord.referenceDocuments)
        ? appRecord.referenceDocuments
        : [];
      const saved = await updateUserApplication(dbUser.id, appId, {
        referenceDocuments: existingDocs.filter((d) => d.id !== docId),
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to remove reference document.');
    }
  });

  app.post('/api/applications/:id/generate-proposal', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const mode = req.body.mode === 'improve' ? 'improve' : 'generate';
      const targetSectionId = typeof req.body.targetSectionId === 'string' ? req.body.targetSectionId : undefined;
      const updatedInput: GrantApplicationWorkspace = {
        ...appRecord,
        ...(req.body.applicationPatch || {}),
      };
      const actor = dbUser.displayName || dbUser.email;
      const preSnapshot = buildVersionSnapshot(
        updatedInput,
        actor,
        mode === 'improve' ? 'pre_ai_improve' : 'pre_ai_write',
        targetSectionId
          ? `Pre-${mode === 'improve' ? 'AI Improve' : 'AI Write'} checkpoint (single section)`
          : `Pre-${mode === 'improve' ? 'AI Improve' : 'AI Write'} full proposal checkpoint`
      );

      const orgProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      const sections = await generateOrImproveProposal({
        mode,
        application: updatedInput,
        orgProfile,
        targetSectionId,
      });

      const saved = await updateUserApplication(dbUser.id, appId, {
        ...updatedInput,
        sections,
        versions: [preSnapshot, ...(updatedInput.versions || [])].slice(0, 20),
        auditLogs: appendAuditEntry(
          updatedInput.auditLogs,
          actor,
          mode === 'improve' ? 'AI Improve Run' : 'AI Write Run',
          targetSectionId ? `Targeted section ${targetSectionId}` : `All unlocked sections`
        ),
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to generate proposal sections.');
    }
  });

  app.post('/api/applications/:id/generate-proposal-stream', requireAuth, async (req: AuthRequest, res: Response) => {
    let headersSentForSse = false;
    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const writeSse = (payload: unknown) => {
      if (aborted || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const mode = req.body.mode === 'improve' ? 'improve' : 'generate';
      const targetSectionId = typeof req.body.targetSectionId === 'string' ? req.body.targetSectionId : undefined;
      const updatedInput: GrantApplicationWorkspace = {
        ...appRecord,
        ...(req.body.applicationPatch || {}),
      };
      const actor = dbUser.displayName || dbUser.email;
      const preSnapshot = buildVersionSnapshot(
        updatedInput,
        actor,
        mode === 'improve' ? 'pre_ai_improve' : 'pre_ai_write',
        targetSectionId
          ? `Pre-${mode === 'improve' ? 'AI Improve' : 'AI Write'} checkpoint (single section)`
          : `Pre-${mode === 'improve' ? 'AI Improve' : 'AI Write'} full proposal checkpoint`
      );
      const orgProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      headersSentForSse = true;

      const sections = await streamGenerateOrImproveProposal({
        mode,
        application: updatedInput,
        orgProfile,
        targetSectionId,
        isAborted: () => aborted,
        onEvent: (event) => {
          writeSse(event);
        },
      });

      if (!aborted) {
        const saved = await updateUserApplication(dbUser.id, appId, {
          ...updatedInput,
          sections,
          versions: [preSnapshot, ...(updatedInput.versions || [])].slice(0, 20),
          auditLogs: appendAuditEntry(
            updatedInput.auditLogs,
            actor,
            mode === 'improve' ? 'AI Improve Run' : 'AI Write Run',
            targetSectionId ? `Targeted section ${targetSectionId}` : `All unlocked sections`
          ),
        });
        writeSse({ type: 'done', application: saved });
      }
      if (!res.writableEnded) res.end();
    } catch (err) {
      console.error('Failed to stream proposal sections:', err);
      const message = err instanceof Error ? err.message : 'Failed to stream proposal sections.';
      if (headersSentForSse) {
        writeSse({ type: 'error', error: message });
        if (!res.writableEnded) res.end();
      } else {
        handleRouteError(res, err, 'Failed to stream proposal sections.');
      }
    }
  });

  app.post('/api/applications/:id/import-budget', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const { fileName, base64Data } = req.body as { fileName: string; base64Data: string };
      const parsedFile = await parseUploadedDocument(fileName, base64Data);
      const sheets = await prepareBudgetFromUploadedTemplate({
        file: parsedFile,
        application: appRecord,
      });

      const saved = await updateUserApplication(dbUser.id, appId, {
        budgetTemplateFileName: fileName,
        budgetSheets: sheets,
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to process budget template.', 400);
    }
  });

  app.post('/api/applications/:id/generate-framework', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const appId = String(req.params.id);
      const appRecord = await getUserApplicationById(dbUser.id, appId);
      if (!appRecord) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const { kind, subType, applicationPatch } = req.body as {
        kind: 'meal_plan' | 'meal_tool' | 'logframe' | 'implementation_plan' | 'reporting_template';
        subType?: string;
        applicationPatch?: Partial<GrantApplicationWorkspace>;
      };

      const mergedApp: GrantApplicationWorkspace = {
        ...appRecord,
        ...(applicationPatch || {}),
        id: appRecord.id,
      };

      const orgProfile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      const artifact = await generateProjectFrameworkArtifact({
        kind,
        subType,
        application: mergedApp,
        orgProfile,
      });

      const patch: Partial<GrantApplicationWorkspace> = {};
      if (applicationPatch) {
        if (applicationPatch.sections) patch.sections = applicationPatch.sections;
        if (applicationPatch.needsAssessmentText !== undefined) {
          patch.needsAssessmentText = applicationPatch.needsAssessmentText;
        }
        if (applicationPatch.plannedTargetedAreas) {
          patch.plannedTargetedAreas = applicationPatch.plannedTargetedAreas;
        }
        if (applicationPatch.primaryTargetInfo !== undefined) {
          patch.primaryTargetInfo = applicationPatch.primaryTargetInfo;
        }
        if (applicationPatch.grantComponents) {
          patch.grantComponents = applicationPatch.grantComponents;
        }
      }

      if (kind === 'meal_plan') {
        if (artifact.markdown) patch.mealPlanMarkdown = artifact.markdown;
        if (artifact.mealPlanKpis) patch.mealPlanKpis = artifact.mealPlanKpis;
        const now = new Date();
        patch.mealPlanGeneratedAt = `${String(now.getDate()).padStart(2, '0')}/${String(
          now.getMonth() + 1
        ).padStart(2, '0')}/${now.getFullYear()}`;
      } else if (kind === 'meal_tool' && artifact.markdown) {
        patch.mealDataTools = {
          ...mergedApp.mealDataTools,
          [subType || 'MEAL Tool']: artifact.markdown,
        };
      } else if (kind === 'logframe') {
        if (artifact.logframeRows) patch.logframeRows = artifact.logframeRows;
        if (artifact.ipttRows) patch.ipttRows = artifact.ipttRows;
      } else if (kind === 'implementation_plan' && artifact.implementationPlanRows) {
        patch.implementationPlanRows = artifact.implementationPlanRows;
      } else if (kind === 'reporting_template' && artifact.markdown) {
        patch.reportingTemplates = {
          ...mergedApp.reportingTemplates,
          [subType || 'Progress Report']: artifact.markdown,
        };
      }

      const saved = await updateUserApplication(dbUser.id, appId, patch);
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to generate project framework.');
    }
  });

  // 5. Dashboards & Team APIs (Protected, Cloud SQL PostgreSQL)
  app.get('/api/dashboard/summary', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser!;
      const profile = await getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName);
      const [pipeline, apps, analytics, team, catalogStats] = await Promise.all([
        getUserPipeline(dbUser.id),
        getUserApplications(dbUser.id),
        getUserSearchAnalytics(dbUser.id),
        getUserTeam(dbUser.id),
        getCatalogStats(),
      ]);

      res.json({
        profile,
        pipeline,
        applications: apps,
        searchAnalytics: analytics,
        team,
        catalogStats,
      });
    } catch (err) {
      handleRouteError(res, err, 'Failed to load dashboard summary.');
    }
  });

  app.post('/api/team', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { name, email, role } = req.body as {
        name: string;
        email: string;
        role: TeamMember['role'];
      };
      if (!name?.trim() || !email?.trim()) {
        res.status(400).json({ error: 'Name and email are required.' });
        return;
      }
      const next = await addUserTeamMember(req.dbUser!.id, {
        name: name.trim(),
        email: email.trim(),
        role,
      });
      res.json(next);
    } catch (err) {
      handleRouteError(res, err, 'Failed to invite team member.');
    }
  });

  app.patch('/api/team/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { role } = req.body as { role: TeamMember['role'] };
      const next = await updateUserTeamRole(req.dbUser!.id, String(req.params.id), role);
      if (!next) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }
      res.json(next);
    } catch (err) {
      handleRouteError(res, err, 'Failed to update team role.');
    }
  });

  // Reusable NGO Content Library APIs
  app.get('/api/content-library', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const blocks = await getUserContentLibrary(req.dbUser!.id);
      res.json(blocks);
    } catch (err) {
      handleRouteError(res, err, 'Failed to load content library.');
    }
  });

  app.post('/api/content-library', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as Omit<ContentLibraryBlock, 'id' | 'updatedAt'> & { id?: string };
      if (!body.title?.trim() || !body.content?.trim()) {
        res.status(400).json({ error: 'Title and content are required.' });
        return;
      }
      const saved = await upsertUserContentLibraryBlock(req.dbUser!.id, {
        id: body.id,
        title: body.title.trim(),
        category: body.category || 'Custom Evidence',
        tags: Array.isArray(body.tags) ? body.tags : [],
        content: body.content.trim(),
        sourceCitation: body.sourceCitation?.trim() || '',
        verified: Boolean(body.verified),
      });
      res.json(saved);
    } catch (err) {
      handleRouteError(res, err, 'Failed to save content library block.');
    }
  });

  app.delete('/api/content-library/:blockId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteUserContentLibraryBlock(req.dbUser!.id, String(req.params.blockId));
      if (!deleted) {
        res.status(404).json({ error: 'Content block not found.' });
        return;
      }
      res.json({ ok: true, id: String(req.params.blockId) });
    } catch (err) {
      handleRouteError(res, err, 'Failed to delete content library block.');
    }
  });

  // 6. Multi-Turn Gemini Advisor Chatbot APIs (Protected, Cloud SQL + Search Grounding + Thinking)
  app.get('/api/chat/history', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
          ? req.query.sessionId.trim()
          : 'default';
      const messages = await getUserChatMessages(req.dbUser!.id, sessionId);
      res.json({ messages });
    } catch (err) {
      handleRouteError(res, err, 'Failed to load chat history.');
    }
  });

  app.delete('/api/chat/history', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
          ? req.query.sessionId.trim()
          : 'default';
      await clearUserChatMessages(req.dbUser!.id, sessionId);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Failed to clear chat history.');
    }
  });

  app.get('/api/secrets/status', optionalAuth, (_req, res) => {
    const keySummary = aiKeyManager.getKeyStatusSummary();
    const hasGeminiKey = keySummary.geminiKeys.length > 0;
    const geminiKeyMasked = hasGeminiKey
      ? keySummary.geminiKeys.map((k) => `${k.envVar}: ${k.masked}`).join(' | ')
      : 'Not Configured';

    res.json({
      geminiApiKeyConfigured: hasGeminiKey,
      geminiApiKeyMasked: geminiKeyMasked,
      keySummary,
      appUrl:
        process.env.APP_URL ||
        'https://ais-dev-xozrsbbbgdg6b4wtqsrs5m-756051468597.europe-west2.run.app',
      firestoreDatabaseId: 'ai-studio-grantcompass-6d20fbd1-e720-4ce6-b053-b0032a2241b7',
      googleTasksScopes: [
        'https://www.googleapis.com/auth/tasks',
        'https://www.googleapis.com/auth/tasks.readonly',
      ],
    });
  });

  app.post('/api/ai/test-keys', optionalAuth, async (_req, res) => {
    try {
      const results = await aiKeyManager.testAllKeys();
      res.json(results);
    } catch (err) {
      handleRouteError(res, err, 'Key verification failed.');
    }
  });

  app.get('/api/ai/keys-status', optionalAuth, (_req, res) => {
    res.json(aiKeyManager.getKeyStatusSummary());
  });

  app.post('/api/chat', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const dbUser = req.dbUser;
      const {
        sessionId = 'default',
        message,
        persona = 'proposal_strategist',
        modelMode = 'fast',
        enableSearchGrounding,
        activeAppId,
        clientHistory,
      } = req.body as {
        sessionId?: string;
        message: string;
        persona?: ChatPersonaKey;
        modelMode?: ChatModelMode;
        enableSearchGrounding?: boolean;
        activeAppId?: string;
        clientHistory?: Array<{ role: 'user' | 'model'; content: string }>;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message content is required.' });
        return;
      }

      let history: Array<{ role: 'user' | 'model'; content: string }> = [];
      let orgProfile = DEFAULT_ORG_PROFILE;
      let activeApp: GrantApplicationWorkspace | null = null;

      if (dbUser) {
        const [priorMessages, loadedProfile, loadedApp] = await Promise.all([
          getUserChatMessages(dbUser.id, sessionId),
          getUserOrgProfile(dbUser.id, dbUser.email, dbUser.displayName),
          activeAppId ? getUserApplicationById(dbUser.id, activeAppId) : Promise.resolve(null),
        ]);
        history = priorMessages.map((m) => ({
          role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
          content: m.content,
        }));
        orgProfile = loadedProfile;
        activeApp = loadedApp;
      } else if (Array.isArray(clientHistory)) {
        history = clientHistory
          .slice(-12)
          .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.content === 'string')
          .map((h) => ({
            role: h.role,
            content: h.content.slice(0, 3000),
          }));
      }

      const result = await runAdvisorChatTurn({
        history,
        message: message.trim(),
        persona,
        modelMode,
        enableSearchGrounding,
        orgProfile,
        activeApp,
      });

      if (dbUser) {
        await appendChatTurnSql({
          userId: dbUser.id,
          sessionId,
          persona,
          modelUsed: result.modelUsed,
          userContent: message.trim(),
          assistantContent: result.reply,
          sources: result.sources,
        });
      }

      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'AI Advisor response failed.');
    }
  });

  // Vite middleware in dev, static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GrantCompass server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
