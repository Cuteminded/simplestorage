import { compileComparison, matchesValue, readColumn } from "./helpers";
import type { Operator, Row } from "./types";

type Condition = [value: unknown] | [operator: Operator, value: unknown];
type Predicate = (row: object) => boolean;
type Group<T extends object> = (query: WhereBuilder<T>) => unknown;

export class WhereBuilder<T extends object = Row> {
  private groups: Predicate[][] = [[]];

  where(group: Group<T>): this;
  where(column: string, value: unknown): this;
  where(column: string, operator: Operator, value: unknown): this;
  where(column: string | Group<T>, ...condition: [] | Condition): this {
    return this.addWhere("and", column, condition);
  }

  orWhere(group: Group<T>): this;
  orWhere(column: string, value: unknown): this;
  orWhere(column: string, operator: Operator, value: unknown): this;
  orWhere(column: string | Group<T>, ...condition: [] | Condition): this {
    return this.addWhere("or", column, condition);
  }

  whereIn(column: string, values: readonly unknown[]): this {
    return this.addIn("and", column, values);
  }

  orWhereIn(column: string, values: readonly unknown[]): this {
    return this.addIn("or", column, values);
  }

  whereNull(column: string): this {
    return this.add("and", (row) => readColumn(row, column) == null);
  }

  orWhereNull(column: string): this {
    return this.add("or", (row) => readColumn(row, column) == null);
  }

  whereNotNull(column: string): this {
    return this.add("and", (row) => readColumn(row, column) != null);
  }

  orWhereNotNull(column: string): this {
    return this.add("or", (row) => readColumn(row, column) != null);
  }

  protected get hasFilters(): boolean {
    return this.groups[0].length > 0;
  }

  protected copyFiltersTo(target: WhereBuilder<T>): void {
    target.groups = this.groups.map((group) => group.slice());
  }

  protected snapshotFilter(): Predicate {
    const groups = this.groups.map((group) => group.slice());
    return (row) => groups.some((group) => group.every((predicate) => predicate(row)));
  }

  private addWhere(boolean: "and" | "or", column: string | Group<T>, condition: [] | Condition): this {
    if (typeof column === "function" && condition.length === 0) {
      const group = new WhereBuilder<T>();
      const result = column(group);
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(result).catch(() => { });
        throw new TypeError("Where groups must be synchronous");
      }
      if (!group.hasFilters) throw new TypeError("Where groups must contain a condition");
      return this.add(boolean, group.snapshotFilter());
    }

    if (typeof column !== "string" || condition.length < 1 || condition.length > 2) {
      throw new TypeError("Pass a column and value or a group callback. Put an optional operator between the column and value.");
    }

    const compare = condition.length === 2
      ? compileComparison(condition[0], condition[1])
      : compileComparison("=", condition[0]);
    return this.add(boolean, (row) => compare(readColumn(row, column)));
  }

  private addIn(boolean: "and" | "or", column: string, values: readonly unknown[]): this {
    if (!Array.isArray(values)) throw new TypeError("whereIn requires an array of values");
    const expected = new Set(values.filter((value) => !(value instanceof Date)));
    const dates = values.filter((value) => value instanceof Date).map((date) => new Date(date.getTime()));
    return this.add(boolean, (row) => {
      const actual = readColumn(row, column);
      return expected.has(actual) || dates.some((date) => matchesValue(actual, date));
    });
  }

  private add(boolean: "and" | "or", predicate: Predicate): this {
    if (boolean === "or" && this.hasFilters) {
      this.groups.push([predicate]);
    } else {
      this.groups[this.groups.length - 1].push(predicate);
    }
    return this;
  }
}
