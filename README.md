# FirstRun

[![FirstRun tests](https://github.com/Sandeep2229/FirstRun/actions/workflows/test.yml/badge.svg)](https://github.com/Sandeep2229/FirstRun/actions/workflows/test.yml)

**Does your README actually get a new developer to a running app?**

FirstRun compares npm setup instructions with your package scripts. When a startup command has one obvious replacement, it can try both versions in separate disposable containers and check the HTTP response.

[Example failure](demo/README.md) · [Instruction parser](inspect.js) · [Container probe](runner.cjs) · [Regression tests](tests.js)

## 30-second demo

The [example README](demo/README.md) says `npm run dev`, but [package.json](demo/package.json) only defines `start`. FirstRun tries the original and suggested commands in separate Docker containers and checks `/health`.

```text
$ node cli.js check demo --verify
FirstRun  /  README.md
  L5  npm install
  L6  npm run dev
FAIL  L6  Missing npm script: dev
TRY   npm run start
FAIL  original  No successful HTTP response at 3000/health
PASS  repair  HTTP 2xx
```

The suggested command starts the app, and the health endpoint responds successfully. FirstRun leaves the README untouched and exits with code 1 until the documented command is fixed.

### Try it locally

With Node.js 22 or later and Docker running:

```sh
git clone https://github.com/Sandeep2229/FirstRun.git
cd FirstRun
docker pull node:22-alpine
node cli.js check demo --verify
```

Change `npm run dev` to `npm run start` in `demo/README.md` and rerun the check. The original instructions now pass and FirstRun exits with code 0.

## Check your project

```sh
node cli.js check ../my-app
node cli.js check ../my-app --json
node cli.js check ../my-app --verify --network
```

| Mode | Behavior |
| --- | --- |
| Default | Reads README.md and package.json. Runs no project commands. |
| --json | Prints the plan, line numbers, findings and any runtime results as JSON. |
| --verify | Executes supported steps in Docker with networking disabled. |
| --verify --network | Enables container networking for dependencies. Use only with trusted projects. |

Exit codes are 0 for passing the requested checks, 1 for findings or failed verification, and 2 for invalid input or a CLI error.

## Scope of v0.1

FirstRun checks the first Quick Start, Getting Started, Local Setup or Installation section. It reads plain, sh, bash, shell and console fences. Put one command per line. Supported commands are `npm install`, `npm i`, `npm ci`, `npm start` and `npm run NAME`. Unsupported steps block execution.

The last command should start a single HTTP service. Include a URL like `http://localhost:3000/health` in the section outside code blocks. The default is port 3000 and path /. The probe expects a 2xx response within roughly 10 seconds for a responsive local server. A successful probe does not validate application behavior beyond that endpoint.

The only automated suggestion is a missing dev, start or serve script with exactly one available alternative from that set. No AI service or account is required. Multi-service stacks, arbitrary shell, environment provisioning and browser testing are out of scope.

## Execution boundaries

Use verification only on code and dependencies you trust. npm can run arbitrary lifecycle scripts. Docker is not a security boundary for hostile code. FirstRun uses an unprivileged container, a read-only root filesystem, a temporary working directory, resource limits and no host mounts. Network mode allows outbound connections. The Docker image itself may require a download.

The snapshot includes JS, TS, JSON, HTML, CSS, Markdown and SVG source files, up to 10 MB and 2,000 files. Hidden paths, symlinks, node_modules, build, dist and coverage are skipped. Other files, including JSON, can contain sensitive information. Inspect your project before verification. Missing assets or dependencies can cause failures.

## Contribute

Run `npm test` for local checks or `FIRSTRUN_DOCKER=1 npm test` for the full suite. For a parser bug, include a minimal README section, the relevant scripts and the expected result. Please remove credentials and private project data.

[MIT license](LICENSE)

## Architecture at a glance

```mermaid
flowchart TD
    A["Read setup instructions"] --> B["Run original and proposed commands in separate containers"] --> C["Check HTTP response"]
```
