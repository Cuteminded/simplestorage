import { IndexedClient } from "./client";
import type { OpenDatabaseOptions } from "./types";

export function openDatabase({ name, version = 1, stores = {} }: OpenDatabaseOptions): Promise<IndexedClient> {
  if (!name) {
    throw new Error("Database name is required");
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);

    request.onupgradeneeded = () => {
      const db = request.result;

      for (const [storeName, storeConfig] of Object.entries(stores)) {
        const exists = db.objectStoreNames.contains(storeName);
        if (exists) {
          db.deleteObjectStore(storeName);
        }

        const objectStore = db.createObjectStore(storeName, {
          keyPath: storeConfig.keyPath,
          autoIncrement: storeConfig.autoIncrement
        });

        for (const index of storeConfig.indexes || []) {
          objectStore.createIndex(index.name, index.keyPath, index.options || {});
        }
      }
    };

    request.onsuccess = () => {
      resolve(new IndexedClient(request.result));
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}
