import React, { useCallback, useEffect, useRef, useState } from 'react';
import { readApiResponse } from '../lib/apiResponse';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  LogIn,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { HelpTooltip } from './HelpTooltip';
import { mirrorChatTurnToFirestore } from '../services/firestoreSync';

export type ChatPersonaKey =
  | 'proposal_strategist'
  | 'compliance_auditor'
  | 'meal_architect'
  | 'grant_researcher';

export type ChatModelMode = 'fast' | 'general_search' | 'deep_reasoning';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  persona: string;
  modelUsed: string;
  content: string;
  sources: Array<{ title: string; uri: string }>;
  createdAt?: string;
}

interface GeminiChatbotDrawerProps {
  open: boolean;
  onClose: () => void;
  activeAppId?: string;
  activeGrantTitle?: string;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PERSONA_OPTIONS: Array<{ value: ChatPersonaKey; label: string }> = [
  { value: 'proposal_strategist', label: 'Proposal Strategist' },
  { value: 'grant_researcher', label: 'Grant Researcher' },
  { value: 'compliance_auditor', label: 'Compliance Auditor' },
  { value: 'meal_architect', label: 'MEAL Architect' },
];

const MODE_OPTIONS: Array<{ value: ChatModelMode; label: string }> = [
  { value: 'general_search', label: 'General + Google Search · Flash' },
  { value: 'deep_reasoning', label: 'Deep Reasoning · Thinking' },
  { value: 'fast', label: 'Fast Response · Flash-Lite' },
];

const STARTER_PROMPTS = [
  'Develop a targeted grant-search strategy for clean water and climate resilience NGOs in East Africa.',
  'Review our indirect cost cap and donor audit compliance gaps before submission.',
  'Propose 4 SMART indicators and baseline targets for rural solar borehole projects.',
];

export const GeminiChatbotDrawer: React.FC<GeminiChatbotDrawerProps> = ({
  open,
  onClose,
  activeAppId,
  activeGrantTitle,
  onNotify,
}) => {
  const { user, authFetch, signInWithGoogle } = useAuth();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [persona, setPersona] = useState<ChatPersonaKey>('grant_researcher');
  const [modelMode, setModelMode] = useState<ChatModelMode>('fast');
  const [searchGrounding, setSearchGrounding] = useState<boolean>(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sessionId = activeAppId ? `app-${activeAppId}` : 'default';

  const loadHistory = useCallback(async () => {
    if (!user) {
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await authFetch(`/api/chat/history?sessionId=${encodeURIComponent(sessionId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setMessages(
        (data.messages || []).map((m: ChatMessageItem & { id: number | string }) => ({
          ...m,
          id: String(m.id),
          sources: Array.isArray(m.sources) ? m.sources : [],
        }))
      );
    } catch {
      // Non-fatal
    } finally {
      setLoadingHistory(false);
    }
  }, [user, authFetch, sessionId]);

  useEffect(() => {
    if (open) {
      loadHistory();
    }
  }, [open, loadHistory]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const handleModeChange = (nextMode: ChatModelMode) => {
    setModelMode(nextMode);
    setSearchGrounding(nextMode === 'general_search');
  };

  const handleCopyMessage = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    const priorHistory = messages.slice(-12).map((m) => ({
      role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
      content: m.content,
    }));

    const expectedModel =
      modelMode === 'fast' && !searchGrounding
        ? 'gemini-3.1-flash-lite'
        : 'gemini-4-hydrogen';

    const optimisticUser: ChatMessageItem = {
      id: `local-u-${Date.now()}`,
      role: 'user',
      persona,
      modelUsed: expectedModel,
      content: text,
      sources: [],
    };

    setMessages((prev) => [...prev, optimisticUser]);
    if (!promptOverride) setInput('');
    setSending(true);

    try {
      const res = await authFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          message: text,
          persona,
          modelMode,
          enableSearchGrounding: searchGrounding,
          activeAppId: user ? activeAppId : undefined,
          clientHistory: user ? undefined : priorHistory,
        }),
      });
      const data = await readApiResponse(res);

      const assistantMsg: ChatMessageItem = {
        id: `local-a-${Date.now()}`,
        role: 'assistant',
        persona,
        modelUsed: data.modelUsed || expectedModel,
        content: data.reply,
        sources: Array.isArray(data.sources) ? data.sources : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (user) {
        mirrorChatTurnToFirestore({
          uid: user.uid,
          threadId: sessionId,
          title: activeGrantTitle || 'Grant Advisor Session',
          persona,
          modelMode,
          userMessage: text,
          assistantMessage: data.reply,
          modelUsed: data.modelUsed || expectedModel,
        }).catch(() => {});
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      onNotify(err instanceof Error ? err.message : 'Advisor failed to respond.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (!user) {
      setMessages([]);
      onNotify('Session conversation cleared.', 'success');
      return;
    }
    try {
      const res = await authFetch(
        `/api/chat/history?sessionId=${encodeURIComponent(sessionId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setMessages([]);
        onNotify('Conversation thread cleared.', 'success');
      }
    } catch {
      onNotify('Could not clear conversation history.', 'error');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 no-print">
      <aside
        aria-label="Gemini Grant & Proposal Advisor"
        className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-700 shrink-0" />
              Grant &amp; Proposal Advisor
            </h2>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {activeGrantTitle
                ? `Scoped to: ${activeGrantTitle}`
                : 'Multi-turn Gemini advisor grounded in Org Profile & Google Search'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                title="Clear conversation history"
                className="p-1.5 text-slate-500 hover:text-red-700 rounded border border-slate-200"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Advisor"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded border border-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Persona, Mode & Search Grounding Controls */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center gap-1 mb-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Advisor Role
                </label>
                <HelpTooltip
                  label="Advisor Role"
                  text="Sets the AI system instruction persona: Proposal Strategist, Grant Researcher, Compliance Auditor, or MEAL Architect."
                />
              </div>
              <select
                value={persona}
                onChange={(e) => setPersona(e.target.value as ChatPersonaKey)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-emerald-700"
              >
                {PERSONA_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center gap-1 mb-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Reasoning Mode
                </label>
                <HelpTooltip
                  label="Reasoning Mode"
                  text="General + Google Search uses live web research and consumes Search grounding quota; Deep Reasoning applies extended thinking; Fast uses Flash-Lite without live Search for routine AI assistance."
                />
              </div>
              <select
                value={modelMode}
                onChange={(e) => handleModeChange(e.target.value as ChatModelMode)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-emerald-700"
              >
                {MODE_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={searchGrounding}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setSearchGrounding(enabled);
                  if (!enabled && modelMode === 'general_search') {
                    setModelMode('fast');
                  }
                }}
                className="rounded border-slate-300 text-emerald-700"
              />
              <Globe className="w-3.5 h-3.5 text-emerald-700" />
              <span>Use live Google Search grounding (uses separate quota)</span>
            </label>
            {!user && (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="text-[11px] font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
              >
                <LogIn className="w-3 h-3" /> Sign in to save history
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Conversation Thread */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loadingHistory ? (
            <div className="py-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading conversation history...
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-4 py-4">
              <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 space-y-1.5">
                <div className="text-xs font-bold text-slate-900">
                  Multi-Turn NGO Proposal &amp; Funding Advisor
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ask follow-up questions across turns. Select a specialist Advisor Role above, toggle Google Search grounding for live donor calls and citations, or use Deep Reasoning for compliance reviews.
                </p>
              </div>
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Suggested Prompts
                </div>
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => handleSend(sp)}
                    className="w-full text-left p-3 text-xs text-slate-700 bg-white border border-slate-200 rounded-md hover:border-emerald-700 hover:bg-emerald-50/40 transition-colors"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.content}
                </div>

                {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2 max-w-[90%] p-2.5 bg-white border border-slate-200 rounded-md space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1">
                      <Globe className="w-3 h-3 text-emerald-700" /> Grounded Google Search Sources
                    </div>
                    <ul className="space-y-1">
                      {msg.sources.slice(0, 6).map((src, idx) => (
                        <li key={`${src.uri}-${idx}`} className="text-[11px]">
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-800 hover:underline inline-flex items-center gap-1 break-all"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>{src.title}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-1 flex items-center gap-2 text-[10px] font-mono text-slate-400">
                  <span>
                    {msg.role === 'user'
                      ? 'You'
                      : `${PERSONA_OPTIONS.find((p) => p.value === msg.persona)?.label || 'Advisor'} · ${msg.modelUsed}`}
                  </span>
                  {msg.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg.id, msg.content)}
                      className="text-slate-500 hover:text-emerald-800 inline-flex items-center gap-0.5 font-sans"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 w-fit">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
              <span>
                {searchGrounding || modelMode === 'general_search'
                  ? 'Searching Google and drafting grounded response...'
                  : modelMode === 'deep_reasoning'
                  ? 'Analyzing deeply against org profile...'
                  : 'Drafting quick response...'}
              </span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-4 border-t border-slate-200 bg-white space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-600">
                Ask the Grant Advisor
              </label>
              <HelpTooltip
                label="Advisor Prompt"
                text="Ask follow-up questions about donor eligibility, budget caps, live funding calls, MEAL metrics, or uploaded reference documents. Press Enter to send or Shift+Enter for a newline."
              />
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              {messages.length} {messages.length === 1 ? 'message' : 'messages'}
            </span>
          </div>
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={sending}
              rows={2}
              placeholder="Ask about donor criteria, live grants, budget ceilings, or MEAL metrics..."
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md resize-none focus:outline-none focus:border-emerald-700 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-3.5 py-2.5 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
};
