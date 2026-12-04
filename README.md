# Codavio

**A steady path from a coding request to a reviewed change.**

Codavio is an adaptable development workflow for coding agents. It helps carry a request
from its first description through repository analysis, planning, implementation,
verification, independent review, and optional Git shipping. One coordinator keeps the
work coherent while focused agents handle each part with the context and permissions they
need.

The name joins **code** with **via**: the Italian and Latin word for a way or path. Codavio
is meant to feel like a capable companion in the development process—present when the work
needs structure, quiet when it does not.

Codavio currently supports OpenCode, Pi, and Codex from one set of canonical workflow
sources. Each harness receives native commands, role definitions, model assignments, and
permission rules generated for its own runtime.

Repository tooling and installation require Node.js 22.6 or newer.

The [Parcellet benchmark](benchmarks/parcellet/README.md) runs an opt-in comparison of the
current Codavio workflow against direct Codex using Promptfoo.

## Why Codavio

- **One request, one visible path.** The coordinator makes the route and approval gates
  explicit, so the work can be followed from intent to evidence.
- **Structure that fits the task.** Quick changes stay compact; bug fixes and features add
  analysis, planning, and review as their risk grows.
- **Focused roles.** Analysis, architecture, implementation, review, and shipping have
  separate responsibilities, tools, and model choices.
- **Human decisions stay visible.** Material architecture, API, schema, security,
  infrastructure, migration, and shipping choices remain approval points.
- **Portable by design.** Shared behavior lives in one canonical source and is rendered
  into native artifacts for each supported coding agent.
- **Built for continuity.** Compact work items and selectively loaded living ADRs preserve decisions
  that need to survive long tasks or new sessions.

## How it works

Whenever a designer or analyst is involved, your initial intent develops into one shared feature
document. The designer tests the proposed scope, assumptions, and edge cases against your goal and
brings you decisions with recommendations and tradeoffs. The analyst traces the affected code paths
and plans the implementation in prose, with ordered changes to named files and symbols and checks
mapped to acceptance scenarios. The orchestrator checks that the plan is ready to build and sends
consequential plans for independent review before presenting a brief summary for your approval.
Revisions replace the affected parts of the current plan in the same document. Each builder
receives the approved steps, decisions, and checks for its task. The work item holds detailed
verification evidence, and the delivery summary highlights the outcome and anything needing your attention.
At completion, the archivist extracts significant decisions and rationale into living ADRs and
updates affected documentation before review and approved shipping.
Reviews, research, and plans stop at their requested deliverable without starting implementation.
Explicitly bounded implementation can finish after verification, documentation closeout, and review;
ordinary delivery proceeds to shipping approval. Applicable material-outcome acceptance still applies.
Direct-builder and documentation-only routes do not require a feature document unless they
later need a designer or analyst. Parallel or multi-session work still uses compact runtime state.

```text
codavio-orchestrate
  → coordinator selects the requested endpoint and announces its entry role
  → standalone evidence, plan, or review requests stop after that deliverable
  → Archivist supplies relevant prior decisions when needed, before dependent work
  → Designer challenges assumptions and resolves material product or domain choices when needed
  → approve a material product definition
  → Analyst finds the repository-native minimum change only when technical analysis is needed
  → reuse Explorer findings from the Discovery map and investigate only remaining gaps
  → resolve any remaining choices needed to complete the analyst plan
  → check the analyst plan, get independent review when warranted, and present it for approval
  → project approved worker assignments
  → delegate every implementation, test, and Docker action to a builder
  → builder performs a final simplification pass
  → Archivist maintains relevant living ADRs and human-facing documentation
  → invoke an independent traceability and minimality review after successful verification
  → accept a materially changed product outcome
  → request shipping approval
  → delegate the approved focused commit series and push
```

Role behavior:

- Designer clarifies the problem, why it matters, and how to judge success. It compares
  materially different product approaches against that objective, tests consequential edge
  cases, and recommends an approach with the decisive tradeoff.
- Analyst plans the smallest repository-native change in enough detail for a builder to implement
  and verify it. The analyst names the closest exemplar and resolves technical design before dispatch.
