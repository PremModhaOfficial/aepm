/**
 * safety — the rules that must never depend on a model remembering them.
 * Adapted from Pi's example extensions (permission-gate.ts, protected-paths.ts),
 * narrowed to this repo's hard safety rules in AGENTS.md.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { statSync } from "node:fs";
import { join } from "node:path";

const PROTECTED = [".env", ".git/", ".gpg/", "node_modules/", "id_rsa", "id_ed25519"];

// The factory's own judge. A builder in its own worktree may change it — that is
// how a guard fix reaches a PR — but in the main checkout the thing that decides
// is not editable by the session it decides about (router-guard's F1 hole; this
// is the second layer, so neither extension alone can be talked out of it).
const MAIN_CHECKOUT_ONLY_PROTECTED = [".pi/"];

function isWorktree(cwd: string): boolean {
  try {
    return statSync(join(cwd, ".git")).isFile();
  } catch {
    return false;
  }
}

// Never allowed, no confirmation offered: these break a hard rule or destroy work.
const NEVER = [
  { re: /\bgit\s+push\b[^\n]*(--force|-f\b)[^\n]*\b(main|master)\b/, why: "force-push to the default branch" },
  { re: /\bgit\s+push\b[^\n]*\b(main|master)\b/, why: "push to the default branch" },
  // `gh` takes global flags before the subcommand (`gh --repo o/r pr merge`), so
  // the word after `gh` is not necessarily `pr`; the words are matched in order
  // anywhere on the line, and `--admin` still has to be on it.
  { re: /\bgh\b[^\n]*\bpr\b[^\n]*\bmerge\b[^\n]*--admin/, why: "merge bypassing branch protection (--admin)" },
  // Editing branch protection in every spelling: `/protection` plus ANY write
  // method or field (-X, --method, -f, -F, --field, --raw-field, --input), in
  // either order. Two patterns because a regex reads left to right; both name
  // the same write set, so a new spelling only has to join it.
  { re: /\bgh\s+api\b[^\n]*\/protection[^\n]*(\s-[XfF]|--method|--input|--field|--raw-field)/, why: "editing branch protection" },
  { re: /\bgh\s+api\b[^\n]*(\s-[XfF]|--method|--input|--field|--raw-field)[^\n]*\/protection/, why: "editing branch protection" },
  // .env is a hard no in every tool, not just the file tools: a shell redirect
  // (`echo SECRET=leaked > .env`) writes the same file. The name is matched as a
  // PREFIX, not a whole word: `.envrc` has no word boundary after `env`, and it
  // holds a direnv script that exports the whole file, so it leaks exactly the
  // same way. Nothing but `.env` and its siblings starts with `.env` here.
  {
    re: /(?:>>?|\bcp\b|\bmv\b|\brm\b|\btee\b|\bdd\b|\bsed\s+-i\b|\binstall\b)[^\n]*\.env[A-Za-z0-9_.-]*/,
    why: "writing .env through a shell command",
  },
  { re: /\b(pacman|yay|makepkg|paccache|pacdiff)\b/, why: "pacman/yay/makepkg on the development host (sim/run.sh only)" },
  // The verb is not always the word after `systemctl`: `--user enable` sits a
  // flag in front of it, so the whole line up to the newline is scanned.
  { re: /\bsystemctl\b[^\n]*\b(enable|start|restart|disable|stop|mask|unmask)\b/, why: "systemd state change on the development host" },
  { re: /\bgit\s+reset\b[^\n]*--hard\b/, why: "git reset --hard (use a checkpoint or a worktree)" },
  { re: /\b(cargo|npm|pnpm)\s+publish\b/, why: "publishing a release needs the owner" },
];

// --- recursive rm: confirm unless every target is provably under /tmp --------
//
// A blanket `rm -r` pattern was too broad. A drill that wipes its own mktemp
// scratch stalled every worker with no human to answer, a dozen times a wake,
// for commands that could not reach anything but /tmp. This is a predicate
// instead: it answers "safe" only when it can read the target list out of the
// command text itself, and every shape it cannot read answers "prompt" — a
// false prompt costs one question, a missed one costs the work.

const TEMP_ROOT = "/tmp";

