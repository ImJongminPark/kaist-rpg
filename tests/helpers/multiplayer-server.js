const { spawn } = require("node:child_process");
const { once } = require("node:events");
const path = require("node:path");

async function startServer() {
  const child = spawn(process.execPath, [path.join(__dirname, "../../server/index.js")], {
    env: {...process.env, PORT:"0", HOST:"127.0.0.1"}, stdio:["ignore", "pipe", "inherit"]
  });
  const onExit = once(child, "exit");
  try {
    const port = await Promise.race([
      once(child.stdout, "data").then(([line]) => {
        const match = /port (\d+)/.exec(line.toString());
        if (!match) throw Error("Unexpected server startup: " + line);
        return match[1];
      }),
      onExit.then(([code]) => { throw Error("Multiplayer server exited: " + code); })
    ]);
    return {base: "http://127.0.0.1:" + port, stop: async () => { child.kill(); await onExit; }};
  } catch (error) { child.kill(); throw error; }
}
module.exports = {startServer};
