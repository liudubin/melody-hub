export type GatewayConfig = {
  port: number;
  /** Listen address. 0.0.0.0 so the iPhone can reach the gateway over the LAN. */
  host: string;
  /** Protects /admin/* when set. Leave empty for LAN-only development. */
  adminToken?: string;
  /** Where installed plugins and HTTP subscriptions persist. */
  dataDir: string;
  sourceTimeoutMs: number;
  pluginTimeoutMs: number;
  circuitFailureThreshold: number;
  circuitCooldownMs: number;
};

function int(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const adminToken = env.ADMIN_TOKEN?.trim();
  return {
    port: int(env.PORT, 3000),
    host: env.HOST?.trim() || '0.0.0.0',
    adminToken: adminToken ? adminToken : undefined,
    dataDir: env.DATA_DIR?.trim() || 'data',
    sourceTimeoutMs: int(env.SOURCE_TIMEOUT_MS, 8_000),
    pluginTimeoutMs: int(env.PLUGIN_TIMEOUT_MS, 10_000),
    circuitFailureThreshold: int(env.CIRCUIT_FAILURE_THRESHOLD, 3),
    circuitCooldownMs: int(env.CIRCUIT_COOLDOWN_MS, 60_000),
  };
}
