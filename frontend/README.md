# LaunchSpan Console

React and TypeScript console for the LaunchSpan control plane. It provides a project and environment workspace, resource Canvas, service configuration, pipeline runs, release history, observability, and infrastructure plan review.

## Run locally

Use Node 20.19 or later in the Node 20 series, or Node 22.12 or later.

```sh
npm ci
npm run dev
npm run build
```

Run these commands from `console/frontend/`. With GNU Make, `make install`, `make run`, and `make build` run the corresponding npm scripts. `make run` serves the console at `http://127.0.0.1:5173/`. Set `PORT` on the command line to use another local port.

In WSL, use Linux Node and npm to install and run dependencies together. A project-local toolchain in `.local/bin/` takes precedence when using Make.

Local development opens a labelled demo workspace when an API origin is absent. Demo requests use the same API client and exercise local fixtures with a fixed demo account.

## Test

Install Chromium once after installing npm dependencies, then run the browser suite from `console/frontend/`.

```sh
npx playwright install chromium
npm test
```

Use `npm run test:components` for shared component behavior and `npm run test:features` for the Console workflows. The suite starts an isolated Vite server on port `4177` in demo mode. It exercises access management, service configuration, deployments, rollbacks, previews, plans, and observability using fresh browser contexts. Use `npx playwright show-report` to inspect test failures and traces.

[Console CI](../.github/workflows/ci.yml) runs the build and both test suites on push and pull request. GitHub Actions installs Chromium and its Linux dependencies and uploads the Playwright report on failure. [Playwright CI documentation](https://playwright.dev/docs/ci)

## Connect the API

Copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL` to the backend origin, for example `http://localhost:8000`. The path prefix `/v1` is part of the client calls. A production build uses same-origin API requests when an API origin is absent. Set `VITE_DEMO_MODE=true` to build a standalone demo, or `VITE_DEMO_MODE=false` to use same-origin API mode during development.

The console sends session cookies with API and SSE requests. For separate origins, the backend needs a credentialed CORS policy for the frontend origin and permission to send `Idempotency-Key` and `Last-Event-ID`. A 401 shows a sign-in state. If the deployment has an external sign-in entrypoint, configure `VITE_SIGN_IN_URL`.

Endpoint paths, plan payloads and behavior follow the [LaunchSpan API contract](../../platform/specs/contracts/api.md). The client uses `{items, next_cursor}` for paginated collections, with support for plain arrays for simple lists. The TypeScript interfaces document the working JSON shapes for routes whose payloads are described in prose. An integration with the real server should reconcile those shapes against its OpenAPI schema.

## Permissions and locales

The UI reads effective `capabilities` from organization and project responses. The backend combines permissions from membership, groups and policy and authorizes each request. Role names are display labels. Member actions and grantable group permissions use options returned by the API. The group and project access screens run against demo fixtures locally and use the group routes in the console contract when an API origin is configured.

UI labels live in `src/locales/en.json` and `src/locales/vi.json`. Add another locale catalog using the same keys to expose it in the language selector. The console chooses an available browser locale and remembers the user’s selection. Service names, logs, configuration, and build detection evidence come from the API. Application and pipeline specs preserve repository-specific providers, commands, and variables.

## Navigate the workspace

The workspace opens to the organization’s projects. Use Members and Groups for organization administration and Manage access on a project card for its group permissions and direct grants. Open project enters the app workspace, which has its own Project and Environment selectors. Back to workspace returns to the organization’s projects. The selected scope appears in the URL. Reopening a project during the same visit restores its last environment, and unapplied Canvas drafts stay with their environment.

Open Logs and Metrics directly from the sidebar. The bottom Logs drawer follows the active environment or the service or run that opened it. The full Logs view adds a time filter. Metrics charts appear for signals returned by the API.

From Services, select an authorized GitHub repository, register a service, and open its repository, runtime, and pipeline settings. Variables are scoped to the selected service and environment and saved as an application revision. Run a pipeline to roll out that revision. Run, release, operation, and full log details link to their related records. The browser Back and Forward buttons restore the selected scope and view.

Platform health is shown for accounts with the `platform.health.read` capability on their identity. It uses the detailed health endpoint independently of project access.
