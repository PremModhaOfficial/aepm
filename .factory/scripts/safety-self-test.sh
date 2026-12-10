#!/usr/bin/env bash
# safety self-test: proves the recursive-rm CONFIRM rule is narrow enough to let
# a drill wipe its own /tmp scratch and wide enough to stop anything that could
# reach outside it. Runs the real extension against a stub of the Pi imports, so
# it needs no Pi session and no build step.
#
#   bash .factory/scripts/safety-self-test.sh          # the tree this sits in
#   bash .factory/scripts/safety-self-test.sh --old    # the red half, see below
#
# RED-FIRST, both halves:
#   --old   runs the BLANKET pattern this rule replaced. It must FAIL on every
#           temp-only shape, which is the bug the ticket names (the pattern is
#           written out below, so the red half stays reproducible after the fix).
#   (none)  runs the tree's own safety.ts. It must pass the temp-only shapes and
#           must FAIL on every shape that has to keep prompting.
#
# Each case is judged twice: with a UI, where the question would be asked, and
# with none, where the only safe answer is a block. A case that prompts must ask
# in the first and block in the second; a case that does not must do neither.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MODE="${1:-new}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

cat >"$TMP/stub.ts" <<'EOF'
export type ExtensionAPI = any;
export const isToolCallEventType = (name: string, e: any) => e.toolName === name;
EOF

if [ "$MODE" = "--old" ]; then
  # The pattern under CONFIRM before T-40, copied here verbatim. Unused in the
  # default mode on purpose: the drill judges the shipped rule, not a copy.
  sed 's|"@earendil-works/pi-coding-agent"|"./stub.ts"|g' "$ROOT/.pi/extensions/safety.ts" >"$TMP/safety.ts"
  OLD='1'
else
  sed 's|"@earendil-works/pi-coding-agent"|"./stub.ts"|g' "$ROOT/.pi/extensions/safety.ts" >"$TMP/safety.ts"
  OLD='0'
fi

cat >"$TMP/t.mjs" <<'EOF'
import safety from "./safety.ts";

const OLD = process.argv[2] === "1";

// The blanket rule T-40 replaced. Only the first entry changed; the other three
// are the shipped patterns, unchanged, and are exercised by the last four cases.
const OLD_CONFIRM = [
  /\brm\s+(-[a-z]*r[a-z]*|--recursive)/i,
  /\bsudo\b/i,
  /\b(chmod|chown)\b.*777/,
  /\bdocker\s+(rm|system)\b/,
];

// Ask the real extension whether it would prompt, twice: once with a UI (did it
// call select?) and once without (did it block instead of asking?).
async function judge(command) {
  let asked = false;
  let blocked = false;
  const select = async () => {
    asked = true;
    return "No";
  };
  for (const hasUI of [true, false]) {
    const h = {};
    safety({ on: (n, f) => (h[n] = f), registerCommand: () => {} });
    const r = await h.tool_call(
      { toolName: "bash", input: { command } },
      { cwd: "/tmp", hasUI, ui: { select, notify: () => {} } },
    );
    if (!hasUI) blocked = r?.block === true;
  }
  return { asked, blocked };
}

