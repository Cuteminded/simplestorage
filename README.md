> ## Pre-Production Notice
> This package is currently not ready for production use.
> It may contain bugs, incomplete features, breaking changes, and other issues that can result in unexpected behavior. APIs and functionality may change without notice until a stable release is released.

# simplestorage

A TypeScript package that provides a Laravel Query Builder-like API on top of IndexedDB.

## Install

```bash
npm install @cuteminded/simplestorage
```

## Quick Start

```js
import { openDatabase } from "@cuteminded/simplestorage";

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

await db.table("users").insert([
  { name: "lizzy", email: "lizzy@example.com", age: 25 },
  { name: "Alex", email: "alex@example.com", age: 26 },
]);

const users = await db.table("users").select("id", "name", "age").where("age", ">=", 25).orderBy("name", "asc").get();

console.log(users);
```

## API

### `openDatabase(options)`

- `name` (string, required)
- `version` (number, default: `1`)
- `stores` (object)

Store config example:

```js
{
  users: {
    keyPath: "id",
    autoIncrement: true,
    indexes: [
      { name: "email", keyPath: "email", options: { unique: true } }
    ]
  }
}
```

### Query builder methods

- `table(name)`
- `select(...columns)`
- `where(column, value)`
- `where(column, operator, value)`
- `orWhere(column, value)`
- `orWhere(column, operator, value)`
- `whereIn(column, values)`
- `whereNull(column)`
- `whereNotNull(column)`
- `orderBy(column, direction)`
- `limit(number)`
- `offset(number)`
- `get()`
- `first()`
- `find(id)`
- `insert(data | data[])`
- `update(values)`
- `delete()`
- `truncate()`
