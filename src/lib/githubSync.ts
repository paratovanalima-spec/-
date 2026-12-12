import { PersistedState } from './storage';

const GITHUB_SYNC_PREFS_KEY = 'fight_club_github_sync_prefs_v1';

export interface GitHubUserInfo {
  login: string;
  name: string | null;
  avatarUrl: string;
}

export interface GitHubRepoInfo {
  owner: string;
  name: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch?: string;
  updatedAt?: string;
}

export interface GitHubSyncPrefs {
  owner: string;
  repo: string;
  fullName: string;
  isPrivate: boolean;
  autoSync: boolean;
  lastSyncedAt?: string;
}

export interface GitHubConfigInfo {
  configured: boolean;
  callbackUrl: string;
  filePath: string;
}

export interface GitHubLoadResult {
  exists: boolean;
  sha?: string;
  updatedAt?: string | null;
  data?: PersistedState;
}

export interface GitHubSaveResult {
  ok: boolean;
  sha?: string;
  fileUrl?: string;
  commitUrl?: string;
  updatedAt: string;
}

// Keep opaque session token strictly in JS memory (never in localStorage/sessionStorage)
let memorySessionToken: string | null = null;

export function setGitHubSessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function loadGitHubSyncPrefs(): GitHubSyncPrefs | null {
  try {
    const raw = localStorage.getItem(GITHUB_SYNC_PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubSyncPrefs>;
    if (typeof parsed.owner === 'string' && typeof parsed.repo === 'string') {
      return {
        owner: parsed.owner,
        repo: parsed.repo,
        fullName: parsed.fullName || `${parsed.owner}/${parsed.repo}`,
        isPrivate: parsed.isPrivate ?? true,
        autoSync: parsed.autoSync ?? true,
        lastSyncedAt: parsed.lastSyncedAt,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveGitHubSyncPrefs(prefs: GitHubSyncPrefs | null): void {
  try {
    if (!prefs) {
      localStorage.removeItem(GITHUB_SYNC_PREFS_KEY);
    } else {
      localStorage.setItem(GITHUB_SYNC_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // ignore quota errors
  }
}

function buildHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'FightClubApp',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (memorySessionToken) {
    headers.Authorization = `Bearer ${memorySessionToken}`;
  }
  return headers;
}

export async function fetchGitHubConfig(): Promise<GitHubConfigInfo> {
  const resp = await fetch('/api/github/config', {
    credentials: 'include',
    headers: buildHeaders(),
  });
  if (!resp.ok) {
    throw new Error('Сервер синхронизации недоступен');
  }
  return (await resp.json()) as GitHubConfigInfo;
}

export async function fetchGitHubSession(): Promise<{
  authenticated: boolean;
  configured: boolean;
  user?: GitHubUserInfo;
}> {
  const resp = await fetch('/api/github/session', {
    credentials: 'include',
    headers: buildHeaders(),
  });
  if (!resp.ok) {
    return { authenticated: false, configured: false };
  }
  return (await resp.json()) as {
    authenticated: boolean;
    configured: boolean;
    user?: GitHubUserInfo;
  };
}

export async function fetchGitHubAuthUrl(): Promise<string> {
  const resp = await fetch('/api/github/auth/url', {
    credentials: 'include',
    headers: buildHeaders(),
  });
  const body = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !body.url) {
    throw new Error(body.error || 'Не удалось получить ссылку входа GitHub');
  }
  return body.url;
}

export async function logoutGitHub(): Promise<void> {
  try {
    await fetch('/api/github/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(),
    });
  } finally {
    memorySessionToken = null;
  }
}

export async function fetchGitHubRepos(): Promise<GitHubRepoInfo[]> {
  const resp = await fetch('/api/github/repos', {
    credentials: 'include',
    headers: buildHeaders(),
  });
  const body = (await resp.json().catch(() => ({}))) as {
    repos?: GitHubRepoInfo[];
    error?: string;
  };
  if (!resp.ok || !body.repos) {
    throw new Error(body.error || 'Не удалось загрузить репозитории GitHub');
  }
  return body.repos;
}

export async function ensurePrivateGitHubDbRepo(
  repoName = 'fight-club-meds-db'
): Promise<{ created: boolean; repo: GitHubRepoInfo }> {
  const resp = await fetch('/api/github/repos/ensure', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify({ repoName }),
  });
  const body = (await resp.json().catch(() => ({}))) as {
    created?: boolean;
    repo?: GitHubRepoInfo;
    error?: string;
  };
  if (!resp.ok || !body.repo) {
    throw new Error(body.error || 'Не удалось подготовить приватный репозиторий');
  }
  return { created: Boolean(body.created), repo: body.repo };
}

export async function loadStateFromGitHub(
  owner: string,
  repo: string
): Promise<GitHubLoadResult> {
  const qs = new URLSearchParams({ owner, repo });
  const resp = await fetch(`/api/github/data?${qs.toString()}`, {
    credentials: 'include',
    headers: buildHeaders(),
  });
  const body = (await resp.json().catch(() => ({}))) as GitHubLoadResult & { error?: string };
  if (!resp.ok) {
    throw new Error(body.error || 'Не удалось загрузить данные из GitHub');
  }
  return body;
}

export async function saveStateToGitHub(
  owner: string,
  repo: string,
  data: PersistedState,
  sha?: string
): Promise<GitHubSaveResult> {
  const resp = await fetch('/api/github/data', {
    method: 'PUT',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify({ owner, repo, data, sha }),
  });
  const body = (await resp.json().catch(() => ({}))) as GitHubSaveResult & { error?: string };
  if (!resp.ok) {
    throw new Error(body.error || 'Не удалось сохранить данные в GitHub');
  }
  return body;
}
