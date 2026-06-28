import { IndexedQueryBuilder } from "./query-builder";
import type { Row } from "./types";

export class IndexedClient {
  private readonly db: IDBDatabase;

  constructor(db: IDBDatabase) {
    this.db = db;
  }

  table<T extends Row = Row>(tableName: string): IndexedQueryBuilder<T> {
    if (!this.db.objectStoreNames.contains(tableName)) {
      throw new Error(`Object store \"${tableName}\" does not exist in this database`);
    }

    return new IndexedQueryBuilder<T>(this, tableName);
  }

  store(tableName: string, mode: IDBTransactionMode = "readonly"): Promise<IDBObjectStore> {
    const transaction = this.db.transaction(tableName, mode);
    return Promise.resolve(transaction.objectStore(tableName));
  }

  close(): void {
    this.db.close();
  }
}
