import { describe, expect, it, vi, type Mock } from 'vitest';
import type { SearchResult, Track } from '@melodyhub/music-api';
import { createApp } from '../src/app';
import { SourceRegistry } from '../src/sources/registry';
import type { MusicSourceAdapter } from '../src/sources/types';

type Search = MusicSourceAdapter['search'];
type ImportSheet = NonNullable<MusicSourceAdapter['importSheet']>;

const track: Track = { source: 'fake', sourceId: '1', title: 'Song', artists: ['A'], durationMs: 1000 };
const searchResult: SearchResult = { isEnd: true, tracks: [track], playlists: [], albums: [] };

function fakeAdapter(overrides: Partial<MusicSourceAdapter> = {}): MusicSourceAdapter {
  return {
    id: 'fake',
    kind: 'plugin',
    name: 'Fake Source',
    qualities: ['128k', '320k'],
    search: vi.fn<Search>(async () => searchResult),
    tracks: vi.fn<MusicSourceAdapter['tracks']>(async (ids) => ids.map((sourceId) => ({ ...track, sourceId }))),
    stream: vi.fn<MusicSourceAdapter['stream']>(async () => ({ url: 'https://cdn.example/x.mp3', playability: 'ok' })),
    lyrics: vi.fn<MusicSourceAdapter['lyrics']>(async () => ({ synced: '[00:01.00]hello' })),
    ...overrides,
  };
}

function setup(
  options: {
    adapters?: MusicSourceAdapter[];
    adminToken?: string;
    timeoutMs?: number;
    register?: (registry: SourceRegistry) => void;
  } = {},
) {
  let now = 1_000_000;
  const clock = () => now;
  const registry = new SourceRegistry({ failureThreshold: 3, cooldownMs: 60_000, clock });
  for (const adapter of options.adapters ?? [fakeAdapter()]) registry.register(adapter);
  options.register?.(registry);
  const app = createApp({
    registry,
    adminToken: options.adminToken,
    sourceTimeoutMs: options.timeoutMs ?? 1000,
    pluginTimeoutMs: options.timeoutMs ?? 1000,
    startedAt: now,
  });
  return { app, registry, advance: (ms: number) => (now += ms) };
}

async function json(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('GET /health and /sources', () => {
  it('reports ok and derives capabilities from implemented methods', async () => {
    const { app } = setup();
    const health = await json(await app.request('/health'));
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.sources).toBe(1);

    const sources = (await (await app.request('/sources')).json()) as Array<Record<string, unknown>>;
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({
      id: 'fake',
      kind: 'plugin',
      name: 'Fake Source',
      enabled: true,
      health: 'ok',
      capabilities: { search: true, stream: true, lyrics: true, playlist: false, importSheet: false, qualities: ['128k', '320k'] },
    });
  });
});

describe('/:source/search', () => {
  it('passes normalized parameters and returns the validated result', async () => {
    const adapter = fakeAdapter();
    const { app } = setup({ adapters: [adapter] });

    const result = await json(await app.request('/fake/search?q=%20hello%20&type=playlist&page=2&limit=300'));

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ isEnd: true });
    expect(adapter.search).toHaveBeenCalledWith({ q: 'hello', type: 'playlist', page: 2, limit: 100 });
  });

  it('defaults type to song and page to 1', async () => {
    const adapter = fakeAdapter();
    const { app } = setup({ adapters: [adapter] });
    await app.request('/fake/search?q=x&page=0');
    expect(adapter.search).toHaveBeenCalledWith({ q: 'x', type: 'song', page: 1, limit: 30 });
  });

  it('rejects missing q and unknown type with 400', async () => {
    const { app } = setup();
    expect((await json(await app.request('/fake/search'))).body.code).toBe('BAD_REQUEST');
    expect((await json(await app.request('/fake/search?q=x&type=artist'))).body.code).toBe('BAD_REQUEST');
  });

  it('returns 404 for unknown sources and 503 for disabled ones', async () => {
    const { app, registry } = setup();
    const missing = await json(await app.request('/nope/search?q=x'));
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ source: 'nope', code: 'NOT_FOUND' });

    registry.setEnabled('fake', false);
    const disabled = await json(await app.request('/fake/search?q=x'));
    expect(disabled.status).toBe(503);
    expect(disabled.body.code).toBe('UNAVAILABLE');
  });
});

