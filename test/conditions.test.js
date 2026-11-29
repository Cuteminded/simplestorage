const assert = require("node:assert/strict");
const test = require("node:test");

require("fake-indexeddb/auto");

const { openDatabase } = require("@cuteminded/simplestorage");

async function fixture(t) {
  const name = `conditions-${crypto.randomUUID()}`;
  const db = await openDatabase({ name, stores: { users: { keyPath: "id" } } });
  t.after(() => {
    db.close();
    indexedDB.deleteDatabase(name);
  });

  const users = () => db.table("users");
  await users().insert([
    { id: 1, name: "Ada", team: "a" },
    { id: 2, name: "Bea", team: "b", score: 3 },
    { id: 3, name: "Bo", team: "b", score: 3 },
    { id: 4, name: "Cy", team: "b", score: 1 },
    { id: 5, name: "100%_", team: "a", score: null },
  ]);
  return users;
}

test("AND takes precedence over OR and where callbacks group conditions", async (t) => {
  const users = await fixture(t);
  const ids = (query) =>
    query
      .select("id")
      .get()
      .then((rows) => rows.map(({ id }) => id));

  assert.deepEqual(await ids(users().where("team", "a").orWhere("team", "b").where("score", ">=", 3)), [1, 2, 3, 5]);
  assert.deepEqual(
    await ids(
      users()
        .where((group) => group.where("team", "a").orWhere("team", "b"))
        .where("score", ">=", 3),
    ),
    [2, 3],
  );
  assert.deepEqual(
    await ids(
      users()
        .where("id", 3)
        .orWhere((group) => group.where("team", "a").where((inner) => inner.where("score", null).orWhere("name", "Ada"))),
    ),
    [1, 3, 5],
  );
  assert.deepEqual(await ids(users().whereIn("id", []).orWhereNull("score").orWhereIn("id", [2])), [1, 2, 5]);
  assert.throws(() => users().where(() => {}), /contain a condition/);
  assert.throws(() => users().where(async () => {}), /must be synchronous/);
});

test("comparison operators distinguish undefined, avoid coercion, and support LIKE wildcards", async (t) => {
  const users = await fixture(t);
  assert.equal(await users().where("score", "=", undefined).count(), 1);
  assert.equal(await users().where("score", ">", "2").count(), 0);
  assert.equal(await users().where("name", "like", "b_").count(), 1);
  assert.equal(await users().where("name", "like", "B%").count(), 2);
  assert.equal(
    await users()
      .where("name", "like", String.raw`100\%\_`)
      .count(),
    1,
  );
  assert.throws(() => users().where("score", "invalid", 0), /Unsupported/);
  assert.throws(() => users().where("name", "like", null), /string pattern/);
});

test("ordering is stable, first does not mutate limit, and count respects the window", async (t) => {
  const users = await fixture(t);
  const query = users().orderBy("score", "desc").orderBy("name", "desc").limit(3);
  assert.equal((await query.first()).id, 3);
  assert.deepEqual(
    (await query.get()).map(({ id }) => id),
    [3, 2, 4],
  );
  assert.deepEqual(
    (await users().orderBy("score").get()).map(({ id }) => id),
    [1, 5, 4, 2, 3],
  );
  assert.equal(await query.clone().offset(1).count(), 3);
  assert.equal(await query.clone().offset(5).exists(), false);
  assert.equal(await query.clone().limit(0).first(), null);
  assert.throws(() => users().limit(-1), RangeError);
  assert.throws(() => users().offset(1.5), RangeError);
});

test("queries snapshot their state and find applies filters and projection", async (t) => {
  const users = await fixture(t);
  const original = users().where("team", "b");
  const projected = original.select("name");
  const pending = projected.get();
  projected.where("id", 2);
  assert.deepEqual(await pending, [{ name: "Bea" }, { name: "Bo" }, { name: "Cy" }]);
  assert.equal((await original.get()).length, 3);
  assert.deepEqual(await projected.find(2), { name: "Bea" });
  assert.equal(await projected.find(3), null);
  assert.equal(await projected.clone().offset(1).find(2), null);
  assert.equal((await projected.select("*").find(2)).score, 3);
  assert.deepEqual(await users().select("__proto__", "toString").find(1), { ["__proto__"]: undefined, toString: undefined });
});

test("native ESM and CommonJS imports expose the documented API", async () => {
  const esm = await import("@cuteminded/simplestorage");
  assert.equal(esm.default.openDatabase, esm.openDatabase);
  assert.equal(typeof esm.IndexedClient, "function");
  assert.equal(typeof esm.IndexedQueryBuilder, "function");
});
