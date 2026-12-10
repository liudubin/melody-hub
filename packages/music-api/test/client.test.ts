import { describe, expect, it } from 'vitest';
import {
  createClient,
  SourceError,
  httpSourceSpecSchema,
  searchResultSchema,
  streamInfoSchema,
  trackSchema,
  type FetchLike,
} from '../src';

const track = {
  source: 'netease',
  sourceId: 'abc',
  title: 'Song',
  artists: ['A'],
  album: 'Album',
  durationMs: 180000,
};

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });
}

function recordingFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchLike: FetchLike = async (input, init) => {
    calls.push({ url: input, init });
    return handler(input, init);
  };
  return { fetchLike, calls };
}

describe('models', () => {
  it('applies defaults when parsing a minimal track', () => {
    const parsed = trackSchema.parse({ source: 'netease', sourceId: '1', title: 'x' });
    expect(parsed.artists).toEqual([]);
    expect(parsed.durationMs).toBe(0);
    expect(parsed.extra).toBeUndefined();
  });

  it('requires the literal kind for HTTP source specs', () => {
    const spec = {
      kind: 'melodyhub-http-source',
      name: 'Demo',
      search: { url: 'https://x/s?q={q}', map: { tracks: 'data.list[]', 'tracks[].sourceId': 'id' } },
      stream: { url: 'https://x/u/{sourceId}', map: { url: 'data.url' } },
    };
    expect(httpSourceSpecSchema.safeParse(spec).success).toBe(true);
    expect(httpSourceSpecSchema.safeParse({ ...spec, kind: 'other' }).success).toBe(false);
  });

  it('accepts search results with only tracks', () => {
    const parsed = searchResultSchema.parse({ isEnd: true, tracks: [track] });
    expect(parsed.playlists).toEqual([]);
    expect(parsed.albums).toEqual([]);
  });

  it('allows an empty URL only together with a playability flag', () => {
    expect(streamInfoSchema.parse({ url: '', playability: 'unavailable' }).playability).toBe('unavailable');
    expect(streamInfoSchema.safeParse({ url: 'https://x/a.mp3' }).success).toBe(false);
  });
});

