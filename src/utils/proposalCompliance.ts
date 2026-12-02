import type {
  BudgetSheet,
  GrantApplicationWorkspace,
  GrantComponentGroup,
  GuidanceDossier,
  GuidanceRequirement,
  GuidanceRequirementCategory,
  ParsedBudgetConstraint,
  ProposalSection,
} from '../types/ngo.ts';

export function inferComponentBindingsForSection(
  sec: Pick<ProposalSection, 'title' | 'questionPrompt' | 'instruction' | 'itemType' | 'boundComponentKeys'>
): GrantComponentGroup['key'][] {
  if (Array.isArray(sec.boundComponentKeys) && sec.boundComponentKeys.length > 0) {
    return sec.boundComponentKeys;
  }

  const text = `${sec.title} ${sec.questionPrompt || ''} ${sec.instruction || ''}`.toLowerCase();
  const keys = new Set<GrantComponentGroup['key']>();

  if (/\b(summary|overview|align|priority|priorities|strategic|goal|purpose|rationale|why)\b/.test(text)) {
    keys.add('priorities');
    keys.add('objectives');
  }
  if (/\b(objective|specific aim|purpose|sub-objective|result)\b/.test(text)) {
    keys.add('objectives');
    keys.add('subObjectives');
  }
  if (/\b(outcome|impact|change|theory of change|long-term)\b/.test(text)) {
    keys.add('outcomes');
  }
  if (/\b(output|deliverable|target|beneficiar|milestone)\b/.test(text)) {
    keys.add('outputs');
  }
  if (/\b(activit|method|approach|implement|workplan|intervention|training|delivery|schedule)\b/.test(text)) {
    keys.add('activities');
  }
  if (/\b(meal|m&e|monitor|evaluat|indicator|kpi|baseline|target|verification|learning|accountability)\b/.test(text)) {
    keys.add('indicators');
  }
  if (/\b(budget|cost|financ|ceiling|indirect|overhead|match|co-financ|value for money|grant amount|funding request)\b/.test(text)) {
    keys.add('budgetCeilings');
  }

  if (keys.size === 0) {
    if (sec.itemType === 'field' || sec.itemType === 'subfield') {
      keys.add('priorities');
    } else {
      keys.add('priorities');
      keys.add('objectives');
    }
  }

  return Array.from(keys);
}

export function parseBudgetConstraints(
  ceilings: string[],
  customNotes = ''
): ParsedBudgetConstraint[] {
  const inputs = [
    ...ceilings,
    ...customNotes
      .split(/\n|;/)
      .map((s) => s.trim())
      .filter(Boolean),
  ];

  const constraints: ParsedBudgetConstraint[] = [];
  const seen = new Set<string>();

  for (const raw of inputs) {
    const clean = raw.trim();
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());

    const lower = clean.toLowerCase();
    const pctMatch = clean.match(/(\d+(?:\.\d+)?)\s*%/);
    const amountMatch = clean.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k|m|million)?/i);

    let numericAmount: number | undefined;
    if (amountMatch) {
      let base = Number(amountMatch[1].replace(/,/g, ''));
      const suffix = (amountMatch[2] || '').toLowerCase();
      if (suffix === 'k') base *= 1_000;
      if (suffix === 'm' || suffix === 'million') base *= 1_000_000;
      if (Number.isFinite(base)) numericAmount = base;
    }

    if (/(indirect|overhead|nicra|admin(?:istrative)?|hq support)/i.test(lower) && pctMatch) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'indirect_pct_cap',
        numericLimit: Number(pctMatch[1]),
        targetCategory: 'Indirect Costs',
      });
    } else if (/(co-financ|match|cost[- ]?share)/i.test(lower) && pctMatch) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'co_financing_pct',
        numericLimit: Number(pctMatch[1]),
      });
    } else if (/(equipment|travel|staff|personnel|capital|construction|procurement)/i.test(lower) && pctMatch) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'category_pct_cap',
        numericLimit: Number(pctMatch[1]),
        targetCategory: lower.includes('equipment')
          ? 'Equipment'
          : lower.includes('travel')
          ? 'Travel'
          : lower.includes('personnel') || lower.includes('staff')
          ? 'Personnel'
          : 'Program',
      });
    } else if (/(ineligible|disallowed|prohibited|unallowable|not allowed|excluded)/i.test(lower)) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'disallowed_cost',
      });
    } else if (/(minimum|min\b|at least)/i.test(lower) && numericAmount) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'min_total',
        numericLimit: numericAmount,
      });
    } else if (numericAmount) {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'max_total',
        numericLimit: numericAmount,
      });
    } else {
      constraints.push({
        id: `bc-${constraints.length + 1}`,
        label: clean,
        constraintType: 'disallowed_cost',
      });
    }
  }

  return constraints;
}

