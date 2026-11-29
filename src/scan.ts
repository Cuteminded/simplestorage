import { compareValues, readColumn } from "./helpers";
import type { StoreOperation } from "./transaction";
import type { Direction } from "./types";

export interface SortOrder {
  column: string;
  direction: Direction;
}

export interface QueryPlan {
  matches: (row: object) => boolean;
  order: readonly SortOrder[];
  offset: number;
  limit: number;
}

interface Match<T> {
  key: IDBValidKey;
  row: T;
}

export function visitSelectedRows<T extends object, Result>(
  store: IDBObjectStore,
  plan: QueryPlan,
  operation: StoreOperation<Result>,
  visit: (row: T, key: IDBValidKey, cursor?: IDBCursorWithValue) => void,
  done: () => void
): void {
  if (plan.order.length === 0 || plan.limit === 0) {
    scanMatches<T, Result>(store, plan, operation, (row, cursor) => visit(row, cursor.primaryKey, cursor), done);
    return;
  }

  const rows: Match<T>[] = [];
  scanMatches<T, Result>(store, { ...plan, offset: 0, limit: Infinity }, operation,
    (row, cursor) => rows.push({ row, key: cursor.primaryKey }),
    () => {
      rows.sort((left, right) => compareRows(left.row, right.row, plan.order));
      const end = Math.min(rows.length, plan.offset + plan.limit);
      for (let index = plan.offset; index < end; index += 1) {
        const { row, key } = rows[index];
        visit(row, key);
      }
      done();
    }
  );
}

export function scanMatches<T extends object, Result>(
  store: IDBObjectStore,
  { matches, offset, limit }: QueryPlan,
  operation: StoreOperation<Result>,
  visit: (row: T, cursor: IDBCursorWithValue) => void,
  done: () => void
): void {
  if (limit === 0) {
    done();
    return;
  }

  operation.onSuccess(store.openCursor(), (cursor) => {
    if (!cursor) {
      done();
      return;
    }

    const row = cursor.value as T;
    if (matches(row)) {
      if (offset > 0) {
        offset -= 1;
      } else {
        visit(row, cursor);
        limit -= 1;
        if (limit === 0) {
          done();
          return;
        }
      }
    }
    cursor.continue();
  });
}

function compareRows(left: object, right: object, order: readonly SortOrder[]): number {
  for (const { column, direction } of order) {
    const comparison = compareValues(readColumn(left, column), readColumn(right, column));
    if (comparison) return direction === "asc" ? comparison : -comparison;
  }
  return 0;
}
