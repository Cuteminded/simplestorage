import type { StoreConfig, StoreIndexConfig } from "./types";

type Schema = Record<string, StoreConfig>;

export function configureSchema(transaction: IDBTransaction, schema: Schema): void {
  const database = transaction.db;
  for (const [name, config] of Object.entries(schema)) {
    const store = database.objectStoreNames.contains(name)
      ? transaction.objectStore(name)
      : database.createObjectStore(name, { keyPath: config.keyPath, autoIncrement: config.autoIncrement });

    validateStore(store, config);
    for (const index of config.indexes ?? []) {
      if (store.indexNames.contains(index.name)) {
        validateIndex(store, index);
      } else {
        store.createIndex(index.name, index.keyPath, index.options);
      }
    }
  }
}

export function validateSchema(database: IDBDatabase, schema: Schema): void {
  const names = Object.keys(schema);
  if (names.length === 0) return;

  for (const name of names) {
    if (!database.objectStoreNames.contains(name)) {
      throw new Error(`Object store "${name}" is missing. Increase the database version to add it.`);
    }
  }

  const transaction = database.transaction(names);
  for (const [name, config] of Object.entries(schema)) {
    const store = transaction.objectStore(name);
    validateStore(store, config);
    for (const index of config.indexes ?? []) {
      if (!store.indexNames.contains(index.name)) {
        throw new Error(`Index "${index.name}" on "${name}" is missing. Increase the database version to add it.`);
      }
      validateIndex(store, index);
    }
  }
}

function validateStore(store: IDBObjectStore, config: StoreConfig): void {
  if (!sameKeyPath(store.keyPath, config.keyPath ?? null) || store.autoIncrement !== (config.autoIncrement ?? false)) {
    throw new Error(`Object store "${store.name}" has a different primary key definition. Use an IndexedDB migration to change it.`);
  }
}

function validateIndex(store: IDBObjectStore, config: StoreIndexConfig): void {
  const index = store.index(config.name);
  const { unique = false, multiEntry = false } = config.options ?? {};
  if (!sameKeyPath(index.keyPath, config.keyPath) || index.unique !== unique || index.multiEntry !== multiEntry) {
    throw new Error(`Index "${index.name}" on "${store.name}" has a different definition. Use an IndexedDB migration to change it.`);
  }
}

function sameKeyPath(current: string | string[] | null, expected: string | string[] | null): boolean {
  if (!Array.isArray(current) || !Array.isArray(expected)) return current === expected;
  return current.length === expected.length && current.every((path, index) => path === expected[index]);
}