export interface BudgetValidationResult {
  compliant: boolean;
  totalAmount: number;
  directAmount: number;
  indirectAmount: number;
  indirectPct: number;
  violations: Array<{ constraintLabel: string; message: string }>;
}

export function validateBudgetAgainstConstraints(
  sheets: BudgetSheet[],
  constraints: ParsedBudgetConstraint[]
): BudgetValidationResult {
  let totalAmount = 0;
  let indirectAmount = 0;
  const rowLabels: Array<{ label: string; amount: number }> = [];

  for (const sheet of sheets || []) {
    for (const row of sheet.rows || []) {
      const amountCol = Object.keys(row).find((k) =>
        /(amount|total|cost|budget|usd|\$)/i.test(k) && !/%/.test(k)
      );
      const rawVal = amountCol ? row[amountCol] : undefined;
      const numeric =
        typeof rawVal === 'number'
          ? rawVal
          : typeof rawVal === 'string'
          ? Number(rawVal.replace(/[^0-9.-]/g, ''))
          : 0;
      const labelText = Object.values(row)
        .filter((v) => typeof v === 'string')
        .join(' ')
        .trim();

      const isTotalSummaryRow = /\b(grand total|total budget|subtotal|total ask)\b/i.test(labelText);
      if (Number.isFinite(numeric) && numeric > 0 && !isTotalSummaryRow) {
        totalAmount += numeric;
        rowLabels.push({ label: labelText, amount: numeric });
        if (/\b(indirect|overhead|nicra|admin fee|icr)\b/i.test(labelText)) {
          indirectAmount += numeric;
        }
      }
    }
  }

  const directAmount = Math.max(0, totalAmount - indirectAmount);
  const indirectPct = directAmount > 0 ? Math.round((indirectAmount / directAmount) * 1000) / 10 : 0;
  const violations: Array<{ constraintLabel: string; message: string }> = [];

  for (const c of constraints || []) {
    if (c.constraintType === 'max_total' && c.numericLimit && totalAmount > c.numericLimit) {
      violations.push({
        constraintLabel: c.label,
        message: `Budget total ($${totalAmount.toLocaleString()}) exceeds donor ceiling of $${c.numericLimit.toLocaleString()}.`,
      });
    }
    if (c.constraintType === 'min_total' && c.numericLimit && totalAmount > 0 && totalAmount < c.numericLimit) {
      violations.push({
        constraintLabel: c.label,
        message: `Budget total ($${totalAmount.toLocaleString()}) is below donor minimum of $${c.numericLimit.toLocaleString()}.`,
      });
    }
    if (
      c.constraintType === 'indirect_pct_cap' &&
      c.numericLimit !== undefined &&
      indirectAmount > 0 &&
      indirectPct > c.numericLimit
    ) {
      violations.push({
        constraintLabel: c.label,
        message: `Indirect cost ratio (${indirectPct}%) exceeds donor cap of ${c.numericLimit}%.`,
      });
    }
    if (
      c.constraintType === 'category_pct_cap' &&
      c.numericLimit !== undefined &&
      c.targetCategory &&
      totalAmount > 0
    ) {
      const catSum = rowLabels
        .filter((r) => r.label.toLowerCase().includes(c.targetCategory!.toLowerCase()))
        .reduce((sum, r) => sum + r.amount, 0);
      const pct = Math.round((catSum / totalAmount) * 1000) / 10;
      if (pct > c.numericLimit) {
        violations.push({
          constraintLabel: c.label,
          message: `${c.targetCategory} share (${pct}%) exceeds cap of ${c.numericLimit}%.`,
        });
      }
    }
  }

  return {
    compliant: violations.length === 0,
    totalAmount,
    directAmount,
    indirectAmount,
    indirectPct,
    violations,
  };
}

export interface WorkspaceReadinessSummary {
  totalSections: number;
  completedSections: number;
  totalMandatory: number;
  completedMandatory: number;
  overLimitCount: number;
  ambiguousReviewCount: number;
  unresolvedCommentsCount: number;
  verifiedEligibilityCount: number;
  totalEligibilityCount: number;
  lockedCount: number;
  approvedSectionsCount: number;
  budgetCheck: BudgetValidationResult;
  readinessPercent: number;
  canSubmit: boolean;
}

