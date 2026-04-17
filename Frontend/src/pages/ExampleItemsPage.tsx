import { useEffect, useId, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiUrl } from '../config';

const apiFetch = (url: string, options: RequestInit = {}) =>
  fetch(url, { credentials: 'include', ...options });

type ProviderSummary = {
  name: string;
  kind: string;
  model: string;
  defaultModels?: string[];
  endpoint: string;
  hasApiKey: boolean;
  reasoning: {
    enabled: boolean;
    effort?: string;
  } | null;
};

type ProviderModelOption = {
  id: string;
  label: string;
  source: 'default' | 'provider';
};

type ToolSummary = {
  name: string;
  description: string;
};

type SessionSummary = {
  sessionId: string;
  ownerUserId?: number | null;
  ownerName?: string | null;
  ownerUsername?: string | null;
  providerName: string | null;
  model: string | null;
  title: string | null;
  updatedAt: string;
  recentCount: number;
  summaryPresent: boolean;
  toolTraceCount: number;
};

type SessionMessage = {
  role: string;
  content?: string;
  name?: string;
  tool_name?: string;
  reasoning_content?: string;
  thinking?: string;
  tool_calls?: Array<{
    function: {
      name: string;
      arguments: unknown;
    };
  }>;
};

type ToolTraceEntry = {
  at: string;
  name: string;
  args: unknown;
  result: unknown;
  succeeded: boolean;
  automatic?: boolean;
  cached?: boolean;
};

type SessionDetail = {
  sessionId: string | null;
  providerName: string | null;
  model: string | null;
  title: string | null;
  summary: string | null;
  recent: SessionMessage[];
  toolTrace: ToolTraceEntry[];
};

type AiMeta = {
  activeProviderName: string;
  providers: ProviderSummary[];
  tools: ToolSummary[];
  toolCount: number;
  generatedAt: string;
};

type ProviderModelsResponse = {
  providerName: string;
  activeModel: string;
  models: ProviderModelOption[];
  usedFallback: boolean;
  warning?: string;
};

type SendMessageResult = {
  reply: string;
  providerName: string;
  model: string;
  statusEvents: Array<{
    at: string;
    phase: string;
    toolName?: string;
    succeeded?: boolean;
    automatic?: boolean;
    cached?: boolean;
  }>;
  session: SessionDetail;
};

type MemoryKvEntry = {
  kind: 'key-value';
  ownerUserId?: number | null;
  ownerName?: string | null;
  ownerUsername?: string | null;
  namespace: string | null;
  key: string;
  storedKey: string;
  value: string | null;
  preview: string;
  createdAt: string;
  updatedAt: string;
  lastAccessedAt: string | null;
};

type MemoryFactEntry = {
  kind: 'fact';
  ownerUserId?: number | null;
  ownerName?: string | null;
  ownerUsername?: string | null;
  id: number;
  subject: string;
  attribute: string;
  value: string | null;
  preview: string;
  source: string | null;
  confidence: number | null;
  createdAt: string;
  updatedAt: string;
};

type MemoryData = {
  keyValueEntries: MemoryKvEntry[];
  factEntries: MemoryFactEntry[];
  totalCount: number;
};

type CurrentUser = {
  id: number;
  name: string;
  username: string;
  email: string | null;
  role: 'admin' | 'power' | 'member';
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
};

type UserEntry = {
  id: number;
  name: string;
  username: string;
  email: string | null;
  role: 'admin' | 'power' | 'member';
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
  usage: { sessionCount: number; memoryEntryCount: number; memoryFactCount: number };
};

type BootstrapStatus = {
  hasUsers: boolean;
  hasAdmin: boolean;
  userCount: number;
  adminCount: number;
};

