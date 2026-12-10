import { SourceRegistry } from './registry';

export type RegistryOptions = {
  dataDir: string;
  circuitFailureThreshold: number;
  circuitCooldownMs: number;
};

/**
 * Builds the production registry.
 *
 * Phase 0: no sources are registered yet — the app shows an empty source list.
 * Phase 2: built-in sources (netease → qq → kugou/kuwo) + MusicFree plugins from `dataDir/plugins`.
 * Phase 4: HTTP subscriptions from `dataDir/sources.json` + LX scripts.
 */
export function createDefaultRegistry(options: RegistryOptions): SourceRegistry {
  const registry = new SourceRegistry({
    failureThreshold: options.circuitFailureThreshold,
    cooldownMs: options.circuitCooldownMs,
  });
  void options.dataDir; // used from Phase 2 on
  return registry;
}
