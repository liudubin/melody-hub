import { setAudioModeAsync } from 'expo-audio';

/**
 * Global audio session for a music player:
 * - audible with the silent switch on (playsInSilentMode)
 * - exclusive focus (doNotMix) — required by expo-audio for lock screen controls
 * - keeps playing in the background (UIBackgroundModes: audio is set by the expo-audio plugin)
 */
export function configureAudioSession(): Promise<void> {
  return setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
  });
}
