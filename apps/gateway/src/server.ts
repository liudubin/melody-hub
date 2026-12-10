import { serve } from '@hono/node-server';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDefaultRegistry } from './sources/load';

const config = loadConfig();
const registry = createDefaultRegistry({
  dataDir: config.dataDir,
  circuitFailureThreshold: config.circuitFailureThreshold,
  circuitCooldownMs: config.circuitCooldownMs,
});
const app = createApp({
  registry,
  adminToken: config.adminToken,
  sourceTimeoutMs: config.sourceTimeoutMs,
  pluginTimeoutMs: config.pluginTimeoutMs,
  startedAt: Date.now(),
});

serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  const sources = registry.ids().join(', ') || '(none)';
  const shownHost = config.host === '0.0.0.0' ? '<LAN-IP>' : info.address;
  console.log(`[gateway] listening on http://${shownHost}:${info.port} · sources: ${sources}`);
  if (!config.adminToken) console.log('[gateway] ADMIN_TOKEN is empty — /admin endpoints are open on this network');
});
