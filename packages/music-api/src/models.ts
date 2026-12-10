import { z } from 'zod';

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

export const SOURCE_KINDS = ['builtin', 'plugin', 'http'] as const;
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export type SourceKind = z.infer<typeof sourceKindSchema>;

export const SOURCE_HEALTH = ['ok', 'degraded', 'down'] as const;
export const sourceHealthSchema = z.enum(SOURCE_HEALTH);
export type SourceHealth = z.infer<typeof sourceHealthSchema>;

export const sourceCapabilitiesSchema = z.object({
  search: z.boolean(),
  stream: z.boolean(),
  lyrics: z.boolean(),
  playlist: z.boolean().optional(),
  album: z.boolean().optional(),
  artistWorks: z.boolean().optional(),
  topLists: z.boolean().optional(),
  importSheet: z.boolean().optional(),
  /** Quality identifiers the source understands, e.g. "128k", "320k", "flac". */
  qualities: z.array(z.string()).default([]),
});
export type SourceCapabilities = z.infer<typeof sourceCapabilitiesSchema>;

export const sourceDescriptorSchema = z.object({
  /** Stable slug. builtin: netease|qq|kugou|kuwo · plugin: mf-<platform> · http: http-<name> */
  id: z.string().min(1),
  kind: sourceKindSchema,
  name: z.string().min(1),
  version: z.string().optional(),
  enabled: z.boolean(),
  capabilities: sourceCapabilitiesSchema,
  health: sourceHealthSchema,
  message: z.string().optional(),
});
export type SourceDescriptor = z.infer<typeof sourceDescriptorSchema>;

export const sourceListSchema = z.array(sourceDescriptorSchema);

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const trackSchema = z.object({
  /** Source id this track belongs to. */
  source: z.string().min(1),
  /** Opaque, source-specific identifier. Treat as a token: pass back verbatim. */
  sourceId: z.string().min(1),
  title: z.string().min(1),
  artists: z.array(z.string()).default([]),
  album: z.string().optional(),
  durationMs: z.number().int().nonnegative().default(0),
  coverUrl: z.string().optional(),
  quality: z.string().optional(),
  /** Source-specific payload the gateway needs for later calls (e.g. a plugin musicItem). */
  extra: z.record(z.string(), z.unknown()).optional(),
});
export type Track = z.infer<typeof trackSchema>;

export const playlistSummarySchema = z.object({
  source: z.string().min(1),
  sourceId: z.string().min(1),
  name: z.string().min(1),
  coverUrl: z.string().optional(),
  trackCount: z.number().int().nonnegative(),
  creator: z.string().optional(),
});
export type PlaylistSummary = z.infer<typeof playlistSummarySchema>;

export const albumSummarySchema = z.object({
  source: z.string().min(1),
  sourceId: z.string().min(1),
  name: z.string().min(1),
  coverUrl: z.string().optional(),
  artist: z.string().optional(),
  songCount: z.number().int().nonnegative().optional(),
});
export type AlbumSummary = z.infer<typeof albumSummarySchema>;

export const searchTypeSchema = z.enum(['song', 'playlist', 'album']);
export type SearchType = z.infer<typeof searchTypeSchema>;

export const searchResultSchema = z.object({
  /** No more pages after this one. */
  isEnd: z.boolean(),
  tracks: z.array(trackSchema).default([]),
  playlists: z.array(playlistSummarySchema).default([]),
  albums: z.array(albumSummarySchema).default([]),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

export const playlistDetailSchema = z.object({
  summary: playlistSummarySchema,
  isEnd: z.boolean(),
  tracks: z.array(trackSchema),
});
export type PlaylistDetail = z.infer<typeof playlistDetailSchema>;

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

export const playabilitySchema = z.enum(['ok', 'vip', 'trial', 'unavailable']);
export type Playability = z.infer<typeof playabilitySchema>;

export const streamInfoSchema = z.object({
  /** Empty string when `playability` is "unavailable". Resolve lazily; URLs expire. */
  url: z.string(),
  /** Epoch milliseconds after which the URL is expected to stop working. */
  expiresAt: z.number().int().positive().optional(),
  mime: z.string().optional(),
  bitrate: z.number().int().nonnegative().optional(),
  /** Headers the player must send with the request (Referer, User-Agent, cookies…). */
  headers: z.record(z.string(), z.string()).optional(),
  playability: playabilitySchema,
});
export type StreamInfo = z.infer<typeof streamInfoSchema>;

export const lyricsSchema = z.object({
  plain: z.string().optional(),
  /** LRC with timestamps. */
  synced: z.string().optional(),
  /** LRC translation, line-aligned with `synced`. */
  trans: z.string().optional(),
});
export type Lyrics = z.infer<typeof lyricsSchema>;

export const importSheetResultSchema = z.object({
  source: z.string().min(1),
  playlist: playlistDetailSchema,
});
export type ImportSheetResult = z.infer<typeof importSheetResultSchema>;

// ---------------------------------------------------------------------------
// Generic HTTP API subscription (Phase 4) — declared now so the contract is stable.
// ---------------------------------------------------------------------------

export const httpEndpointSpecSchema = z.object({
  /** URL template. Placeholders: {q} {page} {limit} {quality} {sourceId} {extra.<key> */
  url: z.string().min(1),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.record(z.string(), z.string()).optional(),
  query: z.record(z.string(), z.string()).optional(),
  /** JSON path map from contract fields to response fields, e.g. { "url": "data.url" }. */
  map: z.record(z.string(), z.string()),
});
export type HttpEndpointSpec = z.infer<typeof httpEndpointSpecSchema>;

export const httpSourceSpecSchema = z.object({
  kind: z.literal('melodyhub-http-source'),
  name: z.string().min(1),
  qualities: z.array(z.string()).default([]),
  /** Track duration unit in responses. */
  durationUnit: z.enum(['s', 'ms']).default('ms'),
  search: httpEndpointSpecSchema,
  stream: httpEndpointSpecSchema,
  lyrics: httpEndpointSpecSchema.optional(),
});
export type HttpSourceSpec = z.infer<typeof httpSourceSpecSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const SOURCE_ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'NOT_FOUND',
  'UPSTREAM_ERROR',
  'BAD_UPSTREAM',
  'TIMEOUT',
  'UNAVAILABLE',
  'CIRCUIT_OPEN',
  'NETWORK',
] as const;
export const sourceErrorCodeSchema = z.enum(SOURCE_ERROR_CODES);
export type SourceErrorCode = z.infer<typeof sourceErrorCodeSchema>;

export const sourceErrorBodySchema = z.object({
  source: z.string(),
  code: sourceErrorCodeSchema,
  message: z.string(),
});
export type SourceErrorBody = z.infer<typeof sourceErrorBodySchema>;

export class SourceError extends Error {
  readonly source: string;
  readonly code: SourceErrorCode;
  /** Human-readable detail without the `[CODE] source:` prefix carried by `message`. */
  readonly detail: string;
  readonly status?: number;

  constructor(source: string, code: SourceErrorCode, detail: string, status?: number) {
    super(`[${code}] ${source}: ${detail}`);
    this.name = 'SourceError';
    this.source = source;
    this.code = code;
    this.detail = detail;
    this.status = status;
  }
}
