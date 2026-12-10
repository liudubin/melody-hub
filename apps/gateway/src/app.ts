import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { SourceError, type SearchType, type SourceErrorCode } from '@melodyhub/music-api';
import type { SourceRegistry } from './sources/registry';

export type AppDeps = {
  registry: SourceRegistry;
  adminToken?: string;
  sourceTimeoutMs: number;
  pluginTimeoutMs: number;
  startedAt: number;
};

const codeToStatus: Record<SourceErrorCode, ContentfulStatusCode> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  UPSTREAM_ERROR: 502,
  BAD_UPSTREAM: 502,
  NETWORK: 502,
  TIMEOUT: 504,
  UNAVAILABLE: 503,
  CIRCUIT_OPEN: 503,
};

const SEARCH_TYPES = ['song', 'playlist', 'album'] as const satisfies readonly SearchType[];

function searchTypeParam(raw: string | undefined): SearchType {
  if (raw === undefined || raw === '') return 'song';
  const value = raw.toLowerCase();
  if ((SEARCH_TYPES as readonly string[]).includes(value)) return value as SearchType;
  throw new SourceError('gateway', 'BAD_REQUEST', `"type" must be one of ${SEARCH_TYPES.join(', ')}`);
}

function intParam(raw: string | undefined, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) throw new SourceError('gateway', 'BAD_REQUEST', `expected an integer, got "${raw}"`);
  return Math.min(Math.max(parsed, min), max);
}

async function jsonBody<T>(raw: string | undefined, schema: z.ZodType<T>): Promise<T> {
  if (raw === undefined || raw === '') throw new SourceError('gateway', 'BAD_REQUEST', 'request body is required');
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new SourceError('gateway', 'BAD_REQUEST', 'request body must be valid JSON');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new SourceError('gateway', 'BAD_REQUEST', parsed.error.message);
  return parsed.data;
}

export function errorBody(error: SourceError) {
  return { source: error.source, code: error.code, message: error.detail };
}

/** Creates the HTTP application. Pure: everything it touches is injected through `deps`. */
export function createApp(deps: AppDeps) {
  const app = new Hono();
  const { registry } = deps;
  const timeoutFor = (id: string) => (registry.kindOf(id) === 'plugin' ? deps.pluginTimeoutMs : deps.sourceTimeoutMs);

  const requireAdmin = createMiddleware(async (c, next) => {
    if (deps.adminToken && c.req.header('authorization') !== `Bearer ${deps.adminToken}`) {
      return c.json({ source: 'gateway', code: 'UNAUTHORIZED', message: 'admin token required' }, 401);
    }
    await next();
  });
  app.use('/admin/*', requireAdmin);

  app.get('/health', (c) =>
    c.json({ ok: true, sources: registry.list().length, uptimeSec: Math.round((Date.now() - deps.startedAt) / 1000) }),
  );

  app.get('/sources', (c) => c.json(registry.list()));

  app.get('/admin/sources', (c) => c.json(registry.list()));

  app.patch('/admin/sources/:id', async (c) => {
    const body = await jsonBody(await c.req.text(), z.object({ enabled: z.boolean() }));
    return c.json(registry.setEnabled(c.req.param('id'), body.enabled));
  });

  app.delete('/admin/sources/:id', (c) => {
    const id = c.req.param('id');
    registry.get(id);
    if (!registry.isRemovable(id)) {
      throw new SourceError(id, 'BAD_REQUEST', 'built-in sources can be disabled but not removed');
    }
    registry.unregister(id);
    return c.body(null, 204);
  });

  app.get('/:source/search', async (c) => {
    const source = c.req.param('source');
    const q = c.req.query('q')?.trim();
    if (!q) throw new SourceError(source, 'BAD_REQUEST', 'query parameter "q" is required');
    const type = searchTypeParam(c.req.query('type'));
    const page = intParam(c.req.query('page'), 1, 1);
    const limit = intParam(c.req.query('limit'), 30, 1, 100);
    return c.json(await registry.run(source, 'search', (a) => a.search({ q, type, page, limit }), timeoutFor(source)));
  });

  app.get('/:source/tracks', async (c) => {
    const source = c.req.param('source');
    const ids = (c.req.queries('ids') ?? []).filter((id): id is string => typeof id === 'string' && id !== '');
    if (ids.length === 0) throw new SourceError(source, 'BAD_REQUEST', 'at least one "ids" parameter is required');
    if (ids.length > 100) throw new SourceError(source, 'BAD_REQUEST', 'too many ids (max 100)');
    return c.json(await registry.run(source, 'tracks', (a) => a.tracks(ids), timeoutFor(source)));
  });

  app.get('/:source/tracks/:id/stream', async (c) => {
    const source = c.req.param('source');
    const quality = c.req.query('quality')?.trim() || undefined;
    return c.json(
      await registry.run(source, 'stream', (a) => a.stream(c.req.param('id'), quality), timeoutFor(source)),
    );
  });

  app.get('/:source/tracks/:id/lyrics', async (c) => {
    const source = c.req.param('source');
    return c.json(await registry.run(source, 'lyrics', (a) => a.lyrics(c.req.param('id')), timeoutFor(source)));
  });

  app.get('/:source/playlists/:id', async (c) => {
    const source = c.req.param('source');
    const page = intParam(c.req.query('page'), 1, 1);
    return c.json(
      await registry.run(
        source,
        'playlist',
        (a) => {
          if (!a.playlist) throw new SourceError(source, 'UNAVAILABLE', `source "${source}" does not support playlists`);
          return a.playlist(c.req.param('id'), page);
        },
        timeoutFor(source),
      ),
    );
  });

  app.post('/sources/import-sheet', async (c) => {
    const body = await jsonBody(await c.req.text(), z.object({ url: z.string().min(1) }));
    const importers = registry.importers().filter((adapter) => registry.isEnabled(adapter.id));
    if (importers.length === 0) {
      throw new SourceError('gateway', 'UNAVAILABLE', 'no enabled source can import playlists');
    }
    const failures: string[] = [];
    for (const adapter of importers) {
      try {
        const playlist = await registry.run(
          adapter.id,
          'playlist',
          (a) => {
            if (!a.importSheet) throw new SourceError(adapter.id, 'UNAVAILABLE', 'import not supported');
            return a.importSheet(body.url);
          },
          timeoutFor(adapter.id),
        );
        return c.json({ source: adapter.id, playlist });
      } catch (error) {
        failures.push(`${adapter.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    throw new SourceError('gateway', 'UPSTREAM_ERROR', `no source could import the playlist (${failures.join('; ')})`);
  });

  app.notFound((c) =>
    c.json({ source: 'gateway', code: 'NOT_FOUND', message: `no route for ${c.req.method} ${c.req.path}` }, 404),
  );

  app.onError((error, c) => {
    if (error instanceof SourceError) {
      return c.json(errorBody(error), codeToStatus[error.code]);
    }
    console.error('[gateway] unhandled error', error);
    return c.json({ source: 'gateway', code: 'UPSTREAM_ERROR', message: (error as Error).message }, 500);
  });

  return app;
}
