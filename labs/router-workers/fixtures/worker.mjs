// A worker process: one request as JSON on stdin, one result as JSON on stdout.
let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => {
  const { input } = JSON.parse(raw);
  if (input === "crash") process.exit(3);
  if (input === "hang") return setInterval(() => {}, 1000);
  process.stdout.write(JSON.stringify({ output: input.replace(/^echo /, "") }));
});
