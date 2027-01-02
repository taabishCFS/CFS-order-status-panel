// One command before every commit: `npm run check`.
// 1. esbuild warnings on every changed .jsx page (a bare > in JSX text, and the like)
// 2. the whole test suite  3. the production build, failing on any warning other than React Router's known "Future Flag" notes.
import { execSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const changed = execSync("git status --porcelain", { encoding: "utf8" })
  .split("\n").map((l) => l.slice(3).trim()).filter((f) => /^app\/.*\.jsx$/.test(f));
let bad = 0;
for (const f of changed) {
  const w = transformSync(readFileSync(f, "utf8"), { loader: "jsx" }).warnings;
  if (w.length) { bad += w.length; console.error(`${f}: ${w.map((x) => x.text).join("; ")}`); }
}
console.log(`JSX warnings: ${bad} (${changed.length} changed pages checked)`);

const run = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", shell: true });
const tests = run("npx", ["vitest", "run"]);
console.log((tests.stdout.match(/Tests\s+.*/) ?? ["Tests: no summary"])[0].replace(/\x1b\[[0-9;]*m/g, ""));
if (tests.status !== 0) { console.error(tests.stdout.split("\n").filter((l) => /×|FAIL|Error/.test(l)).slice(0, 20).join("\n")); process.exit(1); }

const build = run("npm", ["run", "build"]);
const out = `${build.stdout}\n${build.stderr}`;
const flagged = out.split("\n").filter((l) => /not valid|warn|error/i.test(l) && !/Future Flag/i.test(l));
console.log(build.status === 0 ? "Build: OK" : "Build: FAILED");
if (flagged.length) console.error(flagged.slice(0, 15).join("\n"));
process.exit(build.status === 0 && !flagged.length && !bad ? 0 : 1);