describe('createClient', () => {
  it('builds search URLs with encoded params and validates the response', async () => {
    const { fetchLike, calls } = recordingFetch(() => jsonResponse({ isEnd: false, tracks: [track] }));
    const client = createClient({ baseUrl: 'http://10.0.0.2:3000/', fetch: fetchLike });

    const result = await client.search('netease', { q: '周杰伦 & 青花瓷', type: 'song', page: 2, limit: 30 });

    expect(result.tracks[0]?.title).toBe('Song');
    expect(result.isEnd).toBe(false);
    expect(calls[0]?.url).toBe(
      'http://10.0.0.2:3000/netease/search?q=%E5%91%A8%E6%9D%B0%E4%BC%A6+%26+%E9%9D%92%E8%8A%B1%E7%93%B7&type=song&page=2&limit=30',
    );
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET');
  });

  it('repeats the ids query parameter and escapes path segments', async () => {
    const { fetchLike, calls } = recordingFetch(() => jsonResponse([track]));
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    await client.tracks('mf-demo', ['a/b', 'c d']);

    expect(calls[0]?.url).toBe('http://gw/mf-demo/tracks?ids=a%2Fb&ids=c+d');
  });

  it('omits empty query strings on stream and playlist requests', async () => {
    const { fetchLike, calls } = recordingFetch((url) => {
      if (url.endsWith('/stream')) return jsonResponse({ url: 'https://cdn/a.mp3', playability: 'ok' });
      return jsonResponse({ summary: { source: 'netease', sourceId: 'p', name: 'List', trackCount: 0 }, isEnd: true, tracks: [] });
    });
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    const info = await client.stream('netease', 'song id');
    await client.playlist('netease', 'p');

    expect(info.url).toBe('https://cdn/a.mp3');
    expect(calls[0]?.url).toBe('http://gw/netease/tracks/song%20id/stream');
    expect(calls[1]?.url).toBe('http://gw/netease/playlists/p');
  });

  it('maps gateway error bodies to SourceError with source and code', async () => {
    const { fetchLike } = recordingFetch(() =>
      jsonResponse({ source: 'qq', code: 'VIP_REQUIRED_UNKNOWN', message: 'x' }, { status: 404 }),
    );
    // The body code is not part of the contract → must fall back to status mapping.
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    const error = await client.stream('qq', '1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SourceError);
    expect((error as SourceError).code).toBe('NOT_FOUND');
    expect((error as SourceError).status).toBe(404);
  });

  it('keeps contract error codes from the gateway', async () => {
    const { fetchLike } = recordingFetch(() =>
      jsonResponse({ source: 'kugou', code: 'CIRCUIT_OPEN', message: 'cooling down' }, { status: 503 }),
    );
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    const error = await client.search('kugou', { q: 'x' }).catch((e: unknown) => e);
    expect((error as SourceError).code).toBe('CIRCUIT_OPEN');
    expect((error as SourceError).source).toBe('kugou');
  });

  it('rejects responses that violate the schema as BAD_UPSTREAM', async () => {
    const { fetchLike } = recordingFetch(() => jsonResponse({ isEnd: 'yes', tracks: 'nope' }));
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    const error = await client.search('netease', { q: 'x' }).catch((e: unknown) => e);
    expect((error as SourceError).code).toBe('BAD_UPSTREAM');
  });

  it('maps status codes when no error body is present', async () => {
    const { fetchLike } = recordingFetch(() => new Response('nope', { status: 500 }));
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    const error = await client.health().catch((e: unknown) => e);
    expect((error as SourceError).code).toBe('UPSTREAM_ERROR');
  });

  it('sends the admin token only on admin endpoints', async () => {
    const { fetchLike, calls } = recordingFetch((url) =>
      url.startsWith('/admin') || url.includes('/admin/')
        ? jsonResponse({ ...descriptor(), id: 'mf-demo', kind: 'plugin', name: 'Demo' })
        : jsonResponse([descriptor()]),
    );
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike, adminToken: 'secret' });

    await client.sources();
    const installed = await client.admin.installPlugin({ url: 'https://example.com/plugin.js' });

    expect(installed.kind).toBe('plugin');
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBeNull();
    const adminHeaders = new Headers(calls[1]?.init?.headers);
    expect(adminHeaders.get('authorization')).toBe('Bearer secret');
    expect(adminHeaders.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ url: 'https://example.com/plugin.js' });
    expect(calls[1]?.url).toBe('http://gw/admin/plugins');
  });

  it('uses PATCH for enable/disable and DELETE for removal', async () => {
    const { fetchLike, calls } = recordingFetch((url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return jsonResponse(descriptor());
    });
    const client = createClient({ baseUrl: 'http://gw', fetch: fetchLike });

    await client.admin.setEnabled('netease', false);
    await client.admin.removeSource('mf-demo');

    expect(calls[0]?.init?.method).toBe('PATCH');
    expect(calls[0]?.url).toBe('http://gw/admin/sources/netease');
    expect(calls[1]?.init?.method).toBe('DELETE');
    expect(calls[1]?.url).toBe('http://gw/admin/sources/mf-demo');
  });

  it('reports timeouts as TIMEOUT', async () => {
    const hanging: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    const client = createClient({ baseUrl: 'http://gw', fetch: hanging, timeoutMs: 20 });

    const error = await client.lyrics('netease', '1').catch((e: unknown) => e);
    expect((error as SourceError).code).toBe('TIMEOUT');
  });

  it('reports network failures as NETWORK', async () => {
    const failing: FetchLike = async () => {
      throw new TypeError('Network request failed');
    };
    const client = createClient({ baseUrl: 'http://gw', fetch: failing });

    const error = await client.health().catch((e: unknown) => e);
    expect((error as SourceError).code).toBe('NETWORK');
    expect((error as SourceError).message).toContain('Network request failed');
  });
});

function descriptor() {
  return {
    id: 'netease',
    kind: 'builtin',
    name: '网易云音乐',
    enabled: true,
    capabilities: { search: true, stream: true, lyrics: true, qualities: ['128k', '320k'] },
    health: 'ok',
  };
}