- Explorer answers focused internal evidence questions with source locations, inference, and unknowns;
  it never chooses product behavior or technical design.
- The coordinator saves Explorer findings in the work document's `Discovery map` and shares
  relevant entries with the designer and analyst. Follow-up exploration targets gaps,
  conflicting findings, or evidence that has gone stale.
- Archivist retrieves relevant documented decisions and maintains approved ADRs, README files,
  and technical documentation. Discovery assignments are read-only; writing assignments own
  exact documentation paths. It does not choose architecture or execute commands.
- Builder is the implementation worker for mechanical edits, normal development,
  test execution, integration verification, and approved Docker execution, and performs a final simplification pass. Multiple builder instances require design-independent work and disjoint ownership.
- Reviewer remains evidence-only and read-only, and blocks unjustified production machinery.
- Builder may auto-run verb-first `docker compose run`, `docker compose exec`, and `docker compose restart`; global selectors before the verb (`-p`, `--env-file`, `-f`, `--project-directory`, `--profile`, and `--project-name`) ask, and `docker compose pull`, `up`, `down`, and resource removal ask.

Each native role is a least-privilege authority kernel that explicitly loads one portable
procedure skill:

| Skill | Role |
|---|---|
| `codavio-orchestrate` | orchestrator |
| `codavio-design` | designer |
| `codavio-analyze` | analyst |
| `codavio-explore` | explorer |
| `codavio-archive` | archivist |
| `codavio-build` | builder |
| `codavio-review` | reviewer |
| `codavio-ship` | shipper |

Workflow entry is explicit; Codex metadata also disables implicit skill invocation. Once started,
orchestration remains active until completion or an explicit pause, cancel, or exit. It reloads
`codavio-orchestrate` after compaction or resume, or when the procedure is missing from context;
ordinary messages do not require rereading unchanged instructions. A request in the same chat to
fix a clearly identified completed Codavio change reopens that work and routes the repairs through
the existing roles.

All three harnesses use the same delivery ledger and recovery instructions. Explicit entry
registers recovery for the current main session; completion, pause, cancel, and exit clear it.
OpenCode and Pi use their native `codavio_session` tool and request-context hooks; Codex uses
its bundled helper and one resume/compaction hook. Native context hooks restore the registered
workflow's instructions when earlier context is lost without appending reminder turns or
requiring a skill reread on every message. Unrelated chats and workers receive no recovery context.
Registration and cleanup are model-followed lifecycle steps; failures must be reported.
The recovery integration uses the `codavio-recovery` name: OpenCode's plugin ID and entrypoint, Pi's extension
filename, and Codex's hook files. Pi and Codex use `Codavio-recovery` as their display/status label.

Each harness waits through its native worker tools. Codex uses a 60-second mailbox wait for routine
work and can wait up to ten minutes at a time for prolonged work when the host permits it. Pi uses
foreground results, completion notifications, or `subagent_wait` when the current turn must finish.
OpenCode uses foreground results when available and resumes background work from its child-session
notifications. The workflow stays active while a worker is pending.

Role model routing (OpenCode pins all roles; Pi and Codex pin subagents):

| Role | Model | Reasoning |
|---|---|---|
| Orchestration | `openai/gpt-6.2-sol` | `medium` |
| Product and domain design | `openai/gpt-6.2-astra` | `medium` |
| Technical analysis | `openai/gpt-6.2-astra` | `medium` |
| Exploration | `openai/gpt-6-luna` | `low` |
| Documentation | `openai/gpt-6-luna` | `medium` |
| Implementation | `openai/gpt-6.1-terra` | `medium` |
| Review | `openai/gpt-6.2-sol` | `high` |
| Shipping | `openai/gpt-6-luna` | `low` |

Use a harness and OpenAI provider catalog that expose the pinned model IDs. Older Pi or
OpenCode model catalogs may require an update before running these definitions.

## Principles

- Progressive ceremony: small changes stay small.
- Code is an ongoing liability: planning, implementation, and review prefer the smallest
  maintainable surface that satisfies approved behavior, minimizing concepts and compatibility
  paths rather than optimizing for raw line count. Approximately 500 human-authored lines in one
  source file or refactor trigger responsibility and reviewability assessment, not automatic
  rejection.
