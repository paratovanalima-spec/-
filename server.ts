import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GITHUB_API_BASE = 'https://api.github.com';
const DB_FILE_PATH = 'data/medications-db.json';
const SESSION_COOKIE_NAME = 'fc_gh_session';
const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
}

interface GitHubSession {
  githubToken: string;
  user: GitHubUser;
  createdAt: number;
}

interface AuthenticatedRequest extends Request {
  ghSession?: GitHubSession;
  ghSessionToken?: string;
}

const oauthStates = new Map<string, number>();
const sessions = new Map<string, GitHubSession>();

function getAppUrl(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (raw && (raw.startsWith('https://') || raw.startsWith('http://'))) {
    return raw;
  }
  return `http://localhost:${PORT}`;
}

function getCallbackUrl(): string {
  return `${getAppUrl()}/auth/github/callback`;
}

function isOAuthConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()
  );
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function pruneExpiredMaps(): void {
  const now = Date.now();
  for (const [key, expiresAt] of oauthStates.entries()) {
    if (expiresAt < now) oauthStates.delete(key);
  }
  for (const [token, session] of sessions.entries()) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(token);
  }
}

function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function extractSession(req: Request): { session: GitHubSession; token: string; viaCookie: boolean } | null {
  pruneExpiredMaps();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const session = sessions.get(token);
    if (session) return { session, token, viaCookie: false };
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const session = sessions.get(cookieToken);
    if (session) return { session, token: cookieToken, viaCookie: true };
  }

  return null;
}

function requireGitHubSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const found = extractSession(req);
  if (!found) {
    res.status(401).json({ error: 'Требуется вход через GitHub' });
    return;
  }

  // CSRF defense for cookie-authenticated mutations
  if (
    found.viaCookie &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.headers['x-requested-with'] !== 'FightClubApp'
  ) {
    res.status(403).json({ error: 'Недопустимый источник запроса' });
    return;
  }

  req.ghSession = found.session;
  req.ghSessionToken = found.token;
  next();
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'FightClub-Meds-Tracker',
  };
}

function validateOwnerRepo(owner: unknown, repo: unknown): { owner: string; repo: string } | null {
  if (typeof owner !== 'string' || typeof repo !== 'string') return null;
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  if (!SAFE_SEGMENT_RE.test(cleanOwner) || !SAFE_SEGMENT_RE.test(cleanRepo)) {
    return null;
  }
  return { owner: cleanOwner, repo: cleanRepo };
}