export function isSectionPopulated(sec: ProposalSection): boolean {
  if (sec.itemType === 'table') {
    return (
      (sec.tableRows || []).some((row) =>
        Object.values(row).some((v) => String(v || '').trim().length > 0)
      ) || sec.content.trim().length > 0
    );
  }
  if (sec.itemType === 'attachment') {
    return Boolean(sec.attachmentFileName?.trim()) || sec.content.trim().length > 0;
  }
  return sec.content.trim().length > 0;
}

export function computeWorkspaceReadiness(
  app: GrantApplicationWorkspace
): WorkspaceReadinessSummary {
  const sections = app.sections || [];
  let completedSections = 0;
  let totalMandatory = 0;
  let completedMandatory = 0;
  let overLimitCount = 0;
  let ambiguousReviewCount = 0;
  let unresolvedCommentsCount = 0;
  let lockedCount = 0;
  let approvedSectionsCount = 0;

  for (const sec of sections) {
    const populated = isSectionPopulated(sec);
    if (populated) completedSections += 1;
    if (sec.mandatory) {
      totalMandatory += 1;
      if (populated) completedMandatory += 1;
    }
    const wordCount = sec.content.trim() ? sec.content.trim().split(/\s+/).length : 0;
    const overWords = sec.wordLimit > 0 && wordCount > sec.wordLimit;
    const overChars =
      typeof sec.charLimit === 'number' && sec.charLimit > 0 && sec.content.length > sec.charLimit;
    if (overWords || overChars) overLimitCount += 1;
    if (sec.provenance?.needsHumanReview) ambiguousReviewCount += 1;
    if (sec.lockedAgainstAi) lockedCount += 1;
    if (sec.approvalStatus === 'approved') approvedSectionsCount += 1;
    unresolvedCommentsCount += (sec.comments || []).filter((c) => !c.resolved).length;
  }

  const eligibility = app.eligibilityChecklist || [];
  const verifiedEligibilityCount = eligibility.filter((e) => e.verified).length;
  const totalEligibilityCount = eligibility.length;

  const constraints =
    app.parsedBudgetConstraints && app.parsedBudgetConstraints.length > 0
      ? app.parsedBudgetConstraints
      : parseBudgetConstraints(
          app.grantComponents?.budgetCeilings?.selected || [],
          app.grantComponents?.budgetCeilings?.customNotes || ''
        );

  const budgetCheck = validateBudgetAgainstConstraints(app.budgetSheets || [], constraints);

  const mandatoryPct = totalMandatory > 0 ? completedMandatory / totalMandatory : 1;
  const limitPenalty = overLimitCount > 0 ? 0.15 : 0;
  const budgetPenalty = budgetCheck.compliant ? 0 : 0.15;
  const eligFactor =
    totalEligibilityCount > 0 ? 0.15 * (verifiedEligibilityCount / totalEligibilityCount) : 0.15;
  const rawPct = Math.round(Math.max(0, Math.min(1, mandatoryPct * 0.85 + eligFactor - limitPenalty - budgetPenalty)) * 100);

  const canSubmit =
    completedMandatory === totalMandatory &&
    overLimitCount === 0 &&
    budgetCheck.compliant &&
    unresolvedCommentsCount === 0;

  return {
    totalSections: sections.length,
    completedSections,
    totalMandatory,
    completedMandatory,
    overLimitCount,
    ambiguousReviewCount,
    unresolvedCommentsCount,
    verifiedEligibilityCount,
    totalEligibilityCount,
    lockedCount,
    approvedSectionsCount,
    budgetCheck,
    readinessPercent: rawPct,
    canSubmit,
  };
}

