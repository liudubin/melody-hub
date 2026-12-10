import {
  SourceError,
  type SourceCapabilities,
  type SourceDescriptor,
  type SourceHealth,
} from '@melodyhub/music-api';
import { operationSchemas, type MusicSourceAdapter, type Operation, type OperationResult } from './types';

export type CircuitOptions = {
  /** Consecutive failures before the circuit opens. */
  failureThreshold: number;
  /** How long the circuit stays open before a single probe request is allowed. */
  cooldownMs: number;
};

type SourceState = {
  enabled: boolean;
  removable: boolean;
  circuit: { failures: number; openedAt: number | null; probing: boolean };
  lastError?: string;
};

export type RegisterOptions = { enabled?: boolean; removable?: boolean };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withTimeout<T>(promise: Promise<T>, ms: number, source: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new SourceError(source, 'TIMEOUT', `upstream took longer than ${ms} ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Derives the public capability flags from the methods an adapter implements. */
export function capabilitiesOf(adapter: MusicSourceAdapter): SourceCapabilities {
  return {
    search: typeof adapter.search === 'function',
    stream: typeof adapter.stream === 'function',
    lyrics: typeof adapter.lyrics === 'function',
    playlist: typeof adapter.playlist === 'function',
    importSheet: typeof adapter.importSheet === 'function',
    qualities: adapter.qualities ?? [],
  };
}

/**
 * Holds every registered source (built-in, plugin, HTTP subscription), the per-source
 * enabled flag and a simple circuit breaker so one broken upstream cannot slow the rest down.
 */
export class SourceRegistry {
  private adapters = new Map<string, MusicSourceAdapter>();
  private states = new Map<string, SourceState>();
  private readonly circuit: CircuitOptions;
  private readonly clock: () => number;

  constructor(
    options: Partial<CircuitOptions> & { clock?: () => number } = {},
  ) {
    this.circuit = {
      failureThreshold: options.failureThreshold ?? 3,
      cooldownMs: options.cooldownMs ?? 60_000,
    };
    this.clock = options.clock ?? (() => Date.now());
  }

  register(adapter: MusicSourceAdapter, options: RegisterOptions = {}): void {
    if (!adapter.id) throw new Error('adapter.id is required');
    this.adapters.set(adapter.id, adapter);
    const existing = this.states.get(adapter.id);
    this.states.set(adapter.id, {
      enabled: options.enabled ?? existing?.enabled ?? true,
      removable: options.removable ?? existing?.removable ?? true,
      circuit: existing?.circuit ?? { failures: 0, openedAt: null, probing: false },
      lastError: existing?.lastError,
    });
  }

  unregister(id: string): boolean {
    return this.adapters.delete(id) && this.states.delete(id);
  }

  ids(): string[] {
    return [...this.adapters.keys()];
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  isRemovable(id: string): boolean {
    return this.states.get(id)?.removable ?? false;
  }

  isEnabled(id: string): boolean {
    return this.states.get(id)?.enabled ?? false;
  }

  kindOf(id: string): SourceDescriptor['kind'] | undefined {
    return this.adapters.get(id)?.kind;
  }

  get(id: string): MusicSourceAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new SourceError(id, 'NOT_FOUND', `unknown source "${id}"`);
    return adapter;
  }

  healthOf(id: string): SourceHealth {
    const state = this.states.get(id);
    if (!state) return 'down';
    if (!state.enabled) return 'down';
    if (state.circuit.openedAt !== null) return 'down';
    if (state.circuit.probing || state.lastError) return 'degraded';
    return 'ok';
  }

  list(): SourceDescriptor[] {
    return [...this.adapters.values()].map((adapter) => {
      const state = this.states.get(adapter.id);
      return {
        id: adapter.id,
        kind: adapter.kind,
        name: adapter.name,
        version: adapter.version,
        enabled: state?.enabled ?? true,
        capabilities: capabilitiesOf(adapter),
        health: this.healthOf(adapter.id),
        message: state?.lastError,
      };
    });
  }

  setEnabled(id: string, enabled: boolean): SourceDescriptor {
    const state = this.states.get(id);
    if (!state) throw new SourceError(id, 'NOT_FOUND', `unknown source "${id}"`);
    state.enabled = enabled;
    if (!enabled) {
      state.circuit = { failures: 0, openedAt: null, probing: false };
      state.lastError = undefined;
    }
    return this.list().find((descriptor) => descriptor.id === id)!;
  }

  /** Sources that can import a playlist URL, tried in registration order. */
  importers(): MusicSourceAdapter[] {
    return [...this.adapters.values()].filter((adapter) => typeof adapter.importSheet === 'function');
  }

  /**
   * Runs one adapter operation with existence / enabled / circuit checks, a timeout and
   * schema validation of whatever the adapter returns.
   */
  async run<Op extends Operation>(
    id: string,
    operation: Op,
    fn: (adapter: MusicSourceAdapter) => Promise<unknown>,
    timeoutMs: number,
  ): Promise<OperationResult<Op>> {
    const adapter = this.get(id);
    const state = this.states.get(id)!;
    if (!state.enabled) throw new SourceError(id, 'UNAVAILABLE', `source "${id}" is disabled`);
    this.assertCircuitAllows(id, state);

    try {
      const raw = await withTimeout(fn(adapter), timeoutMs, id);
      const parsed = operationSchemas[operation].safeParse(raw);
      if (!parsed.success) {
        throw new SourceError(id, 'BAD_UPSTREAM', `invalid ${operation} result: ${parsed.error.message}`);
      }
      state.circuit = { failures: 0, openedAt: null, probing: false };
      state.lastError = undefined;
      return parsed.data as OperationResult<Op>;
    } catch (error) {
      const sourceError =
        error instanceof SourceError ? error : new SourceError(id, 'UPSTREAM_ERROR', describe(error));
      this.recordFailure(state, sourceError);
      throw sourceError;
    }
  }

  private assertCircuitAllows(id: string, state: SourceState): void {
    const { circuit } = state;
    if (circuit.openedAt === null) return;
    const elapsed = this.clock() - circuit.openedAt;
    if (elapsed >= this.circuit.cooldownMs) {
      // Half-open: let a single request through to probe the upstream.
      if (!circuit.probing) {
        circuit.probing = true;
        return;
      }
    }
    throw new SourceError(id, 'CIRCUIT_OPEN', `source "${id}" is cooling down after repeated failures`);
  }

  private recordFailure(state: SourceState, error: SourceError): void {
    state.lastError = error.detail;
    state.circuit.failures += 1;
    if (state.circuit.probing || state.circuit.failures >= this.circuit.failureThreshold) {
      state.circuit.openedAt = this.clock();
      state.circuit.failures = this.circuit.failureThreshold;
      state.circuit.probing = false;
    }
  }
}
