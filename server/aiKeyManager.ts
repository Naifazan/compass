import { GoogleGenAI } from '@google/genai';
import {
  extractCloudflareGatewayHintsFromEnv,
  findEnvSecretsMatching,
  normalizeEnvKeyName,
  sanitizeSecretTokenValue,
  testAiGatewayKeyItem,
  testCandidKey,
  testClassifierDevKeyItem,
  testCloudflareTokenItem,
  testCohereKeyItem,
  testFirecrawlKey,
  testOpenAiKeyItem,
  testPineconeKeyItem,
  testTavilyKey,
  testUnstructuredKeyItem,
  type ProviderTestResult,
} from './services/externalApis.ts';

export interface ManagedKeyInfo {
  id: string;
  envVar: string;
  provider:
    | 'gemini'
    | 'groq'
    | 'openai'
    | 'cohere'
    | 'aigateway'
    | 'cloudflare'
    | 'aifree';
  masked: string;
  healthy: boolean;
  status: 'active' | 'cooldown' | 'exhausted' | 'error';
  cooldownUntil: number;
  lastUsedAt: string | null;
  lastError: string | null;
  successCount: number;
  errorCount: number;
  rateLimitCount: number;
  supportsNeon?: boolean;
}

interface InternalKeyItem extends ManagedKeyItemBase {
  client?: GoogleGenAI;
}

type ManagedKeyItemBase = ManagedKeyInfo & {
  secretValue: string;
};

class AiKeyManager {
  private geminiKeys: InternalKeyItem[] = [];
  private groqKeys: ManagedKeyItemBase[] = [];
  private openaiKeys: ManagedKeyItemBase[] = [];
  private cohereKeys: ManagedKeyItemBase[] = [];
  private aiGatewayKeys: ManagedKeyItemBase[] = [];
  private cloudflareKeys: ManagedKeyItemBase[] = [];
  private aifreeKeys: ManagedKeyItemBase[] = [];
  private cloudflareAccountIdCache: string | null = null;
  private currentIndex = 0;
  private cohereIndex = 0;
  private initialized = false;

  constructor() {
    this.refreshKeys();
  }

  public maskKey(raw: string): string {
    if (!raw) return 'Not Configured';
    const trimmed = raw.trim();
    if (trimmed.length <= 10) return `${trimmed.slice(0, 3)}...${trimmed.slice(-2)}`;
    return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
  }

  private mergePool<T extends ManagedKeyItemBase>(
    existingPool: T[],
    discovered: Array<{ envVar: string; value: string }>,
    provider: ManagedKeyInfo['provider'],
    idPrefix: string,
    decorate?: (envVar: string, val: string) => Partial<T>
  ): T[] {
    const seen = new Set<string>();
    const next: T[] = [];
    for (const item of discovered) {
      if (!item.value || seen.has(item.value)) continue;
      seen.add(item.value);
      const existing = existingPool.find((k) => k.secretValue === item.value);
      if (existing) {
        next.push(existing);
      } else {
        const base: ManagedKeyItemBase = {
          id: `${idPrefix}-${next.length + 1}`,
          envVar: item.envVar,
          provider,
          masked: this.maskKey(item.value),
          secretValue: item.value,
          healthy: true,
          status: 'active',
          cooldownUntil: 0,
          lastUsedAt: null,
          lastError: null,
          successCount: 0,
          errorCount: 0,
          rateLimitCount: 0,
        };
        next.push({
          ...base,
          ...(decorate ? decorate(item.envVar, item.value) : {}),
        } as T);
      }
    }
    return next;
  }

