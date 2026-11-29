import type { Operator } from "./types";

export function readColumn(row: object, column: string): unknown {
  return row != null && Object.hasOwn(row, column) ? (row as Record<string, unknown>)[column] : undefined;
}

export function projectRow<T extends object, Result extends object>(row: T, columns: readonly string[] | null): Result {
  if (!columns) return row as unknown as Result;
  return Object.fromEntries(columns.map((column) => [column, readColumn(row, column)])) as Result;
}

export function matchesValue(actual: unknown, expected: unknown): boolean {
  if (actual instanceof Date && expected instanceof Date) return actual.getTime() === expected.getTime();
  return actual === expected;
}

function sortRank(value: unknown): number {
  if (value == null) return 0;
  switch (typeof value) {
    case "boolean": return 1;
    case "number": return Number.isNaN(value) ? 6 : 2;
    case "bigint": return 3;
    case "string": return 5;
    default: return value instanceof Date && !Number.isNaN(value.getTime()) ? 4 : 6;
  }
}

export function compareValues(left: unknown, right: unknown): number {
  const rank = sortRank(left);
  const rankDifference = rank - sortRank(right);
  if (rankDifference) return rankDifference;
  if (rank === 0 || rank === 6) return 0;

  type Comparable = boolean | number | bigint | string;
  const a = left instanceof Date ? left.getTime() : left as Comparable;
  const b = right instanceof Date ? right.getTime() : right as Comparable;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function compileComparison(operator: Operator, value: unknown): (actual: unknown) => boolean {
  const expected = value instanceof Date ? new Date(value.getTime()) : value;
  switch (operator) {
    case "=":
    case "==":
      return (actual) => matchesValue(actual, expected);
    case "!=":
    case "<>":
      return (actual) => !matchesValue(actual, expected);
    case ">":
      return (actual) => compareWithinType(actual, expected, (order) => order > 0);
    case ">=":
      return (actual) => compareWithinType(actual, expected, (order) => order >= 0);
    case "<":
      return (actual) => compareWithinType(actual, expected, (order) => order < 0);
    case "<=":
      return (actual) => compareWithinType(actual, expected, (order) => order <= 0);
    case "like":
      if (typeof expected !== "string") throw new TypeError("LIKE requires a string pattern");
      return compileLike(expected);
    default:
      throw new TypeError("Unsupported comparison operator");
  }
}

function compareWithinType(actual: unknown, expected: unknown, accepts: (order: number) => boolean): boolean {
  const rank = sortRank(actual);
  return rank !== 0 && rank !== 6 && rank === sortRank(expected) && accepts(compareValues(actual, expected));
}

const anyLength = Symbol("%");
const oneCharacter = Symbol("_");

function compileLike(pattern: string): (actual: unknown) => boolean {
  const characters = Array.from(pattern.toLowerCase());
  const tokens: (string | typeof anyLength | typeof oneCharacter)[] = [];

  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    if (character === "\\" && index + 1 < characters.length) {
      tokens.push(characters[++index]);
    } else if (character === "%") {
      if (tokens.at(-1) !== anyLength) tokens.push(anyLength);
    } else {
      tokens.push(character === "_" ? oneCharacter : character);
    }
  }

  return (actual) => {
    if (typeof actual !== "string") return false;
    const input = Array.from(actual.toLowerCase());
    let position = 0;
    let tokenIndex = 0;
    let lastWildcard = -1;
    let wildcardEnd = 0;

    while (position < input.length) {
      const token = tokens[tokenIndex];
      if (token === oneCharacter || token === input[position]) {
        position += 1;
        tokenIndex += 1;
      } else if (token === anyLength) {
        lastWildcard = tokenIndex++;
        wildcardEnd = position;
      } else if (lastWildcard !== -1) {
        position = ++wildcardEnd;
        tokenIndex = lastWildcard + 1;
      } else {
        return false;
      }
    }

    if (tokens[tokenIndex] === anyLength) tokenIndex += 1;
    return tokenIndex === tokens.length;
  };
}
