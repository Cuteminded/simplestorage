import type { Operator, Row } from "./types";

const DEFAULT_OPERATOR: Operator = "=";

export function normalizeWhereArgs(column: string, operator: unknown, value: unknown) {
  if (value === undefined) {
    return { column, operator: DEFAULT_OPERATOR, value: operator };
  }

  return { column, operator: operator as Operator, value };
}

export function compare(actual: unknown, operator: Operator, expected: unknown): boolean {
  switch (operator) {
    case "=":
    case "==":
      return actual === expected;
    case "!=":
    case "<>":
      return actual !== expected;
    case ">":
      return (actual as number | string | bigint) > (expected as number | string | bigint);
    case ">=":
      return (actual as number | string | bigint) >= (expected as number | string | bigint);
    case "<":
      return (actual as number | string | bigint) < (expected as number | string | bigint);
    case "<=":
      return (actual as number | string | bigint) <= (expected as number | string | bigint);
    case "like": {
      if (typeof actual !== "string") return false;
      const regex = new RegExp(
        `^${String(expected)
          .replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")
          .replace(/%/g, ".*")}$`,
        "i"
      );
      return regex.test(actual);
    }
    default:
      throw new Error(`Unsupported operator: ${operator}`);
  }
}

export function projectRow<T extends Row>(row: T, selectedColumns: string[] | null): Partial<T> | T {
  if (!selectedColumns) return row;

  const projected: Partial<T> = {};
  for (const key of selectedColumns) {
    projected[key as keyof T] = row[key as keyof T];
  }
  return projected;
}
