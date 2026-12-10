import { describe, expect, it } from 'vitest';
import { findActiveLineIndex, isSynced, mergeTranslation, parseLrc, stripTimeTags } from '../src';

const sample = [
  '[ti:青花瓷]',
  '[ar:周杰伦]',
  '[al:我很忙]',
  '[00:00.00]青花瓷 - 周杰伦',
  '[00:12.345]素胚勾勒出青花笔锋浓转淡',
  '[00:17][00:20]瓶身描绘的牡丹一如你初妆',
  '[01:05.5]冉冉檀香透过窗心事我了然',
  '',
  'untimed line without brackets',
  '[00:30.00]',
].join('\r\n');

describe('parseLrc', () => {
  it('parses timestamps with 2, 3 and 1 fraction digits', () => {
    const { lines } = parseLrc('[00:00.50]a\n[00:01.250]b\n[00:02.5]c\n[00:03:75]d');
    expect(lines.map((l) => l.timeMs)).toEqual([500, 1250, 2500, 3750]);
  });

  it('expands multiple timestamps on one line and sorts by time', () => {
    const { lines } = parseLrc(sample);
    expect(lines).toHaveLength(6);
    expect(lines.map((l) => l.timeMs)).toEqual([0, 12345, 17000, 20000, 30000, 65500]);
    expect(lines[2]?.text).toBe('瓶身描绘的牡丹一如你初妆');
    expect(lines[3]?.text).toBe(lines[2]?.text);
  });

  it('extracts metadata and untimed lines', () => {
    const { metadata, plain } = parseLrc(sample);
    expect(metadata.title).toBe('青花瓷');
    expect(metadata.artist).toBe('周杰伦');
    expect(metadata.album).toBe('我很忙');
    expect(metadata.offsetMs).toBe(0);
    expect(plain).toEqual(['untimed line without brackets']);
  });

  it('keeps empty-text lines (instrumental breaks) as timed lines', () => {
    const { lines } = parseLrc('[00:10.00]\n[00:20.00]x');
    expect(lines[0]).toEqual({ timeMs: 10000, text: '' });
  });

  it('applies the offset tag wherever it appears in the file', () => {
    const { lines, metadata } = parseLrc('[00:10.00]a\n[offset:500]\n[00:20.00]b');
    expect(metadata.offsetMs).toBe(500);
    expect(lines.map((l) => l.timeMs)).toEqual([9500, 19500]);
  });

  it('ignores malformed tags and keeps the text', () => {
    const { lines, plain } = parseLrc('[aa:bb]nonsense\n[00:1x]bad\n[00:10');
    expect(lines).toEqual([]);
    expect(plain).toEqual(['[aa:bb]nonsense', '[00:1x]bad', '[00:10']);
  });

  it('handles minutes beyond 99', () => {
    const { lines } = parseLrc('[100:00.00]x');
    expect(lines[0]?.timeMs).toBe(6_000_000);
  });

  it('reports whether text is synced', () => {
    expect(isSynced('[00:01.00]a')).toBe(true);
    expect(isSynced('[ti:x]\nplain words')).toBe(false);
    expect(isSynced('')).toBe(false);
  });
});

describe('stripTimeTags', () => {
  it('removes leading tags only', () => {
    expect(stripTimeTags('[00:01.00][00:02.00]hello [world]')).toBe('hello [world]');
    expect(stripTimeTags('plain')).toBe('plain');
  });
});

describe('findActiveLineIndex', () => {
  const lines = parseLrc('[00:01]a\n[00:05]b\n[00:05]c\n[00:09]d').lines;

  it('returns -1 before the first line', () => {
    expect(findActiveLineIndex(lines, 0)).toBe(-1);
    expect(findActiveLineIndex(lines, 999)).toBe(-1);
  });

  it('returns the last line whose time is <= position (stable for equal times)', () => {
    expect(findActiveLineIndex(lines, 1000)).toBe(0);
    expect(findActiveLineIndex(lines, 5000)).toBe(2);
    expect(findActiveLineIndex(lines, 8999)).toBe(2);
    expect(findActiveLineIndex(lines, 9000)).toBe(3);
    expect(findActiveLineIndex(lines, 10 ** 9)).toBe(3);
  });

  it('handles an empty list', () => {
    expect(findActiveLineIndex([], 5)).toBe(-1);
  });
});

describe('mergeTranslation', () => {
  const original = parseLrc('[00:01.00]你好\n[00:05.00]世界\n[00:10.00]再见').lines;

  it('attaches translations within tolerance', () => {
    const translation = parseLrc('[00:01.40]hello\n[00:04.30]world').lines;
    const merged = mergeTranslation(original, translation);
    expect(merged.map((l) => l.translation)).toEqual(['hello', 'world', undefined]);
  });

  it('does not match translations that are too far away', () => {
    const translation = parseLrc('[00:02.50]late').lines;
    const merged = mergeTranslation(original, translation);
    expect(merged[0]?.translation).toBeUndefined();
  });

  it('returns plain copies when there is no translation', () => {
    expect(mergeTranslation(original, [])).toEqual(original.map((l) => ({ ...l })));
  });
});
