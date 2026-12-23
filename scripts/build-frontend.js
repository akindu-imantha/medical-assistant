const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const frontend = path.join(root, "frontend");
const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
const environment = { ...process.env };

// VS Code can expose this Electron flag to child Node processes. It is not
// needed by Vite and can make CLI checks/builds exit with a Windows crash code.
delete environment.ELECTRON_RUN_AS_NODE;

const result = spawnSync(process.execPath, [vite, "build"], {
  cwd: frontend,
  env: environment,
  stdio: "inherit",
});

if (result.error) {
  console.error(`Frontend build could not start: ${result.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