export default function ExampleItemsPage() {
  const modelListId = useId();
  const memoryModelListId = useId();
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const toolTracePanelRef = useRef<HTMLDetailsElement | null>(null);
  const statusTimelinePanelRef = useRef<HTMLDetailsElement | null>(null);
  const reasoningPanelRef = useRef<HTMLDetailsElement | null>(null);
  const inspectorSnapshotRef = useRef({
    sessionId: '',
    toolTraceCount: 0,
    statusCount: 0,
    reasoningCount: 0,
  });
  const [meta, setMeta] = useState<AiMeta | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [providerName, setProviderName] = useState('ollama');
  const [model, setModel] = useState('');
  const [providerModels, setProviderModels] = useState<ProviderModelOption[]>([]);
  const [providerModelsWarning, setProviderModelsWarning] = useState('');
  const [reasoningEnabled, setReasoningEnabled] = useState(false);
  const [reasoningEffort, setReasoningEffort] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [statusEvents, setStatusEvents] = useState<SendMessageResult['statusEvents']>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState('');
  const [renamingSessionId, setRenamingSessionId] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [suggestingSessionId, setSuggestingSessionId] = useState('');
  const [showSessionManager, setShowSessionManager] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<string>>(new Set());
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deleteConfirmSessionId, setDeleteConfirmSessionId] = useState('');
  const [showMemoryManager, setShowMemoryManager] = useState(false);
  const [memoryData, setMemoryData] = useState<MemoryData | null>(null);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [deletingMemoryKey, setDeletingMemoryKey] = useState('');
  const [addMemoryText, setAddMemoryText] = useState('');
  const [addMemoryProvider, setAddMemoryProvider] = useState('');
  const [addMemoryModel, setAddMemoryModel] = useState('');
  const [addMemoryModels, setAddMemoryModels] = useState<ProviderModelOption[]>([]);
  const [addMemoryModelsWarning, setAddMemoryModelsWarning] = useState('');
  const [addMemoryLoading, setAddMemoryLoading] = useState(false);
  const [addMemoryResult, setAddMemoryResult] = useState('');
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [bootstrapName, setBootstrapName] = useState('');
  const [bootstrapUsername, setBootstrapUsername] = useState('');
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapEmail, setBootstrapEmail] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [registerName, setRegisterName] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerLoading, setRegisterLoading] = useState(false);
  const [upgradingToPower, setUpgradingToPower] = useState(false);
  const [showUserManager, setShowUserManager] = useState(false);
  const [users, setUsers] = useState<UserEntry[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userBlockedFilter, setUserBlockedFilter] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createUserName, setCreateUserName] = useState('');
  const [createUserUsername, setCreateUserUsername] = useState('');
  const [createUserPassword, setCreateUserPassword] = useState('');
  const [createUserEmail, setCreateUserEmail] = useState('');
  const [createUserRole, setCreateUserRole] = useState<'member' | 'power' | 'admin'>('member');
  const [createUserLoading, setCreateUserLoading] = useState(false);
  const [sessionOwnerFilter, setSessionOwnerFilter] = useState<number | null>(null);
  const [memoryOwnerFilter, setMemoryOwnerFilter] = useState<number | null>(null);
  const [messageRenderModes, setMessageRenderModes] = useState<Record<string, 'markdown' | 'plain'>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadMeta = async () => {
    setLoading(true);
    setError('');

    try {
      const response = await apiFetch(apiUrl('/api/ai/meta'));
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to load AI metadata');
      }

      const nextMeta: AiMeta = result.data;
      setMeta(nextMeta);
      setProviderName(nextMeta.activeProviderName);
      const activeProvider = nextMeta.providers.find((provider) => provider.name === nextMeta.activeProviderName);
      if (activeProvider) {
        setModel(activeProvider.model);
        setReasoningEnabled(Boolean(activeProvider.reasoning?.enabled));
        setReasoningEffort(activeProvider.reasoning?.effort || '');
      }
      await loadProviderModels(nextMeta.activeProviderName, activeProvider?.model);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setLoading(false);
    }
  };

  const loadSessions = async (ownerUserId?: number | null) => {
    try {
      const qs = ownerUserId != null ? `?ownerUserId=${ownerUserId}` : '';
      const response = await apiFetch(apiUrl(`/api/ai/sessions${qs}`));
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to load sessions');
      }

      const nextSessions: SessionSummary[] = result.data || [];
      setSessions(nextSessions);
      return nextSessions;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
      return [];
    }
  };

  const loadProviderModels = async (nextProviderName: string, preferredModel?: string) => {
    try {
      const response = await apiFetch(apiUrl(`/api/ai/providers/${nextProviderName}/models`));
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to load provider models');
      }

      const payload: ProviderModelsResponse = result.data;
      const nextModels = payload.models || [];
      setProviderModels(nextModels);
      setProviderModelsWarning(payload.warning || '');

      const resolvedModel = preferredModel || payload.activeModel || nextModels[0]?.id || '';
      if (resolvedModel) {
        setModel(resolvedModel);
      }
    } catch (err) {
      setProviderModels([]);
      setProviderModelsWarning(err instanceof Error ? err.message : 'Unexpected error');
    }
  };

  const loadAddMemoryModels = async (nextProviderName: string, preferredModel?: string) => {
    try {
      const response = await apiFetch(apiUrl(`/api/ai/providers/${nextProviderName}/models`));
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to load provider models');
      }

      const payload: ProviderModelsResponse = result.data;
      const nextModels = payload.models || [];
      setAddMemoryModels(nextModels);
      setAddMemoryModelsWarning(payload.warning || '');

      const resolvedModel = preferredModel || payload.activeModel || nextModels[0]?.id || '';
      setAddMemoryModel(resolvedModel);
    } catch (err) {
      setAddMemoryModels([]);
      setAddMemoryModelsWarning(err instanceof Error ? err.message : 'Unexpected error');
      setAddMemoryModel(preferredModel || '');
    }
  };

  const loadSession = async (sessionId: string) => {
    setLoading(true);
    setError('');

    try {
      const response = await apiFetch(apiUrl(`/api/ai/sessions/${sessionId}`));
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to load session');
      }

      const nextSession: SessionDetail = result.data;
      setSession(nextSession);
      setProviderName(nextSession.providerName || providerName);
      setModel(nextSession.model || model);
      setStatusEvents([]);
      if (nextSession.providerName) {
        const selectedProvider = meta?.providers.find((provider) => provider.name === nextSession.providerName);
        setReasoningEnabled(Boolean(selectedProvider?.reasoning?.enabled));
        setReasoningEffort(selectedProvider?.reasoning?.effort || '');
        await loadProviderModels(nextSession.providerName, nextSession.model || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void checkAuth();
  }, []);

  useEffect(() => {
    if (!meta) {
      return;
    }

    const selectedProvider = meta.providers.find((provider) => provider.name === providerName);
    setReasoningEnabled(Boolean(selectedProvider?.reasoning?.enabled));
    setReasoningEffort(selectedProvider?.reasoning?.effort || '');
    void loadProviderModels(providerName, selectedProvider?.model);
  }, [providerName, meta]);

  useEffect(() => {
    if (!session?.recent?.length) {
      return;
    }

    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [session?.recent?.length]);

  useEffect(() => {
    toolTracePanelRef.current?.removeAttribute('open');
    statusTimelinePanelRef.current?.removeAttribute('open');
    reasoningPanelRef.current?.removeAttribute('open');

    inspectorSnapshotRef.current = {
      sessionId: session?.sessionId || '',
      toolTraceCount: session?.toolTrace?.length || 0,
      statusCount: statusEvents.length,
      reasoningCount: (session?.recent || []).filter((entry) => entry.role === 'assistant' && getReasoningText(entry)).length,
    };
  }, [session?.sessionId]);

  useEffect(() => {
    if (session?.sessionId || sessions.length === 0) {
      return;
    }

    void loadSession(sessions[0].sessionId);
  }, [sessions, session?.sessionId]);

  const saveProviderConfig = async () => {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      const response = await apiFetch(apiUrl('/api/ai/config'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeProviderName: providerName,
          providerName,
          model,
          reasoning: {
            enabled: reasoningEnabled,
            ...(reasoningEffort ? { effort: reasoningEffort } : {}),
          },
        }),
      });
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to update provider config');
      }

      setMeta(result.data);
      setMessage('Saved provider and model settings to backend config.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setSaving(false);
    }
  };

  const createSession = async () => {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      const response = await apiFetch(apiUrl('/api/ai/sessions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerName, model }),
      });
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to create session');
      }

      const nextSession: SessionDetail = result.data;
      setSession(nextSession);
      setStatusEvents([]);
      await loadSessions();
      setMessage('Created a new AI session.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteSession = async (sessionId: string) => {
    setDeletingSessionId(sessionId);
    setError('');
    setMessage('');
    try {
      const response = await apiFetch(apiUrl(`/api/ai/sessions/${sessionId}`), {
        method: 'DELETE',
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to delete session');
      }
      const nextSessions = await loadSessions();
      const wasActiveSession = session?.sessionId === sessionId;
      if (wasActiveSession) {
        setSession(null);
        setStatusEvents([]);
        if (nextSessions[0]?.sessionId) {
          await loadSession(nextSessions[0].sessionId);
        }
      }
      setDeleteConfirmSessionId('');
      setMessage('Session deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setDeletingSessionId('');
    }
  };

  const deleteSessionById = (sessionId: string) => {
    setDeleteConfirmSessionId(sessionId);
  };

  const startRenamingSession = (sessionId: string, currentTitle: string | null) => {
    setRenamingSessionId(sessionId);
    setRenameInput(currentTitle || '');
  };

  const commitRename = async (sessionId: string, newTitle: string) => {
    setRenamingSessionId('');
    setRenameInput('');
    const trimmed = newTitle.trim();
    try {
      const response = await apiFetch(apiUrl(`/api/ai/sessions/${sessionId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed || null }),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to rename session');
      setSessions((prev) => prev.map((s) => s.sessionId === sessionId ? { ...s, title: trimmed || null } : s));
      if (session?.sessionId === sessionId) {
        setSession((prev) => prev ? { ...prev, title: trimmed || null } : prev);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    }
  };

  const fetchSuggestedTitle = async (sessionId: string) => {
    setSuggestingSessionId(sessionId);
    try {
      const response = await apiFetch(apiUrl(`/api/ai/sessions/${sessionId}/suggest-title`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to get suggestion');
      const suggested: string | null = result.data?.suggestedTitle;
      if (suggested) setRenameInput(suggested);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setSuggestingSessionId('');
    }
  };

  const toggleSessionSelection = (sessionId: string) => {
    setSelectedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId); else next.add(sessionId);
      return next;
    });
  };

  const bulkDeleteSessions = async () => {
    const ids = [...selectedSessionIds];
    if (ids.length === 0) return;
    setBulkDeleting(true);
    setError('');
    setMessage('');
    try {
      const response = await apiFetch(apiUrl('/api/ai/sessions/bulk-delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionIds: ids }),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to bulk delete sessions');
      const { deletedIds } = result.data as { deletedIds: string[]; requestedIds: string[]; missingIds: string[]; deletedCount: number };
      const nextSessions = await loadSessions();
      if (session?.sessionId && deletedIds.includes(session.sessionId)) {
        setSession(null);
        setStatusEvents([]);
        if (nextSessions[0]?.sessionId) await loadSession(nextSessions[0].sessionId);
      }
      setSelectedSessionIds(new Set());
      setShowBulkDeleteConfirm(false);
      setShowSessionManager(false);
      setMessage(`Deleted ${deletedIds.length} session${deletedIds.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setBulkDeleting(false);
    }
  };

  const loadMemory = async (ownerUserId?: number | null) => {
    setMemoryLoading(true);
    try {
      const qs = ownerUserId != null ? `?ownerUserId=${ownerUserId}` : '';
      const response = await apiFetch(apiUrl(`/api/ai/memory${qs}`));
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to load memory');
      setMemoryData(result.data as MemoryData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load memory');
    } finally {
      setMemoryLoading(false);
    }
  };

  const deleteMemoryEntry = async (entry: MemoryKvEntry | MemoryFactEntry, ownerUserId?: number | null) => {
    const key = entry.kind === 'key-value' ? entry.storedKey : String(entry.id);
    setDeletingMemoryKey(key);
    try {
      const ownerPart = ownerUserId != null ? { ownerUserId } : {};
      const body = entry.kind === 'key-value'
        ? { kind: 'key-value', storedKey: entry.storedKey, ...ownerPart }
        : { kind: 'fact', id: entry.id, ...ownerPart };
      const response = await apiFetch(apiUrl('/api/ai/memory/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to delete entry');
      await loadMemory(ownerUserId ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete memory entry');
    } finally {
      setDeletingMemoryKey('');
    }
  };

  const processAddMemory = async () => {
    if (!addMemoryText.trim()) return;
    setAddMemoryLoading(true);
    setAddMemoryResult('');
    try {
      const response = await apiFetch(apiUrl('/api/ai/memory/process-add'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: addMemoryText,
          providerName: addMemoryProvider || providerName,
          model: addMemoryModel || model,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) throw new Error(result?.message || 'Failed to process memory');
      const writes: Array<{ name: string; result: string }> = result.data?.memoryWrites ?? [];
      setAddMemoryResult(writes.length > 0 ? `Saved ${writes.length} entr${writes.length === 1 ? 'y' : 'ies'}.` : 'No entries written.');
      setAddMemoryText('');
      await loadMemory();
    } catch (err) {
      setAddMemoryResult(err instanceof Error ? err.message : 'Failed to process memory');
    } finally {
      setAddMemoryLoading(false);
    }
  };

  const checkAuth = async () => {
    try {
      const bsRes = await apiFetch(apiUrl('/api/auth/bootstrap-status'));
      const bsData = await bsRes.json();
      if (bsRes.ok && bsData?.ok) setBootstrapStatus(bsData.data as BootstrapStatus);
    } catch {}
    try {
      const meRes = await apiFetch(apiUrl('/api/auth/me'));
      const meData = await meRes.json();
      if (meRes.ok && meData?.ok) {
        const user = meData.data as CurrentUser;
        setCurrentUser(user);
        await Promise.all([loadMeta(), loadSessions()]);
      }
    } catch {}
    setAuthChecked(true);
  };

  const login = async () => {
    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await apiFetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Login failed');
      const user = data.data as CurrentUser;
      setCurrentUser(user);
      setLoginUsername('');
      setLoginPassword('');
      await Promise.all([loadMeta(), loadSessions()]);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoginLoading(false);
    }
  };

  const logout = async () => {
    try {
      await apiFetch(apiUrl('/api/auth/logout'), { method: 'POST' });
    } catch {}
    setCurrentUser(null);
    setMeta(null);
    setSessions([]);
    setSession(null);
    setMemoryData(null);
    setSessionOwnerFilter(null);
    setMemoryOwnerFilter(null);
  };

  const bootstrapAdmin = async () => {
    setBootstrapLoading(true);
    setLoginError('');
    try {
      const res = await apiFetch(apiUrl('/api/auth/bootstrap-admin'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: bootstrapName, username: bootstrapUsername, password: bootstrapPassword, email: bootstrapEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Bootstrap failed');
      setBootstrapStatus({ hasUsers: true, hasAdmin: true, userCount: 1, adminCount: 1 });
      setLoginUsername(bootstrapUsername);
      setLoginPassword(bootstrapPassword);
      await login();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Bootstrap failed');
    } finally {
      setBootstrapLoading(false);
    }
  };

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('includeBlocked', 'true');
      if (userSearch) params.set('search', userSearch);
      if (userRoleFilter) params.set('role', userRoleFilter);
      if (userBlockedFilter) params.set('isBlocked', userBlockedFilter);
      const res = await apiFetch(apiUrl(`/api/users?${params.toString()}`));
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Failed to load users');
      setUsers(data.data as UserEntry[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setUsersLoading(false);
    }
  };

  const toggleUserBlock = async (userId: number, isCurrentlyBlocked: boolean) => {
    setTogglingUserId(userId);
    try {
      const res = await apiFetch(apiUrl(`/api/users/${userId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBlocked: !isCurrentlyBlocked }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Failed to update user');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    } finally {
      setTogglingUserId(null);
    }
  };

  const createUser = async () => {
    setCreateUserLoading(true);
    try {
      const res = await apiFetch(apiUrl('/api/users'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: createUserName, username: createUserUsername, password: createUserPassword, email: createUserEmail, role: createUserRole, isBlocked: false }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Failed to create user');
      setShowCreateUser(false);
      setCreateUserName(''); setCreateUserUsername(''); setCreateUserPassword(''); setCreateUserEmail(''); setCreateUserRole('member');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setCreateUserLoading(false);
    }
  };

  const register = async () => {
    setRegisterLoading(true);
    setLoginError('');
    try {
      const res = await apiFetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: registerName, username: registerUsername, password: registerPassword, email: registerEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Registration failed');
      setCurrentUser(data.data as CurrentUser);
      setRegisterName(''); setRegisterUsername(''); setRegisterPassword(''); setRegisterEmail('');
      await Promise.all([loadMeta(), loadSessions()]);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setRegisterLoading(false);
    }
  };

  const upgradeToPower = async () => {
    setUpgradingToPower(true);
    setError('');
    try {
      const res = await apiFetch(apiUrl('/api/auth/upgrade-to-power'), { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Upgrade failed');
      setCurrentUser(data.data as CurrentUser);
      await loadMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upgrade failed');
    } finally {
      setUpgradingToPower(false);
    }
  };

  const openMemoryManager = () => {
    setAddMemoryProvider(providerName);
    setAddMemoryResult('');
    setShowMemoryManager(true);
    void Promise.all([
      loadMemory(),
      loadAddMemoryModels(providerName, model),
    ]);
  };

  const handleAddMemoryProviderChange = (nextProviderName: string) => {
    setAddMemoryProvider(nextProviderName);
    setAddMemoryResult('');
    void loadAddMemoryModels(nextProviderName);
  };

  const sendMessage = async () => {
    if (!session?.sessionId) {
      setError('Create or load a session first.');
      return;
    }

    if (!messageInput.trim()) {
      setError('Message is required.');
      return;
    }

    setSaving(true);
    setError('');
    setMessage('');

    try {
      const response = await apiFetch(apiUrl(`/api/ai/sessions/${session.sessionId}/messages`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageInput,
          providerName,
          model,
        }),
      });
      const result = await response.json();

      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || 'Failed to send message');
      }

      const payload: SendMessageResult = result.data;
      setSession(payload.session);
      setStatusEvents(payload.statusEvents || []);
      setMessage(`Assistant replied using ${payload.providerName} / ${payload.model}.`);
      setMessageInput('');
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setSaving(false);
    }
  };

  const currentProvider = meta?.providers.find((provider) => provider.name === providerName) || null;
  const shouldShowReasoning = Boolean(reasoningEnabled);
  const modelOptions = providerModels.some((entry) => entry.id === model)
    ? providerModels
    : model
      ? [{ id: model, label: `${model} (custom)`, source: 'default' as const }, ...providerModels]
      : providerModels;
  const addMemoryModelOptions = addMemoryModels.some((entry) => entry.id === addMemoryModel)
    ? addMemoryModels
    : addMemoryModel
      ? [{ id: addMemoryModel, label: `${addMemoryModel} (custom)`, source: 'default' as const }, ...addMemoryModels]
      : addMemoryModels;

  const handleComposerKeyDown: React.KeyboardEventHandler<HTMLTextAreaElement> = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const renderMessageText = (entry: SessionMessage): string => {
    if (entry.tool_calls?.length) {
      return `Requested tools: ${entry.tool_calls.map((call) => call.function.name).join(', ')}`;
    }

    return entry.content || entry.name || entry.tool_name || '[no content]';
  };

  const getReasoningText = (entry: SessionMessage): string => {
    return (entry.reasoning_content || entry.thinking || '').trim();
  };

  const looksLikeMarkdown = (value: string): boolean => {
    if (!value.trim()) {
      return false;
    }

    return [
      /^#{1,6}\s/m,
      /^[-*+]\s/m,
      /^\d+\.\s/m,
      /```[\s\S]*```/m,
      /`[^`]+`/m,
      /\[[^\]]+\]\([^\)]+\)/m,
      /^>\s/m,
      /\|.+\|/m,
      /\*\*[^*]+\*\*/m,
    ].some((pattern) => pattern.test(value));
  };

  const getMessageRenderMode = (messageKey: string, text: string): 'markdown' | 'plain' => {
    return messageRenderModes[messageKey] || (looksLikeMarkdown(text) ? 'markdown' : 'plain');
  };

  const toggleMessageRenderMode = (messageKey: string, text: string) => {
    setMessageRenderModes((current) => ({
      ...current,
      [messageKey]: getMessageRenderMode(messageKey, text) === 'markdown' ? 'plain' : 'markdown',
    }));
  };

  const renderAssistantMessageBody = (messageKey: string, text: string) => {
    const renderMode = getMessageRenderMode(messageKey, text);

    return (
      <div className="chat-message-body-shell">
        {renderMode === 'markdown' ? (
          <div className="chat-markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {text}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="chat-plain-body">{text}</div>
        )}

        <div className="chat-message-toolbar chat-message-toolbar--footer">
          <button
            type="button"
            className="chat-render-toggle"
            onClick={() => toggleMessageRenderMode(messageKey, text)}
          >
            {renderMode === 'markdown' ? 'Plain view' : 'Markdown view'}
          </button>
        </div>
      </div>
    );
  };

  const renderToolMessageBody = (entry: SessionMessage, text: string) => {
    const toolName = (entry.name || entry.tool_name || 'tool').trim() || 'tool';
    const normalized = (text ?? '').trim();
    const previewSource = normalized || '(empty result)';
    const previewLine = previewSource.split('\n').find((line) => line.trim().length) || previewSource;
    const previewText = previewLine.length > 140 ? `${previewLine.slice(0, 140)}…` : previewLine;
    const charCount = normalized.length;
    const sizeLabel = charCount >= 1000 ? `${(charCount / 1000).toFixed(1)}k chars` : `${charCount} chars`;

    return (
      <details className="chat-tool-details">
        <summary className="chat-tool-summary">
          <span className="chat-tool-summary-chevron" aria-hidden="true">▸</span>
          <span className="chat-tool-summary-name">{toolName}</span>
          <span className="chat-tool-summary-preview">{previewText}</span>
          <span className="chat-tool-summary-size">{sizeLabel}</span>
        </summary>
        <pre className="chat-tool-body"><code>{normalized || '(empty result)'}</code></pre>
      </details>
    );
  };

  const shouldCollapseContent = (value: string): boolean => {
    if (!value) {
      return false;
    }

    return value.length > 220 || value.split('\n').length > 4;
  };

  const renderCollapsibleCodeBlock = (label: string, value: unknown, key: string) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);

    if (!text) {
      return null;
    }

    const collapsed = shouldCollapseContent(text);
    const preview = text.length > 140 ? `${text.slice(0, 140)}...` : text;

    if (!collapsed) {
      return <code key={key}>{text}</code>;
    }

    return (
      <details key={key} className="trace-code-block">
        <summary>
          <strong>{label}</strong>
          <span>{preview}</span>
        </summary>
        <code>{text}</code>
      </details>
    );
  };

  const reasoningEntries = shouldShowReasoning
    ? (session?.recent || [])
        .map((entry, index) => ({
          index,
          role: entry.role,
          text: getReasoningText(entry),
          content: renderMessageText(entry),
        }))
        .filter((entry) => entry.role === 'assistant' && entry.text)
    : [];

  useEffect(() => {
    const nextSessionId = session?.sessionId || '';
    const nextToolTraceCount = session?.toolTrace?.length || 0;
    const nextStatusCount = statusEvents.length;
    const nextReasoningCount = reasoningEntries.length;
    const previousSnapshot = inspectorSnapshotRef.current;

    if (previousSnapshot.sessionId !== nextSessionId) {
      inspectorSnapshotRef.current = {
        sessionId: nextSessionId,
        toolTraceCount: nextToolTraceCount,
        statusCount: nextStatusCount,
        reasoningCount: nextReasoningCount,
      };
      return;
    }

    if (nextToolTraceCount > previousSnapshot.toolTraceCount) {
      toolTracePanelRef.current?.setAttribute('open', '');
    }

    if (nextStatusCount > previousSnapshot.statusCount) {
      statusTimelinePanelRef.current?.setAttribute('open', '');
    }

    if (nextReasoningCount > previousSnapshot.reasoningCount) {
      reasoningPanelRef.current?.setAttribute('open', '');
    }

    inspectorSnapshotRef.current = {
      sessionId: nextSessionId,
      toolTraceCount: nextToolTraceCount,
      statusCount: nextStatusCount,
      reasoningCount: nextReasoningCount,
    };
  }, [reasoningEntries.length, session?.sessionId, session?.toolTrace?.length, statusEvents.length]);

  const getMessageTone = (entry: SessionMessage): 'user' | 'assistant' | 'tool' => {
    if (entry.role === 'user') {
      return 'user';
    }

    if (entry.role === 'tool') {
      return 'tool';
    }

    return 'assistant';
  };

  if (!authChecked) {
    return (
      <section className="page-stack">
        <div className="auth-gate-checking">
          <p className="muted-copy">Checking authentication…</p>
        </div>
      </section>
    );
  }

  if (!currentUser) {
    const isFirstRun = !bootstrapStatus?.hasUsers;
    return (
      <section className="page-stack">
        <div className="auth-gate">
          <div className="auth-gate-panel">
            {isFirstRun ? (
              <>
                <p className="eyebrow">First run</p>
                <h3>Create admin account</h3>
                <p className="muted-copy">No users exist yet. Set up the first administrator account to continue.</p>
                {loginError && <p className="auth-gate-error">{loginError}</p>}
                <div className="auth-gate-fields">
                  <input className="auth-gate-input" type="text" placeholder="Full name" value={bootstrapName} onChange={(e) => setBootstrapName(e.target.value)} disabled={bootstrapLoading} />
                  <input className="auth-gate-input" type="text" placeholder="Username" value={bootstrapUsername} onChange={(e) => setBootstrapUsername(e.target.value)} disabled={bootstrapLoading} />
                  <input className="auth-gate-input" type="password" placeholder="Password" value={bootstrapPassword} onChange={(e) => setBootstrapPassword(e.target.value)} disabled={bootstrapLoading} />
                  <input className="auth-gate-input" type="email" placeholder="Email (optional)" value={bootstrapEmail} onChange={(e) => setBootstrapEmail(e.target.value)} disabled={bootstrapLoading} />
                </div>
                <button className="auth-gate-btn" onClick={() => void bootstrapAdmin()} disabled={bootstrapLoading || !bootstrapName || !bootstrapUsername || !bootstrapPassword}>
                  {bootstrapLoading ? 'Creating…' : 'Create admin & log in'}
                </button>
              </>
            ) : (
              <>
                <p className="eyebrow">AI service console</p>
                <div className="auth-gate-tabs">
                  <button className={`auth-gate-tab${authMode === 'login' ? ' auth-gate-tab--active' : ''}`} onClick={() => { setAuthMode('login'); setLoginError(''); }}>Sign in</button>
                  <button className={`auth-gate-tab${authMode === 'register' ? ' auth-gate-tab--active' : ''}`} onClick={() => { setAuthMode('register'); setLoginError(''); }}>Register</button>
                </div>
                {loginError && <p className="auth-gate-error">{loginError}</p>}
                {authMode === 'login' ? (
                  <>
                    <div className="auth-gate-fields">
                      <input className="auth-gate-input" type="text" placeholder="Username" value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} disabled={loginLoading} onKeyDown={(e) => { if (e.key === 'Enter') void login(); }} />
                      <input className="auth-gate-input" type="password" placeholder="Password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} disabled={loginLoading} onKeyDown={(e) => { if (e.key === 'Enter') void login(); }} />
                    </div>
                    <button className="auth-gate-btn" onClick={() => void login()} disabled={loginLoading || !loginUsername || !loginPassword}>
                      {loginLoading ? 'Signing in…' : 'Sign in'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="auth-gate-fields">
                      <input className="auth-gate-input" type="text" placeholder="Full name" value={registerName} onChange={(e) => setRegisterName(e.target.value)} disabled={registerLoading} />
                      <input className="auth-gate-input" type="text" placeholder="Username" value={registerUsername} onChange={(e) => setRegisterUsername(e.target.value)} disabled={registerLoading} />
                      <input className="auth-gate-input" type="password" placeholder="Password" value={registerPassword} onChange={(e) => setRegisterPassword(e.target.value)} disabled={registerLoading} />
                      <input className="auth-gate-input" type="email" placeholder="Email (optional)" value={registerEmail} onChange={(e) => setRegisterEmail(e.target.value)} disabled={registerLoading} />
                    </div>
                    <button className="auth-gate-btn" onClick={() => void register()} disabled={registerLoading || !registerName || !registerUsername || !registerPassword}>
                      {registerLoading ? 'Creating account…' : 'Create account'}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-stack">
      <article className="panel panel-header-row">
        <div>
          <p className="eyebrow">AI service console</p>
          <h2>Provider, Session, and Tool Testing</h2>
          <p className="muted-copy">
            Use this page to switch provider/model, create or load sessions, send prompts, and inspect tool activity from the backend service runtime.
          </p>
        </div>
        <div className="header-right-cluster">
          <div className="current-user-badge">
            <span className="current-user-name">{currentUser.name}</span>
            {currentUser.role !== 'member' && (
              <span className={`role-pill role-pill--${currentUser.role}`}>{currentUser.role}</span>
            )}
            {currentUser.role === 'member' && (
              <button className="upgrade-to-power-btn" onClick={() => void upgradeToPower()} disabled={upgradingToPower}>
                {upgradingToPower ? 'Upgrading…' : 'Upgrade to Power'}
              </button>
            )}
          </div>
          <div className="chat-sidebar-btn-row">
            {currentUser.role === 'admin' && (
              <button className="secondary-btn" onClick={() => { setShowUserManager(true); void loadUsers(); }}>
                Users
              </button>
            )}
            <button className="secondary-btn" onClick={() => openMemoryManager()}>
              Memory
            </button>
            <button className="secondary-btn" onClick={() => void Promise.all([loadMeta(), loadSessions()])} disabled={loading}>
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <button className="secondary-btn" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
        </div>
      </article>

      {error ? <p className="message error">{error}</p> : null}
      {message ? <p className="message success">{message}</p> : null}

      <section className="chat-layout">
        <aside className="panel chat-sidebar">
          <div className="chat-sidebar-block">
            <div className="chat-sidebar-heading">
              <div>
                <p className="eyebrow">Workspace</p>
                <h3>Sessions</h3>
              </div>
              <div className="chat-sidebar-btn-row">
                <button className="secondary-btn compact-btn" onClick={() => { setShowSessionManager(true); if (currentUser.role === 'admin' && users.length === 0) void loadUsers(); }}>
                  Manage
                </button>
                <button className="secondary-btn compact-btn" onClick={() => void createSession()} disabled={saving}>
                  New chat
                </button>
              </div>
            </div>

            <div className="session-list chat-session-list">
              {sessions.length === 0 ? <p className="muted-copy">No sessions yet.</p> : null}
              {sessions.map((entry) => (
                <article
                  key={entry.sessionId}
                  className={entry.sessionId === session?.sessionId ? 'item-card active chat-session-card' : 'item-card chat-session-card'}
                >
                  <div className="chat-session-card-header">
                    {!showSessionManager && renamingSessionId === entry.sessionId ? (
                      <form
                        className="chat-session-rename-form chat-session-rename-form--sidebar"
                        onMouseDown={(e) => e.stopPropagation()}
                        onSubmit={(e) => { e.preventDefault(); void commitRename(entry.sessionId, renameInput); }}
                      >
                        <input
                          className="chat-session-rename-input"
                          value={renameInput}
                          autoFocus
                          maxLength={120}
                          placeholder="Session name…"
                          onChange={(e) => setRenameInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') { setRenamingSessionId(''); setRenameInput(''); } }}
                          onBlur={() => void commitRename(entry.sessionId, renameInput)}
                        />
                        <div className="chat-session-rename-btns">
                          <button
                            type="button"
                            className="chat-session-suggest-btn"
                            aria-label="Suggest a name from conversation"
                            title="Suggest name"
                            disabled={suggestingSessionId === entry.sessionId || entry.recentCount === 0}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => void fetchSuggestedTitle(entry.sessionId)}
                          >{suggestingSessionId === entry.sessionId ? '…' : '✦'}</button>
                          <button
                            type="submit"
                            className="chat-session-rename-confirm"
                            aria-label="Confirm rename"
                            onMouseDown={(e) => e.preventDefault()}
                          >✓</button>
                          <button
                            type="button"
                            className="rename-cancel-btn"
                            aria-label="Cancel rename"
                            title="Cancel"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => { setRenamingSessionId(''); setRenameInput(''); }}
                          >✕</button>
                        </div>
                      </form>
                    ) : (
                      <button
                        className="chat-session-open"
                        onClick={() => void loadSession(entry.sessionId)}
                      >
                        <strong>{entry.title || entry.sessionId.slice(0, 8)}</strong>
                        <span>{entry.providerName || 'unknown'} / {entry.model || 'unknown'}</span>
                      </button>
                    )}
                    <div className="chat-session-actions">
                      {renamingSessionId !== entry.sessionId && (
                        <button
                          className="chat-session-rename-btn"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => startRenamingSession(entry.sessionId, entry.title)}
                          aria-label="Rename session"
                          title="Rename"
                        >✎</button>
                      )}
                      <button
                        className="chat-session-delete"
                        onClick={() => void deleteSessionById(entry.sessionId)}
                        disabled={deletingSessionId === entry.sessionId}
                        aria-label={`Delete session ${(entry.title || entry.sessionId).slice(0, 8)}`}
                      >
                        {deletingSessionId === entry.sessionId ? '...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                  <div className="pill-row compact chat-session-pills">
                    <span className="pill">msgs {entry.recentCount}</span>
                    <span className="pill">tools {entry.toolTraceCount}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="chat-sidebar-block chat-config-card">
            <p className="eyebrow">Model setup</p>

            {currentUser.role === 'member' ? (
              <div className="member-model-note">
                <span className="member-model-provider">siliconflow</span>
                <span className="member-model-name">deepseek-ai/DeepSeek-V3.2</span>
                <span className="member-model-hint">Model is fixed for your account.</span>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>Provider</span>
                  <select value={providerName} onChange={(event) => setProviderName(event.target.value)}>
                    {meta?.providers.map((provider) => (
                      <option key={provider.name} value={provider.name}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Model</span>
                  <div className="chat-combobox-shell">
                    <input
                      type="text"
                      list={modelListId}
                      value={model}
                      onChange={(event) => setModel(event.target.value)}
                      placeholder="Search models or enter a custom model"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <datalist id={modelListId}>
                      {modelOptions.map((entry) => (
                        <option
                          key={`${entry.id}-${entry.source}`}
                          value={entry.id}
                          label={entry.source === 'default' ? `${entry.label} - default` : entry.label}
                        />
                      ))}
                    </datalist>
                    <span className="field-hint">
                      Type to search discovered models, or keep any custom value not shown in the suggestions.
                    </span>
                  </div>
                </label>

                <label className="field">
                  <span>Reasoning</span>
                  <select value={reasoningEnabled ? 'enabled' : 'disabled'} onChange={(event) => setReasoningEnabled(event.target.value === 'enabled')}>
                    <option value="disabled">Disabled</option>
                    <option value="enabled">Enabled</option>
                  </select>
                </label>

                <label className="field">
                  <span>Reasoning effort</span>
                  <select value={reasoningEffort} onChange={(event) => setReasoningEffort(event.target.value)} disabled={!reasoningEnabled}>
                    <option value="">Provider default</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>

                {providerModelsWarning ? <p className="muted-copy">Model discovery fallback: {providerModelsWarning}</p> : null}

                {currentProvider ? (
                  <div className="chat-provider-card">
                    <strong>{currentProvider.name}</strong>
                    <span>{currentProvider.endpoint}</span>
                    <div className="pill-row compact">
                      <span className="pill">{currentProvider.kind}</span>
                      <span className="pill">key {currentProvider.hasApiKey ? 'ready' : 'missing'}</span>
                      <span className="pill">reasoning {currentProvider.reasoning?.enabled ? 'on' : 'off'}</span>
                    </div>
                  </div>
                ) : null}

                <button className="secondary-btn chat-save-btn" onClick={() => void saveProviderConfig()} disabled={saving}>
                  Save backend config
                </button>
              </>
            )}

            <div className="chat-capability-note">
              <strong>Web-enabled agent</strong>
              <span>The assistant can use <code>search_web</code> for current info and <code>fetch_url_content</code> to inspect a selected page more deeply.</span>
            </div>
          </div>
        </aside>

        <section className="panel chat-main-shell">
          <header className="chat-thread-header">
            <div>
              <p className="eyebrow">Active conversation</p>
              <h3>{session?.sessionId ? (session.title || `Session ${session.sessionId.slice(0, 8)}`) : 'Start a new chat'}</h3>
              <p className="muted-copy chat-thread-subtitle">
                {session?.providerName && session?.model
                  ? `${session.providerName} using ${session.model}`
                  : 'Choose a provider, create a session, and start chatting.'}
              </p>
            </div>
            <div className="pill-row compact chat-header-pills">
              {session?.summary ? <span className="pill">summary ready</span> : null}
              <span className="pill">tools {session?.toolTrace?.length || 0}</span>
            </div>
          </header>

          <div ref={transcriptRef} className="chat-thread-scroll">
            {session?.recent?.length ? (
              <div className="chat-thread-list">
                {session.recent.map((entry, index) => {
                  const tone = getMessageTone(entry);
                  const reasoningText = getReasoningText(entry);
                  const messageText = renderMessageText(entry);
                  const messageKey = `${session?.sessionId || 'session'}-${entry.role}-${index}`;
                  return (
                    <article key={`${entry.role}-${index}`} className={`chat-bubble-row ${tone}`}>
                      <div className={`chat-bubble ${tone}`}>
                        <div className="chat-bubble-header-row">
                          <strong className="chat-bubble-label">{tone === 'assistant' ? 'Assistant' : tone === 'user' ? 'You' : 'Tool'}</strong>
                        </div>
                        {tone === 'assistant' && shouldShowReasoning && reasoningText ? (
                          <div className="chat-reasoning-box">
                            <strong>Thinking</strong>
                            <p>{reasoningText}</p>
                          </div>
                        ) : null}

                        {tone === 'assistant'
                          ? renderAssistantMessageBody(messageKey, messageText)
                          : tone === 'tool'
                            ? renderToolMessageBody(entry, messageText)
                            : <p>{messageText}</p>}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="chat-empty-state">
                <p className="eyebrow">Ready</p>
                <h3>Chat-first console</h3>
                <p className="muted-copy">
                  Ask the assistant to use a tool, summarize data, or test a provider. Press Enter to send and Shift+Enter for a new line.
                </p>
              </div>
            )}
          </div>

          <footer className="chat-composer-shell">
            <div className="chat-composer-card">
              <textarea
                value={messageInput}
                onChange={(event) => setMessageInput(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                rows={4}
                placeholder="Message the assistant..."
              />
              <div className="chat-composer-actions">
                <span className="muted-copy">Enter to send, Shift+Enter for newline</span>
                <button className="primary-btn" onClick={() => void sendMessage()} disabled={saving || !session?.sessionId}>
                  {saving ? 'Sending...' : 'Send'}
                </button>
              </div>
            </div>
          </footer>
        </section>
      </section>

      <section className="panel-grid chat-inspector-grid">
        <details ref={toolTracePanelRef} className="panel collapsible-panel chat-inspector-panel">
          <summary className="collapsible-panel-summary">
            <div>
              <p className="eyebrow">Execution details</p>
              <h3>Tool trace</h3>
            </div>
            <span className="collapsible-panel-meta">{session?.toolTrace?.length || 0} entries</span>
          </summary>
          <div className="trace-list collapsible-panel-body">
            {session?.toolTrace?.length ? session.toolTrace.map((entry, index) => (
              <article key={`${entry.name}-${index}`} className="trace-item">
                <strong>{entry.name}</strong>
                <span>{entry.succeeded ? 'ok' : 'error'}{entry.automatic ? ' auto' : ''}{entry.cached ? ' cached' : ''}</span>
                {renderCollapsibleCodeBlock('Args', entry.args, `${entry.name}-${index}-args`)}
                {renderCollapsibleCodeBlock('Result', entry.result, `${entry.name}-${index}-result`)}
              </article>
            )) : <p className="muted-copy">No tool executions recorded yet.</p>}
          </div>
        </details>

        <details ref={statusTimelinePanelRef} className="panel collapsible-panel chat-inspector-panel">
          <summary className="collapsible-panel-summary">
            <div>
              <p className="eyebrow">Runtime events</p>
              <h3>Status timeline</h3>
            </div>
            <span className="collapsible-panel-meta">{statusEvents.length} entries</span>
          </summary>
          <div className="trace-list collapsible-panel-body">
            {statusEvents.length ? statusEvents.map((event, index) => (
              <article key={`${event.phase}-${index}`} className="trace-item">
                <strong>{event.phase}</strong>
                <span>{event.toolName || event.at}{event.automatic ? ' auto' : ''}{event.cached ? ' cached' : ''}</span>
                {renderCollapsibleCodeBlock('Event', event, `${event.phase}-${index}-event`)}
              </article>
            )) : <p className="muted-copy">Send a message to capture runtime events.</p>}
          </div>
        </details>

        <details ref={reasoningPanelRef} className="panel collapsible-panel chat-inspector-panel">
          <summary className="collapsible-panel-summary">
            <div>
              <p className="eyebrow">Assistant reasoning</p>
              <h3>Thinking trace</h3>
            </div>
            <span className="collapsible-panel-meta">{reasoningEntries.length} entries</span>
          </summary>
          <div className="trace-list collapsible-panel-body">
            {reasoningEntries.length ? reasoningEntries.map((entry) => (
              <article key={`reasoning-${entry.index}`} className="trace-item reasoning-trace-item">
                <strong>Assistant step {entry.index + 1}</strong>
                <span>{entry.content.slice(0, 120) || 'Assistant reply'}</span>
                {renderCollapsibleCodeBlock('Thinking', entry.text, `reasoning-${entry.index}-text`)}
              </article>
            )) : <p className="muted-copy">{shouldShowReasoning ? 'No provider reasoning text captured yet. Enable reasoning for a provider that emits thinking content and send a message.' : 'Reasoning display is off. Enable reasoning to show provider thinking traces.'}</p>}
          </div>
        </details>
      </section>

      <article className="panel">
        <p className="eyebrow">Available tools</p>
        <div className="tool-registry-header">
          <h3>Runtime tool registry</h3>
          <button
            className="secondary-btn compact-btn"
            onClick={() => void loadMeta()}
            disabled={loading}
            title="Re-fetch /api/ai/meta from the running backend"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        {meta && (
          <p className="tool-registry-meta">
            <span>{meta.toolCount ?? meta.tools?.length ?? 0} tools</span>
            <span className="sep">·</span>
            <span>from <code>/api/ai/meta</code></span>
            {meta.generatedAt && (
              <>
                <span className="sep">·</span>
                <span>fetched {new Date(meta.generatedAt).toLocaleTimeString()}</span>
              </>
            )}
          </p>
        )}
        <p className="tool-registry-hint">
          List reflects the <strong>running backend process</strong>. If recently added tools are missing, restart the backend and click Refresh.
        </p>
        <div className="trace-list compact-grid tool-registry-grid">
          {meta?.tools?.map((tool) => (
            <article key={tool.name} className="trace-item">
              <strong>{tool.name}</strong>
              <span>{tool.description}</span>
            </article>
          ))}
        </div>
      </article>

      {showSessionManager && (
        <div
          className="session-manager-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Manage sessions"
          onClick={() => setShowSessionManager(false)}
        >
          <div className="session-manager-panel" onClick={(e) => e.stopPropagation()}>
            <div className="session-manager-header">
              <div>
                <p className="eyebrow">Session management</p>
                <h3>All sessions</h3>
              </div>
              <button
                type="button"
                className="secondary-btn compact-btn"
                onClick={() => setShowSessionManager(false)}
              >
                Close
              </button>
            </div>
            {currentUser.role === 'admin' && (
              <div className="manager-owner-filter">
                <label className="manager-owner-filter-label">Filter by owner</label>
                <select
                  className="manager-owner-filter-select"
                  value={sessionOwnerFilter ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    setSessionOwnerFilter(id);
                    void loadSessions(id);
                  }}
                >
                  <option value="">All users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
                  ))}
                </select>
              </div>
            )}
            <div className="session-manager-controls">
              <span className="muted-copy">{sessions.length} session{sessions.length === 1 ? '' : 's'} · {selectedSessionIds.size} selected</span>
              <div className="session-manager-controls-actions">
                <button
                  type="button"
                  className="secondary-btn compact-btn"
                  onClick={() =>
                    selectedSessionIds.size < sessions.length
                      ? setSelectedSessionIds(new Set(sessions.map((s) => s.sessionId)))
                      : setSelectedSessionIds(new Set())
                  }
                >
                  {selectedSessionIds.size < sessions.length ? 'Select all' : 'Clear'}
                </button>
                <button
                  type="button"
                  className="session-manager-delete-btn"
                  disabled={selectedSessionIds.size === 0 || bulkDeleting}
                  onClick={() => setShowBulkDeleteConfirm(true)}
                >
                  {selectedSessionIds.size > 0 ? `Delete (${selectedSessionIds.size})` : 'Delete'}
                </button>
              </div>
            </div>
            <div className="session-manager-list">
              {sessions.length === 0 && <p className="muted-copy">No sessions yet.</p>}
              {sessions.map((entry) => (
                <div
                  key={entry.sessionId}
                  className={`session-manager-row${selectedSessionIds.has(entry.sessionId) ? ' selected' : ''}`}
                  onClick={() => toggleSessionSelection(entry.sessionId)}
                >
                  <input
                    type="checkbox"
                    className="session-manager-checkbox"
                    checked={selectedSessionIds.has(entry.sessionId)}
                    onChange={() => toggleSessionSelection(entry.sessionId)}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <div className="session-manager-row-info" onClick={(e) => e.stopPropagation()}>
                    {showSessionManager && renamingSessionId === entry.sessionId ? (
                      <form
                        className="chat-session-rename-form"
                        onMouseDown={(e) => e.stopPropagation()}
                        onSubmit={(e) => { e.preventDefault(); void commitRename(entry.sessionId, renameInput); }}
                      >
                        <input
                          className="chat-session-rename-input"
                          value={renameInput}
                          autoFocus
                          maxLength={120}
                          placeholder="Session name…"
                          onChange={(e) => setRenameInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') { setRenamingSessionId(''); setRenameInput(''); } }}
                          onMouseDown={(e) => e.stopPropagation()}
                        />
                        <button
                          type="button"
                          className="chat-session-suggest-btn"
                          title="Suggest name"
                          disabled={suggestingSessionId === entry.sessionId || entry.recentCount === 0}
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onClick={() => void fetchSuggestedTitle(entry.sessionId)}
                        >{suggestingSessionId === entry.sessionId ? '…' : '✦'}</button>
                        <button
                          type="submit"
                          className="chat-session-rename-confirm"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        >✓</button>
                        <button
                          type="button"
                          className="rename-cancel-btn"
                          aria-label="Cancel rename"
                          title="Cancel"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRenamingSessionId(''); setRenameInput(''); }}
                        >✕</button>
                      </form>
                    ) : (
                      <>
                        <strong>{entry.title || entry.sessionId.slice(0, 8)}</strong>
                        <span>{entry.providerName || 'unknown'} / {entry.model || 'unknown'}</span>
                        {currentUser.role === 'admin' && (entry.ownerName || entry.ownerUsername) && (
                          <span className="session-owner-label">
                            {entry.ownerName || entry.ownerUsername}
                            {entry.ownerUsername && entry.ownerName ? ` (@${entry.ownerUsername})` : ''}
                          </span>
                        )}
                        <div className="pill-row compact">
                          <span className="pill">msgs {entry.recentCount}</span>
                          <span className="pill">tools {entry.toolTraceCount}</span>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="session-manager-row-actions" onClick={(e) => e.stopPropagation()}>
                    {renamingSessionId !== entry.sessionId && (
                      <>
                        <button
                          type="button"
                          className="session-manager-goto-btn"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); void loadSession(entry.sessionId); setShowSessionManager(false); }}
                          title="Go to session"
                        >Go to</button>
                        <button
                          type="button"
                          className="session-manager-rename-btn"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            startRenamingSession(entry.sessionId, entry.title);
                          }}
                          title="Rename"
                        >✎</button>
                      </>
                    )}
                    {entry.sessionId === session?.sessionId && (
                      <span className="session-manager-active-badge">active</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {deleteConfirmSessionId && (
        <div
          className="session-manager-overlay session-manager-overlay--confirm"
          role="alertdialog"
          aria-modal="true"
          onClick={() => { if (!deletingSessionId) setDeleteConfirmSessionId(''); }}
        >
          <div className="bulk-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">Confirm deletion</p>
            <h3>Delete &ldquo;{sessions.find((s) => s.sessionId === deleteConfirmSessionId)?.title || deleteConfirmSessionId.slice(0, 8)}&rdquo;?</h3>
            <p className="muted-copy">This cannot be undone. The session and all its messages will be permanently removed.</p>
            <div className="bulk-confirm-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setDeleteConfirmSessionId('')}
                disabled={!!deletingSessionId}
              >
                Cancel
              </button>
              <button
                type="button"
                className="session-manager-delete-btn"
                onClick={() => void executeDeleteSession(deleteConfirmSessionId)}
                disabled={!!deletingSessionId}
              >
                {deletingSessionId ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkDeleteConfirm && (
        <div
          className="session-manager-overlay session-manager-overlay--confirm"
          role="alertdialog"
          aria-modal="true"
          onClick={() => { if (!bulkDeleting) setShowBulkDeleteConfirm(false); }}
        >
          <div className="bulk-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">Confirm deletion</p>
            <h3>Delete {selectedSessionIds.size} session{selectedSessionIds.size === 1 ? '' : 's'}?</h3>
            <p className="muted-copy">
              This cannot be undone. The selected sessions and all their messages will be permanently removed.
            </p>
            <div className="bulk-confirm-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setShowBulkDeleteConfirm(false)}
                disabled={bulkDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="session-manager-delete-btn"
                onClick={() => void bulkDeleteSessions()}
                disabled={bulkDeleting}
              >
                {bulkDeleting ? 'Deleting…' : `Delete ${selectedSessionIds.size}`}
              </button>
            </div>
          </div>
        </div>
      )}
      {showMemoryManager && (
        <div
          className="session-manager-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowMemoryManager(false)}
        >
          <div className="memory-manager-panel" onClick={(e) => e.stopPropagation()}>
            <div className="session-manager-header">
              <div>
                <p className="eyebrow">AI memory</p>
                <h3>Stored memory{memoryData ? ` · ${memoryData.totalCount} entr${memoryData.totalCount === 1 ? 'y' : 'ies'}` : ''}</h3>
              </div>
              <button type="button" className="secondary-btn compact-btn" onClick={() => setShowMemoryManager(false)}>
                Close
              </button>
            </div>

            {currentUser.role === 'admin' && (
              <div className="manager-owner-filter">
                <label className="manager-owner-filter-label">Filter by owner</label>
                <select
                  className="manager-owner-filter-select"
                  value={memoryOwnerFilter ?? ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    setMemoryOwnerFilter(id);
                    void loadMemory(id);
                  }}
                >
                  <option value="">All users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="memory-manager-body">
              <div className="memory-add-section">
                <p className="eyebrow">Add memory</p>
                <textarea
                  className="memory-add-textarea"
                  rows={4}
                  placeholder="Describe something to remember…"
                  value={addMemoryText}
                  onChange={(e) => setAddMemoryText(e.target.value)}
                  disabled={addMemoryLoading}
                />
                <div className="memory-add-controls">
                  <select
                    className="memory-add-provider"
                    value={addMemoryProvider}
                    onChange={(e) => handleAddMemoryProviderChange(e.target.value)}
                    disabled={addMemoryLoading}
                  >
                    {meta?.providers?.map((p) => (
                      <option key={p.name} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                  <input
                    className="memory-add-model"
                    type="text"
                    list={memoryModelListId}
                    placeholder="Model…"
                    value={addMemoryModel}
                    onChange={(e) => setAddMemoryModel(e.target.value)}
                    disabled={addMemoryLoading}
                  />
                  <datalist id={memoryModelListId}>
                    {addMemoryModelOptions.map((entry) => (
                      <option
                        key={`${entry.id}-${entry.source}`}
                        value={entry.id}
                        label={entry.source === 'default' ? `${entry.label} - default` : entry.label}
                      />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    className="memory-add-btn"
                    onClick={() => void processAddMemory()}
                    disabled={addMemoryLoading || !addMemoryText.trim()}
                  >
                    {addMemoryLoading ? 'Saving…' : 'Save via AI'}
                  </button>
                </div>
                {addMemoryModelsWarning ? <p className="muted-copy">Model discovery fallback: {addMemoryModelsWarning}</p> : null}
                {addMemoryResult && <p className="memory-add-result">{addMemoryResult}</p>}
              </div>

              <div className="memory-store-section">
                {memoryLoading && <p className="muted-copy">Loading…</p>}
                {!memoryLoading && memoryData && memoryData.totalCount === 0 && (
                  <p className="muted-copy">No stored memory entries yet.</p>
                )}
                {!memoryLoading && memoryData && memoryData.keyValueEntries.length > 0 && (
                  <div className="memory-section-group">
                    <p className="memory-section-label">Key-Value ({memoryData.keyValueEntries.length})</p>
                    <div className="memory-entry-list">
                      {memoryData.keyValueEntries.map((entry) => (
                        <div key={entry.storedKey} className="memory-entry">
                          <div className="memory-entry-info">
                            <span className="memory-entry-key">{entry.storedKey}</span>
                            <span className="memory-entry-value">{entry.preview}</span>
                            {currentUser.role === 'admin' && (entry.ownerName || entry.ownerUsername) && (
                              <span className="memory-owner-label">{entry.ownerName || entry.ownerUsername}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="memory-entry-delete-btn"
                            disabled={deletingMemoryKey === entry.storedKey}
                            onClick={() => void deleteMemoryEntry(entry, entry.ownerUserId ?? memoryOwnerFilter)}
                            title="Delete entry"
                          >
                            {deletingMemoryKey === entry.storedKey ? '…' : '✕'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {!memoryLoading && memoryData && memoryData.factEntries.length > 0 && (
                  <div className="memory-section-group">
                    <p className="memory-section-label">Facts ({memoryData.factEntries.length})</p>
                    <div className="memory-entry-list">
                      {memoryData.factEntries.map((entry) => (
                        <div key={entry.id} className="memory-entry">
                          <div className="memory-entry-info">
                            <span className="memory-entry-key">{entry.subject}.{entry.attribute}</span>
                            <span className="memory-entry-value">{entry.preview}</span>
                            {currentUser.role === 'admin' && (entry.ownerName || entry.ownerUsername) && (
                              <span className="memory-owner-label">{entry.ownerName || entry.ownerUsername}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="memory-entry-delete-btn"
                            disabled={deletingMemoryKey === String(entry.id)}
                            onClick={() => void deleteMemoryEntry(entry, entry.ownerUserId ?? memoryOwnerFilter)}
                            title="Delete entry"
                          >
                            {deletingMemoryKey === String(entry.id) ? '…' : '✕'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showUserManager && (
        <div
          className="session-manager-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowUserManager(false)}
        >
          <div className="user-manager-panel" onClick={(e) => e.stopPropagation()}>
            <div className="session-manager-header">
              <div>
                <p className="eyebrow">Administration</p>
                <h3>Users{usersLoading ? '' : ` · ${users.length}`}</h3>
              </div>
              <div className="chat-sidebar-btn-row">
                <button type="button" className="secondary-btn compact-btn" onClick={() => setShowCreateUser((v) => !v)}>
                  {showCreateUser ? 'Cancel' : 'New user'}
                </button>
                <button type="button" className="secondary-btn compact-btn" onClick={() => setShowUserManager(false)}>
                  Close
                </button>
              </div>
            </div>

            {showCreateUser && (
              <div className="user-create-form">
                <p className="eyebrow">Create user</p>
                <div className="user-create-fields">
                  <input className="auth-gate-input" type="text" placeholder="Full name" value={createUserName} onChange={(e) => setCreateUserName(e.target.value)} disabled={createUserLoading} />
                  <input className="auth-gate-input" type="text" placeholder="Username" value={createUserUsername} onChange={(e) => setCreateUserUsername(e.target.value)} disabled={createUserLoading} />
                  <input className="auth-gate-input" type="password" placeholder="Password" value={createUserPassword} onChange={(e) => setCreateUserPassword(e.target.value)} disabled={createUserLoading} />
                  <input className="auth-gate-input" type="email" placeholder="Email (optional)" value={createUserEmail} onChange={(e) => setCreateUserEmail(e.target.value)} disabled={createUserLoading} />
                  <select className="manager-owner-filter-select" value={createUserRole} onChange={(e) => setCreateUserRole(e.target.value as 'member' | 'power' | 'admin')} disabled={createUserLoading}>
                    <option value="member">Member</option>
                    <option value="power">Power</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button className="auth-gate-btn" onClick={() => void createUser()} disabled={createUserLoading || !createUserName || !createUserUsername || !createUserPassword}>
                    {createUserLoading ? 'Creating…' : 'Create'}
                  </button>
                </div>
              </div>
            )}

            <div className="user-manager-filters">
              <input className="user-search-input" type="text" placeholder="Search name or username…" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
              <select className="manager-owner-filter-select" value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)}>
                <option value="">All roles</option>
                <option value="admin">Admin</option>
                <option value="user">User</option>
              </select>
              <select className="manager-owner-filter-select" value={userBlockedFilter} onChange={(e) => setUserBlockedFilter(e.target.value)}>
                <option value="">All statuses</option>
                <option value="false">Active</option>
                <option value="true">Blocked</option>
              </select>
              <button type="button" className="secondary-btn compact-btn" onClick={() => void loadUsers()} disabled={usersLoading}>
                {usersLoading ? 'Loading…' : 'Apply'}
              </button>
            </div>

            <div className="user-list">
              {users.length === 0 && !usersLoading && <p className="muted-copy">No users found.</p>}
              {users.map((u) => (
                <div key={u.id} className={`user-row${u.isBlocked ? ' user-row--blocked' : ''}`}>
                  <div className="user-row-info">
                    <div className="user-row-identity">
                      <strong>{u.name}</strong>
                      <span className="user-row-username">@{u.username}</span>
                      {u.email && <span className="user-row-email">{u.email}</span>}
                    </div>
                    <div className="user-row-meta">
                      <span className={`role-pill${u.role === 'admin' ? ' role-pill--admin' : ''}`}>{u.role}</span>
                      {u.isBlocked && <span className="user-blocked-badge">blocked</span>}
                    </div>
                    <div className="user-usage-pills">
                      <span className="pill">sessions {u.usage.sessionCount}</span>
                      <span className="pill">memory {u.usage.memoryEntryCount + u.usage.memoryFactCount}</span>
                    </div>
                  </div>
                  <div className="user-row-actions">
                    <button
                      type="button"
                      className={u.isBlocked ? 'user-unblock-btn' : 'user-block-btn'}
                      disabled={togglingUserId === u.id || u.id === currentUser.id}
                      onClick={() => void toggleUserBlock(u.id, u.isBlocked)}
                      title={u.id === currentUser.id ? 'Cannot block yourself' : undefined}
                    >
                      {togglingUserId === u.id ? '…' : u.isBlocked ? 'Unblock' : 'Block'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </section>
  );
}