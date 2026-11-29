import { IndexedClient } from "./client";
import { configureSchema, validateSchema } from "./schema";
import type { OpenDatabaseOptions } from "./types";

export async function openDatabase({ name, version, stores = {} }: OpenDatabaseOptions): Promise<IndexedClient> {
  if (typeof name !== "string" || !name.trim()) {
    throw new TypeError("Provide a non-empty database name");
  }
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 1)) {
    throw new RangeError("Database version must be a positive safe integer");
  }
  if (!globalThis.indexedDB) {
    throw new Error("IndexedDB is unavailable. Use a browser or provide an IndexedDB implementation.");
  }

  const schema = structuredClone(stores);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    let blocked = false;

    request.onupgradeneeded = () => {
      const transaction = request.transaction!;
      if (blocked) {
        transaction.abort();
        return;
      }

      try {
        configureSchema(transaction, schema);
      } catch (error) {
        transaction.addEventListener("abort", () => reject(error), { once: true });
        transaction.abort();
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      if (blocked) {
        database.close();
        return;
      }

      try {
        validateSchema(database, schema);
        resolve(new IndexedClient(database));
      } catch (error) {
        database.close();
        reject(error);
      }
    };

    request.onblocked = () => {
      blocked = true;
      reject(new DOMException(
        `Another connection is blocking the upgrade for "${name}". Close it and try again.`,
        "BlockedError"
      ));
    };

    request.onerror = () => reject(request.error);
  });
}
