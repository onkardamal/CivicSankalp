import { spawn } from "node:child_process";

const NPM = process.platform === "win32" ? "npm.cmd" : "npm";

function run(cmd, args, extraEnv) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, ...(extraEnv || {}) },
    });
    child.on("error", (err) => reject(err));
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} failed with exit code ${code}`));
    });
  });
}

async function main() {
  await run(NPM, ["run", "-s", "lint"]);
  await run(NPM, ["run", "-s", "typecheck"]);
  await run(NPM, ["run", "-s", "server:build"]);
  await run(NPM, ["run", "-s", "test:smoke"]);
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

