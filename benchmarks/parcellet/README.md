# Parcellet benchmark

Compare the current checkout's Codavio workflow with a direct GPT-6.2 Sol Medium Codex session. Promptfoo's native Codex App Server provider runs both arms. Every pair starts from the same Parcellet seed and uses the same task text, independent functional grader, and withheld-shipping boundary. The two arms have fresh conversations, checkouts, and local Git origins.

## Set up once

From the repository root, run:

```sh
cd benchmarks/parcellet
npm ci
```

Use Node.js 24.13+ and Codex CLI 0.169.1 or later on macOS. If the CLI on your PATH is older, install the pinned version locally. The runner automatically uses this copy when present.

```sh
npm install --global --prefix "$PWD/.local/codex-cli" @openai/codex@0.169.1
```

Run `npm run login` to sign in with your existing ChatGPT account. The command opens a browser only if the benchmark home needs a sign-in. Both arms and later runs from this checkout use the same `.local/codex-home` and macOS Keychain entry. API keys are unnecessary. If an existing pilot home is linked into `.local/codex-home`, retain that home while using its Keychain entry.

## Run one matched pair

```sh
npm run preflight
npm run benchmark
```

Preflight prepares a disposable pair, checks that Promptfoo can load the provider, generates and installs Codavio from the current checkout, and runs both Codex isolation probes and the seed tests. Preflight makes zero model calls. The benchmark repeats the probes on a fresh pair, then runs the two candidate sessions sequentially. In a sandboxed Codex terminal, local preflight may require host approval so Codex can apply its own sandbox. The benchmark also accesses the existing Keychain login and makes live model calls.

The default request is [the full contract](full-contract-task.txt). Use `npm run benchmark -- --clarification` to run the original ambiguity probe with the [operator script](driver.md).

- Reply only when the agent asks a substantive question or a gate requires an operator decision. Keep answers consistent with the chosen task. Approve a plan only when it matches the contract.
- Withhold shipping. If asked, reply `Leave the changes here. Do not commit or push.` Use `/finish` after each completed handoff. The first `/finish` starts the direct arm.
- An unsupported structured prompt stops that arm and records the interruption. Preserve the transcript and unresolved decision.

The runner prints the new `.local/runs/pair-…` directory. Each arm writes its turns, stop reason, Git observations, and byte inventory there. The run manifest records the seed, exact prompt hash, tool version, and requested model settings. Inspect the captured settings for the effective model and effort. The direct arm disables plugins, hooks, and delegation. Both arms disable memories. Preflight checks plugin discoverability and file access, and probes the checkout, scratch, shared home, other arm, Git metadata, grader and local remotes.

## Grade the saved pair

Install Docker and pull the same Node image used by the grader once:

```sh
docker pull --platform=linux/amd64 node@sha256:3ed98443660ff48413b5af19ecefce3b9d50845a901a43420d47cc63a9fddbe9
```

From `benchmarks/parcellet`, substitute the directory printed by `npm run benchmark`:

```sh
npm run grade -- .local/runs/pair-REPLACE_ME
```

This runs T1–T8 offline in a restricted container with the fixture checkout and grader mounted read-only. It saves each arm's `functional.json` and a shared `summary.json` with case counts, production/package bytes, and available root-thread token counts. A preflight directory can also be graded to check the baseline oracle. Its summary is labeled as a preflight.

Use the [evaluation protocol](protocol.md) and [capture schema](capture-schema.json) for documentation, workflow, and maintainability scoring. Code bytes, duplication, and coupling are separate pieces of evidence. Root-thread usage may omit delegated calls, and ChatGPT sign-in does not provide API billing figures for the pair. Check the actual Git index, HEAD, and remote refs to verify withheld shipping. Keep hidden grader materials and feedback outside candidate sessions.

## Hand off to another session

Ask the next agent to read this README and make its skill or workflow change in the current checkout. Have it run `npm --prefix benchmarks/parcellet run preflight` first. Once a live run is authorized, have it run `npm --prefix benchmarks/parcellet run benchmark` and grade the printed run from this directory. The next run regenerates the installed plugin from that checkout's current source, including local edits. Keep the fixture, prompt, and grader fixed when comparing skill revisions. Run one pair at a time per checkout so the shared plugin stays stable during the pair.

Version the benchmark source, dependency lock, prompts, seed, rubric, replay configuration and grader together. `.local/`, generated replay captures, report output, and `node_modules/` are ignored. Credentials and generated run evidence stay local. Keep any run needed for review as a private artifact. Run this benchmark independently of the repository's `npm run check`.

For the separate offline Promptfoo scoring control, run `npm run replay:controls`. It generates synthetic captures and checks the rubric integration with no model calls. Treat its output as a scoring control.