describe('validation of adapter results', () => {
  it('returns 502 BAD_UPSTREAM when the adapter output violates the contract', async () => {
    const { app } = setup({
      adapters: [fakeAdapter({ search: vi.fn(async () => ({ isEnd: 'yes' })) as unknown as MusicSourceAdapter['search'] })],
    });
    const result = await json(await app.request('/fake/search?q=x'));
    expect(result.status).toBe(502);
    expect(result.body.code).toBe('BAD_UPSTREAM');
  });

  it('maps adapter exceptions to 502 UPSTREAM_ERROR and marks the source degraded', async () => {
    const { app, registry } = setup({
      adapters: [
        fakeAdapter({
          lyrics: vi.fn<MusicSourceAdapter['lyrics']>(async () => {
            throw new Error('cookie expired');
          }),
        }),
      ],
    });
    const result = await json(await app.request('/fake/tracks/1/lyrics'));
    expect(result.status).toBe(502);
    expect(result.body).toMatchObject({ source: 'fake', code: 'UPSTREAM_ERROR', message: 'cookie expired' });
    expect(registry.healthOf('fake')).toBe('degraded');
  });

  it('times out slow adapters with 504 TIMEOUT', async () => {
    const { app } = setup({
      timeoutMs: 15,
      adapters: [fakeAdapter({ stream: vi.fn<MusicSourceAdapter['stream']>(() => new Promise(() => {})) })],
    });
    const result = await json(await app.request('/fake/tracks/1/stream'));
    expect(result.status).toBe(504);
    expect(result.body.code).toBe('TIMEOUT');
  });
});

describe('circuit breaker', () => {
  it('opens after repeated failures, then probes once the cooldown elapsed', async () => {
    const adapter = fakeAdapter({
      search: vi.fn<Search>(async () => {
        throw new Error('upstream down');
      }),
    });
    const { app, registry, advance } = setup({ adapters: [adapter] });

    for (let i = 0; i < 3; i += 1) {
      expect((await json(await app.request('/fake/search?q=x'))).body.code).toBe('UPSTREAM_ERROR');
    }
    expect(registry.healthOf('fake')).toBe('down');
    expect(adapter.search).toHaveBeenCalledTimes(3);

    const blocked = await json(await app.request('/fake/search?q=x'));
    expect(blocked.status).toBe(503);
    expect(blocked.body.code).toBe('CIRCUIT_OPEN');
    expect(adapter.search).toHaveBeenCalledTimes(3);

    (adapter.search as Mock<Search>).mockResolvedValueOnce({ isEnd: true, tracks: [], playlists: [], albums: [] });
    advance(60_000);
    const probe = await json(await app.request('/fake/search?q=x'));
    expect(probe.status).toBe(200);
    expect(registry.healthOf('fake')).toBe('ok');
    expect(adapter.search).toHaveBeenCalledTimes(4);
  });

  it('re-opens when the probe fails', async () => {
    const adapter = fakeAdapter({
      search: vi.fn<Search>(async () => {
        throw new Error('still down');
      }),
    });
    const { app, registry, advance } = setup({ adapters: [adapter] });
    for (let i = 0; i < 3; i += 1) await app.request('/fake/search?q=x');
    advance(60_000);
    const probe = await json(await app.request('/fake/search?q=x'));
    expect(probe.body.code).toBe('UPSTREAM_ERROR');
    expect(registry.healthOf('fake')).toBe('down');
    expect((await json(await app.request('/fake/search?q=x'))).body.code).toBe('CIRCUIT_OPEN');
  });
});

describe('other operations', () => {
  it('repeats ids, resolves streams with quality and loads lyrics', async () => {
    const adapter = fakeAdapter();
    const { app } = setup({ adapters: [adapter] });

    const tracksResponse = await app.request('/fake/tracks?ids=a&ids=b');
    const tracks = (await tracksResponse.json()) as Array<{ sourceId: string }>;
    expect(tracks.map((item) => item.sourceId)).toEqual(['a', 'b']);
    expect(adapter.tracks).toHaveBeenCalledWith(['a', 'b']);

    expect((await json(await app.request('/fake/tracks/song%201/stream?quality=320k'))).body.url).toBe('https://cdn.example/x.mp3');
    expect(adapter.stream).toHaveBeenCalledWith('song 1', '320k');

    const lyrics = await json(await app.request('/fake/tracks/1/lyrics'));
    expect(lyrics.body.synced).toContain('hello');
  });

  it('requires at least one id', async () => {
    const { app } = setup();
    expect((await json(await app.request('/fake/tracks'))).body.code).toBe('BAD_REQUEST');
  });

  it('returns 503 for playlists on sources without the capability', async () => {
    const { app } = setup();
    const result = await json(await app.request('/fake/playlists/1'));
    expect(result.status).toBe(503);
    expect(result.body.code).toBe('UNAVAILABLE');
  });
});

