/**
 * Instruction files (AGENTS.md, CLAUDE.md) are text an agent will obey, so
 * where one came from matters. This loads one without asking only when it sits
 * in a git repository whose origin belongs to an owner you listed. Anything
 * else is shown to you first, with the reason, and loaded only on a yes.
 *
 * Limit: the origin is read from `.git/config`, which is just a file. Someone
 * who hands you a folder can write any origin into it. This check tells your
 * own clones from other people's; it is not proof against a folder built to
 * fool it. Proof would mean checking the commits against the remote.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

/** Folders that hold other people's code even inside your own repository. */
const DEPENDENCY_DIRS = ["node_modules", "vendor", ".venv", "site-packages"];

/** `host/owner` for a hosted remote URL, lower-cased; null for local paths and anything without an owner. */
export function remoteOwner(url: string): string | null {
  const u = url.trim();
  let host: string;
  let repoPath: string;
  if (u.includes("://")) {
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      return null;
    }
    if (!["http:", "https:", "ssh:", "git:"].includes(parsed.protocol)) return null;
    host = parsed.hostname;
    repoPath = parsed.pathname;
  } else {
    // scp-like: git@host:owner/repo.git
    const scp = /^(?:[^@/\s]+@)?([^:/\s]+):([^/].*)$/.exec(u);
    if (!scp) return null;
    host = scp[1];
    repoPath = scp[2];
  }
  const segments = repoPath.split("/").filter(Boolean);
  if (!host || segments.length < 2) return null;
  return `${host}/${segments[0]}`.toLowerCase();
}

function findGitRoot(startDir: string): string | null {
  for (let dir = startDir; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, ".git"))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/**
 * The origin URL, read from the config file directly. Running `git` inside a
 * folder you do not trust is itself a risk, because its config can name
 * programs for git to run.
 */
function readOriginUrl(root: string): string | null {
  let gitDir = path.join(root, ".git");
  if (statSync(gitDir).isFile()) {
    // A linked worktree or submodule: `.git` is a pointer, and the shared config lives in the common dir.
    const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(gitDir, "utf8"));
    if (!pointer) return null;
    gitDir = path.resolve(root, pointer[1].trim());
    const common = path.join(gitDir, "commondir");
    if (existsSync(common)) gitDir = path.resolve(gitDir, readFileSync(common, "utf8").trim());
  }
  const config = path.join(gitDir, "config");
  if (!existsSync(config)) return null;
  let section = "";
  for (const line of readFileSync(config, "utf8").split("\n")) {
    const header = /^\s*\[(.+)\]\s*$/.exec(line);
    if (header) {
      section = header[1].trim();
      continue;
    }
    const url = /^\s*url\s*=\s*(.+?)\s*$/.exec(line);
    if (url && section === 'remote "origin"') return url[1];
  }
  return null;
}

export interface Verdict {
  trusted: boolean;
  reason: string;
}

/** Decide from the file's location alone. Reads nothing but paths and the git config. */
export function assess(filePath: string, trustedOwners: string[]): Verdict {
  const root = findGitRoot(path.dirname(filePath));
  if (!root) return { trusted: false, reason: "It is not inside a git repository." };

  const realRoot = realpathSync(root);
  if (!realpathSync(filePath).startsWith(realRoot + path.sep)) {
    return { trusted: false, reason: "It is a link to a file outside the repository." };
  }
  const dependencyDir = path
    .relative(root, filePath)
    .split(path.sep)
    .find((segment) => DEPENDENCY_DIRS.includes(segment));
  if (dependencyDir) {
    return { trusted: false, reason: `It is inside ${dependencyDir}, which holds other people's code.` };
  }

  const origin = readOriginUrl(root);
  if (!origin) {
    return {
      trusted: false,
      reason: "The repository has no origin remote, so there is nothing to show whose it is.",
    };
  }
  const owner = remoteOwner(origin);
  if (!owner) {
    return { trusted: false, reason: `The repository's origin (${origin}) is not a hosted remote with an owner.` };
  }
  return trustedOwners.map((o) => o.toLowerCase()).includes(owner)
    ? { trusted: true, reason: `In a git repository whose origin is ${owner}.` }
    : { trusted: false, reason: `The repository's origin is ${owner}, which is not one of yours.` };
}

export interface LoadOptions {
  /** `host/owner` pairs that are you, for example `github.com/your-name`. Matched exactly. */
  trustedOwners: string[];
  /** Show the file and the reason; resolve true to load it. */
  ask(question: { path: string; reason: string; content: string }): Promise<boolean>;
  /** Earlier yeses: real path → hash of the content that was approved. Persist it if you want it to last. */
  approvals?: Map<string, string>;
}

export interface LoadResult {
  loaded: boolean;
  asked: boolean;
  /** The text to give the agent, or null when it was not loaded. */
  content: string | null;
  reason: string;
}

export async function loadInstructionFile(filePath: string, options: LoadOptions): Promise<LoadResult> {
  // Read once: what is shown, hashed and loaded is the same text.
  const content = readFileSync(filePath, "utf8");
  const verdict = assess(filePath, options.trustedOwners);
  if (verdict.trusted) return { loaded: true, asked: false, content, reason: verdict.reason };

  const key = realpathSync(filePath);
  const hash = createHash("sha256").update(content).digest("hex");
  if (options.approvals?.get(key) === hash) {
    return { loaded: true, asked: false, content, reason: "You approved this exact content before." };
  }
  if (!(await options.ask({ path: filePath, reason: verdict.reason, content }))) {
    return { loaded: false, asked: true, content: null, reason: verdict.reason };
  }
  options.approvals?.set(key, hash);
  return { loaded: true, asked: true, content, reason: verdict.reason };
}
