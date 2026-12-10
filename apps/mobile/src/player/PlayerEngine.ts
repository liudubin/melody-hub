import {
  createAudioPlayer,
  type AudioLockScreenOptions,
  type AudioMetadata,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus,
} from 'expo-audio';
import type { EventSubscription } from 'expo';
import { configureAudioSession } from './audioSession';

/**
 * Commands that the OS (lock screen / Control Center / headset) asks us to perform.
 * The queue itself lives in JS (stream URLs are resolved lazily right before playback),
 * so the native layer only reports the command — see patches/expo-audio+*.patch.
 */
export type RemoteCommand = 'next' | 'previous';
export type CommandListener = (command: RemoteCommand) => void;
export type StatusListener = (status: AudioStatus) => void;

export type LoadRequest = {
  source: AudioSource;
  metadata?: AudioMetadata;
};

export type LockScreenControls = {
  hasNext: boolean;
  hasPrevious: boolean;
};

type RemoteCommandEvent = { command?: string };
type RemoteEmitter = {
  addListener(name: 'remoteCommand', listener: (event: RemoteCommandEvent) => void): EventSubscription;
};

/**
 * Thin singleton wrapper around a single expo-audio `AudioPlayer`.
 * Owns the native player, the lock-screen registration and the two event channels
 * (status updates, remote commands) that the rest of the app subscribes to.
 */
export class PlayerEngine {
  readonly player: AudioPlayer;

  private statusListeners = new Set<StatusListener>();
  private commandListeners = new Set<CommandListener>();
  private subscriptions: EventSubscription[] = [];
  private currentRequest: LoadRequest | null = null;
  private lockScreen: LockScreenControls = { hasNext: false, hasPrevious: false };
  private configured: Promise<void> | null = null;

  constructor(player: AudioPlayer = createAudioPlayer(null, { updateInterval: 250 })) {
    this.player = player;
    this.subscriptions.push(
      player.addListener('playbackStatusUpdate', (status) => {
        for (const listener of this.statusListeners) listener(status);
      }),
      (player as unknown as RemoteEmitter).addListener('remoteCommand', (event) => {
        const command = event?.command;
        if (command === 'next' || command === 'previous') {
          for (const listener of this.commandListeners) listener(command);
        }
      }),
    );
  }

  get current(): LoadRequest | null {
    return this.currentRequest;
  }

  get status(): AudioStatus {
    return this.player.currentStatus;
  }

  /** Idempotent: configures the audio session once for the lifetime of the engine. */
  configure(): Promise<void> {
    this.configured ??= configureAudioSession().catch((error) => {
      this.configured = null;
      throw error;
    });
    return this.configured;
  }

  /** Replaces the current source. Resolves nothing itself — callers pass a playable URI. */
  async load(request: LoadRequest, options: { autoplay?: boolean } = {}): Promise<void> {
    await this.configure();
    this.currentRequest = request;
    this.player.replace(request.source);
    this.applyLockScreen();
    if (options.autoplay ?? true) {
      this.player.play();
    }
  }

  /** Show/hide the lock-screen next & previous buttons based on queue state. */
  setLockScreenControls(controls: LockScreenControls): void {
    this.lockScreen = controls;
    this.applyLockScreen();
  }

  updateMetadata(metadata: AudioMetadata | undefined): void {
    if (this.currentRequest) {
      this.currentRequest = { ...this.currentRequest, metadata };
    }
    this.applyLockScreen();
  }

  play(): void {
    this.player.play();
  }

  pause(): void {
    this.player.pause();
  }

  toggle(): void {
    if (this.player.playing) {
      this.pause();
    } else {
      this.play();
    }
  }

  async seekTo(seconds: number): Promise<void> {
    const duration = this.player.duration;
    const clamped = Math.max(0, duration > 0 ? Math.min(seconds, duration) : seconds);
    await this.player.seekTo(clamped);
  }

  seekBy(deltaSeconds: number): Promise<void> {
    return this.seekTo(this.player.currentTime + deltaSeconds);
  }

  /** Subscribes to status updates; immediately emits the current status. Returns an unsubscribe function. */
  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.player.currentStatus);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onCommand(listener: CommandListener): () => void {
    this.commandListeners.add(listener);
    return () => {
      this.commandListeners.delete(listener);
    };
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
    this.statusListeners.clear();
    this.commandListeners.clear();
    this.player.clearLockScreenControls();
    this.player.remove();
  }

  private applyLockScreen(): void {
    const options: AudioLockScreenOptions = {
      showNextTrack: this.lockScreen.hasNext,
      showPreviousTrack: this.lockScreen.hasPrevious,
    };
    this.player.setActiveForLockScreen(true, this.currentRequest?.metadata, options);
  }
}
