import { z } from 'zod';
import {
  importSheetResultSchema,
  lyricsSchema,
  playlistDetailSchema,
  searchResultSchema,
  sourceDescriptorSchema,
  sourceErrorBodySchema,
  SourceError,
  type SourceDescriptor,
  type SourceErrorCode,
  streamInfoSchema,
  trackSchema,
  type HttpSourceSpec,
  type ImportSheetResult,
  type Lyrics,
  type PlaylistDetail,
  type SearchType,
  type SearchResult,
  type StreamInfo,
  type Track,
} from './models';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type ClientOptions = {
  /** Gateway origin, e.g. http://192.168.1.10:3000. Trailing slash is tolerated. */
  baseUrl: string;
  /** Token for /admin/* endpoints (env ADMIN_TOKEN on the gateway). */
  adminToken?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
};

export type SearchParams = {
  q: string;
  type?: SearchType;
  /** 1-based page number. */
  page?: number;
  limit?: number;
};

export type AdminClient = {
  installPlugin(input: { url?: string; code?: string }): Promise<SourceDescriptor>;
  registerHttpSource(spec: HttpSourceSpec): Promise<SourceDescriptor>;
  setEnabled(id: string, enabled: boolean): Promise<SourceDescriptor>;
  removeSource(id: string): Promise<void>;
};

export type MusicApiClient = {
  readonly baseUrl: string;
  setAdminToken(token: string | undefined): void;
  health(): Promise<{ ok: boolean }>;
  sources(): Promise<SourceDescriptor[]>;
  search(source: string, params: SearchParams): Promise<SearchResult>;
  tracks(source: string, ids: string[]): Promise<Track[]>;
  /** Resolve a playable URL right before playback. Never persist the result. */
  stream(source: string, sourceId: string, quality?: string): Promise<StreamInfo>;
  lyrics(source: string, sourceId: string): Promise<Lyrics>;
  playlist(source: string, sourceId: string, page?: number): Promise<PlaylistDetail>;
  importSheet(url: string): Promise<ImportSheetResult>;
  admin: AdminClient;
};

const healthSchema = z.object({ ok: z.boolean() });
const trackListSchema = z.array(trackSchema);

function statusToCode(status: number): SourceErrorCode {
  if (status === 400) return 'BAD_REQUEST';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 408) return 'TIMEOUT';
  if (status === 429 || status === 503) return 'UNAVAILABLE';
  return 'UPSTREAM_ERROR';
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function segment(value: string): string {
  return encodeURIComponent(value);
}

export function createClient(options: ClientOptions): MusicApiClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const fetchFn: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 10_000;
  let adminToken = options.adminToken;

  async function send(path: string, init: RequestInit = {}, admin = false): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = new Headers(init.headers);
    if (init.body !== undefined && init.body !== null) headers.set('content-type', 'application/json');
    if (admin && adminToken) headers.set('authorization', `Bearer ${adminToken}`);
    try {
      return await fetchFn(`${baseUrl}${path}`, { ...init, headers, signal: controller.signal });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new SourceError('gateway', 'TIMEOUT', `gateway did not answer within ${timeoutMs} ms`);
      }
      throw new SourceError('gateway', 'NETWORK', describeError(error));
    } finally {
      clearTimeout(timer);
    }
  }

  async function readJson(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  }

  async function request<T>(schema: z.ZodType<T>, path: string, init: RequestInit = {}, admin = false): Promise<T> {
    const response = await send(path, init, admin);
    const json = await readJson(response);
    if (!response.ok) {
      const parsed = sourceErrorBodySchema.safeParse(json);
      if (parsed.success) {
        throw new SourceError(parsed.data.source, parsed.data.code, parsed.data.message, response.status);
      }
      const detail = json === undefined ? response.statusText : JSON.stringify(json);
      throw new SourceError('gateway', statusToCode(response.status), detail, response.status);
    }
    const result = schema.safeParse(json);
    if (!result.success) {
      throw new SourceError('gateway', 'BAD_UPSTREAM', `invalid response from ${path}: ${result.error.message}`, response.status);
    }
    return result.data;
  }

  async function expectOk(path: string, init: RequestInit = {}, admin = false): Promise<void> {
    const response = await send(path, init, admin);
    if (!response.ok) {
      const json = await readJson(response);
      const parsed = sourceErrorBodySchema.safeParse(json);
      if (parsed.success) {
        throw new SourceError(parsed.data.source, parsed.data.code, parsed.data.message, response.status);
      }
      throw new SourceError('gateway', statusToCode(response.status), response.statusText, response.status);
    }
  }

  function jsonBody(value: unknown): RequestInit {
    return { body: JSON.stringify(value) };
  }

  return {
    baseUrl,
    setAdminToken(token) {
      adminToken = token;
    },
    health() {
      return request(healthSchema, '/health');
    },
    sources() {
      return request(sourceDescriptorSchema.array(), '/sources');
    },
    search(source, params) {
      const query = new URLSearchParams({ q: params.q });
      if (params.type) query.set('type', params.type);
      if (params.page !== undefined) query.set('page', String(params.page));
      if (params.limit !== undefined) query.set('limit', String(params.limit));
      return request(searchResultSchema, `/${segment(source)}/search?${query.toString()}`);
    },
    tracks(source, ids) {
      const query = new URLSearchParams();
      for (const id of ids) query.append('ids', id);
      return request(trackListSchema, `/${segment(source)}/tracks?${query.toString()}`);
    },
    stream(source, sourceId, quality) {
      const query = new URLSearchParams();
      if (quality) query.set('quality', quality);
      const suffix = query.size > 0 ? `?${query.toString()}` : '';
      return request(streamInfoSchema, `/${segment(source)}/tracks/${segment(sourceId)}/stream${suffix}`);
    },
    lyrics(source, sourceId) {
      return request(lyricsSchema, `/${segment(source)}/tracks/${segment(sourceId)}/lyrics`);
    },
    playlist(source, sourceId, page) {
      const query = new URLSearchParams();
      if (page !== undefined) query.set('page', String(page));
      const suffix = query.size > 0 ? `?${query.toString()}` : '';
      return request(playlistDetailSchema, `/${segment(source)}/playlists/${segment(sourceId)}${suffix}`);
    },
    importSheet(url) {
      return request(importSheetResultSchema, '/sources/import-sheet', { ...jsonBody({ url }), method: 'POST' });
    },
    admin: {
      installPlugin(input) {
        return request(sourceDescriptorSchema, '/admin/plugins', { ...jsonBody(input), method: 'POST' }, true);
      },
      registerHttpSource(spec) {
        return request(sourceDescriptorSchema, '/admin/http-sources', { ...jsonBody(spec), method: 'POST' }, true);
      },
      setEnabled(id, enabled) {
        return request(
          sourceDescriptorSchema,
          `/admin/sources/${segment(id)}`,
          { ...jsonBody({ enabled }), method: 'PATCH' },
          true,
        );
      },
      async removeSource(id) {
        await expectOk(`/admin/sources/${segment(id)}`, { method: 'DELETE' }, true);
      },
    },
  };
}
