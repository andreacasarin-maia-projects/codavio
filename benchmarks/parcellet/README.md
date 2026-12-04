# Parcellet benchmark

Compare Codavio with direct Codex on the same [Parcellet task](full-contract-task.txt). Both arms start from clean, isolated checkouts and leave their changes unstaged.

## Set up

On macOS, use Node.js 24.13+ and Codex CLI 0.169.1 or later. Start Docker, then run these commands from the repository root:

```sh
cd benchmarks/parcellet
npm ci
npm run login
docker pull --platform=linux/amd64 node@sha256:3ed98443660ff48413b5af19ecefce3b9d50845a901a43420d47cc63a9fddbe9
```

If your Codex CLI is older, install the pinned local copy before signing in:

```sh
npm install --global --prefix "$PWD/.local/codex-cli" @openai/codex@0.169.1
```

## Run and view

From `benchmarks/parcellet`:

```sh
promptfoo eval
promptfoo view
```

If Promptfoo is installed only in this project, use `npm exec -- promptfoo eval` and `npm exec -- promptfoo view`. For a check without model calls, run `npm run preflight`.

Open [the local dashboard](http://localhost:15500) to compare the functional checks and token usage. The evaluation prints the directory under `.local/runs/` containing each checkout, its Git evidence, and the grader report.