- Entry is observable and proportional: clear localized work starts with Builder, defined
  non-trivial work starts with Analyst, and only material product or domain uncertainty starts
  with Designer. Documentation-only discovery or maintenance starts with Archivist. Request
  labels such as bug or feature do not determine the path.
- An explicit, unambiguous request serves as approval for its stated behavior. Delivery based on
  an analyst plan requires explicit approval of the current plan before implementation.
- The user owns material architecture, API, schema, security, infrastructure, migration, and destructive decisions.
- Prefer the project's language idioms, standard library, platform APIs, and declared packages.
  In planned work, the analyst puts the relevant API and evidence in the tasks that rely on them.
  Custom logic needs an evidenced gap. Research roles check existing solutions before proposing general-purpose
  capabilities or dependencies, and verify changing external facts against current primary sources.
  Research stops when the decision has sufficient evidence; see [web guidance](workflow/guidance/web-use.md).
- After required approvals, routine high-confidence in-scope work proceeds without progress confirmation and interrupts only for material decisions, conflicts, worker failure, unexpected required-check failure, or mandatory gates.
- Every change gets verification proportionate to its behavior and risk. Evidence names the actual
  check, result, and acceptance coverage; failed startup is blocked. Reuse valid results for unchanged
  code and conditions, repeat invalidated checks, and add coverage only for unmet criteria or concrete
  risks. Stop when completion criteria and required checks are satisfied.
- Builders execute every implementation, test, and Docker action; the coordinator never substitutes for them. In multi-builder work, a final sequential integration-verification pass may add approved cross-component tests only within an existing suitable suite and runs the combined verification. It returns compact evidence and does not silently fix or re-scope failures.
- Archivists own documentation edits separately from builder implementation paths. They use
  read/search and edit/write tools only; executable documentation checks belong to builders.
- Use baseline checks when they clarify regression risk. Retain failures and route in-scope repairs;
  unrelated failures or missing prerequisites remain explicit gaps.
- Bug fixes add regression coverage only within an existing suitable test suite; otherwise they use and document the strongest existing verification.
- Parallel writers require design-independent tasks and explicit disjoint ownership; overlapping dirty changes block dependent work.
- Explorer and builder roles are reusable capability profiles rather than singletons:
  independent explorer lanes may run concurrently, and multiple builders may run
  concurrently when their write scopes and side effects are disjoint.
- Codavio works in the current checkout by default. Workspace changes require an explicit user request and use the harness lifecycle when available; there is no automatic creation fallback. See `skills/codavio-orchestrate/references/work-state.md` for the canonical checkout and resume rules.
- The conversation is not the source of truth. Planned, parallel, or multi-session work uses a compact living feature-named work item independent of its branch name.
- Designer and analyst invocations create that work item before starting. Every handoff records
  evidence, unfinished gates, and the next role; compaction resumes from this checkpoint.
- Final review requires an explicit documentation and ADR assessment: completed required paths,
  or a concrete reason each category needs no changes. Analyzed or designed work delegates that
  assessment to the archivist; an obvious direct-builder change can record no impact directly.
- The work file is the single durable planning artifact. Coordinators project minimal role-specific
  task envelopes from it instead of sending lower-capability workers the whole plan or history.
- Analyzed work uses the smallest applicable implementation brief. Task graphs and commit plans
  appear when the change needs them.
- Living ADRs hold current approved project decisions and relevant rationale. Update existing
  topic records, use Git for revision history, and load only task-relevant records. Legacy memory
  is a migration source; new decisions go to ADRs. README and usage docs remain part of delivery.
- Orchestrator is coordination-only: it owns entry selection, approvals, `.ai/work` state, current checkout metadata, and execution delegation; it does not perform product design, technical analysis, implementation, or diff inspection. Designer owns unresolved product and domain choices, Analyst owns the minimum-change implementation brief, and Reviewer owns authoritative diff inspection.
- Reviewer stays read-only and evidence-based; it does not execute tests or Docker. Shipping remains an independent least-privilege subagent gate.
- Review corrections proceed autonomously when they stay inside approved behavior, scope, architecture, dependencies, migrations, acceptance criteria, and risk; changing one of those boundaries requires approval.

