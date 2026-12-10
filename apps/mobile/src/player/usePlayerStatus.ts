import { useEffect, useState } from 'react';
import type { AudioStatus } from 'expo-audio';
import type { CommandListener, PlayerEngine } from './PlayerEngine';

/** Reactive playback status of the engine (re-renders on every status update). */
export function usePlayerStatus(engine: PlayerEngine): AudioStatus {
  const [status, setStatus] = useState<AudioStatus>(() => engine.status);
  useEffect(() => engine.onStatus(setStatus), [engine]);
  return status;
}

/** Subscribe to OS-level next/previous commands (lock screen, Control Center, headset). */
export function usePlayerCommands(engine: PlayerEngine, listener: CommandListener): void {
  useEffect(() => engine.onCommand(listener), [engine, listener]);
}
