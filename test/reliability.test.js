const assert = require("node:assert/strict");
const test = require("node:test");

require("fake-indexeddb/auto");

const { openDatabase } = require("@cuteminded/simplestorage");

const userStore = {
  keyPath: "id",
  autoIncrement: true,
  indexes: [{ name: "email", keyPath: "email", options: { unique: true } }],
};

function databaseName(t) {
  const name = `simplestorage-${crypto.randomUUID()}`;
  t.after(() => {
    const request = indexedDB.deleteDatabase(name);
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Test left a database connection open"));
    });
  });
  return name;
}

async function open(t, options) {
  const db = await openDatabase(options);
  t.after(() => db.close());
  return db;
}

function openNative(name) {
  const request = indexedDB.open(name);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

test("schema upgrades retain records, key generators, and undeclared stores", async (t) => {
  const name = databaseName(t);
  const v1 = await open(t, { name, version: 1, stores: { users: userStore, settings: { keyPath: "id" } } });
  await v1.table("users").insert({ email: "a@example.com", team: "engineering" });
  await v1.table("settings").insert({ id: "theme", value: "dark" });

  const users = { ...userStore, indexes: [...userStore.indexes, { name: "team", keyPath: "team" }] };
  const v2 = await open(t, { name, version: 2, stores: { users, logs: { autoIncrement: true } } });
  await assert.rejects(v1.table("users").get(), { name: "InvalidStateError" });
  assert.deepEqual(await v2.table("users").find(1), { id: 1, email: "a@example.com", team: "engineering" });
  assert.equal(await v2.table("settings").count(), 1);
  assert.equal(await v2.table("logs").count(), 0);
  assert.equal(await v2.table("users").insert({ email: "b@example.com" }), 2);
  await assert.rejects(v2.table("users").insert({ email: "a@example.com" }), { name: "ConstraintError" });

  const latest = await open(t, { name, stores: { users } });
  assert.equal(await latest.table("users").count(), 2);
});

test("incompatible schema changes and failed unique-index creation roll back", async (t) => {
  const name = databaseName(t);
  const users = { keyPath: "id" };
  const v1 = await open(t, { name, stores: { users } });
  await v1.table("users").insert([
    { id: 1, group: "same" },
    { id: 2, group: "same" },
  ]);

  await assert.rejects(openDatabase({ name, stores: { users, extra: {} } }), /Increase the database version/);
  await assert.rejects(
    openDatabase({
      name,
      version: 2,
      stores: { extra: {}, users: { keyPath: "other" } },
    }),
    /different primary key/,
  );

  await assert.rejects(
    openDatabase({
      name,
      version: 2,
      stores: { users: { ...users, indexes: [{ name: "group", keyPath: "group", options: { unique: true } }] } },
    }),
  );

  const restored = await open(t, { name, version: 1, stores: { users } });
  assert.equal(await restored.table("users").count(), 2);
  assert.throws(() => restored.table("extra"), /does not exist/);
});

test("a blocked upgrade rejects and can be retried after the old connection closes", async (t) => {
  const name = databaseName(t);
  const native = await openNative(name);
  try {
    await assert.rejects(openDatabase({ name, version: 2, stores: { discarded: {} } }), { name: "BlockedError" });
  } finally {
    native.close();
  }

  const v2 = await open(t, { name, version: 2, stores: { users: userStore } });
  assert.throws(() => v2.table("discarded"), /does not exist/);
  assert.equal(await v2.table("users").count(), 0);
});

test("batch inserts and multi-row updates roll back on both request and validation errors", async (t) => {
  const db = await open(t, { name: databaseName(t), stores: { users: userStore } });
  const users = () => db.table("users");
  const rows = [{ email: "a@example.com" }, { email: "b@example.com" }];
  assert.deepEqual(await users().insert(rows), [1, 2]);
  await assert.rejects(users().insert([{ email: "c@example.com" }, rows[0]]), { name: "ConstraintError" });
  await assert.rejects(users().insert([{ email: "d@example.com" }, { invalid() {} }]), { name: "DataCloneError" });
  await assert.rejects(users().update({ email: "same@example.com" }), { name: "ConstraintError" });
  await assert.rejects(users().where("id", 1).update({ id: 10 }), { name: "DataError" });
  assert.deepEqual(
    await users().get(),
    rows.map((row, index) => ({ id: index + 1, ...row })),
  );
  assert.equal(await users().insert({ email: "c@example.com" }), 3);
});

test("concurrent writes select current data in their own read-write transactions", async (t) => {
  const db = await open(t, { name: databaseName(t), stores: { jobs: { keyPath: "id" } } });
  await db.table("jobs").insert({ id: 1, state: "pending", attempts: 0 });
  const results = await Promise.all([
    db.table("jobs").where("state", "pending").update({ state: "running" }),
    db.table("jobs").where("state", "pending").delete(),
    db.table("jobs").where("state", "running").update({ attempts: 1 }),
  ]);

  assert.deepEqual(results, [1, 0, 1]);
  assert.deepEqual(await db.table("jobs").find(1), { id: 1, state: "running", attempts: 1 });
});

test("sorted writes use primary keys for compound, nested, and out-of-line keys", async (t) => {
  const db = await open(t, {
    name: databaseName(t),
    stores: { compound: { keyPath: ["team", "name"] }, nested: { keyPath: "meta.id" }, manual: {} },
  });

  const compound = () => db.table("compound");
  await compound().insert([
    { team: "a", name: "amy", priority: 1 },
    { team: "a", name: "bob", priority: 2 },
  ]);
  assert.equal(await compound().orderBy("priority", "desc").limit(1).update({ selected: true }), 1);
  assert.equal((await compound().find(["a", "bob"])).selected, true);
  assert.equal(await compound().orderBy("priority").limit(1).delete(), 1);
  assert.equal(await compound().find(["a", "amy"]), null);

  const nested = () => db.table("nested");
  await nested().insert({ meta: { id: 1 }, archived: false });
  assert.equal(await nested().update({ archived: true }), 1);
  await assert.rejects(nested().update({ meta: {} }), { name: "DataError" });
  assert.equal(await nested().delete(), 1);

  const manual = () => db.table("manual");
  await manual().insert({ id: "value field", enabled: false }, ["key", 1]);
  await manual().insert(
    [{ enabled: false }, { enabled: true }],
    [
      ["key", 2],
      ["key", 3],
    ],
  );
  assert.equal(await manual().where("enabled", false).update({ enabled: true }), 2);
  assert.deepEqual(await manual().find(["key", 1]), { id: "value field", enabled: true });
  assert.equal(await manual().limit(2).delete(), 2);
  assert.deepEqual(await manual().get(), [{ enabled: true }]);
  await manual().truncate();
  assert.equal(await manual().exists(), false);
});
