# SimpleStorage

SimpleStorage is a TypeScript query builder for IndexedDB. Its API follows the [Laravel query builder](https://laravel.com/framework/docs/queries). It has no runtime dependencies.

## Install

```sh
npm install @cuteminded/simplestorage
```

SimpleStorage needs IndexedDB and `structuredClone`. It runs in browsers and web workers. You can import it in Node.js, where you need to provide an IndexedDB implementation before opening a database.

## Quick start

```ts
import { openDatabase } from "@cuteminded/simplestorage";

interface User {
  id?: number;
  name: string;
  email: string;
  role: "member" | "admin";
  active: boolean;
}

const db = await openDatabase({
  name: "app-db",
  version: 1,
  stores: {
    users: {
      keyPath: "id",
      autoIncrement: true,
      indexes: [{ name: "email", keyPath: "email", options: { unique: true } }],
    },
  },
});

const users = () => db.table<User>("users");

await users().insert({
  name: "Lizzy",
  email: "lizzy@example.com",
  role: "admin",
  active: true,
});

const activeUsers = await users()
  .where("active", true)
  .where((group) => group.where("role", "admin").orWhere("name", "Alex"))
  .orderBy("name")
  .select("id", "name")
  .get();

db.close();
```

Run this example once per database. The unique email index rejects a second insert with the same address.

## Query API

| Method | Behavior |
| --- | --- |
| `table(name)` | Starts a new query for an object store. |
| `where(column, value)`, `where(column, operator, value)`, `orWhere(...)` | Adds a comparison. Pass a synchronous callback to group conditions. `AND` takes precedence over `OR`. |
| `whereIn(column, values)`, `orWhereIn(column, values)` | Matches rows whose column value appears in the list. |
| `whereNull(column)`, `whereNotNull(column)` | `whereNull` matches `null`, `undefined`, and missing fields. `whereNotNull` matches the other rows. Both have variants named `orWhereNull` and `orWhereNotNull`. |
| `orderBy(column, direction?)` | Sorts by column. Each additional call breaks ties from the previous sort. Rows that still tie keep their primary-key order. |
| `limit(n)`, `offset(n)` | Caps the number of results or skips the first `n` matches. |
| `select(...columns)`, `clone()` | Returns a separate query. `select("*")` selects all fields. Keep the returned query when you call `select()` outside a chain. |
| `get()`, `first()`, `find(key)` | Returns matching rows, the first row, or the row at a specific primary key. A missing single result returns `null`. |
| `count()`, `exists()` | Counts matches or checks for at least one match after applying `offset` and `limit`. |
| `insert(row, key?)`, `insert(rows, keys?)` | Inserts rows and returns their primary keys. If the store uses keys outside the records, pass one key for a single row or an array of keys for a batch. |
| `update(values)`, `delete()` | Changes or deletes matches after applying `offset` and `limit`. Returns the number of affected rows. An update merges top-level fields and keeps the primary key. |
| `truncate()` | Clears the entire store. IndexedDB keeps the key generator's current value. |

Comparisons support `=`, `==`, `!=`, `<>`, `>`, `>=`, `<`, `<=`, and `like`. Equality uses strict matching and compares dates by timestamp. Range comparisons require values of the same comparable type.

`like` ignores case. Use `%` for any number of characters and `_` for one character. Put a backslash before either wildcard to match a literal `%` or `_`.

`update()` and `delete()` affect every row by default. Add filters or use `limit` and `offset` to narrow the operation. Each write resolves after its transaction commits. If any request fails, IndexedDB rolls back the write.

Filters scan the store. Use `find(key)` to look up a primary key directly. To query a secondary index, use the native object store from `db.store(name, mode)`.

Sorting holds all matching rows in memory before applying `offset` or `limit`. Ascending sorts put `null`, `undefined`, and missing values first.

## Schema upgrades

Increase `version` when adding a store or index. SimpleStorage keeps existing records, stores, and indexes, even if you leave them out of the new configuration. Use an IndexedDB migration to change an existing key path, key generator, or index definition. If the upgrade fails, IndexedDB rolls it back and keeps the previous version.

If you omit `version`, SimpleStorage opens the current version or creates version 1. It closes its connections when another tab requests an upgrade. If `openDatabase()` rejects with `BlockedError`, close the connection blocking the upgrade and try again.

## Development

Use Node.js 22 or newer. Install the development dependencies with `npm ci`, then run `npm test` to check types, build, and run the tests.

Run `npm run pack:check` to see what goes into the npm package. Use `npm run pub` to publish it.
