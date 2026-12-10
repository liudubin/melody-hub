import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { playerEngine, usePlayerCommands, usePlayerStatus } from '../src/player';
import { Badge, Body, Button, Card, Label, SectionTitle, useStyles } from '../src/ui/components';
import { t } from '../src/i18n';
import { useTheme } from '../src/ui/tokens';

type SampleTrack = { id: string; title: string; artist: string; url: string };

// Public test tracks hosted by SoundHelix (safe to hard-code for the spike only).
const SAMPLE_TRACKS: SampleTrack[] = [1, 2, 3].map((n) => ({
  id: `soundhelix-${n}`,
  title: `SoundHelix Song ${n}`,
  artist: 'T. Schürger',
  url: `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${n}.mp3`,
}));

type LogEntry = { id: number; time: string; message: string };

function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

function describe(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export default function SpikeScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const status = usePlayerStatus(playerEngine);

  const [customUrl, setCustomUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentSampleIndex, setCurrentSampleIndex] = useState(-1);
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const logId = useRef(0);

  const appendLog = useCallback((message: string) => {
    const id = ++logId.current;
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLog((previous) => [{ id, time, message }, ...previous].slice(0, 60));
  }, []);

  const hasNext = currentSampleIndex >= 0 && currentSampleIndex < SAMPLE_TRACKS.length - 1;
  const hasPrevious = currentSampleIndex > 0;

  const playSample = useCallback(
    async (index: number) => {
      const track = SAMPLE_TRACKS[index];
      if (!track) return;
      setCurrentSampleIndex(index);
      setNowPlaying(track.title);
      playerEngine.setLockScreenControls({
        hasNext: index < SAMPLE_TRACKS.length - 1,
        hasPrevious: index > 0,
      });
      appendLog(`load #${index + 1} · ${track.title}`);
      try {
        await playerEngine.load(
          {
            source: { uri: track.url },
            metadata: { title: track.title, artist: track.artist, albumTitle: 'SoundHelix Examples' },
          },
          { autoplay: true },
        );
      } catch (error) {
        appendLog(`error · ${describe(error)}`);
      }
    },
    [appendLog],
  );

  const next = useCallback(() => {
    void playSample(Math.min(currentSampleIndex + 1, SAMPLE_TRACKS.length - 1));
  }, [currentSampleIndex, playSample]);

  const previous = useCallback(() => {
    void playSample(Math.max(currentSampleIndex - 1, 0));
  }, [currentSampleIndex, playSample]);

  // OS-level commands (lock screen / Control Center / headset) → JS queue.
  usePlayerCommands(
    playerEngine,
    useCallback(
      (command) => {
        appendLog(`remote command · ${command}`);
        if (command === 'next') next();
        else previous();
      },
      [appendLog, next, previous],
    ),
  );

  // Track finished → advance automatically (end-of-track path of the queue).
  useEffect(() => {
    if (!status.didJustFinish) return;
    appendLog('didJustFinish');
    if (hasNext) next();
    else playerEngine.setLockScreenControls({ hasNext: false, hasPrevious: true });
  }, [status.didJustFinish, appendLog, hasNext, next]);

  // Observe system-initiated play/pause (e.g. from Control Center).
  const playingRef = useRef(status.playing);
  useEffect(() => {
    if (playingRef.current !== status.playing) {
      playingRef.current = status.playing;
      appendLog(`playing · ${status.playing}`);
    }
  }, [status.playing, appendLog]);

  const errorRef = useRef(status.error);
  useEffect(() => {
    if (errorRef.current !== status.error) {
      errorRef.current = status.error;
      if (status.error) appendLog(`player error · ${status.error}`);
    }
  }, [status.error, appendLog]);

  const loadCustom = useCallback(async () => {
    const url = customUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      appendLog('error · 请输入 http(s) 地址');
      return;
    }
    setBusy(true);
    setCurrentSampleIndex(-1);
    const title = url.split('/').pop() || url;
    setNowPlaying(title);
    playerEngine.setLockScreenControls({ hasNext: false, hasPrevious: false });
    appendLog(`load custom · ${url}`);
    try {
      await playerEngine.load(
        { source: { uri: url }, metadata: { title, artist: 'Custom URL' } },
        { autoplay: true },
      );
    } catch (error) {
      appendLog(`error · ${describe(error)}`);
    } finally {
      setBusy(false);
    }
  }, [customUrl, appendLog]);

  const progress = useMemo(
    () => (status.duration > 0 ? Math.min(status.currentTime / status.duration, 1) : 0),
    [status.currentTime, status.duration],
  );

  const stateLabel = status.error
    ? t('spike.error')
    : nowPlaying === null
      ? t('spike.notLoaded')
      : status.isBuffering
        ? t('spike.buffering')
        : status.isLoaded
          ? t('spike.ready')
          : t('spike.idle');

  const statusRows: Array<[string, unknown]> = [
    ['timeControlStatus', status.timeControlStatus],
    ['playbackState', status.playbackState],
    ['playing', status.playing],
    ['isBuffering', status.isBuffering],
    ['isLoaded', status.isLoaded],
    ['isLive', status.isLive],
    ['duration', `${formatSeconds(status.duration)} (${status.duration.toFixed(2)}s)`],
    ['reasonForWaitingToPlay', status.reasonForWaitingToPlay],
    ['error', status.error],
  ];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        <SectionTitle>{t('spike.samples')}</SectionTitle>
        {SAMPLE_TRACKS.map((track, index) => {
          const isCurrent = index === currentSampleIndex;
          return (
            <Pressable
              key={track.id}
              onPress={() => void playSample(index)}
              accessibilityRole="button"
              accessibilityState={{ selected: isCurrent }}
              style={({ pressed }) => [
                styles.row,
                {
                  paddingVertical: theme.spacing.sm,
                  paddingHorizontal: theme.spacing.md,
                  borderRadius: theme.radius.md,
                  backgroundColor: isCurrent
                    ? theme.colors.surfaceElevated
                    : pressed
                      ? theme.colors.surfaceElevated
                      : 'transparent',
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons
                name={isCurrent && status.playing ? 'pause-circle' : isCurrent ? 'play-circle' : 'play-circle-outline'}
                size={22}
                color={isCurrent ? theme.colors.accent : theme.colors.textSecondary}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, isCurrent && { color: theme.colors.accent }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Label numberOfLines={1}>{track.artist}</Label>
              </View>
              {isCurrent && <Label>{t('spike.nowPlaying')}</Label>}
            </Pressable>
          );
        })}
      </Card>

      <Card>
        <SectionTitle>{t('spike.customUrl')}</SectionTitle>
        <TextInput
          style={styles.input}
          value={customUrl}
          onChangeText={setCustomUrl}
          placeholder={t('spike.urlPlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          testID="spike-url-input"
        />
        <Button
          title={t('spike.load')}
          onPress={() => void loadCustom()}
          loading={busy}
          style={{ alignSelf: 'flex-start' }}
          testID="spike-load-custom"
        />
      </Card>

      <Card>
        <SectionTitle>{t('spike.nowPlaying')}</SectionTitle>
        <Body numberOfLines={2}>{nowPlaying ?? t('spike.notLoaded')}</Body>
        <View style={[styles.row, { marginTop: theme.spacing.sm }]}>
          <Badge>
            <Label>{stateLabel}</Label>
          </Badge>
        </View>

        <View
          style={{
            height: 6,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.surfaceElevated,
            marginTop: theme.spacing.sm,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              height: '100%',
              width: `${progress * 100}%`,
              backgroundColor: theme.colors.accent,
            }}
          />
        </View>
        <View style={styles.rowBetween}>
          <Label>{formatSeconds(status.currentTime)}</Label>
          <Label>{formatSeconds(status.duration)}</Label>
        </View>

        <View style={[styles.row, { justifyContent: 'center', gap: theme.spacing.md }]}>
          <Button
            title={t('spike.back15')}
            variant="secondary"
            onPress={() => void playerEngine.seekBy(-15)}
            disabled={nowPlaying === null}
          />
          <Button
            title={status.playing ? t('spike.pause') : t('spike.play')}
            onPress={() => playerEngine.toggle()}
            disabled={nowPlaying === null}
            icon={
              <Ionicons
                name={status.playing ? 'pause' : 'play'}
                size={18}
                color={theme.colors.onAccent}
              />
            }
            testID="spike-toggle"
          />
          <Button
            title={t('spike.fwd15')}
            variant="secondary"
            onPress={() => void playerEngine.seekBy(15)}
            disabled={nowPlaying === null}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle>{t('spike.lockControls')}</SectionTitle>
        <View style={styles.rowBetween}>
          <Label>{t('spike.hasPrevious')}</Label>
          <Body>{hasPrevious ? '✓' : t('spike.noPrevious')}</Body>
        </View>
        <View style={styles.rowBetween}>
          <Label>{t('spike.hasNext')}</Label>
          <Body>{hasNext ? '✓' : t('spike.noNext')}</Body>
        </View>
        <Label>{t('spike.lockHint')}</Label>
      </Card>

      <Card>
        <SectionTitle>{t('spike.status')}</SectionTitle>
        {statusRows.map(([key, value]) => (
          <View key={key} style={styles.rowBetween}>
            <Label>{key}</Label>
            <Text style={[styles.mono, { flexShrink: 1, textAlign: 'right' }]} numberOfLines={2}>
              {describe(value)}
            </Text>
          </View>
        ))}
      </Card>

      <Card>
        <View style={styles.rowBetween}>
          <SectionTitle>{t('spike.log')}</SectionTitle>
          <Button title={t('spike.clearLog')} variant="secondary" onPress={() => setLog([])} style={{ minHeight: 32, paddingHorizontal: theme.spacing.md }} />
        </View>
        {log.length === 0 && <Label>—</Label>}
        {log.map((entry) => (
          <View key={entry.id} style={styles.row}>
            <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>{entry.time}</Text>
            <Text style={[styles.mono, { flex: 1 }]} numberOfLines={3}>
              {entry.message}
            </Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}