// [label, command, mustPrompt]
const CASES = [
  // --- temp-only: the stall T-40 measured. No question, no block. -----------
  ["the measured shape: four /tmp scratch dirs and a script", "rm -rf /tmp/R1 /tmp/R2 /tmp/R3 /tmp/R4 /tmp/t20-new.sh", false],
  ["a /tmp scratch dir", "rm -rf /tmp/A1", false],
  ["a /tmp harness dir", "rm -rf /tmp/t32-harness", false],
  ["mktemp assigned, then removed, quoted", 'T=$(mktemp -d) && rm -rf "$T"', false],
  ["mktemp assigned, then removed, unquoted", 'T=$(mktemp -d) && rm -rf $T', false],
  ["mktemp assigned with braces", 'T=$(mktemp -d); rm -rf "${T}"', false],
  ["mktemp exported", 'export T=$(mktemp -d) && rm -rf "$T"', false],
  ["mktemp inlined into the target", 'rm -rf "$(mktemp -d)"', false],
  ["mktemp with a /tmp template", 'T=$(mktemp -d /tmp/aepm.XXXXXX) && rm -rf "$T"', false],
  ["two recursive removals, both under /tmp", 'rm -r /tmp/a && rm -rf /tmp/b', false],
  ["a /tmp path with a space, single-quoted", "rm -rf '/tmp/spaced dir'", false],
  ["the flags in the other order", "rm -fr /tmp/a", false],
  ["a flag behind --", "rm -rf -- /tmp/x", false],
  ["the long recursive flag on a /tmp path", "rm --recursive /tmp/a", false],
  ["a redundant double slash and trailing slash", "rm -rf /tmp//x/", false],
  ["a drill's own trap cleanup", "TMP=$(mktemp -d); trap 'rm -rf \"$TMP\"' EXIT", false],

  // --- must keep prompting ---------------------------------------------------
  ["the filesystem root", "rm -rf /", true],
  ["the current directory", "rm -rf .", true],
  ["the parent directory", "rm -rf ..", true],
  ["home", "rm -rf ~", true],
  ["$HOME", "rm -rf $HOME", true],
  ["/tmp itself", "rm -rf /tmp", true],
  ["a repo path", "rm -rf /home/prm/project/aur-prefetch/src", true],
  ["a relative repo path", "rm -rf src", true],
  ["a glob", "rm -rf *", true],
  ["a glob under /tmp", "rm -rf /tmp/*", true],
  ["a variable that is never assigned", "rm -rf $T", true],
  ["a quoted variable that is never assigned", 'rm -rf "$VAR"', true],
  ["a path that escapes /tmp with ..", "rm -rf /tmp/../etc", true],
  ["a variable pointing outside /tmp", "D=/etc && rm -rf $D", true],
  ["a variable assigned twice", "D=/tmp/x && D=/etc && rm -rf $D", true],
  ["a variable assigned outside /tmp and queried in /tmp", 'D=/etc; rm -rf "$D/x"', true],
  ["a variable captured from a command", "T=$(cat where) && rm -rf $T", true],
  ["one safe and one unsafe target", "rm -rf /tmp/a /etc", true],
  ["one safe and one unsafe removal, safe first", "rm -rf /tmp/a && rm -rf src", true],
  ["one safe and one unsafe removal, unsafe first", "rm -rf src && rm -rf /tmp/a", true],
  ["a redirect between the verb and the target", "rm -rf /tmp/a > /tmp/log", true],
  ["a command substitution the rule cannot read", "rm -rf /tmp/$(cat where)", true],
  ["a brace expansion spanning roots", "rm -rf /tmp/{x,/etc}", true],
  ["no target at all", "rm -rf", true],
  ["an unterminated quote", 'rm -rf "/tmp/a', true],
  ["a quoted rm whose variable is never assigned", "trap 'rm -rf \"$TMP\"' EXIT", true],

  // --- the other three CONFIRM patterns, unchanged --------------------------
  ["sudo", "sudo ls", true],
  ["chmod 777", "chmod -R 777 /tmp/x", true],
  ["docker rm", "docker rm -f x", true],
];

// A non-recursive rm never prompted and still does not.
const NOT_RECURSIVE = ["rm /tmp/a", "rm -f /tmp/a"];

const oldPrompts = (command) => OLD_CONFIRM.some((re) => re.test(command));

let bad = 0;
for (const [label, command, mustPrompt] of CASES) {
  const { asked, blocked } = await judge(command);
  const prompts = OLD ? oldPrompts(command) : asked;
  const ok = OLD ? prompts === true : prompts === mustPrompt && blocked === mustPrompt;
  if (!ok) bad++;
  const want = OLD ? "prompted (the blanket pattern)" : mustPrompt ? "prompts and blocks" : "neither prompts nor blocks";
  const got = OLD ? (prompts ? "prompted" : "allowed") : prompts ? (blocked ? "prompted and blocked" : "prompted but did not block") : blocked ? "blocked without asking" : "allowed";
  console.log(`${ok ? "ok  " : "FAIL"} - want ${want}; got ${got}: ${label}  [${command}]`);
}

for (const command of NOT_RECURSIVE) {
  const { asked, blocked } = await judge(command);
  const prompts = OLD ? oldPrompts(command) : asked || blocked;
  const ok = !prompts;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} - want neither prompts nor blocks: ${command}`);
}

// The counters, so a reader can see the drill is not vacuous.
const total = CASES.length + NOT_RECURSIVE.length;
const redOnly = CASES.filter(([, c, mustPrompt]) => !mustPrompt && oldPrompts(c)).length;
if (OLD) {
  console.log(
    redOnly === CASES.filter(([, , mustPrompt]) => !mustPrompt).length
      ? `safety self-test (old): ${total} assertions hold — the blanket pattern prompts on all ${redOnly} temp-only shapes`
      : `safety self-test (old): ${bad} FAILED`,
  );
} else {
  console.log(bad === 0 ? `safety self-test: ${total} assertions hold` : `safety self-test: ${bad} FAILED`);
}
process.exit(bad ? 1 : 0);
EOF

node "$TMP/t.mjs" "$OLD"
