import { I18n } from 'i18n-js';
import { getLocales } from 'expo-localization';

export type Locale = 'zh' | 'en';

const zh = {
  tabs: { search: '搜索', library: '曲库', online: '在线', playlists: '歌单' },
  common: {
    ok: '好',
    cancel: '取消',
    back: '返回',
    retry: '重试',
    loading: '加载中…',
    notAvailable: '暂不可用',
  },
  home: {
    phase0Title: 'Phase 0 · 音频验证',
    phase0Desc:
      '验证 expo-audio 在真机上的远程流播放、后台播放、锁屏与控制中心控制，以及锁屏切歌事件回到 JS 队列。',
    openSpike: '打开验证页',
  },
  spike: {
    title: '音频验证',
    customUrl: '自定义音频地址',
    urlPlaceholder: 'https://example.com/song.mp3',
    load: '加载并播放',
    samples: '示例曲目（SoundHelix）',
    play: '播放',
    pause: '暂停',
    back15: '后退 15 秒',
    fwd15: '前进 15 秒',
    status: '播放状态',
    nowPlaying: '当前曲目',
    notLoaded: '尚未加载',
    position: '进度',
    buffering: '缓冲中',
    ready: '已就绪',
    idle: '空闲',
    error: '错误',
    lockHint:
      '锁屏 / 控制中心的播放、暂停、拖动由系统直接控制；上一首、下一首会通过补丁事件回到这里的 JS 队列。',
    log: '事件日志',
    clearLog: '清空',
    lockControls: '锁屏按钮',
    hasNext: '有下一首',
    hasPrevious: '有上一首',
    noNext: '无下一首',
    noPrevious: '无上一首',
  },
  placeholder: {
    library: '本地曲库将在 Phase 1 实现：导入、标签解析、歌曲/歌手/专辑浏览。',
    online: '聚合在线搜索将在 Phase 2 实现：网易云 / QQ / 酷狗酷我 + 可导入第三方音源。',
    playlists: '歌单、收藏与最近播放将在 Phase 1 实现。',
    player: '全屏播放页与歌词将在 Phase 1 / Phase 2 实现。',
  },
};

const en: typeof zh = {
  tabs: { search: 'Search', library: 'Library', online: 'Online', playlists: 'Playlists' },
  common: {
    ok: 'OK',
    cancel: 'Cancel',
    back: 'Back',
    retry: 'Retry',
    loading: 'Loading…',
    notAvailable: 'Unavailable',
  },
  home: {
    phase0Title: 'Phase 0 · Audio spike',
    phase0Desc:
      'Verify expo-audio on a real device: remote streaming, background playback, lock screen & Control Center controls, and lock-screen track commands reaching the JS queue.',
    openSpike: 'Open spike',
  },
  spike: {
    title: 'Audio spike',
    customUrl: 'Custom audio URL',
    urlPlaceholder: 'https://example.com/song.mp3',
    load: 'Load & play',
    samples: 'Sample tracks (SoundHelix)',
    play: 'Play',
    pause: 'Pause',
    back15: 'Back 15s',
    fwd15: 'Forward 15s',
    status: 'Playback status',
    nowPlaying: 'Now playing',
    notLoaded: 'Nothing loaded',
    position: 'Position',
    buffering: 'Buffering',
    ready: 'Ready',
    idle: 'Idle',
    error: 'Error',
    lockHint:
      'Play, pause and seeking from the lock screen are handled by the system; next/previous are forwarded to the JS queue through a small patch.',
    log: 'Event log',
    clearLog: 'Clear',
    lockControls: 'Lock screen buttons',
    hasNext: 'has next',
    hasPrevious: 'has previous',
    noNext: 'no next',
    noPrevious: 'no previous',
  },
  placeholder: {
    library: 'Local library arrives in Phase 1: import, tag parsing, songs/artists/albums.',
    online: 'Aggregated search arrives in Phase 2: NetEase / QQ / Kugou-Kuwo + importable third-party sources.',
    playlists: 'Playlists, favourites and recent plays arrive in Phase 1.',
    player: 'Full player and lyrics arrive in Phase 1 / Phase 2.',
  },
};

function resolveLocale(): Locale {
  const tag = getLocales()[0]?.languageTag ?? 'zh';
  return tag.toLowerCase().startsWith('en') ? 'en' : 'zh';
}

const i18n = new I18n({ zh, en }, {
  locale: resolveLocale(),
  defaultLocale: 'zh',
  enableFallback: true,
});

export function setLocale(locale: Locale) {
  i18n.locale = locale;
}

export function getLocale(): Locale {
  return i18n.locale === 'en' ? 'en' : 'zh';
}

export type TranslationKey = keyof typeof zh;

/** Translate a top-level key (e.g. "tabs.search"); falls back to the key itself. */
export function t(key: TranslationKey | string): string {
  const value = i18n.t(key);
  return typeof value === 'string' ? value : key;
}
