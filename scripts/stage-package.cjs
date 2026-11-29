const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { copyFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const output = join(root, "dist");
const stage = join(output, "npm-package");
const artifacts = ["index.js", "index.mjs", "index.global.js", "index.d.ts", "index.d.mts"];
const documents = ["LICENSE", "README.md"];
const manifest = require("../package.json");
delete manifest.private;
delete manifest.scripts;
delete manifest.devDependencies;

mkdirSync(join(stage, "dist"), { recursive: true });
for (const name of artifacts) {
  copyFileSync(join(output, name), join(stage, "dist", name));
}
for (const name of documents) {
  copyFileSync(join(root, name), join(stage, name));
}
writeFileSync(join(stage, "package.json"), JSON.stringify(manifest, null, 2) + "\n");

if (process.argv.includes("--check")) {
  const result = execFileSync(process.execPath, [process.env.npm_execpath, "pack", "./dist/npm-package", "--dry-run", "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  const [pack] = JSON.parse(result);
  const actual = pack.files.map(({ path }) => path).sort();
  const expected = [...documents, "package.json", ...artifacts.map((name) => `dist/${name}`)].sort();
  assert.deepEqual(actual, expected);
  console.log(actual.join("\n"));
}
