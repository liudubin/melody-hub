/**
 * Small, dependency-free LRC parser.
 *
 * Supported syntax:
 *   - `[mm:ss]`, `[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss.x]` (also `:` as fraction separator)
 *   - several timestamps on one line (`[00:01.00][00:05.00]text`)
 *   - metadata tags `[ti:] [ar:] [al:] [au:] [by:] [re:] [ve:] [length:] [offset:]`
 *   - lines without timestamps are collected in `plain` (for unsynced lyrics)
 */

export type LyricLine = {
  /** Effective time in milliseconds: tag time minus the `[offset:]` value. */
  timeMs: number;
  text: string;
};

export type LrcMetadata = {
  title?: string;
  artist?: string;
  album?: string;
  author?: string;
  editor?: string;
  version?: string;
  length?: string;
  /** `[offset:]` in milliseconds. Positive values make lyrics appear earlier. */
  offsetMs: number;
};

export type ParsedLrc = {
  /** Timed lines sorted by time (stable: equal times keep file order). */
  lines: LyricLine[];
  /** Untimed text lines, in file order. */
  plain: string[];
  metadata: LrcMetadata;
};

export type TranslatedLine = LyricLine & {
  /** Best-matching translation line, if one exists within tolerance. */
  translation?: string;
};

/** Matches the full content of a bracket tag, e.g. "01:23.45". */
const TIME_TAG = /^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?$/;
const META_TAG = /^\[(ti|ar|al|au|by|re|ve|length|offset):(.*)\]$/i;

function tagToMs(match: RegExpMatchArray): number {
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const fractionRaw = match[3] ?? '0';
  const fractionMs = Number(fractionRaw.padEnd(3, '0').slice(0, 3));
  return (minutes * 60 + seconds) * 1000 + fractionMs;
}

/** Extracts leading `[mm:ss.xx]` tags; returns the timestamps and the remaining text. */
function splitLeadingTags(line: string): { times: number[]; text: string } {
  const times: number[] = [];
  let rest = line;
  while (rest.startsWith('[')) {
    const end = rest.indexOf(']');
    if (end === -1) break;
    const match = TIME_TAG.exec(rest.slice(1, end));
    if (!match) break;
    times.push(tagToMs(match));
    rest = rest.slice(end + 1);
  }
  return { times, text: rest };
}

function applyMetadata(metadata: LrcMetadata, key: string, value: string): void {
  const normalized = key.toLowerCase();
  const trimmed = value.trim();
  switch (normalized) {
    case 'ti':
      metadata.title = trimmed;
      break;
    case 'ar':
      metadata.artist = trimmed;
      break;
    case 'al':
      metadata.album = trimmed;
      break;
    case 'au':
      metadata.author = trimmed;
      break;
    case 'by':
      metadata.editor = trimmed;
      break;
    case 're':
    case 've':
      metadata.version = trimmed;
      break;
    case 'length':
      metadata.length = trimmed;
      break;
    case 'offset': {
      const parsed = Number.parseInt(trimmed, 10);
      if (Number.isFinite(parsed)) metadata.offsetMs = parsed;
      break;
    }
    default:
      break;
  }
}

export function parseLrc(text: string): ParsedLrc {
  const metadata: LrcMetadata = { offsetMs: 0 };
  const lines: LyricLine[] = [];
  const plain: string[] = [];
  let offsetMs = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const { times, text: lyricText } = splitLeadingTags(line);
    if (times.length === 0) {
      const meta = META_TAG.exec(line);
      if (meta?.[1] && meta[2] !== undefined) {
        applyMetadata(metadata, meta[1], meta[2]);
        if (meta[1].toLowerCase() === 'offset') offsetMs = metadata.offsetMs;
        continue;
      }
      plain.push(line);
      continue;
    }

    const trimmedText = lyricText.trim();
    for (const time of times) {
      lines.push({ timeMs: time, text: trimmedText });
    }
  }

  // The offset tag may appear anywhere in the file; apply it to every line afterwards.
  if (offsetMs !== 0) {
    for (const entry of lines) entry.timeMs -= offsetMs;
  }

  const sorted = lines
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.timeMs - b.entry.timeMs || a.index - b.index)
    .map((item) => item.entry);

  return { lines: sorted, plain, metadata };
}

export function isSynced(text: string): boolean {
  return parseLrc(text).lines.length > 0;
}

/** Removes all leading timestamps from a single line. */
export function stripTimeTags(line: string): string {
  return splitLeadingTags(line.trim()).text.trim();
}

/**
 * Index of the line that is active at `positionMs` (the last line whose time is <= positionMs),
 * or -1 before the first line.
 */
export function findActiveLineIndex(lines: readonly LyricLine[], positionMs: number): number {
  let low = 0;
  let high = lines.length - 1;
  let answer = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const line = lines[mid];
    if (line && line.timeMs <= positionMs) {
      answer = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return answer;
}

/**
 * Attaches translations to synced lines. A translation is matched when its time is within
 * `toleranceMs` of the original line (default 1000 ms, typical for LRC translation files).
 */
export function mergeTranslation(
  lines: readonly LyricLine[],
  translation: readonly LyricLine[],
  toleranceMs = 1000,
): TranslatedLine[] {
  if (translation.length === 0) return lines.map((line) => ({ ...line }));
  return lines.map((line) => {
    const index = findActiveLineIndex(translation, line.timeMs + toleranceMs);
    const candidate = index >= 0 ? translation[index] : undefined;
    const matched = candidate && Math.abs(candidate.timeMs - line.timeMs) <= toleranceMs ? candidate : undefined;
    return matched && matched.text ? { ...line, translation: matched.text } : { ...line };
  });
}
