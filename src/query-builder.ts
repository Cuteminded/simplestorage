import { projectRow } from "./helpers";
import { scanMatches, visitSelectedRows, type QueryPlan, type SortOrder } from "./scan";
import { runStoreOperation, type StoreOperation } from "./transaction";
import type { Direction, Row, StoreClient } from "./types";
import { WhereBuilder } from "./where-builder";

export class IndexedQueryBuilder<T extends object = Row, Result extends object = T> extends WhereBuilder<T> {
  private order: SortOrder[] = [];
  private maxRows = Infinity;
  private skipRows = 0;
  private selectedColumns: string[] | null = null;

  constructor(
    private readonly client: StoreClient,
    private readonly tableName: string,
    private readonly openStore?: (mode: IDBTransactionMode) => IDBObjectStore
  ) {
    super();
  }

  clone(): IndexedQueryBuilder<T, Result> {
    return this.copy<Result>();
  }

  select(): IndexedQueryBuilder<T>;
  select(column: "*"): IndexedQueryBuilder<T>;
  select<K extends Extract<keyof T, string>>(...columns: K[]): IndexedQueryBuilder<T, Pick<T, K>>;
  select(...columns: string[]): IndexedQueryBuilder<T, object> {
    const query = this.copy<object>();
    query.selectedColumns = columns.length === 0 || (columns.length === 1 && columns[0] === "*") ? null : columns;
    return query;
  }

  orderBy(column: string, direction: Direction = "asc"): this {
    if (typeof column !== "string" || typeof direction !== "string") {
      throw new TypeError("orderBy requires a column and an asc or desc direction");
    }

    const normalized = direction.toLowerCase();
    if (normalized !== "asc" && normalized !== "desc") {
      throw new TypeError("orderBy direction must be asc or desc");
    }
    this.order.push({ column, direction: normalized });
    return this;
  }

  limit(limit: number): this {
    validateWindow(limit, "Limit");
    this.maxRows = limit;
    return this;
  }

  offset(offset: number): this {
    validateWindow(offset, "Offset");
    this.skipRows = offset;
    return this;
  }

  find(id: IDBValidKey): Promise<Result | null> {
    const plan = this.plan();
    return this.run<Result | null>("readonly", (store, operation) => {
      if (plan.offset > 0 || plan.limit === 0) {
        operation.finish(null);
        return;
      }

      operation.onSuccess(store.get(id), (row: T | undefined) => {
        operation.finish(row !== undefined && plan.matches(row)
          ? projectRow<T, Result>(row, this.selectedColumns)
          : null);
      });
    });
  }

  get(): Promise<Result[]> {
    return this.read(this.plan());
  }

  async first(): Promise<Result | null> {
    const rows = await this.read(this.plan(1));
    return rows[0] ?? null;
  }

  count(): Promise<number> {
    return this.countRows(this.plan());
  }

  async exists(): Promise<boolean> {
    return (await this.countRows(this.plan(1))) > 0;
  }

  insert(payload: T, key?: IDBValidKey): Promise<IDBValidKey>;
  insert(payload: readonly T[], keys?: readonly IDBValidKey[]): Promise<IDBValidKey[]>;
  insert(payload: T | readonly T[], keys?: IDBValidKey | readonly IDBValidKey[]): Promise<IDBValidKey | IDBValidKey[]> {
    return this.run<IDBValidKey | IDBValidKey[]>("readwrite", (store, operation) => {
      if (!Array.isArray(payload)) {
        operation.onSuccess(store.add(copyRecord(payload), keys as IDBValidKey | undefined), (key) => {
          operation.finish(key);
        });
        return;
      }

      if (keys !== undefined && (!Array.isArray(keys) || keys.length !== payload.length)) {
        throw new TypeError("Batch inserts require one key per record when keys are provided");
      }

      const inserted: IDBValidKey[] = [];
      operation.finish(inserted);
      for (let index = 0; index < payload.length; index += 1) {
        const key = (keys as readonly IDBValidKey[] | undefined)?.[index];
        operation.onSuccess(store.add(copyRecord(payload[index]), key), (insertedKey) => inserted.push(insertedKey));
      }
    });
  }

  update(values: Partial<T>): Promise<number> {
    const plan = this.plan();
    return this.run<number>("readwrite", (store, operation) => {
      const patch = structuredClone(copyRecord(values));
      let count = 0;
      visitSelectedRows<T, number>(store, plan, operation, (row, key, cursor) => {
        const updated = { ...row, ...patch };
        if (cursor) {
          cursor.update(updated);
        } else if (store.keyPath === null) {
          store.put(updated, key);
        } else {
          operation.onSuccess(store.openCursor(key), (match) => match!.update(updated));
        }
        count += 1;
      }, () => operation.finish(count));
    });
  }

  delete(): Promise<number> {
    const plan = this.plan();
    return this.run<number>("readwrite", (store, operation) => {
      let count = 0;
      visitSelectedRows<T, number>(store, plan, operation, (_row, key) => {
        store.delete(key);
        count += 1;
      }, () => operation.finish(count));
    });
  }

  truncate(): Promise<void> {
    return this.run<void>("readwrite", (store, operation) => {
      store.clear();
      operation.finish(undefined);
    });
  }

  private copy<R extends object>(): IndexedQueryBuilder<T, R> {
    const query = new IndexedQueryBuilder<T, R>(this.client, this.tableName, this.openStore);
    this.copyFiltersTo(query);
    query.order = this.order.slice();
    query.maxRows = this.maxRows;
    query.skipRows = this.skipRows;
    query.selectedColumns = this.selectedColumns;
    return query;
  }

  private plan(maxRows = this.maxRows): QueryPlan {
    return {
      matches: this.snapshotFilter(),
      order: this.order.slice(),
      offset: this.skipRows,
      limit: Math.min(maxRows, this.maxRows)
    };
  }

  private read(plan: QueryPlan): Promise<Result[]> {
    return this.run<Result[]>("readonly", (store, operation) => {
      const rows: Result[] = [];
      visitSelectedRows<T, Result[]>(store, plan, operation, (row) => {
        rows.push(projectRow<T, Result>(row, this.selectedColumns));
      }, () => operation.finish(rows));
    });
  }

  private countRows(plan: QueryPlan): Promise<number> {
    const hasFilters = this.hasFilters;
    return this.run<number>("readonly", (store, operation) => {
      if (plan.limit === 0) {
        operation.finish(0);
      } else if (!hasFilters) {
        operation.onSuccess(store.count(), (count) => {
          operation.finish(Math.min(Math.max(count - plan.offset, 0), plan.limit));
        });
      } else {
        let count = 0;
        scanMatches<T, number>(store, plan, operation, () => count++, () => operation.finish(count));
      }
    });
  }

  private async run<R>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore, operation: StoreOperation<R>) => void
  ): Promise<R> {
    const store = this.openStore ? this.openStore(mode) : await this.client.store(this.tableName, mode);
    return runStoreOperation(store, action);
  }
}

function validateWindow(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
}

function copyRecord(value: unknown): Row {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Expected a record object");
  }
  return { ...value };
}
