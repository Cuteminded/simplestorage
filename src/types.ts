export type Row = Record<string, unknown>;

export type Direction = "asc" | "desc";
export type Operator = "=" | "==" | "!=" | "<>" | ">" | ">=" | "<" | "<=" | "like";

export interface StoreIndexConfig {
  name: string;
  keyPath: string | string[];
  options?: IDBIndexParameters;
}

export interface StoreConfig {
  keyPath?: string | string[];
  autoIncrement?: boolean;
  indexes?: StoreIndexConfig[];
}

export interface OpenDatabaseOptions {
  name: string;
  version?: number;
  stores?: Record<string, StoreConfig>;
}

export interface StoreClient {
  store(tableName: string, mode?: IDBTransactionMode): Promise<IDBObjectStore>;
}

export type BasicWhere = {
  type: "basic";
  boolean: "and" | "or";
  column: string;
  operator: Operator;
  value: unknown;
};

export type InWhere = {
  type: "in";
  boolean: "and" | "or";
  column: string;
  values: unknown[];
};

export type NullWhere = {
  type: "null";
  boolean: "and" | "or";
  column: string;
  isNull: boolean;
};

export type WhereClause = BasicWhere | InWhere | NullWhere;
