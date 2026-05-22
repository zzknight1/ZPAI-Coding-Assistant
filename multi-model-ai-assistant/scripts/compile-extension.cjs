const path = require("node:path");
const { spawn } = require("node:child_process");

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: false,
      ...options
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function main() {
  const root = path.resolve(__dirname, "..");
  const nodeExec = process.execPath;
  const tscPath = path.join(root, "node_modules", "typescript", "bin", "tsc");

  await run(nodeExec, [tscPath, "-p", "./"], {
    cwd: root
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
