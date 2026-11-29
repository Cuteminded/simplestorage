# SimpleStorage

SimpleStorage is a TypeScript query builder for IndexedDB. Store data in the browser and query it with Laravel-style methods like `where()` and `orderBy()`.

## Install

```sh
npm install @cuteminded/simplestorage
```

## Quick start

```ts
import { openDatabase } from "@cuteminded/simplestorage";

const db = await openDatabase({
  name: "simplestorage-demo",
  stores: { tasks: { keyPath: "id", autoIncrement: true } },
});

const tasks = db.table("tasks");
await tasks.insert({ title: "Buy milk", done: false });
console.log(await tasks.where("done", false).get());
db.close();
```

The [Wiki](https://github.com/Cuteminded/simplestorage/wiki) has more examples and the API reference.

## License

[MIT](https://github.com/Cuteminded/simplestorage/blob/master/LICENSE)
