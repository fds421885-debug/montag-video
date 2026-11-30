import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SAFE_SLUG_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]+$/;
const DIGITS_ONLY_RE = /^\d+$/;

interface GithubConfig {
  configured: boolean;
  token: string;
  owner: string;
  repo: string;
  branch: string;
  workflowId: string;
}

function getGithubConfig(): GithubConfig {
  const token = (process.env.GITHUB_TOKEN ?? '').trim();
  const owner = (process.env.GITHUB_OWNER ?? '').trim();
  const repo = (process.env.GITHUB_REPO ?? '').trim();
  const branch = (process.env.GITHUB_BRANCH ?? 'main').trim() || 'main';
  const workflowId = (process.env.GITHUB_WORKFLOW_ID ?? 'render-video.yml').trim() || 'render-video.yml';

  const valid =
    token.length > 0 &&
    SAFE_SLUG_RE.test(owner) &&
    SAFE_SLUG_RE.test(repo) &&
    SAFE_BRANCH_RE.test(branch) &&
    SAFE_SLUG_RE.test(workflowId);

  return {
    configured: valid,
    token,
    owner,
    repo,
    branch,
    workflowId,
  };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'montage-studio-app',
  };
}

function isAllowedArtifactHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.githubusercontent.com') ||
      host === 'github.com' ||
      host.endsWith('.blob.core.windows.net')
    );
  } catch {
    return false;
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/github/status', (_req: Request, res: Response) => {
    const cfg = getGithubConfig();
    res.json({
      configured: cfg.configured,
      owner: cfg.configured ? cfg.owner : null,
      repo: cfg.configured ? cfg.repo : null,
      branch: cfg.branch,
      workflowId: cfg.workflowId,
    });
  });

  app.post('/api/github/dispatch', async (req: Request, res: Response) => {
    const cfg = getGithubConfig();
    if (!cfg.configured) {
      res.status(400).json({
        error: 'إعدادات GitHub Actions غير مكتملة على الخادم (GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO).',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const resolution =
      body.resolution === '4k' ||
      body.resolution === '2k' ||
      body.resolution === '1080p' ||
      body.resolution === '720p'
        ? body.resolution
        : '4k';
    const fps = body.fps === '30' || body.fps === 30 ? '30' : '60';
    const scope = body.scope === 'scene' ? 'scene' : 'full';
    const rawScene = Number(body.sceneId);
    const sceneId =
      Number.isInteger(rawScene) && rawScene >= 1 && rawScene <= 7 ? String(rawScene) : '1';
    const showCaptions = body.showCaptions === false ? 'false' : 'true';
    const showChapterTag = body.showChapterTag === false ? 'false' : 'true';
    const rawVoice = Number(body.voiceVol);
    const voiceVol = Number.isFinite(rawVoice)
      ? Math.max(0, Math.min(1.5, rawVoice)).toFixed(2)
      : '1.00';
    const rawSfx = Number(body.sfxVol);
    const sfxVol = Number.isFinite(rawSfx)
      ? Math.max(0, Math.min(1.2, rawSfx)).toFixed(2)
      : '0.72';

    const dispatchUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/actions/workflows/${cfg.workflowId}/dispatches`;
    try {
      const ghRes = await fetch(dispatchUrl, {
        method: 'POST',
        headers: {
          ...githubHeaders(cfg.token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ref: cfg.branch,
          inputs: {
            resolution,
            fps,
            scope,
            scene_id: sceneId,
            show_captions: showCaptions,
            show_chapter_tag: showChapterTag,
            voice_vol: voiceVol,
            sfx_vol: sfxVol,
          },
        }),
      });

      if (!ghRes.ok) {
        const errText = await ghRes.text();
        res.status(ghRes.status).json({
          error: `تعذر تشغيل GitHub Actions (${ghRes.status}): ${errText.slice(0, 200)}`,
        });
        return;
      }

      res.json({
        ok: true,
        actionsUrl: `https://github.com/${cfg.owner}/${cfg.repo}/actions/workflows/${cfg.workflowId}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'فشل الاتصال بـ GitHub API.',
      });
    }
  });

  app.get('/api/github/runs', async (_req: Request, res: Response) => {
    const cfg = getGithubConfig();
    if (!cfg.configured) {
      res.status(400).json({ error: 'GitHub Actions غير مهيأ على الخادم.' });
      return;
    }

    const runsUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/actions/workflows/${cfg.workflowId}/runs?per_page=6`;
    try {
      const ghRes = await fetch(runsUrl, { headers: githubHeaders(cfg.token) });
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: `GitHub API error (${ghRes.status})` });
        return;
      }

      const data = (await ghRes.json()) as {
        workflow_runs?: Array<{
          id: number;
          status: string;
          conclusion: string | null;
          created_at: string;
          updated_at: string;
          html_url: string;
          display_title?: string;
        }>;
      };

      const rawRuns = data.workflow_runs ?? [];
      const runsWithArtifacts = await Promise.all(
        rawRuns.map(async (run) => {
          let artifacts: Array<{
            id: number;
            name: string;
            sizeInBytes: number;
            expired: boolean;
          }> = [];

          if (run.status === 'completed' && run.conclusion === 'success') {
            try {
              const artRes = await fetch(
                `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/actions/runs/${run.id}/artifacts`,
                { headers: githubHeaders(cfg.token) }
              );
              if (artRes.ok) {
                const artJson = (await artRes.json()) as {
                  artifacts?: Array<{
                    id: number;
                    name: string;
                    size_in_bytes: number;
                    expired: boolean;
                  }>;
                };
                artifacts = (artJson.artifacts ?? []).map((a) => ({
                  id: a.id,
                  name: a.name,
                  sizeInBytes: a.size_in_bytes,
                  expired: a.expired,
                }));
              }
            } catch {
              // ignore artifact fetch error on individual run
            }
          }

          return {
            id: run.id,
            status: run.status,
            conclusion: run.conclusion,
            createdAt: run.created_at,
            updatedAt: run.updated_at,
            htmlUrl: run.html_url,
            displayTitle: run.display_title ?? 'Render Video',
            artifacts,
          };
        })
      );

      res.json({ runs: runsWithArtifacts });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر جلب حالة التشغيل.',
      });
    }
  });

  app.get('/api/github/artifacts/:artifactId/download', async (req: Request, res: Response) => {
    const cfg = getGithubConfig();
    if (!cfg.configured) {
      res.status(400).json({ error: 'GitHub Actions غير مهيأ على الخادم.' });
      return;
    }

    const artifactId = String(req.params.artifactId ?? '');
    if (!DIGITS_ONLY_RE.test(artifactId)) {
      res.status(400).json({ error: 'معرف الملف غير صالح.' });
      return;
    }

    const ghUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/actions/artifacts/${artifactId}/zip`;
    try {
      const redirectRes = await fetch(ghUrl, {
        headers: githubHeaders(cfg.token),
        redirect: 'manual',
      });

      const location = redirectRes.headers.get('location');
      if (redirectRes.status >= 300 && redirectRes.status < 400 && location) {
        if (!isAllowedArtifactHost(location)) {
          res.status(502).json({ error: 'رابط التنزيل المرجع غير موثوق.' });
          return;
        }
        const blobRes = await fetch(location);
        if (!blobRes.ok || !blobRes.body) {
          res.status(blobRes.status || 502).json({ error: 'تعذر تنزيل الملف من الخادم الوسيط.' });
          return;
        }
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="youtube-montage-artifact-${artifactId}.zip"`
        );
        const nodeStream = Readable.fromWeb(blobRes.body as unknown as import('node:stream/web').ReadableStream);
        nodeStream.pipe(res);
        return;
      }

      if (!redirectRes.ok || !redirectRes.body) {
        res.status(redirectRes.status || 502).json({ error: 'تعذر تنزيل الملف من GitHub.' });
        return;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="youtube-montage-artifact-${artifactId}.zip"`
      );
      const nodeStream = Readable.fromWeb(redirectRes.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.pipe(res);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'فشل تنزيل الملف.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const PORT = 3000;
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