/** One shell word, verbatim, quotes kept. null when a quote or $( ) never closes. */
function readWord(s: string, start: number): { raw: string; end: number } | null {
  let i = start;
  let raw = "";
  let quote: string | null = null;
  let depth = 0;
  while (i < s.length) {
    const c = s[i];
    if (quote === "'") {
      raw += c;
      if (c === "'") quote = null;
      i++;
      continue;
    }
    if (quote === '"') {
      raw += c;
      if (c === "\\" && i + 1 < s.length) raw += s[++i];
      else if (c === '"') quote = null;
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      raw += c;
      i++;
      continue;
    }
    if (c === "\\" && i + 1 < s.length) {
      raw += c + s[i + 1];
      i += 2;
      continue;
    }
    if (c === "$" && s[i + 1] === "(") {
      depth++;
      raw += "$(";
      i += 2;
      continue;
    }
    if (c === "$" && s[i + 1] === "{") {
      // ${T} is one word: the closing brace is part of the expansion.
      const close = s.indexOf("}", i + 2);
      if (close < 0) return null;
      raw += s.slice(i, close + 1);
      i = close + 1;
      continue;
    }
    if (depth > 0) {
      if (c === "(") depth++;
      if (c === ")") depth--;
      raw += c;
      i++;
      continue;
    }
    if (/[\s;&|<>`)}]/.test(c)) break;
    raw += c;
    i++;
  }
  if (quote !== null || depth !== 0) return null;
  return { raw, end: i };
}

/** A command line, split on unquoted ; & | and newlines. */
function segments(cmd: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote === "'") {
      cur += c;
      if (c === "'") quote = null;
      continue;
    }
    if (quote === '"') {
      cur += c;
      if (c === "\\" && i + 1 < cmd.length) cur += cmd[++i];
      else if (c === '"') quote = null;
      continue;
    }
    if (c === "\\" && i + 1 < cmd.length) {
      cur += c + cmd[++i];
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      cur += c;
      continue;
    }
    if (c === "(") depth++;
    if (c === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === ";" || c === "&" || c === "|" || c === "\n")) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** The words of one segment, verbatim. */
function words(seg: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < seg.length) {
    while (i < seg.length && /\s/.test(seg[i])) i++;
    if (i >= seg.length) break;
    const w = readWord(seg, i);
    if (!w || w.raw === "") return [];
    out.push(w.raw);
    i = w.end > i ? w.end : i + 1;
  }
  return out;
}

/** Absolute, no `..`, and strictly below /tmp — never /tmp itself. */
function pathTempOnly(v: string): boolean {
  if (!v.startsWith("/")) return false;
  if (v.split("/").includes("..")) return false;
  const norm = v.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");
  if (norm === TEMP_ROOT) return false;
  return norm.startsWith(TEMP_ROOT + "/");
}

/** `mktemp` args that can only produce a fresh scratch directory. */
function mktempTempOnly(args: string): boolean | null {
  const ws = args.trim().split(/\s+/).filter(Boolean);
  if (ws[0] !== "mktemp") return null;
  let template = "";
  for (const w of ws.slice(1)) {
    if (w === "-d" || w === "--directory" || w === "-q" || w === "--quiet") continue;
    if (w.startsWith("-") || template !== "") return null;
    template = w;
  }
  // shortcut: no template means mktemp honours $TMPDIR, which may not be /tmp.
  // Accepted because the directory was created by that same mktemp call, so a
  // recursive rm still only reaches fresh scratch. Narrow this if a run ever
  // shows it removing something it did not create.
  return template === "" ? true : pathTempOnly(template);
}

/** A literal value read out of the command text. null = not established. */
function literalTempOnly(v: string): boolean | null {
  const mk = /^\$\(([^()]*)\)$/.exec(v) ?? /^`([^`]*)`$/.exec(v);
  if (mk) return mktempTempOnly(mk[1]);
  if (/[$`]/.test(v)) return null;
  return pathTempOnly(v);
}

/** Strip one layer of matching quotes. null when the word cannot be read. */
function unquote(raw: string): string | null {
  if (raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw[raw.length - 1] === raw[0]) {
    return raw.slice(1, -1);
  }
  if (/["'\\]/.test(raw)) return null;
  return raw;
}

/** true = a temp path, false = resolvable but not temp, null = not established. */
function resolveVar(name: string, segs: string[]): boolean | null {
  const values: string[] = [];
  for (const seg of segs) {
    const ws = words(seg);
    let i = ws[0] === "export" || ws[0] === "declare" || ws[0] === "readonly" ? 1 : 0;
    for (; i < ws.length; i++) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(ws[i]);
      if (!m) break; // only a command's leading assignments are trusted
      if (m[1] === name) values.push(m[2]);
    }
  }
  if (values.length !== 1) return null;
  return literalTempOnly(values[0]);
}

function targetTempOnly(raw: string, segs: string[]): boolean {
  // A glob is not a path this file can check.
  if (/[*?[\]]/.test(raw)) return false;
  const v = unquote(raw);
  if (v === null) return false;
  const m = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))$/.exec(v);
  if (m) return resolveVar(m[1] ?? m[2], segs) === true;
  // Brace expansion can splice another root into the argument list.
  if (/[{}]/.test(v)) return false;
  return literalTempOnly(v) === true;
}

/** Judge one `rm` from just after its verb. "safe" = this rule abstains. */
function judgeRm(cmd: string, from: number, segs: string[]): "safe" | "other" {
  let flagsEnded = false;
  let recursive = false;
  const targets: string[] = [];
  let j = from;
  while (j < cmd.length) {
    const c = cmd[j];
    if (c === " " || c === "\t") {
      j++;
      continue;
    }
    if (c === "\n" || c === ";" || c === "&" || c === "|" || c === ")" || c === "}") break;
    // A redirect or a grouping character where a target should be can rebuild
    // the argument list; this file does not reason about those.
    if (c === ">" || c === "<" || c === "`" || c === "{" || c === "(") return "other";
    const w = readWord(cmd, j);
    if (!w || w.raw === "") return "other";
    j = w.end;
    if (!flagsEnded && w.raw === "--") {
      flagsEnded = true;
      continue;
    }
    if (!flagsEnded && w.raw.length > 1 && w.raw[0] === "-") {
      if (w.raw.startsWith("--")) {
        if (w.raw === "--recursive") recursive = true;
      } else if (w.raw.slice(1).toLowerCase().includes("r")) recursive = true;
      continue;
    }
    flagsEnded = true;
    targets.push(w.raw);
  }
  if (!recursive) return "safe";
  if (targets.length === 0) return "other";
  for (const t of targets) if (!targetTempOnly(t, segs)) return "other";
  return "safe";
}

/** Ranges inside single quotes: a quoted script is not a word list. */
function singleQuotedRanges(cmd: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === '"') {
      i++;
      while (i < cmd.length && cmd[i] !== '"') i += cmd[i] === "\\" ? 2 : 1;
      i++;
      continue;
    }
    if (c === "'") {
      const start = i;
      i++;
      while (i < cmd.length && cmd[i] !== "'") i++;
      if (i < cmd.length) out.push([start, i]);
      i++;
      continue;
    }
    i++;
  }
  return out;
}

/** True when a recursive `rm` here is not proven to touch only temp paths. */
function scanRm(text: string, segs: string[], skip: Array<[number, number]>): boolean {
  const re = /\brm\b/gi;
  const boundary = " \t\n;&|(){}\'\"`";
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (skip.some(([a, b]) => m!.index > a && m!.index < b)) continue;
    const prev = m.index === 0 ? "" : text[m.index - 1];
    if (prev !== "" && !boundary.includes(prev)) continue; // --rm is not a verb
    if (judgeRm(text, m.index + 2, segs) === "other") return true;
  }
  return false;
}

function recursiveRmNeedsConfirm(cmd: string): boolean {
  const segs = segments(cmd);
  const quoted = singleQuotedRanges(cmd);
  if (scanRm(cmd, segs, quoted)) return true;
  // A single-quoted script is a command that runs later, not a target word:
  // `trap 'rm -rf "$T"' EXIT` deletes $T, so judge the body too. Its variables
  // still resolve against the whole command, because that is where they are set.
  for (const [a, b] of quoted) if (scanRm(cmd.slice(a + 1, b), segs, [])) return true;
  return false;
}

// Always dangerous: confirmable in the TUI, blocked when there is no human to ask.
// `scoped` is whether the damage is bounded by the paths in the command. Only a
// scoped command can be proven confined to a worker's sandbox; `sudo` and
// `docker` act on the host or a daemon, so a worker never proceeds with them
// however its paths read.
const CONFIRM = [
  { hits: recursiveRmNeedsConfirm, scoped: true },
  { hits: (cmd: string) => /\bsudo\b/i.test(cmd), scoped: false },
  { hits: (cmd: string) => /\b(chmod|chown)\b.*777/.test(cmd), scoped: true },
  { hits: (cmd: string) => /\bdocker\s+(rm|system)\b/.test(cmd), scoped: false },
];

// A delegated worker (`delegate_task`) runs inside a TUI, so `ctx.hasUI` is true
// for it and every `rm -rf` in its own scratch dir became a question in the
// human's inbox. A worker is identified by its cwd being a worktree; its own
// worktree and /tmp are its sandbox, and it never prompts for either.
//
// Confinement is read off the command's own absolute paths, never guessed. A
// `~`, a `$expansion` or a `..` could reach outside and cannot be resolved
// here, so each counts as outside.
function confined(cmd: string, cwd: string): boolean {
  if (/(^|[\s"'=:(])~/.test(cmd)) return false;
  if (/(^|[\s"'=:(])\$/.test(cmd)) return false;
  // `..` as a segment, anywhere: `$WT/../../etc` starts with cwd and would
  // otherwise read as confined.
  if (/\.\.(\/|\s|$)/.test(cmd)) return false;
  const abs = cmd.match(/(?:^|[\s"'=:(])(\/[^\s"'`;&|)<>]*)/g) ?? [];
  return abs.every((m) => {
    const p = m.replace(/^[\s"'=:(]+/, "");
    return p === "/tmp" || p.startsWith("/tmp/") || p === cwd || p.startsWith(cwd + "/");
  });
}

// The ticket a worker is building, for the refusal reason. The brief exports it;
// when it does not, the worktree is named instead of inventing an id.
function ticket(): string {
  const id = process.env.AEPM_TICKET ?? process.env.FACTORY_TICKET ?? "";
  return id ? ` for ${id}` : "";
}

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event, ctx) => {
    if (isToolCallEventType("bash", event)) {
      const cmd = event.input.command ?? "";
      const never = NEVER.find((n) => n.re.test(cmd));
      if (never) {
        return { block: true, reason: `safety: blocked — ${never.why}. This is a hard rule, not a preference.` };
      }
      const dangerous = CONFIRM.find((c) => c.hits(cmd));
      if (dangerous) {
        // A worker never receives a prompt: confined work proceeds silently,
        // anything else blocks. Only the Router in the main checkout asks.
        if (isWorktree(ctx.cwd)) {
          if (dangerous.scoped && confined(cmd, ctx.cwd)) return undefined;
          return {
            block: true,
            reason:
              `safety: blocked${ticket()} — \`${cmd}\` ` +
              (dangerous.scoped
                ? `reaches outside this worker's own worktree (${ctx.cwd}) and /tmp`
                : `acts beyond this worker's own worktree (${ctx.cwd})`) +
              `. A worker never prompts a human for this; the Router decides it.`,
          };
        }
        if (!ctx.hasUI) return { block: true, reason: "safety: dangerous command with no UI to confirm it" };
        const choice = await ctx.ui.select(`Dangerous command:\n\n  ${cmd}\n\nAllow?`, ["No", "Yes"]);
        if (choice !== "Yes") return { block: true, reason: "safety: refused by the operator" };
      }
      return undefined;
    }

    if (event.toolName === "write" || event.toolName === "edit") {
      const path = String((event.input as { path?: string }).path ?? "");
      const hit = PROTECTED.find((p) => path.includes(p));
      if (hit) return { block: true, reason: `safety: "${path}" is a protected path (${hit}).` };
      if (!isWorktree(ctx.cwd)) {
        const guard = MAIN_CHECKOUT_ONLY_PROTECTED.find((p) => path.includes(p));
        if (guard) {
          return {
            block: true,
            reason:
              `safety: "${path}" is the factory's own guard (${guard}). It changes through a ` +
              `builder's PR in a worktree, never from the main checkout that it judges.`,
          };
        }
      }
    }

    return undefined;
  });

  // A factory-created issue or PR carries this marker so the Router ignores its
  // own events instead of looping on them.
  pi.registerCommand("factory-marker", {
    description: "Print the hidden marker the factory puts in its own issues and PRs",
    handler: async (_args, ctx) => {
      ctx.ui.notify("<!-- aepm-factory:auto -->", "info");
    },
  });
}
