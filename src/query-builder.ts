import { compare, normalizeWhereArgs, projectRow } from "./helpers";
import type { Direction, Operator, Row, StoreClient, WhereClause } from "./types";

export class IndexedQueryBuilder<T extends Row = Row> {
  private readonly client: StoreClient;
  private readonly tableName: string;
  private _wheres: WhereClause[];
  private _orderBy: { column: string; direction: Direction } | null;
  private _limit: number | null;
  private _offset: number;
  private _selectedColumns: string[] | null;

  constructor(client: StoreClient, tableName: string) {
    this.client = client;
    this.tableName = tableName;
    this._wheres = [];
    this._orderBy = null;
    this._limit = null;
    this._offset = 0;
    this._selectedColumns = null;
  }

  clone(): IndexedQueryBuilder<T> {
    const next = new IndexedQueryBuilder<T>(this.client, this.tableName);
    next._wheres = [...this._wheres];
    next._orderBy = this._orderBy ? { ...this._orderBy } : null;
    next._limit = this._limit;
    next._offset = this._offset;
    next._selectedColumns = this._selectedColumns ? [...this._selectedColumns] : null;
    return next;
  }

  select<K extends keyof T>(...columns: K[]): IndexedQueryBuilder<Pick<T, K>> {
    this._selectedColumns = columns.map((value) => String(value));
    return this as unknown as IndexedQueryBuilder<Pick<T, K>>;
  }

  where(column: keyof T | string, value: unknown): this;
  where(column: keyof T | string, operator: Operator, value: unknown): this;
  where(column: keyof T | string, operator: unknown, value?: unknown): this {
    const normalized = normalizeWhereArgs(String(column), operator, value);
    this._wheres.push({
      type: "basic",
      boolean: "and",
      ...normalized
    });
    return this;
  }

  orWhere(column: keyof T | string, value: unknown): this;
  orWhere(column: keyof T | string, operator: Operator, value: unknown): this;
  orWhere(column: keyof T | string, operator: unknown, value?: unknown): this {
    const normalized = normalizeWhereArgs(String(column), operator, value);
    this._wheres.push({
      type: "basic",
      boolean: "or",
      ...normalized
    });
    return this;
  }

  whereIn(column: keyof T | string, values: unknown[]): this {
    this._wheres.push({ type: "in", boolean: "and", column: String(column), values: [...values] });
    return this;
  }

  whereNull(column: keyof T | string): this {
    this._wheres.push({ type: "null", boolean: "and", column: String(column), isNull: true });
    return this;
  }

  whereNotNull(column: keyof T | string): this {
    this._wheres.push({ type: "null", boolean: "and", column: String(column), isNull: false });
    return this;
  }

  orderBy(column: keyof T | string, direction: Direction = "asc"): this {
    const normalizedDirection = String(direction).toLowerCase() as Direction;
    if (normalizedDirection !== "asc" && normalizedDirection !== "desc") {
      throw new Error("orderBy direction must be asc or desc");
    }

    this._orderBy = { column: String(column), direction: normalizedDirection };
    return this;
  }

  limit(limit: number): this {
    this._limit = limit;
    return this;
  }

  offset(offset: number): this {
    this._offset = offset;
    return this;
  }

  async find(id: IDBValidKey): Promise<T | null> {
    const store = await this.client.store(this.tableName, "readonly");
    return new Promise((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  }

  async get(): Promise<T[]> {
    const rows = await this._readFilteredRows();
    return rows.map((row) => projectRow(row, this._selectedColumns) as T);
  }

  async first(): Promise<T | null> {
    const rows = await this.limit(1).get();
    return rows[0] ?? null;
  }

  async insert(payload: T): Promise<IDBValidKey>;
  async insert(payload: T[]): Promise<IDBValidKey[]>;
  async insert(payload: T | T[]): Promise<IDBValidKey | IDBValidKey[]> {
    const rows = Array.isArray(payload) ? payload : [payload];
    const store = await this.client.store(this.tableName, "readwrite");

    const insertedKeys: IDBValidKey[] = [];
    for (const row of rows) {
      const key = await new Promise<IDBValidKey>((resolve, reject) => {
        const request = store.add({ ...row });
        request.onsuccess = () => resolve(request.result as IDBValidKey);
        request.onerror = () => reject(request.error);
      });
      insertedKeys.push(key);
    }

    return Array.isArray(payload) ? insertedKeys : insertedKeys[0];
  }

  async update(values: Partial<T>): Promise<number> {
    const rows = await this._readFilteredRows();

    let count = 0;
    for (const row of rows) {
      const store = await this.client.store(this.tableName, "readwrite");
      await new Promise<void>((resolve, reject) => {
        const merged = { ...row, ...values };
        const request = store.put(merged);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
      count += 1;
    }

    return count;
  }

  async delete(): Promise<number> {
    const rows = await this._readFilteredRows();

    const readonlyStore = await this.client.store(this.tableName, "readonly");
    const keyPath = readonlyStore.keyPath;

    const keys = rows.map((row) => {
      if (typeof keyPath === "string") {
        return row[keyPath as keyof T] as IDBValidKey | undefined;
      }
      return undefined;
    });

    let count = 0;
    for (const key of keys) {
      if (key === null || key === undefined) {
        continue;
      }

      const store = await this.client.store(this.tableName, "readwrite");
      await new Promise<void>((resolve, reject) => {
        const request = store.delete(key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
      count += 1;
    }

    return count;
  }

  async truncate(): Promise<void> {
    const store = await this.client.store(this.tableName, "readwrite");
    return new Promise((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  private _matchesWhere(row: T, clause: WhereClause): boolean {
    if (clause.type === "basic") {
      return compare(row[clause.column as keyof T], clause.operator, clause.value);
    }

    if (clause.type === "in") {
      return clause.values.includes(row[clause.column as keyof T]);
    }

    const isNil = row[clause.column as keyof T] === null || row[clause.column as keyof T] === undefined;
    return clause.isNull ? isNil : !isNil;
  }

  private _rowMatchesAllWheres(row: T): boolean {
    if (this._wheres.length === 0) return true;

    let result: boolean | null = null;
    for (const clause of this._wheres) {
      const current = this._matchesWhere(row, clause);
      if (result === null) {
        result = current;
      } else if (clause.boolean === "or") {
        result = result || current;
      } else {
        result = result && current;
      }
    }

    return Boolean(result);
  }

  private _applyPostFilters(rows: T[]): T[] {
    let filtered = rows.filter((row) => this._rowMatchesAllWheres(row));

    if (this._orderBy) {
      const { column, direction } = this._orderBy;
      const multiplier = direction === "asc" ? 1 : -1;

      filtered = [...filtered].sort((a, b) => {
        const left = a[column as keyof T] as string | number | bigint | boolean | undefined;
        const right = b[column as keyof T] as string | number | bigint | boolean | undefined;
        if (left === right) return 0;
        return left !== undefined && right !== undefined && left > right ? multiplier : -multiplier;
      });
    }

    if (this._offset) {
      filtered = filtered.slice(this._offset);
    }

    if (this._limit !== null) {
      filtered = filtered.slice(0, this._limit);
    }

    return filtered;
  }

  private async _readFilteredRows(): Promise<T[]> {
    const store = await this.client.store(this.tableName, "readonly");
    const rows: T[] = [];

    return new Promise((resolve, reject) => {
      const request = store.openCursor();
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) {
          resolve(this._applyPostFilters(rows));
          return;
        }

        rows.push(cursor.value as T);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  }
}
