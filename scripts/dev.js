const { spawn } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const backendPort = process.env.PORT || "5000";
const childEnvironment = { ...process.env, PORT: backendPort };
delete childEnvironment.ELECTRON_RUN_AS_NODE;
const children = [
  spawn(process.execPath, ["--watch", "server.js"], {
    cwd: path.join(root, "backend"),
    env: childEnvironment,
    stdio: "inherit",
  }),
  spawn(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js")], {
    cwd: path.join(root, "frontend"),
    env: childEnvironment,
    stdio: "inherit",
  }),
];
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exitCode = exitCode;
}

for (const child of children) {
  child.on("error", (error) => {
    console.error("Could not start the development server:", error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stop(code || 0);
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
