/**
 * Poll a feed once and print the message a turn would start with.
 *
 *   tsx labs/event-cursor/cli.ts <file-or-url> [--state <path>] [--github]
 *
 * The feed is RSS unless --github is given, in which case it is a page from
 * GitHub's events endpoint. Run it from cron or a loop; the cursor in the
 * state file is what stops the same item starting a turn twice.
 */
import { readFileSync } from "node:fs";
import { eventsMessage, pollOnce } from "./poller";
import { listSource, parseGithubEvents, parseRss } from "./sources";

const args = process.argv.slice(2);
const stateFlag = args.indexOf("--state");
const statePath = stateFlag === -1 ? "event-cursor.state.json" : args[stateFlag + 1];
const github = args.includes("--github");
const target = args.find(
  (a, i) => !a.startsWith("--") && (stateFlag === -1 || i !== stateFlag + 1),
);

if (!target) {
  console.error("usage: cli.ts <file-or-url> [--state <path>] [--github]");
  process.exit(2);
}

async function read(): Promise<string> {
  if (!/^https?:\/\//.test(target!)) return readFileSync(target!, "utf8");
  const response = await fetch(target!, { headers: { "user-agent": "event-cursor-lab" } });
  if (!response.ok) throw new Error(`${response.status} from the feed`);
  return response.text();
}

const source = listSource(async () => {
  const text = await read();
  return github ? parseGithubEvents(JSON.parse(text)) : parseRss(text);
});

void pollOnce({
  source,
  statePath,
  // A real setup starts the agent here. This prints what it would be told.
  onEvents: (delivery) => console.log(eventsMessage(delivery)),
}).then((outcome) => {
  if (outcome.turns === 0) console.log("Nothing new. No turn started.");
});
