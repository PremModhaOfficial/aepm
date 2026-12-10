# research/ — evidence for a decision that was already made

One job: keep the measured evidence behind a decision that cannot be re-derived
from the code, so a reviewer can audit it instead of trusting the summary.

## Inputs
- Reference (every run): [`../../.github/PR-AGENT.md`](../../.github/PR-AGENT.md) — the decision log; a row there cites the report here as its evidence.
- Working (only the run that is editing a report): the upstream clone, tag and command the report names at its own HEAD.

Do NOT load: the report in full unless you are auditing its decision. Each is
long and its value is the citations, not a summary.

## This shelf holds

| Report | The decision it backs |
|---|---|
| [`reviewer-decision.md`](reviewer-decision.md) | Which single reviewer this repo keeps: `qodo-ai/pr-agent`, with `open-code-review` out of the pipeline. |

## Process
1. A report is read-only history once its decision lands. Fixing a report means
   re-taking its measurement, never rewording it.
2. A new report is added only when a decision needs evidence that no existing
   report holds.

## Outputs
- `reviewer-decision.md` and any later report, in this folder.

## Check
Every claim in a report carries the command or `file:line` that produced it, and
an unprovable claim is marked **UNPROVEN** with what would prove it. A person
audits one claim by re-running the command it names; there is no automated gate
over these files.
