interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 1200;

class BoundedTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly maxEntries = DEFAULT_MAX_ENTRIES) {}

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency for LRU behavior
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  async getOrSet<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    if (process.env.NODE_ENV === "test") {
      return loader();
    }

    const cached = this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }

    const existingFlight = this.inFlight.get(key);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }

    const promise = loader()
      .then((result) => {
        this.set(key, result, ttlMs);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export const appCache = new BoundedTtlCache(DEFAULT_MAX_ENTRIES);

export function orgCacheKey(organizationId: string, namespace: string, suffix = "default"): string {
  return `org:${organizationId}:${namespace}:${suffix}`;
}

export function globalCacheKey(namespace: string, suffix = "default"): string {
  return `global:${namespace}:${suffix}`;
}

export function invalidateOrgNamespace(organizationId: string, namespace: string): number {
  return appCache.invalidatePrefix(`org:${organizationId}:${namespace}:`);
}

export function invalidateOrgCache(organizationId: string): number {
  return appCache.invalidatePrefix(`org:${organizationId}:`);
}

export function invalidateOrgAnalyticsCache(organizationId: string): number {
  return invalidateOrgNamespace(organizationId, "analytics");
}