  public refreshKeys(): void {
    // 1. Gemini / Google AI Keys (includes GEMINI_API_KEY*, GOOGLE_API_KEY*, Gemini 4 Neon API Token)
    const rawGeminiList: Array<{ envVar: string; value: string }> = [];
    for (const [envVar, rawVal] of Object.entries(process.env)) {
      const norm = normalizeEnvKeyName(envVar);
      const clean = sanitizeSecretTokenValue(rawVal);
      if (!clean) continue;

      const isExplicitModelVar = norm === 'geminimodel' || norm === 'geminifastmodel';
      if (isExplicitModelVar) {
        // Only treat model env vars as keys if user accidentally pasted an AIza/AQ key there
        if (!/^(AQ\.|AIza)/i.test(clean)) continue;
      }

      const isGeminiKeyVar =
        !clean.startsWith('cfut_') &&
        (norm.startsWith('geminiapikey') ||
          norm.startsWith('googleapikey') ||
          (norm.includes('gemini') && (norm.includes('key') || norm.includes('token'))) ||
          (norm.includes('legacy') && /^(AQ\.|AIza)/i.test(clean)));

      if (isGeminiKeyVar) {
        rawGeminiList.push({ envVar, value: clean });
      }
    }

    // Prioritize explicit GEMINI_API_KEY / GEMINI_API_KEY2 order cleanly
    rawGeminiList.sort((a, b) => {
      const weight = (n: string) => {
        if (n === 'GEMINI_API_KEY') return 0;
        if (n === 'GEMINI_API_KEY2') return 1;
        return 2;
      };
      return weight(a.envVar) - weight(b.envVar);
    });

    this.geminiKeys = this.mergePool<InternalKeyItem>(
      this.geminiKeys,
      rawGeminiList,
      'gemini',
      'gemini',
      (envVar, val) => ({
        supportsNeon: normalizeEnvKeyName(envVar).includes('neon'),
        client: new GoogleGenAI({
          apiKey: val,
          httpOptions: {
            timeout: 55_000,
            retryOptions: {
              attempts: 1,
              initialDelay: 0.2,
              maxDelay: 1,
              expBase: 2,
              jitter: 0.2,
              httpStatusCodes: [408, 429, 500, 502, 503, 504],
            },
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }),
      })
    );

    // 2. Groq / GROK keys
    const groqList = findEnvSecretsMatching(['grokapikey', 'groqapikey']);
    this.groqKeys = this.mergePool(this.groqKeys, groqList, 'groq', 'groq');

    // 3. OpenAI keys (OPENAI_API_KEY* or sk- legacy keys)
    const openaiList = findEnvSecretsMatching(['openai']);
    for (const leg of findEnvSecretsMatching(['legacy'])) {
      if (leg.value.startsWith('sk-') && !leg.value.startsWith('sk-free')) {
        openaiList.push(leg);
      }
    }
    this.openaiKeys = this.mergePool(this.openaiKeys, openaiList, 'openai', 'openai');

    // 4. Cohere dual-key pool (Cohere_API_key, Cohere_API_key1, COHERE_API_KEY*)
    const cohereList = findEnvSecretsMatching(['cohere']);
    this.cohereKeys = this.mergePool(this.cohereKeys, cohereList, 'cohere', 'cohere');

    // 5. AI Gateway keys
    const gatewayList = findEnvSecretsMatching(['aigateway'], ['example']);
    this.aiGatewayKeys = this.mergePool(this.aiGatewayKeys, gatewayList, 'aigateway', 'aigateway');

    // 6. Cloudflare API tokens (includes cfut_* tokens such as Cloudflare_API_token & Gemini_4_Neon_API_Token)
    const cfList = findEnvSecretsMatching(['cloudflare']);
    for (const [envVar, rawVal] of Object.entries(process.env)) {
      const clean = sanitizeSecretTokenValue(rawVal);
      if (
        clean &&
        clean.startsWith('cfut_') &&
        !normalizeEnvKeyName(envVar).includes('aigateway') &&
        !cfList.some((c) => c.value === clean)
      ) {
        cfList.push({ envVar, value: clean });
      }
    }
    this.cloudflareKeys = this.mergePool(this.cloudflareKeys, cfList, 'cloudflare', 'cloudflare');

    // 7. AIFree keys
    const aifreeList = findEnvSecretsMatching(['aifreeapikey']);
    this.aifreeKeys = this.mergePool(this.aifreeKeys, aifreeList, 'aifree', 'aifree');

    this.initialized = true;
  }

  public getGeminiKeys(): InternalKeyItem[] {
    if (!this.initialized || this.geminiKeys.length === 0) {
      this.refreshKeys();
    }
    return this.geminiKeys;
  }

  public hasAvailableGeminiKey(): boolean {
    const now = Date.now();
    return this.getGeminiKeys().some((k) => k.cooldownUntil <= now && k.status !== 'error');
  }

  public hasFastFallbackAvailable(): boolean {
    return (
      this.groqKeys.length > 0 ||
      this.openaiKeys.length > 0 ||
      this.cohereKeys.length > 0 ||
      this.aiGatewayKeys.length > 0 ||
      this.cloudflareKeys.length > 0
    );
  }

  public getPrimaryGeminiClient(): { ai: GoogleGenAI; keyInfo: ManagedKeyInfo } {
    const keys = this.getGeminiKeys();
    if (keys.length === 0) {
      throw new Error(
        'No Gemini API Key found in environment. Please add GEMINI_API_KEY in Settings > Secrets.'
      );
    }

    const now = Date.now();
    const available = keys.filter((k) => k.cooldownUntil <= now && k.status !== 'error');
    if (available.length > 0) {
      const selected = available[this.currentIndex % available.length];
      this.currentIndex = (this.currentIndex + 1) % available.length;
      selected.lastUsedAt = new Date().toISOString();
      return { ai: selected.client!, keyInfo: selected };
    }

    const sorted = [...keys].sort((a, b) => a.cooldownUntil - b.cooldownUntil);
    const fallback = sorted[0];
    fallback.cooldownUntil = 0;
    fallback.status = 'active';
    fallback.lastUsedAt = new Date().toISOString();
    return { ai: fallback.client!, keyInfo: fallback };
  }

  public markKeyQuotaExceeded(keyId: string, errorMsg: string): void {
    const key = this.geminiKeys.find((k) => k.id === keyId);
    if (key) {
      key.rateLimitCount += 1;
      key.errorCount += 1;
      key.lastError = errorMsg;
      key.cooldownUntil = Date.now() + 35 * 1000;
      key.status = 'cooldown';
      console.warn(
        `[AI Key Manager] Gemini key ${key.envVar} (${key.masked}) hit quota (429). Placed in 35s cooldown.`
      );
    }
  }

  public markKeySuccess(keyId: string): void {
    const key = this.geminiKeys.find((k) => k.id === keyId);
    if (key) {
      key.successCount += 1;
      key.lastError = null;
      key.status = 'active';
      key.cooldownUntil = 0;
    }
  }

  public markKeyError(keyId: string, errorMsg: string): void {
    const key = this.geminiKeys.find((k) => k.id === keyId);
    if (key) {
      key.errorCount += 1;
      key.lastError = errorMsg;
    }
  }

  /**
   * Execute an operation with automatic multi-key failover across all Gemini keys.
   */
  public async executeWithGeminiFailover<T>(
    run: (ai: GoogleGenAI, keyInfo: ManagedKeyInfo) => Promise<T>,
    options?: { skipCooldownRetryIfGroqAvailable?: boolean }
  ): Promise<T> {
    const keys = this.getGeminiKeys();
    if (keys.length === 0) {
      throw new Error(
        'No Gemini API Key configured. Please add GEMINI_API_KEY in Settings > Secrets.'
      );
    }

    const now = Date.now();
    const readyKeys = keys.filter((k) => k.cooldownUntil <= now);
    if (
      readyKeys.length === 0 &&
      options?.skipCooldownRetryIfGroqAvailable &&
      this.hasFastFallbackAvailable()
    ) {
      throw new Error('429 RESOURCE_EXHAUSTED: All Gemini keys in cooldown; routing to fast backup.');
    }

    const orderedKeys =
      readyKeys.length > 0
        ? [...readyKeys].sort((a, b) => a.errorCount - b.errorCount)
        : [[...keys].sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0]];

    let lastError: any = null;

    for (let i = 0; i < orderedKeys.length; i++) {
      const candidate = orderedKeys[i];
      try {
        candidate.lastUsedAt = new Date().toISOString();
        const result = await run(candidate.client!, candidate);
        this.markKeySuccess(candidate.id);
        return result;
      } catch (err: any) {
        lastError = err;
        const msg = err?.message || String(err);
        const lowerMsg = msg.toLowerCase();
        const status = err?.status || err?.statusCode;
        const isQuota =
          status === 429 ||
          status === 503 ||
          lowerMsg.includes('429') ||
          lowerMsg.includes('503') ||
          lowerMsg.includes('resource_exhausted') ||
          lowerMsg.includes('unavailable') ||
          lowerMsg.includes('quota') ||
          lowerMsg.includes('high demand') ||
          lowerMsg.includes('exceeded your current quota');

        const isTransientOrKeySpecific =
          status === 401 ||
          status === 403 ||
          status === 408 ||
          status === 500 ||
          status === 502 ||
          status === 504 ||
          lowerMsg.includes('timeout') ||
          lowerMsg.includes('timed out') ||
          lowerMsg.includes('aborted') ||
          lowerMsg.includes('etimedout') ||
          lowerMsg.includes('econnreset') ||
          lowerMsg.includes('econnrefused') ||
          lowerMsg.includes('enotfound') ||
          lowerMsg.includes('network') ||
          lowerMsg.includes('fetch') ||
          lowerMsg.includes('socket') ||
          lowerMsg.includes('api_key_invalid') ||
          lowerMsg.includes('api key not valid') ||
          lowerMsg.includes('permission_denied');

        if (isQuota) {
          this.markKeyQuotaExceeded(candidate.id, msg);
          if (i < orderedKeys.length - 1) {
            console.warn(
              `[AI Key Manager] Quota error on ${candidate.envVar}. Failing over to ${orderedKeys[i + 1].envVar}...`
            );
            continue;
          }
        } else if (isTransientOrKeySpecific) {
          this.markKeyError(candidate.id, msg);
          candidate.cooldownUntil = Date.now() + 60 * 1000;
          candidate.status = 'cooldown';
          if (i < orderedKeys.length - 1) {
            console.warn(
              `[AI Key Manager] Key/network error on ${candidate.envVar} (${msg.slice(0, 80)}). Failing over to ${orderedKeys[i + 1].envVar}...`
            );
            continue;
          }
        } else {
          this.markKeyError(candidate.id, msg);
          throw err;
        }
      }
    }

    // Free-tier projects hit short 429/503 "high demand" bursts. With a single key there is no
    // alternate key to fail over to, so wait out the cooldown once instead of failing the run.
    const errStatus = (lastError as any)?.status || (lastError as any)?.statusCode;
    const errMsg = String((lastError as any)?.message || lastError || '');
    const retryable =
      errStatus === 429 ||
      errStatus === 503 ||
      /429|503|resource_exhausted|unavailable|high demand|quota/i.test(errMsg);

    if (retryable && orderedKeys.length === 1) {
      const waitMs = Math.min(
        Math.max(orderedKeys[0].cooldownUntil - Date.now(), 8_000),
        20_000
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      try {
        const result = await run(orderedKeys[0].client!, orderedKeys[0]);
        this.markKeySuccess(orderedKeys[0].id);
        return result;
      } catch (retryErr) {
        throw retryErr;
      }
    }

    throw lastError;
  }

  private async runGroqDirect(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    const groqItem = this.groqKeys[0];
    if (!groqItem?.secretValue) return null;

    const messages = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    messages.push({ role: 'user', content: params.prompt });

    const modelsToTry = [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'openai/gpt-oss-20b',
    ];

    for (const model of modelsToTry) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqItem.secretValue}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: params.temperature ?? 0.4,
            max_tokens: params.maxTokens ?? 2048,
          }),
          signal: AbortSignal.timeout(14_000),
        });

        if (res.ok) {
          const data = (await res.json()) as any;
          const text = data?.choices?.[0]?.message?.content?.trim();
          if (text) {
            groqItem.successCount += 1;
            groqItem.lastUsedAt = new Date().toISOString();
            groqItem.lastError = null;
            groqItem.status = 'active';
            return text;
          }
        } else {
          const errText = await res.text().catch(() => '');
          groqItem.lastError = `HTTP ${res.status}: ${errText.slice(0, 120)}`;
        }
      } catch (err) {
        groqItem.lastError = err instanceof Error ? err.message : String(err);
      }
    }
    return null;
  }

  public async executeOpenAiFallback(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    const now = Date.now();
    for (const keyItem of this.openaiKeys) {
      if (keyItem.cooldownUntil > now) continue;
      if (/^\d+$/.test(keyItem.secretValue)) continue;

      const messages = [];
      if (params.systemInstruction) {
        messages.push({ role: 'system', content: params.systemInstruction });
      }
      messages.push({ role: 'user', content: params.prompt });

      for (const model of ['gpt-4o-mini', 'gpt-4.1-mini']) {
        try {
          const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${keyItem.secretValue}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              messages,
              temperature: params.temperature ?? 0.35,
              max_tokens: params.maxTokens ?? 2048,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (res.ok) {
            const data = (await res.json()) as any;
            const text = data?.choices?.[0]?.message?.content?.trim();
            if (text) {
              keyItem.successCount += 1;
              keyItem.lastUsedAt = new Date().toISOString();
              keyItem.lastError = null;
              keyItem.status = 'active';
              return text;
            }
          } else {
            const errText = await res.text().catch(() => '');
            keyItem.errorCount += 1;
            keyItem.lastError = `HTTP ${res.status}: ${errText.slice(0, 120)}`;
            if (res.status === 401 || res.status === 403) {
              keyItem.status = 'error';
              keyItem.cooldownUntil = Date.now() + 300_000;
              break;
            }
            if (res.status === 429) {
              keyItem.rateLimitCount += 1;
              keyItem.status = 'cooldown';
              keyItem.cooldownUntil = Date.now() + 60_000;
              break;
            }
          }
        } catch (err) {
          keyItem.errorCount += 1;
          keyItem.lastError = err instanceof Error ? err.message : String(err);
        }
      }
    }
    return null;
  }

  public async executeCohereFallback(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    if (this.cohereKeys.length === 0) return null;

    const now = Date.now();
    const startIdx = this.cohereIndex % this.cohereKeys.length;
    this.cohereIndex = (this.cohereIndex + 1) % this.cohereKeys.length;
    const ordered = [
      ...this.cohereKeys.slice(startIdx),
      ...this.cohereKeys.slice(0, startIdx),
    ];

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    messages.push({ role: 'user', content: params.prompt });

    for (const keyItem of ordered) {
      if (keyItem.cooldownUntil > now) continue;
      for (const model of ['command-a-03-2025', 'command-r-08-2024', 'command-r-plus-08-2024']) {
        try {
          const res = await fetch('https://api.cohere.com/v2/chat', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${keyItem.secretValue}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              messages,
              temperature: params.temperature ?? 0.35,
              max_tokens: params.maxTokens ?? 2048,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              message?: { content?: Array<{ type?: string; text?: string }> };
            };
            const text = (data.message?.content || [])
              .map((c) => c.text || '')
              .join('')
              .trim();
            if (text) {
              keyItem.successCount += 1;
              keyItem.lastUsedAt = new Date().toISOString();
              keyItem.lastError = null;
              keyItem.status = 'active';
              return text;
            }
          } else {
            const errText = await res.text().catch(() => '');
            keyItem.errorCount += 1;
            keyItem.lastError = `HTTP ${res.status}: ${errText.slice(0, 120)}`;
            if (res.status === 401 || res.status === 403) {
              keyItem.status = 'error';
              keyItem.cooldownUntil = Date.now() + 300_000;
              break;
            }
            if (res.status === 429) {
              keyItem.rateLimitCount += 1;
              keyItem.status = 'cooldown';
              keyItem.cooldownUntil = Date.now() + 60_000;
              break;
            }
          }
        } catch (err) {
          keyItem.errorCount += 1;
          keyItem.lastError = err instanceof Error ? err.message : String(err);
        }
      }
    }
    return null;
  }

  public async executeAiGatewayFallback(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    const hints = extractCloudflareGatewayHintsFromEnv();

    for (const keyItem of this.aiGatewayKeys) {
      const messages = [];
      if (params.systemInstruction) {
        messages.push({ role: 'system', content: params.systemInstruction });
      }
      messages.push({ role: 'user', content: params.prompt });

      if (keyItem.secretValue.startsWith('cfut_')) {
        // Cloudflare AI Gateway / Workers AI routing
        const accountId = hints.accountId || (await this.getCloudflareAccountId(keyItem.secretValue));
        if (accountId) {
          const cfEndpoints = [
            ...(hints.gatewayUrl
              ? [`${hints.gatewayUrl}/workers-ai/@cf/meta/llama-3.1-8b-instruct-fast`]
              : []),
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/meta/llama-3.1-8b-instruct-fast`,
          ];
          for (const url of cfEndpoints) {
            try {
              const res = await fetch(url, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${keyItem.secretValue}`,
                  'cf-aig-authorization': `Bearer ${keyItem.secretValue}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  messages,
                  temperature: params.temperature ?? 0.35,
                  max_tokens: params.maxTokens ?? 2048,
                }),
                signal: AbortSignal.timeout(14_000),
              });
              if (res.ok) {
                const data = (await res.json()) as any;
                const text = (
                  data?.result?.response ||
                  data?.choices?.[0]?.message?.content ||
                  ''
                ).trim();
                if (text) {
                  keyItem.successCount += 1;
                  keyItem.lastUsedAt = new Date().toISOString();
                  keyItem.lastError = null;
                  keyItem.status = 'active';
                  return text;
                }
              }
            } catch (err) {
              keyItem.errorCount += 1;
              keyItem.lastError = err instanceof Error ? err.message : String(err);
            }
          }
        }
        continue;
      }

      for (const model of ['openai/gpt-4o-mini', 'google/gemini-2.5-flash']) {
        try {
          const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${keyItem.secretValue}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              messages,
              temperature: params.temperature ?? 0.35,
              max_tokens: params.maxTokens ?? 2048,
            }),
            signal: AbortSignal.timeout(14_000),
          });
          if (res.ok) {
            const data = (await res.json()) as any;
            const text = data?.choices?.[0]?.message?.content?.trim();
            if (text) {
              keyItem.successCount += 1;
              keyItem.lastUsedAt = new Date().toISOString();
              keyItem.lastError = null;
              keyItem.status = 'active';
              return text;
            }
          } else {
            keyItem.errorCount += 1;
            keyItem.lastError = `HTTP ${res.status}`;
          }
        } catch (err) {
          keyItem.errorCount += 1;
          keyItem.lastError = err instanceof Error ? err.message : String(err);
        }
      }
    }
    return null;
  }

  private async getCloudflareAccountId(token: string): Promise<string | null> {
    const hints = extractCloudflareGatewayHintsFromEnv();
    if (hints.accountId) return hints.accountId;

    const explicit = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (explicit) return explicit;
    if (this.cloudflareAccountIdCache) return this.cloudflareAccountIdCache;

    try {
      const res = await fetch('https://api.cloudflare.com/client/v4/accounts?page=1&per_page=1', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = (await res.json()) as { result?: Array<{ id?: string }> };
        const id = data.result?.[0]?.id?.trim();
        if (id) {
          this.cloudflareAccountIdCache = id;
          return id;
        }
      }
    } catch {
      // non-fatal
    }
    return null;
  }

  public async executeCloudflareAiFallback(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    for (const keyItem of this.cloudflareKeys) {
      const accountId = await this.getCloudflareAccountId(keyItem.secretValue);
      if (!accountId) continue;

      const messages = [];
      if (params.systemInstruction) {
        messages.push({ role: 'system', content: params.systemInstruction });
      }
      messages.push({ role: 'user', content: params.prompt });

      for (const model of [
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        '@cf/meta/llama-3.1-8b-instruct-fast',
      ]) {
        try {
          const res = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${keyItem.secretValue}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messages,
                temperature: params.temperature ?? 0.35,
                max_tokens: params.maxTokens ?? 2048,
              }),
              signal: AbortSignal.timeout(14_000),
            }
          );
          if (res.ok) {
            const data = (await res.json()) as {
              result?: { response?: string; choices?: Array<{ message?: { content?: string } }> };
            };
            const text = (
              data.result?.response ||
              data.result?.choices?.[0]?.message?.content ||
              ''
            ).trim();
            if (text) {
              keyItem.successCount += 1;
              keyItem.lastUsedAt = new Date().toISOString();
              keyItem.lastError = null;
              keyItem.status = 'active';
              return text;
            }
          } else {
            keyItem.errorCount += 1;
            keyItem.lastError = `HTTP ${res.status}`;
          }
        } catch (err) {
          keyItem.errorCount += 1;
          keyItem.lastError = err instanceof Error ? err.message : String(err);
        }
      }
    }
    return null;
  }

  /**
   * Unified high-speed fallback cascade across Groq -> OpenAI -> Cohere -> AI Gateway -> Cloudflare Workers AI.
   */
  public async executeGroqFallback(params: {
    systemInstruction?: string;
    prompt: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<string | null> {
    this.refreshKeys();

    const groqText = await this.runGroqDirect(params);
    if (groqText) return groqText;

    const openaiText = await this.executeOpenAiFallback(params);
    if (openaiText) return openaiText;

    const cohereText = await this.executeCohereFallback(params);
    if (cohereText) return cohereText;

    const gatewayText = await this.executeAiGatewayFallback(params);
    if (gatewayText) return gatewayText;

    const cfText = await this.executeCloudflareAiFallback(params);
    if (cfText) return cfText;

    return null;
  }

  /**
   * Safe summary of all managed keys and failover health (masked tokens only)
   */
  public getKeyStatusSummary() {
    this.refreshKeys();
    const now = Date.now();

    const mapPool = (items: ManagedKeyItemBase[]) =>
      items.map((k) => ({
        id: k.id,
        envVar: k.envVar,
        provider: k.provider,
        masked: k.masked,
        healthy: k.healthy,
        status: k.cooldownUntil > now ? 'cooldown' : k.status,
        cooldownSecondsRemaining: Math.max(0, Math.ceil((k.cooldownUntil - now) / 1000)),
        lastUsedAt: k.lastUsedAt,
        lastError: k.lastError,
        successCount: k.successCount,
        errorCount: k.errorCount,
        rateLimitCount: k.rateLimitCount,
        ...(k.supportsNeon ? { supportsNeon: true } : {}),
      }));

    const geminiList = mapPool(this.geminiKeys);
    const openaiList = mapPool(this.openaiKeys);
    const cohereList = mapPool(this.cohereKeys);
    const aiGatewayList = mapPool(this.aiGatewayKeys);
    const cloudflareList = mapPool(this.cloudflareKeys);

    const groqItem = this.groqKeys[0]
      ? {
          id: this.groqKeys[0].id,
          envVar: this.groqKeys[0].envVar,
          provider: this.groqKeys[0].provider,
          masked: this.groqKeys[0].masked,
          healthy: this.groqKeys[0].healthy,
          status: this.groqKeys[0].status,
          lastUsedAt: this.groqKeys[0].lastUsedAt,
          successCount: this.groqKeys[0].successCount,
          model: 'llama-3.3-70b-versatile & llama-3.1-8b-instant',
        }
      : null;

    const aifreeItem = this.aifreeKeys[0]
      ? {
          id: this.aifreeKeys[0].id,
          envVar: this.aifreeKeys[0].envVar,
          provider: this.aifreeKeys[0].provider,
          masked: this.aifreeKeys[0].masked,
          healthy: this.aifreeKeys[0].healthy,
          status: this.aifreeKeys[0].status,
          lastUsedAt: this.aifreeKeys[0].lastUsedAt,
        }
      : null;

    const activeGeminiCount = geminiList.filter((k) => k.status === 'active').length;

    const pineconeSecrets = findEnvSecretsMatching(['pinecone']);
    const unstructuredSecrets = findEnvSecretsMatching(['unstructured']);
    const classifierSecrets = findEnvSecretsMatching(['classifier']);
    const tavilySecrets = findEnvSecretsMatching(['tavily']);
    const firecrawlSecrets = findEnvSecretsMatching(['firecrawl']);
    const candidSecrets = findEnvSecretsMatching(['candid']);
    const legacySecrets = findEnvSecretsMatching(['legacy']);

    const externalIntegrations = [
      ...cohereList.map((c) => ({
        envVar: c.envVar,
        provider: 'Cohere (Rerank + LLM Backup)',
        configured: true,
        masked: c.masked,
      })),
      ...pineconeSecrets.map((p) => ({
        envVar: p.envVar,
        provider: 'Pinecone (Vector & Rerank)',
        configured: true,
        masked: this.maskKey(p.value),
      })),
      ...unstructuredSecrets.map((u) => ({
        envVar: u.envVar,
        provider: 'Unstructured (PDF/Table Extraction)',
        configured: true,
        masked: this.maskKey(u.value),
      })),
      ...classifierSecrets.map((c) => ({
        envVar: c.envVar,
        provider: 'Classifier.dev (Sector Classification)',
        configured: true,
        masked: this.maskKey(c.value),
      })),
      ...openaiList.map((o) => ({
        envVar: o.envVar,
        provider: 'OpenAI (GPT Backup)',
        configured: true,
        masked: o.masked,
      })),
      ...aiGatewayList.map((g) => ({
        envVar: g.envVar,
        provider: 'AI Gateway',
        configured: true,
        masked: g.masked,
      })),
      ...cloudflareList.map((cf) => ({
        envVar: cf.envVar,
        provider: 'Cloudflare API / Workers AI',
        configured: true,
        masked: cf.masked,
      })),
      ...legacySecrets.map((l) => ({
        envVar: l.envVar,
        provider: 'Legacy API Key',
        configured: true,
        masked: this.maskKey(l.value),
      })),
      {
        envVar: tavilySecrets[0]?.envVar || 'TAVILY_API_KEY',
        provider: 'Tavily Search & Extract',
        configured: tavilySecrets.length > 0,
        masked: tavilySecrets[0] ? this.maskKey(tavilySecrets[0].value) : 'Not Configured',
      },
      {
        envVar: firecrawlSecrets[0]?.envVar || 'FIRECRAWL_API_KEY',
        provider: 'Firecrawl Web Scraper',
        configured: firecrawlSecrets.length > 0,
        masked: firecrawlSecrets[0] ? this.maskKey(firecrawlSecrets[0].value) : 'Not Configured',
      },
      {
        envVar: candidSecrets[0]?.envVar || 'CANDID_API_KEY',
        provider: 'Candid Nonprofit & Grants API',
        configured: candidSecrets.length > 0,
        masked: candidSecrets[0] ? this.maskKey(candidSecrets[0].value) : 'Not Configured',
      },
    ];

    const totalConfigured =
      geminiList.length +
      (groqItem ? 1 : 0) +
      (aifreeItem ? 1 : 0) +
      externalIntegrations.filter((e) => e.configured).length;

    return {
      totalKeysConfigured: totalConfigured,
      activeGeminiCount,
      totalGeminiKeys: geminiList.length,
      rotationEnabled: geminiList.length > 1,
      groqBackupEnabled: Boolean(groqItem),
      multiProviderFallbackEnabled: this.hasFastFallbackAvailable(),
      geminiKeys: geminiList,
      openaiKeys: openaiList,
      cohereKeys: cohereList,
      aiGatewayKeys: aiGatewayList,
      cloudflareKeys: cloudflareList,
      groqBackup: groqItem,
      aifreeKey: aifreeItem,
      externalIntegrations,
      strategy:
        'Multi-Key Gemini Round-Robin + Groq -> OpenAI -> Cohere -> AI Gateway -> Cloudflare Failover + Cohere/Pinecone Rerank + Unstructured PDF',
    };
  }

  /**
   * Parallel health check / ping test across all configured providers (per-key timeout)
   */
  public async testAllKeys(): Promise<{
    results: ProviderTestResult[];
  }> {
    this.refreshKeys();

    const withTimeout = (
      p: Promise<ProviderTestResult>,
      ms: number,
      fallback: ProviderTestResult
    ): Promise<ProviderTestResult> =>
      Promise.race([
        p,
        new Promise<ProviderTestResult>((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);

    const geminiTasks = this.geminiKeys.map((key) =>
      withTimeout(
        (async (): Promise<ProviderTestResult> => {
          const testModel = key.supportsNeon ? 'gemini-4-neon' : 'gemini-3.1-flash-lite';
          try {
            const response = await key.client!.models.generateContent({
              model: testModel,
              contents: 'PING',
            });
            key.status = 'active';
            key.cooldownUntil = 0;
            key.successCount += 1;
            return {
              envVar: key.envVar,
              provider: key.supportsNeon ? 'Gemini 4 Neon' : 'Gemini',
              status: 'ok',
              message: response.text ? `Connected (${testModel}).` : 'Connected.',
            };
          } catch (err: any) {
            // If a key tagged Neon doesn't have Neon access, verify standard free-tier Flash-Lite
            if (key.supportsNeon) {
              try {
                const fallbackRes = await key.client!.models.generateContent({
                  model: 'gemini-3.1-flash-lite',
                  contents: 'PING',
                });
                key.supportsNeon = false;
                key.status = 'active';
                key.cooldownUntil = 0;
                key.successCount += 1;
                return {
                  envVar: key.envVar,
                  provider: 'Gemini',
                  status: 'ok',
                  message: fallbackRes.text
                    ? 'Connected (fell back to gemini-3.1-flash-lite).'
                    : 'Connected.',
                };
              } catch (innerErr: any) {
                err = innerErr;
              }
            }
            const msg = err?.message || String(err);
            if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
              key.status = 'cooldown';
              key.rateLimitCount += 1;
              return {
                envVar: key.envVar,
                provider: 'Gemini',
                status: 'quota_exceeded',
                message: 'Quota exceeded (429). Automated failover active.',
              };
            }
            key.status = 'error';
            return {
              envVar: key.envVar,
              provider: 'Gemini',
              status: 'error',
              message: msg.slice(0, 100),
            };
          }
        })(),
        8000,
        {
          envVar: key.envVar,
          provider: 'Gemini',
          status: 'error',
          message: 'Timed out after 8s.',
        }
      )
    );

    const groqTask = this.groqKeys[0]?.secretValue
      ? withTimeout(
          (async (): Promise<ProviderTestResult> => {
            try {
              const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${this.groqKeys[0].secretValue}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model: 'openai/gpt-oss-20b',
                  messages: [{ role: 'user', content: 'ping' }],
                  max_tokens: 5,
                }),
                signal: AbortSignal.timeout(7000),
              });
              if (res.ok) {
                return {
                  envVar: this.groqKeys[0].envVar,
                  provider: 'Groq (High-Speed Backup)',
                  status: 'ok',
                  message: 'Connected & ready for instant fallback.',
                };
              }
              return {
                envVar: this.groqKeys[0].envVar,
                provider: 'Groq',
                status: 'error',
                message: `HTTP ${res.status}`,
              };
            } catch (err: any) {
              return {
                envVar: this.groqKeys[0].envVar,
                provider: 'Groq',
                status: 'error',
                message: String(err?.message || err).slice(0, 90),
              };
            }
          })(),
          8000,
          {
            envVar: this.groqKeys[0].envVar,
            provider: 'Groq',
            status: 'error',
            message: 'Timed out after 8s.',
          }
        )
      : null;

    const openaiTasks = this.openaiKeys.map((k) =>
      withTimeout(testOpenAiKeyItem(k.envVar, k.secretValue), 8000, {
        envVar: k.envVar,
        provider: 'OpenAI',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const cohereTasks = this.cohereKeys.map((k) =>
      withTimeout(testCohereKeyItem(k.envVar, k.secretValue), 8000, {
        envVar: k.envVar,
        provider: 'Cohere',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const gatewayTasks = this.aiGatewayKeys.map((k) =>
      withTimeout(testAiGatewayKeyItem(k.envVar, k.secretValue), 8000, {
        envVar: k.envVar,
        provider: 'AI Gateway',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const cloudflareTasks = this.cloudflareKeys.map((k) =>
      withTimeout(testCloudflareTokenItem(k.envVar, k.secretValue), 8000, {
        envVar: k.envVar,
        provider: 'Cloudflare',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const pineconeTasks = findEnvSecretsMatching(['pinecone']).map((p) =>
      withTimeout(testPineconeKeyItem(p.envVar, p.value), 8000, {
        envVar: p.envVar,
        provider: 'Pinecone',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const legacyUnstructuredTasks = findEnvSecretsMatching(['legacy'])
      .filter((u) => !/^(AQ\.|AIza|sk-|cfut_|pcsk_)/i.test(u.value))
      .map((u) =>
        withTimeout(testUnstructuredKeyItem(u.envVar, u.value), 9000, {
          envVar: u.envVar,
          provider: 'Unstructured (Legacy Key)',
          status: 'error',
          message: 'Timed out after 9s.',
        })
      );

    const unstructuredTasks = [
      ...findEnvSecretsMatching(['unstructured']).map((u) =>
        withTimeout(testUnstructuredKeyItem(u.envVar, u.value), 9000, {
          envVar: u.envVar,
          provider: 'Unstructured',
          status: 'error',
          message: 'Timed out after 9s.',
        })
      ),
      ...legacyUnstructuredTasks,
    ];

    const classifierTasks = findEnvSecretsMatching(['classifier']).map((c) =>
      withTimeout(testClassifierDevKeyItem(c.envVar, c.value), 8000, {
        envVar: c.envVar,
        provider: 'Classifier.dev',
        status: 'error',
        message: 'Timed out after 8s.',
      })
    );

    const aifreeResult: ProviderTestResult | null = this.aifreeKeys[0]
      ? {
          envVar: this.aifreeKeys[0].envVar,
          provider: 'AIFree',
          status: 'ok',
          message: 'Registered in runtime secret pool.',
        }
      : null;

    const [
      geminiResults,
      groqResult,
      openaiResults,
      cohereResults,
      gatewayResults,
      cloudflareResults,
      pineconeResults,
      unstructuredResults,
      classifierResults,
      externalResults,
    ] = await Promise.all([
      Promise.all(geminiTasks),
      groqTask ? groqTask : Promise.resolve(null),
      Promise.all(openaiTasks),
      Promise.all(cohereTasks),
      Promise.all(gatewayTasks),
      Promise.all(cloudflareTasks),
      Promise.all(pineconeTasks),
      Promise.all(unstructuredTasks),
      Promise.all(classifierTasks),
      Promise.all([
        withTimeout(testTavilyKey(), 8000, {
          envVar: 'TAVILY_API_KEY',
          provider: 'Tavily Search & Extract',
          status: 'error' as const,
          message: 'Timed out after 8s.',
        }),
        withTimeout(testFirecrawlKey(), 8000, {
          envVar: 'FIRECRAWL_API_KEY',
          provider: 'Firecrawl Web Scraper',
          status: 'error' as const,
          message: 'Timed out after 8s.',
        }),
        withTimeout(testCandidKey(), 8000, {
          envVar: 'CANDID_API_KEY',
          provider: 'Candid Nonprofit & Grants API',
          status: 'error' as const,
          message: 'Timed out after 8s.',
        }),
      ]),
    ]);

    const results: ProviderTestResult[] = [
      ...geminiResults,
      ...(groqResult ? [groqResult] : []),
      ...openaiResults,
      ...cohereResults,
      ...gatewayResults,
      ...cloudflareResults,
      ...pineconeResults,
      ...unstructuredResults,
      ...classifierResults,
      ...(aifreeResult ? [aifreeResult] : []),
      ...externalResults,
    ];

    return { results };
  }
}

export const aiKeyManager = new AiKeyManager();
