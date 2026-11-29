const test = require("node:test");
const assert = require("node:assert/strict");

require("fake-indexeddb/auto");

const { openDatabase } = require("../dist/index.js");

test("query builder supports insert, filtering, update, and delete", async () => {
  const dbName = `simplestorage-test-${Date.now()}-${Math.random()}`;

  const db = await openDatabase({
    name: dbName,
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
    { name: "lizzy", age: 25, email: "lizzy@example.com" },
    { name: "Alex", age: 26, email: "alex@example.com" },
    { name: "Mina", age: 40, email: "mina@example.com" },
  ]);

  const adults = await db.table("users").where("age", ">=", 30).orderBy("age", "desc").get();
  assert.equal(adults.length, 1);
  assert.equal(adults[0].name, "Mina");

  const updatedCount = await db.table("users").where("name", "lizzy").update({ age: 32 });
  assert.equal(updatedCount, 1);

  const lizzy = await db.table("users").where("name", "lizzy").first();
  assert.equal(lizzy.age, 32);

  const deletedCount = await db.table("users").where("name", "Alex").delete();
  assert.equal(deletedCount, 1);

  const remaining = await db.table("users").get();
  assert.equal(remaining.length, 2);

  db.close();
});
