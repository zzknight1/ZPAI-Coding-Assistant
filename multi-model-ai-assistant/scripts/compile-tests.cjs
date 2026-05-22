const fs = require("node:fs/promises");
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
  const targetDir = path.join(root, "dist-test", "test", "support", "vscode");

  await run(nodeExec, [tscPath, "-p", "./", "--outDir", "dist-test", "--rootDir", "src"], {
    cwd: root
  });

  await fs.mkdir(targetDir, { recursive: true });
  await fs.copyFile(
    path.join(root, "src", "test", "support", "vscode", "index.js"),
    path.join(targetDir, "index.js")
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
