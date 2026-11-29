import { IndexedQueryBuilder } from "./query-builder";
import type { Row } from "./types";

export class IndexedClient {
  constructor(private readonly db: IDBDatabase) {
    db.addEventListener("versionchange", () => this.close());
  }

  table<T extends object = Row>(tableName: string): IndexedQueryBuilder<T> {
    if (!this.db.objectStoreNames.contains(tableName)) {
      throw new Error(`Object store "${tableName}" does not exist in this database`);
    }

    return new IndexedQueryBuilder<T>(this, tableName, (mode) => this.openStore(tableName, mode));
  }

  store(tableName: string, mode: IDBTransactionMode = "readonly"): Promise<IDBObjectStore> {
    return Promise.resolve(this.openStore(tableName, mode));
  }

  close(): void {
    this.db.close();
  }

  private openStore(tableName: string, mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(tableName, mode).objectStore(tableName);
  }
}