function safeJsonForHtml(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderPopupResultHtml(payload: Record<string, unknown>, message: string): string {
  const serialized = safeJsonForHtml(payload);
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Бойцовский клуб · GitHub</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        background: linear-gradient(175deg, #8A8FA9 0%, #6382A1 100%);
        color: #fff;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 380px;
        background: rgba(255, 255, 255, 0.16);
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 20px;
        padding: 24px;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <p>${message}</p>
    </div>
    <script>
      (function () {
        var payload = ${serialized};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, '*');
            window.close();
          } else {
            window.location.href = '/';
          }
        } catch (e) {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

async function fetchRemoteFileSha(
  token: string,
  owner: string,
  repo: string
): Promise<string | undefined> {
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${DB_FILE_PATH}`;
  const resp = await fetch(url, { headers: githubHeaders(token) });
  if (resp.status === 404) return undefined;
  if (!resp.ok) return undefined;
  const json = (await resp.json()) as { sha?: string };
  return typeof json.sha === 'string' ? json.sha : undefined;
}

async function createApp(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // 1. Check whether GitHub OAuth credentials are configured on server
  app.get('/api/github/config', (_req, res) => {
    res.json({
      configured: isOAuthConfigured(),
      callbackUrl: getCallbackUrl(),
      filePath: DB_FILE_PATH,
    });
  });

  // 2. Construct GitHub OAuth authorization URL (popup opens provider URL directly)
  app.get('/api/github/auth/url', (_req, res) => {
    if (!isOAuthConfigured()) {
      res.status(503).json({
        error: 'На сервере не настроены GITHUB_CLIENT_ID и GITHUB_CLIENT_SECRET',
        callbackUrl: getCallbackUrl(),
      });
      return;
    }

    pruneExpiredMaps();
    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, Date.now() + STATE_TTL_MS);

    const params = new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID!.trim(),
      redirect_uri: getCallbackUrl(),
      scope: 'repo',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    });
  });

  // 3. OAuth callback handler (handles both trailing and non-trailing slash)
  const handleGitHubCallback = async (req: Request, res: Response): Promise<void> => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

    if (oauthError) {
      res
        .status(400)
        .type('html')
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'Доступ к GitHub отменён' },
            'Вход через GitHub отменён. Окно закроется автоматически.'
          )
        );
      return;
    }

    if (!code || !state || !oauthStates.has(state)) {
      res
        .status(400)
        .type('html')
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'Истекла сессия входа, попробуйте снова' },
            'Ссылка авторизации устарела. Попробуйте подключиться ещё раз.'
          )
        );
      return;
    }

    const expiresAt = oauthStates.get(state)!;
    oauthStates.delete(state);
    if (Date.now() > expiresAt) {
      res
        .status(400)
        .type('html')
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'Истекло время авторизации' },
            'Время входа истекло. Попробуйте ещё раз.'
          )
        );
      return;
    }

    if (!isOAuthConfigured()) {
      res
        .status(503)
        .type('html')
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'OAuth не настроен на сервере' },
            'Не заданы ключи GitHub OAuth.'
          )
        );
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID!.trim(),
          client_secret: process.env.GITHUB_CLIENT_SECRET!.trim(),
          code,
          redirect_uri: getCallbackUrl(),
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        res
          .status(400)
          .type('html')
          .send(
            renderPopupResultHtml(
              {
                type: 'GITHUB_OAUTH_ERROR',
                error: tokenData.error_description || 'Не удалось получить токен GitHub',
              },
              'Ошибка обмена кода GitHub. Проверьте Callback URL в настройках OAuth App.'
            )
          );
        return;
      }

      const userResp = await fetch(`${GITHUB_API_BASE}/user`, {
        headers: githubHeaders(tokenData.access_token),
      });

      if (!userResp.ok) {
        res
          .status(502)
          .type('html')
          .send(
            renderPopupResultHtml(
              { type: 'GITHUB_OAUTH_ERROR', error: 'Не удалось получить профиль GitHub' },
              'Не удалось загрузить профиль GitHub.'
            )
          );
        return;
      }

      const userJson = (await userResp.json()) as {
        login: string;
        name?: string | null;
        avatar_url?: string;
      };

      const user: GitHubUser = {
        login: userJson.login,
        name: userJson.name ?? null,
        avatarUrl: userJson.avatar_url ?? '',
      };

      const sessionToken = crypto.randomBytes(32).toString('hex');
      sessions.set(sessionToken, {
        githubToken: tokenData.access_token,
        user,
        createdAt: Date.now(),
      });

      setSessionCookie(res, sessionToken);

      res
        .status(200)
        .type('html')
        .send(
          renderPopupResultHtml(
            {
              type: 'GITHUB_OAUTH_SUCCESS',
              sessionToken,
              user,
            },
            'GitHub успешно подключён! Окно закроется автоматически.'
          )
        );
    } catch {
      res
        .status(500)
        .type('html')
        .send(
          renderPopupResultHtml(
            { type: 'GITHUB_OAUTH_ERROR', error: 'Сетевая ошибка при входе в GitHub' },
            'Сетевая ошибка при подключении GitHub.'
          )
        );
    }
  };

  app.get(['/auth/github/callback', '/auth/github/callback/'], handleGitHubCallback);

  // 4. Current GitHub session status
  app.get('/api/github/session', (req, res) => {
    const found = extractSession(req);
    if (!found) {
      res.json({ authenticated: false, configured: isOAuthConfigured() });
      return;
    }
    res.json({
      authenticated: true,
      configured: isOAuthConfigured(),
      user: found.session.user,
    });
  });

  // 5. Logout
  app.post('/api/github/logout', (req, res) => {
    const found = extractSession(req);
    if (found?.viaCookie && req.headers['x-requested-with'] !== 'FightClubApp') {
      res.status(403).json({ error: 'Недопустимый источник запроса' });
      return;
    }
    if (found) {
      sessions.delete(found.token);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // 6. List authenticated user's repositories
  app.get('/api/github/repos', requireGitHubSession, async (req: AuthenticatedRequest, res) => {
    try {
      const resp = await fetch(
        `${GITHUB_API_BASE}/user/repos?sort=updated&per_page=50&affiliation=owner`,
        { headers: githubHeaders(req.ghSession!.githubToken) }
      );
      if (!resp.ok) {
        res.status(resp.status === 401 ? 401 : 502).json({
          error: 'Не удалось получить список репозиториев GitHub',
        });
        return;
      }

      const raw = (await resp.json()) as Array<{
        owner: { login: string };
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        updated_at: string;
      }>;

      res.json({
        repos: raw.map((r) => ({
          owner: r.owner.login,
          name: r.name,
          fullName: r.full_name,
          isPrivate: Boolean(r.private),
          defaultBranch: r.default_branch,
          updatedAt: r.updated_at,
        })),
      });
    } catch {
      res.status(502).json({ error: 'Сетевая ошибка при обращении к GitHub' });
    }
  });

  // 7. Ensure / create private database repository for personal medication records
  app.post('/api/github/repos/ensure', requireGitHubSession, async (req: AuthenticatedRequest, res) => {
    const rawName =
      typeof req.body?.repoName === 'string' && req.body.repoName.trim()
        ? req.body.repoName.trim()
        : 'fight-club-meds-db';

    if (!SAFE_SEGMENT_RE.test(rawName)) {
      res.status(400).json({ error: 'Недопустимое имя репозитория' });
      return;
    }

    const token = req.ghSession!.githubToken;
    const owner = req.ghSession!.user.login;

    try {
      // Check if repo already exists
      const checkResp = await fetch(
        `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(rawName)}`,
        { headers: githubHeaders(token) }
      );

      if (checkResp.ok) {
        const existing = (await checkResp.json()) as {
          owner: { login: string };
          name: string;
          full_name: string;
          private: boolean;
          default_branch: string;
        };
        res.json({
          created: false,
          repo: {
            owner: existing.owner.login,
            name: existing.name,
            fullName: existing.full_name,
            isPrivate: Boolean(existing.private),
            defaultBranch: existing.default_branch,
          },
        });
        return;
      }

      // Create brand-new PRIVATE repository so personal medical records stay private
      const createResp = await fetch(`${GITHUB_API_BASE}/user/repos`, {
        method: 'POST',
        headers: {
          ...githubHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: rawName,
          description: 'Личная приватная база данных приёма препаратов — Бойцовский клуб',
          private: true,
          auto_init: true,
        }),
      });

      if (!createResp.ok) {
        const errBody = (await createResp.json().catch(() => ({}))) as { message?: string };
        res.status(createResp.status === 401 ? 401 : 502).json({
          error: errBody.message || 'Не удалось создать приватный репозиторий на GitHub',
        });
        return;
      }

      const created = (await createResp.json()) as {
        owner: { login: string };
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
      };

      res.status(201).json({
        created: true,
        repo: {
          owner: created.owner.login,
          name: created.name,
          fullName: created.full_name,
          isPrivate: Boolean(created.private),
          defaultBranch: created.default_branch,
        },
      });
    } catch {
      res.status(502).json({ error: 'Сетевая ошибка при создании репозитория GitHub' });
    }
  });

  // 8. Load JSON database snapshot from GitHub
  app.get('/api/github/data', requireGitHubSession, async (req: AuthenticatedRequest, res) => {
    const target = validateOwnerRepo(req.query.owner, req.query.repo);
    if (!target) {
      res.status(400).json({ error: 'Некорректные параметры owner/repo' });
      return;
    }

    const token = req.ghSession!.githubToken;
    const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(
      target.owner
    )}/${encodeURIComponent(target.repo)}/contents/${DB_FILE_PATH}`;

    try {
      const resp = await fetch(url, { headers: githubHeaders(token) });
      if (resp.status === 404) {
        res.json({ exists: false });
        return;
      }
      if (!resp.ok) {
        res.status(resp.status === 401 ? 401 : 502).json({
          error: 'Не удалось прочитать базу данных из GitHub',
        });
        return;
      }

      const fileJson = (await resp.json()) as {
        sha?: string;
        content?: string;
        encoding?: string;
      };

      if (!fileJson.content) {
        res.json({ exists: false, sha: fileJson.sha });
        return;
      }

      const decoded = Buffer.from(fileJson.content.replace(/\n/g, ''), 'base64').toString('utf-8');
      const parsed = JSON.parse(decoded) as {
        updatedAt?: string;
        state?: unknown;
        medications?: unknown;
      };

      const statePayload = parsed.state ?? parsed;
      res.json({
        exists: true,
        sha: fileJson.sha,
        updatedAt: parsed.updatedAt ?? null,
        data: statePayload,
      });
    } catch {
      res.status(502).json({ error: 'Ошибка чтения или разбора файла из GitHub' });
    }
  });

  // 9. Save / update JSON database snapshot in GitHub (auto-handles SHA & retries once on 409)
  app.put('/api/github/data', requireGitHubSession, async (req: AuthenticatedRequest, res) => {
    const target = validateOwnerRepo(req.body?.owner, req.body?.repo);
    if (!target) {
      res.status(400).json({ error: 'Некорректные параметры owner/repo' });
      return;
    }

    const incomingState = req.body?.data;
    if (
      !incomingState ||
      typeof incomingState !== 'object' ||
      !Array.isArray((incomingState as { medications?: unknown }).medications)
    ) {
      res.status(400).json({ error: 'Некорректная структура данных для сохранения' });
      return;
    }

    const token = req.ghSession!.githubToken;
    const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(
      target.owner
    )}/${encodeURIComponent(target.repo)}/contents/${DB_FILE_PATH}`;

    const updatedAt = new Date().toISOString();
    const fileContent = JSON.stringify(
      {
        app: 'Бойцовский клуб',
        version: 1,
        updatedAt,
        state: incomingState,
      },
      null,
      2
    );
    const encodedContent = Buffer.from(fileContent, 'utf-8').toString('base64');
    const commitMsg = `Обновление данных · Бойцовский клуб (${updatedAt.slice(0, 16).replace('T', ' ')} UTC)`;

    const writeWithSha = async (sha?: string) => {
      return fetch(url, {
        method: 'PUT',
        headers: {
          ...githubHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: commitMsg,
          content: encodedContent,
          ...(sha ? { sha } : {}),
        }),
      });
    };

    try {
      let currentSha =
        typeof req.body?.sha === 'string' && req.body.sha.trim()
          ? req.body.sha.trim()
          : await fetchRemoteFileSha(token, target.owner, target.repo);

      let putResp = await writeWithSha(currentSha);

      // Handle concurrent update / stale SHA gracefully by refreshing SHA once
      if (putResp.status === 409 || putResp.status === 422) {
        currentSha = await fetchRemoteFileSha(token, target.owner, target.repo);
        putResp = await writeWithSha(currentSha);
      }

      if (!putResp.ok) {
        const errBody = (await putResp.json().catch(() => ({}))) as { message?: string };
        res.status(putResp.status === 401 ? 401 : 502).json({
          error: errBody.message || 'Не удалось записать обновление в GitHub',
        });
        return;
      }

      const result = (await putResp.json()) as {
        content?: { sha?: string; html_url?: string };
        commit?: { html_url?: string };
      };

      res.json({
        ok: true,
        sha: result.content?.sha,
        fileUrl: result.content?.html_url,
        commitUrl: result.commit?.html_url,
        updatedAt,
      });
    } catch {
      res.status(502).json({ error: 'Сетевая ошибка при сохранении в GitHub' });
    }
  });

  // Mount Vite dev middleware in development, or serve static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

createApp()
  .then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server listening on http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
