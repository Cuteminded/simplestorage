import { openDatabase } from "./open-database";
import type { Row } from "./types";
import type { WhereBuilder as WhereBuilderInstance } from "./where-builder";

export { openDatabase };
export * from "./types";
export * from "./query-builder";
export * from "./client";
export type WhereBuilder<T extends object = Row> = WhereBuilderInstance<T>;
export default { openDatabase };
