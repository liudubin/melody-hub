import type { z } from 'zod';
import {
  lyricsSchema,
  playlistDetailSchema,
  searchResultSchema,
  streamInfoSchema,
  trackSchema,
  type Lyrics,
  type PlaylistDetail,
  type SearchType,
  type SearchResult,
  type SourceDescriptor,
  type StreamInfo,
  type Track,
} from '@melodyhub/music-api';

/** Everything a source can do. Capabilities are derived from which optional methods exist. */
export type MusicSourceAdapter = {
  readonly id: string;
  readonly kind: SourceDescriptor['kind'];
  readonly name: string;
  readonly version?: string;
  readonly qualities?: string[];

  search(params: { q: string; type: SearchType; page: number; limit: number }): Promise<SearchResult>;
  tracks(ids: string[]): Promise<Track[]>;
  stream(sourceId: string, quality?: string): Promise<StreamInfo>;
  lyrics(sourceId: string): Promise<Lyrics>;
  playlist?(sourceId: string, page: number): Promise<PlaylistDetail>;
  importSheet?(url: string): Promise<PlaylistDetail>;
};

/** zod schema per operation; every adapter result is validated before it reaches the network. */
export const operationSchemas = {
  search: searchResultSchema,
  tracks: trackSchema.array(),
  stream: streamInfoSchema,
  lyrics: lyricsSchema,
  playlist: playlistDetailSchema,
} satisfies Record<string, z.ZodType>;

export type Operation = keyof typeof operationSchemas;
export type OperationResult<Op extends Operation> = z.output<(typeof operationSchemas)[Op]>;