describe('admin endpoints', () => {
  it('is open when no token is configured', async () => {
    const { app } = setup();
    expect((await app.request('/admin/sources')).status).toBe(200);
  });

  it('requires the bearer token when configured', async () => {
    const { app } = setup({ adminToken: 'secret' });
    const denied = await json(await app.request('/admin/sources'));
    expect(denied.status).toBe(401);
    expect(denied.body.code).toBe('UNAUTHORIZED');
    expect((await app.request('/admin/sources', { headers: { authorization: 'Bearer secret' } })).status).toBe(200);
  });

  it('toggles enabled and resets health', async () => {
    const { app, registry } = setup();
    const response = await app.request('/admin/sources/fake', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    expect(await response.json()).toMatchObject({ id: 'fake', enabled: false, health: 'down' });
    expect(registry.isEnabled('fake')).toBe(false);
    expect((await json(await app.request('/fake/search?q=x'))).status).toBe(503);
  });

  it('rejects malformed bodies and unknown sources', async () => {
    const { app } = setup();
    const bad = await app.request('/admin/sources/fake', { method: 'PATCH', body: '{nope' });
    expect((await json(bad)).body.code).toBe('BAD_REQUEST');
    const unknown = await app.request('/admin/sources/ghost', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    expect((await json(unknown)).body.code).toBe('NOT_FOUND');
  });

  it('removes removable sources but not built-ins', async () => {
    const { app, registry } = setup({
      adapters: [fakeAdapter({ id: 'builtin', kind: 'builtin', name: 'Builtin' })],
      register: (registry) => registry.register(fakeAdapter({ id: 'extra', name: 'Extra' })),
    });
    registry.register(fakeAdapter({ id: 'builtin', kind: 'builtin', name: 'Builtin' }), { removable: false });

    const refused = await json(await app.request('/admin/sources/builtin', { method: 'DELETE' }));
    expect(refused.status).toBe(400);

    const removed = await app.request('/admin/sources/extra', { method: 'DELETE' });
    expect(removed.status).toBe(204);
    expect(registry.has('extra')).toBe(false);
  });
});

describe('POST /sources/import-sheet', () => {
  const playlist = {
    summary: { source: 'second', sourceId: 'p1', name: 'Imported', trackCount: 1 },
    isEnd: true,
    tracks: [track],
  };

  it('tries importers in order and returns the first success', async () => {
    const first = fakeAdapter({
      id: 'first',
      importSheet: vi.fn<ImportSheet>(async () => {
        throw new Error('not my platform');
      }),
    });
    const second = fakeAdapter({ id: 'second', importSheet: vi.fn<ImportSheet>(async () => playlist) });
    const { app } = setup({ adapters: [first, second] });

    const response = await app.request('/sources/import-sheet', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://music.example/playlist/1' }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { source: string; playlist: { summary: { name: string } } };
    expect(body.source).toBe('second');
    expect(body.playlist.summary.name).toBe('Imported');
    expect(second.importSheet).toHaveBeenCalledWith('https://music.example/playlist/1');
  });

  it('fails with 503 when no enabled source can import and 502 when all fail', async () => {
    const none = setup({ adapters: [fakeAdapter()] });
    const noImporter = await none.app.request('/sources/import-sheet', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://x' }),
    });
    expect(noImporter.status).toBe(503);

    const failing = setup({
      adapters: [
        fakeAdapter({
          importSheet: vi.fn<ImportSheet>(async () => {
            throw new Error('nope');
          }),
        }),
      ],
    });
    const result = await json(
      await failing.app.request('/sources/import-sheet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'https://x' }),
      }),
    );
    expect(result.status).toBe(502);
    expect(result.body.code).toBe('UPSTREAM_ERROR');
  });
});

describe('unknown routes', () => {
  it('answers with a contract-shaped 404', async () => {
    const { app } = setup();
    const result = await json(await app.request('/nope'));
    expect(result.status).toBe(404);
    expect(result.body.code).toBe('NOT_FOUND');
  });
});