## Permissions

Trusted-project permissions are a curated safe list, not an OS sandbox:

- Repository reads (including `.env` files), edits, patch deletions, file listing, globbing, searching, and common project-local shell writes/deletions (`mkdir`, `touch`, `cp`, `mv`, `tee`, `sed`, `rm`, `rmdir`, `unlink`, `find`, and common redirection forms) run without prompts in the relevant roles.
- Curated build/test/lint/typecheck/check commands and Docker build commands run without prompts in the relevant roles. Web access — OpenCode `webfetch`/`websearch` and Pi `web_search`/`fetch_content`/`get_search_content` — is allowed only for the research roles (designer and analyst) and denied for every other role.
- Builder may run approved implementation and integration-verification `docker exec`, `docker compose exec`, `docker compose restart`, and `docker compose run`; Docker pull still prompts, and there is no blanket Docker permission.
- External-directory access is denied where OpenCode detects it; `sudo`, all builder Git access (builders never run Git; the reviewer and shipper own diff inspection), the Pi coordinator session's `git diff`/`git log`, force-push, and role boundaries remain denied. Bare shipper `git push` is the only push that asks.
- The builder is default-`ask`, scoped to file edits and a curated verification allowlist
  (test/lint/typecheck/build/check across ecosystems, plus read-only and
  integration-verification Docker). Anything outside that list prompts: general network
  clients, cloud/database CLIs, Docker pull/up/down, and resource removal. `git` and
  `sudo` are denied outright.
- This is trusted-project convenience policy, not a sandbox: the write/deletion and network rules are best-effort lexical policy. Scripts, interpreters, wrappers, `find -exec`, redirection, and allowed tooling can bypass lexical/direct-path detection and may perform network or filesystem side effects. Native permissions do not infer GET/POST semantics.
- These OpenCode permissions are intentionally not a parity claim for Pi. Pi uses `@gotgenes/pi-permission-system` to auto-approve its explicit low-risk command set, forward `ask` decisions from subagents to the parent UI, and deny hard role boundaries.

## Install globally

```bash
git clone https://github.com/andreacasarin-maia-projects/codavio.git
cd codavio
node scripts/install.mjs opencode
```

The installer first generates ignored `build/opencode` artifacts, then symlinks its agents,
skills, compatibility command, OpenCode 2.x recovery plugin, and minimal global behavioral baseline into
`${XDG_CONFIG_HOME:-$HOME/.config}/opencode`. After changing definitions, rerun the installer and
restart OpenCode.

Unrelated existing files are preserved. `node scripts/install.mjs opencode --force` moves conflicts at current managed destinations to a sibling `.backup` path before linking.

Run OpenCode inside any Git project:

```text
/codavio <request>
```