export interface WordDiffToken {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

export function computeWordDiff(oldText: string, newText: string): WordDiffToken[] {
  const a = oldText.trim() ? oldText.trim().split(/\s+/) : [];
  const b = newText.trim() ? newText.trim().split(/\s+/) : [];

  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return [{ type: 'add', text: b.join(' ') }];
  if (b.length === 0) return [{ type: 'remove', text: a.join(' ') }];

  // Guard LCS memory for very large texts
  if (a.length * b.length > 160_000) {
    return [
      { type: 'remove', text: oldText },
      { type: 'add', text: newText },
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const tokens: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      tokens.push({ type: 'equal', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ type: 'remove', text: a[i] });
      i++;
    } else {
      tokens.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    tokens.push({ type: 'remove', text: a[i++] });
  }
  while (j < n) {
    tokens.push({ type: 'add', text: b[j++] });
  }

  // Coalesce adjacent tokens of the same type
  const merged: WordDiffToken[] = [];
  for (const t of tokens) {
    const last = merged[merged.length - 1];
    if (last && last.type === t.type) {
      last.text = `${last.text} ${t.text}`;
    } else {
      merged.push({ ...t });
    }
  }
  return merged;
}

// ---- Imported donor guidelines: selection + prompt rendering ----

export const GUIDANCE_CATEGORY_ORDER: GuidanceRequirementCategory[] = [
  'eligibility',
  'evaluation',
  'content',
  'formatting',
  'budget',
  'compliance',
  'submission',
];

export const GUIDANCE_CATEGORY_LABELS: Record<GuidanceRequirementCategory, string> = {
  eligibility: 'Eligibility',
  evaluation: 'Evaluation & Scoring',
  content: 'Required Content',
  formatting: 'Formatting & Limits',
  budget: 'Budget & Financial',
  compliance: 'Cross-Cutting Compliance',
  submission: 'Submission',
};

function normalizeGuidanceTarget(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Requirements that govern a specific writable item. Unscoped requirements apply to every item;
 * scoped ones apply when the item title, question, or parent heading matches the donor's reference.
 */
export function selectGuidanceRequirementsForSection(
  dossier: GuidanceDossier | undefined,
  sec: Pick<ProposalSection, 'title' | 'questionPrompt' | 'instruction' | 'parentTitle'>
): GuidanceRequirement[] {
  const requirements = dossier?.requirements || [];
  if (requirements.length === 0) return [];

  const itemHaystack = normalizeGuidanceTarget(
    `${sec.title} ${sec.parentTitle || ''} ${sec.questionPrompt || ''} ${sec.instruction || ''}`
  );
  const itemTitle = normalizeGuidanceTarget(sec.title);

  return requirements.filter((req) => {
    const targets = (req.appliesTo || [])
      .map(normalizeGuidanceTarget)
      .filter((t) => t.length >= 3);
    if (targets.length === 0) return true;
    return targets.some(
      (target) =>
        itemHaystack.includes(target) ||
        (itemTitle.length >= 3 && target.includes(itemTitle))
    );
  });
}

/** Renders the imported guidelines as a binding block for AI writing/improving prompts. */
export function buildGuidanceDirectiveBlock(
  dossier: GuidanceDossier | undefined,
  options: { maxSourceChars?: number } = {}
): string {
  const maxSourceChars = options.maxSourceChars ?? 24000;
  const requirements = dossier?.requirements || [];
  const sourceText = (dossier?.sourceText || '').trim();

  if (requirements.length === 0 && !sourceText) {
    return 'None imported. Draft strictly from the item-level donor instructions, grant components, and organization evidence.';
  }

  const requirementLines: string[] = requirements.length > 0
    ? requirements.map((req) => {
        const meta = [
          GUIDANCE_CATEGORY_LABELS[req.category] || req.category,
          req.weight ? `weight ${req.weight}` : '',
        ]
          .filter(Boolean)
          .join(', ');
        const scope =
          req.appliesTo && req.appliesTo.length > 0
            ? `applies to: ${req.appliesTo.join('; ')}`
            : 'applies to: all items';
        const excerpt = req.sourceExcerpt ? ` | donor text: "${req.sourceExcerpt}"` : '';
        return `[${req.id}] (${meta}) ${req.requirement} — ${scope}${excerpt}`;
      })
    : ['No numbered requirements were extracted; use the verbatim guidance below.'];

  const excerpt =
    sourceText.length > 0
      ? `Verbatim donor guidance (authoritative):\n"""\n${sourceText.slice(0, maxSourceChars)}${
          sourceText.length > maxSourceChars ? '\n[guidance text truncated — honour the numbered requirements above for omitted passages]' : ''
        }\n"""`
      : 'Verbatim guidance text was not captured (image-only or login-gated source); rely on the numbered requirements and item-level instructions above.';

  return `DONOR GUIDELINES DOSSIER (BINDING — imported from ${dossier?.sourceLabel || 'donor guidance'}${
    dossier?.sourceType ? ` as ${dossier.sourceType}` : ''
  }${dossier?.importedAt ? ` on ${dossier.importedAt}` : ''}; ${sourceText.length} characters of guidance):
${requirementLines.join('\n')}

${excerpt}`;
}
