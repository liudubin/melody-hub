import { PlayerEngine } from './PlayerEngine';

/** App-wide player singleton. Created once, survives navigation. */
export const playerEngine = new PlayerEngine();

export { PlayerEngine } from './PlayerEngine';
export type { RemoteCommand, LoadRequest, LockScreenControls } from './PlayerEngine';
export { usePlayerStatus, usePlayerCommands } from './usePlayerStatus';
export { configureAudioSession } from './audioSession';
