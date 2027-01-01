import type Dexie from 'dexie';

/**
 * Dexie schema versions for Pangu. Shipped versions are immutable:
 * never edit a `stores()` map below — add `version(n + 1)` instead,
 * with data transforms in a pure local `upgrade()` (no network, no DI).
 * See docs/architecture.md (§ Dexie & schema migration).
 */
export const dexieVersions: ReadonlyArray<{
  version: number;
  stores: Record<string, string>;
}> = [
  { version: 1, stores: { stocks: '&id, &scripCode.nse' } },
  { version: 2, stores: { stocks: '&id, &scripCode.isin' } },
  { version: 3, stores: { stocks: '&id, &scripCode.isin' } },
  {
    version: 4,
    stores: {
      stocks: '&id, &scripCode.isin',
      watchLists: '&id, &name, isDefault',
      watchListStocks: '++id, watchListId, &[watchListId+scripCode.isin]',
    },
  },
  {
    version: 5,
    stores: {
      stocks: '&id, &scripCode.isin',
      watchLists: '&id, &name, isDefault',
      watchListStocks: '++id, watchListId, &[watchListId+scripCode.isin]',
      screeners: '&id, &name, isFavorite',
    },
  },
];

/** Apply every schema version to a Dexie instance (order = definition order). */
export function applyDexieVersions(db: Dexie): void {
  for (const { version, stores } of dexieVersions) {
    db.version(version).stores(stores);
  }
}