The generated orchestrator registers the current root session through `codavio_session`.
The recovery plugin uses native plugin storage keyed by session ID and checkout; it restores
context only while that registration exists and the active agent is `orchestrator`. Switching
to another agent, using another checkout, or running a child session does not receive recovery
context. Completion, pause, cancel, and exit remove the registration. This integration uses the
[OpenCode 2.x plugin API](https://dev.opencode.ai/v2/docs/build/plugins/server).

## Use with Pi

From the repository root, install the pinned source dependency, required permission
extension, and this workflow:

```bash
node scripts/install.mjs pi
pi
```

The installer generates `build/pi`, runs `npm install` in that package root, installs
`@gotgenes/pi-permission-system`, and installs that generated package so its role guards
load in persistent feature worktrees. Override the executables with `NPM_BIN` or
`PI_BIN` when needed.

This project keeps `pi-subagents@0.35.1` pinned exactly. The permission extension is
required for runtime `allow`/`ask`/`deny` enforcement; run `/subagents-doctor` after
installation to confirm that child-agent approval forwarding is active. The designer and
analyst use Pi's `web_search`, `fetch_content`, and `get_search_content` tools for
documentation lookup and search; the installer adds the
[`pi-web-access`](https://github.com/nicobailon/pi-web-access) extension
(`pi install npm:pi-web-access`) automatically so those tools work. The coordinator guard
allows the main Pi session only the exact canonical Git orientation commands and visibly approved
direct workspace changes. It blocks shell exploration, tests, implementation commands, and Git
shipping; those actions require their bounded worker roles. This guard applies only while the
current main session has explicitly registered Codavio; unrelated sessions keep their own shell behavior. The global
package applies only to repositories you trust: Pi permissions are a curated safe list,
not an OS sandbox. Log in to OpenAI in Pi and choose `gpt-6.2-sol` with `medium` reasoning for the
main coordinator when available. Each delegated role pins the model and reasoning shown in the
role routing table; use
`/subagents-models` after restarting Pi to inspect the live mapping.

Pi must run in a trusted repository: its package extensions do not provide a sandbox. They do not infer GET/POST semantics, and allowed project scripts may have side effects. Start the workflow with `/codavio <request>`, inspect or list state with `/workflow-status [work-id]`, and use `.ai/work/<work-id>.md` for planned, parallel, or multi-session work. For remote work, keep Pi attached to SSH and use `tmux` so the session survives disconnects.
The native skill entry is `/skill:codavio-orchestrate <request>`; `/codavio` remains the
compatibility prompt.

Both Pi entry paths register recovery through `codavio_session`. Activation is stored as a native
custom session entry, tied to the session ID and checkout, and reconstructed from the current
session branch. It survives compaction and resume without activating a new or forked session
from inherited history. Worker processes do not register the recovery tool or hook. Completion,
pause, cancel, and exit append an inactive entry. The context hook adds only transient recovery
context, preserving compaction summaries and leaving stored conversation messages unchanged.

## Install in Codex

Install the generated local marketplace, plugin, and minimal global behavioral baseline:

```bash
node scripts/install.mjs codex
```

The generated plugin bundles exactly one `SessionStart` recovery hook, for resume and compaction.
Explicit entry through `$codavio` or `$codavio-orchestrate` tells the coordinator to register the
main Codex session using the bundled helper; completion, pause, cancel, and exit clear that
registration. The helper uses `CODEX_SESSION_ID` and `CODEX_THREAD_ID` and stores only a session
marker under `.ai/work/.codavio-sessions/` in the current Git checkout. Subagents cannot register
or clear their parent's session. No feature document is required just to register recovery.
Registration failures are reported rather than silently disabling recovery. Entry and cleanup
are model-followed lifecycle steps; the hook itself cannot detect an unrecorded completion.

The recovery hook is read-only: only a matching active session marker permits it to load the
coordinator kernel and request work-item recovery. It does not infer activation from work items,
read transcript contents, or send reminders on every user message. Codex dispatches `SessionStart`
for root sessions and uses `SubagentStart` for workers; only the former is registered here.
Unrelated chats, other checkouts, missing identity, and missing or invalid markers receive no
Codavio context and create no state. Codex still launches the guard wherever the plugin is enabled;
it has no native matcher for an active skill. Existing sessions must explicitly invoke Codavio
again after this update; old plugin-data markers are not migrated. Review and trust the hook after
installing or updating the plugin (CLI: `/hooks`). Codex skips new or changed untrusted hooks.
The hook requires `node` on the executable path. See the official
[Codex hooks documentation](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks).

The installer generates and registers the marketplace under `build/codex/`, installs the
`codavio` plugin, and links its generated global guidance to
`${CODEX_HOME:-$HOME/.codex}/AGENTS.md`. Existing global guidance aborts installation;
use `node scripts/install.mjs codex --force` to move it to `AGENTS.md.backup` first. An
existing backup is never overwritten. If `codavio` is already registered from a
different marketplace path, `--force` replaces that marketplace entry as well.
The generated `codavio-orchestrate` skill routes each worker delegation to its matching
`references/<role>.md` brief inside the installed plugin. Every brief explicitly loads its own
portable role skill.

Start a new Codex task after installation and invoke the workflow explicitly:

```text
$codavio-orchestrate <request>
```

Implicit invocation is disabled. Select `gpt-6.2-sol` with `medium` reasoning for the main
coordinator in Codex when available; Codavio does not override the main session selection.
Subagents use the role model routing above. The same material-definition, technical-decision,
implementation plan, outcome-acceptance, correction, and shipping approval rules apply.
Codex's shipper then requests a scoped network sandbox escalation for its one
direct `git push`; the role brief supplies a clear approval question. A successful
approval authorizes the sandbox escalation, but Git authentication and remote branch
rules remain independent checks.

## Entry points

| Harness | Entry point | Purpose |
|---|---|---|
| OpenCode | `/codavio` | Compatibility command that enters the orchestrator role |
| Pi | `/skill:codavio-orchestrate` | Explicitly run the portable orchestration skill |
| Codex | `$codavio-orchestrate` | Explicitly run the portable orchestration skill |

Codex reserves slash commands for its own interface. Installed workflows are skills, so
Codavio uses the platform-native `$codavio-orchestrate` mention there; `/skills` opens the Codex
skill selector. `$codavio` remains a thin compatibility launcher.

Install every supported harness after their CLIs are available:

```bash
node scripts/install.mjs all
```

The unified Node installer resolves all required executables, regenerates build outputs,
and then changes the selected harness. It is also the refresh path: rerunning it replaces the Pi
package and Codex plugin through their native installers, while OpenCode prunes obsolete agent,
command, skill, and recovery-plugin links only when their targets are proven to belong to this checkout or its
former `ai-dev-workflow` sibling. Unrelated files, backups, project `.ai/work/` state, and harness
caches are preserved. Pass `--force` only to apply the existing conflict-backup behavior for
current destinations.

## Canonical workflow sources

Canonical behavior is split by concern:

- `skills/codavio-*/SKILL.md` are Portable Agent Skill directories and define each role's
  procedure. The orchestration skill owns work-state references; `codavio-archive` owns
  documentation discovery and living-ADR maintenance guidance.
- `workflow/orchestrator.md` and `workflow/roles/*.md` are small persistent authority kernels:
  they enforce boundaries, load the assigned skill, and fail closed if it is unavailable.
- `workflow/guidance/*.md` contains shared code-quality, implementation, verification, and
  web-research guidance composed only into the native roles that need it.
- `workflow/manifest.json` declares the command, roles, supported harnesses, and exact
  `roleSkills` mapping. `workflow/capabilities.json` owns model and permission policy.

`scripts/generate.mjs` combines those canonical sources with frontmatter-only native
definitions under `adapters/`. It copies the portable skills and writes installable artifacts
only to ignored
`build/opencode`, `build/pi`, and `build/codex`, preserving OpenCode models and
permissions, Pi tools and permission policies, and Codex skill metadata without
embedding skill procedures into generated roles.

`templates/AGENTS.global.md` intentionally contains only universal behavioral
guidelines: start with the project README, think before coding, prefer simplicity, make surgical
changes, and work toward verifiable goals. Project decision discovery belongs to the workflow,
not the global template. Detailed workflow routing, architecture, permissions, implementation,
and verification policy stay in canonical coordinator, role, guidance, or harness-specific files rather
than leaking into every global session.

Only definitions and source metadata are tracked. Generated harness artifacts are
ignored, and the installer regenerates them before making changes. After editing
canonical sources or adapter frontmatter, regenerate and check them:

```bash
npm run generate
npm run generate:check
```

The generator uses only Node built-ins. A general template engine is not needed
because the adapters require composition and small harness-specific wrappers, not
arbitrary presentation logic.

## Persistent context

Durable cross-task decisions live in versioned ADRs. Follow an existing repository location;
otherwise use:

```text
.ai/adrs/<stable-topic>.md
```

Codavio uses **living ADRs**: one stable file per significant decision or tightly related concern,
updated in place as the approved decision changes. Each record states its scope, current choice,
context and rationale, relevant alternatives, consequences, and conditions for reconsideration.
Retain earlier rationale only when it explains the current choice; Git holds full revision history.
Compact overlap and merge or remove redundant guidance, without discarding a decision merely
because it is old. Respect existing immutable ADR conventions unless the user approves a change.

Search relevant README files, design docs, legacy memory, code comments, and available work items
for prior decisions even when a project has no ADRs. Distinguish approved choices from observed
implementation and inference; do not invent missing rationale. Discover records through their
titles and scope, read only those relevant to the task, and pass bounded decision context to
workers. Do not load the entire collection or Git history by default.

The archivist returns compact source-linked decision briefs when workers need prior context,
then maintains documentation from approved choices and implementation evidence. The designer
and analyst own product and technical reasoning; the coordinator routes existing approval and
records paths and evidence. The reviewer checks documentation against the final implementation,
and the shipper includes approved documentation in coherent commit groups. Ordinary changes need
no ADR, and documentation creates no separate approval gate or mandatory discovery pass.
Existing authorization can cover a decision change; otherwise material reversals need approval.

`MEMORY.md` is a legacy migration source only, not a destination for future decisions. Migrate
still-relevant choices, resolve conflicts, and remove it when requested. This repository's former
memory entries now live under [.ai/adrs/](.ai/adrs/); its remaining memory file is a removable
migration pointer. Applicable `AGENTS.md` files govern instructions when present; projects need
no `AGENTS.md` as a memory store. The global template contains only behavioral guidance.

The README is the default user-facing entry point and a shared project introduction. The
archivist creates it when missing and maintains concise getting-started, usage, and common-command
guidance using [README guidance](skills/codavio-archive/references/readme.md). Link deeper developer,
API, and maintenance documentation and keep development rationale in ADRs. Update affected
commands, examples, and behavior as part of delivery. The archivist loads
[living-ADR guidance](skills/codavio-archive/references/adrs.md) only for ADR maintenance or migration;
other workers receive relevant decisions instead of this procedure or the whole collection.
When `.ai/` is ignored, include only `.ai/adrs/` in version control; keep `.ai/work/` runtime state
ignored. No mandatory index or historical backfill is required.

The shared feature document for planned, parallel, or multi-session work is created before any
designer or analyst invocation:

```text
.ai/work/<work-id>.md
```

This one file combines the product brief, implementation plan, decisions and resolved edge
cases, and compact delivery progress. `work-state.md` is the coordinator's storage and recovery
reference, not another document the user or workers must produce. Designer and analyst skills
define their respective contributions; the coordinator preserves them and supplies workers only
the sections relevant to their assignments.

The work ID is a stable, human-readable feature slug such as `guest-checkout`, independent of the branch name. Metadata records its title, status, branch, current checkout path, and external lifecycle owner when available. Legacy `route` metadata remains valid but is not written for new work. Existing records that lack checkout metadata remain valid. Recorded paths provide resume context; a mismatch with the current checkout requires user resolution before dependent work. The file contains only the applicable leadership brief, discovery map, approved definition, durable implementation brief, delivery state, verification, review, acceptance, and shipping state. Formal task graphs and commit plans appear only when required. The coordinator keeps this file canonical and sends each worker only a minimal projection containing its task and relevant references. Compact sections are rewritten rather than appended as a transcript.

Multiple work items may coexist. Codavio resolves an explicit work ID first, then matching branch or worktree metadata among nonterminal items, then a sole nonterminal item; ambiguous candidates require selection. Terminal statuses are `completed` (requested endpoint without shipping), `shipped`, and `cancelled`; `paused` and `blocked` remain resumable. Finished items stay inspectable by ID but are not automatically selected as active. Existing `.ai/work/<branch-slug>.md` files remain recognized as legacy state and are never silently overwritten or renamed.

The workflow creates feature-named `.ai/work/` state on demand inside the current checkout, independent of branch naming. Global installation never creates runtime project state.

The work item's `## Delivery state` is also its progress ledger: one current row per task with
state, actual role/check evidence, and the next action. Update it before dispatch and after every
worker return or review/fix round. Recovery skips completed tasks whose evidence remains valid
and continues interrupted rounds; only invalidated work and gates reopen. See the
[delivery ledger contract](skills/codavio-orchestrate/references/work-state.md#delivery-ledger).

Clear localized changes usually need no work file. Git, verification evidence, and the PR remain the durable history.
If a bounded change grows into analysis or repeated uncertainty handoffs, persist its current
evidence before continuing. After every handoff, delivery state names the last actual role
invocation, evidence, unfinished gates, documentation/ADR disposition, and next role.

Portable checkpoints and reviewer gates are model-followed procedures. OpenCode permissions
restrict coordinator writes and shell commands; Pi's coordinator guard restricts shell commands.
Coordinator repository reads and Pi file edits still need instruction compliance. The Codex
adapter supplies role instructions and a resume/compaction recovery hook, not a runtime tool interceptor,
so it cannot mechanically
prevent the main session from exploring or implementing. Passing repository checks validates
generation and guard behavior; it does not prove a model follows every gate in a long conversation.

For prompt changes, compare representative transcripts against the previous version: routing,
unnecessary questions, scope growth, skipped checks, missing evidence, handoff count, and token
usage. Include review/plan-only completion, missing prerequisites, and compaction/resume cases.
Keep model and effort fixed for each comparison. These checks do not require an evaluation
framework; Promptfoo remains deferred. Static validation is not evidence of a model-quality gain.

## Workspaces

- Use the current checkout regardless of task size, risk, or session duration.
- Never create, switch, attach, or clean up worktrees automatically. Workspace changes require an explicit user request.
- For a requested change, use the harness or workspace manager when available. Without a manager, the coordinator may use direct Git worktree commands with visible approval; forced mutations remain blocked.
- For a requested new branch, use `type/short-description` by default, such as
  `feature/plan-approval` or `fix/resume-approval`. Reserve `hotfix/` for urgent production fixes.
- Parallel writers require design-independent tasks, explicit disjoint paths, and no repository-wide side effects; otherwise run them sequentially.
- Preserve unrelated user changes. Stop and report overlapping changes before dependent work.

## Commit messages

Use one focused commit per separately reviewable theme, in dependency order. Keep supporting
tests and docs with their change. The reviewer checks the grouping against the final diff.
The coordinator presents the ordered groups and exact subjects for shipping approval, and the
shipper uses the approved messages.

Commit subjects default to `type: summary`, with a short imperative summary and an optional
component such as `fix(recovery): restore approval state`. The default types are `feat`, `fix`,
`refactor`, `docs`, and `chore`. An urgent production fix uses `fix:` for the commit subject.

## Measuring token usage

OpenCode, Pi, and Codex track usage separately. For sessions billed through an API key,
a **local logging proxy** can measure token usage and API cost across harnesses.
For Codex sessions signed in with ChatGPT, use the account's usage dashboard to check
the included allowance.

- Run an OpenAI-compatible proxy locally (for example LiteLLM's proxy, or a minimal Node
  reverse proxy that forwards to the real API) and record `usage.prompt_tokens` and
  `usage.completion_tokens` from each response.
- Point each harness at the proxy by setting its OpenAI base URL to the proxy address
  (OpenCode/Pi/Codex all read the standard `OPENAI_BASE_URL` / provider base-URL
  setting).
- Attribute each request to a role or paired role group. Model plus reasoning identifies these
  groups (`gpt-6.2-astra`/`medium` → designer/analyst, `gpt-6.2-sol`/`medium` → orchestrator,
  `gpt-6.2-sol`/`high` → reviewer, `gpt-6.1-terra`/`medium` → builder,
  `gpt-6-luna`/`medium` → archivist, and
  `gpt-6-luna`/`low` → explorer/shipper). To compare analyst runs separately from designer
  runs, also record the role for each request.

This is intentionally out of the generated package: it is host configuration, not
workflow source. Use the breakdown to see whether cost concentrates in the reasoning
roles (designer/analyst), the review loop, or repeated context, and tune from there.

## Validation

```bash
npm run validate
```

Validation rebuilds ignored harness artifacts, checks their exact generated layout and
content, and exercises installer integrations against those build outputs.

## Status

Codavio supports OpenCode, Pi, and Codex. It stays deliberately small: canonical Markdown
and JSON sources, a Node.js generator and installer, and native artifacts for each
harness—without a daemon or hidden state machine.

## License

MIT
