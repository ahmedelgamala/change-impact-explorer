# Change Impact Explorer

Trace which applications a planned service change can affect and give each verification team the dependency path behind its check.

## Run locally

Use Node.js 22.13 or later and pnpm 11.25.0. From this directory:

```powershell
pnpm install --frozen-lockfile --ignore-scripts
node server.cjs
```

Open http://127.0.0.1:8742. The local server binds to loopback. If the port is occupied, set `$env:IMPACT_PORT = '8743'` before launch. Initial dependency installation needs npm registry access. The app itself uses no cloud services, API keys, or runtime network calls beyond localhost.

On the review laptop, dependencies are already installed and `node server.cjs` is sufficient. The bundled Codex Node runtime includes pnpm if it is missing from the shell. The full project uses the official Relate JavaScript SDK at 1.2.0, pinned with integrity hashes in the lockfile. Windows x64 was tested.

## Try a change

- **Rotate signing keys.** Find two direct and two indirect application impacts. Dispatch Portal has two equally short routes. Reporting Studio is three hops away. The rollout owner is Identity Platform.
- **Update the API Gateway.** Find two direct impacts. Support Console still uses Identity Service and does not consume the gateway.
- **Upgrade the Archive Worker.** Find zero application impacts. Data Operations still owns the service-level check.
- Open the **Relate query** disclosure to see the actual Cypher, bound parameter, and returned route rows for any scenario.

## How Relate does the work

Relate runs in-process with a persistent, single-file graph at `data/change-impact.rl`. On first launch it creates and checkpoints a synthetic fixture. Subsequent launches reopen it. The single file gives judges a concrete store they can inspect and a deterministic seed if they start with a clean checkout.

The graph models `:Application`, `:Service`, and `:Team`. A directed `DEPENDS_ON` edge runs from consumer to dependency. `OWNED_BY` connects the changed service and affected applications to the teams responsible for their checks. The parameterized Cypher traverses directed paths to the selected service, excludes paths that revisit nodes, and returns distinct route rows with ownership. The application groups these rows and classifies each application by its minimum hop count. The five-hop cap covers this synthetic topology. Expanding the cap would expand the work on denser graphs.

## Verify

```powershell
node --test
```

The suite uses real Relate queries behind the same HTTP server factory used by the interface. To inspect the persisted graph, stop the running app with Ctrl+C and run:

```powershell
node inspect.cjs identity
node inspect.cjs archive
```

The inspector opens the same store read-only and prints the application list and query evidence.

## Tools and data

The project uses Node.js, the official Relate SDK and its native platform package, and browser HTML, CSS, and JavaScript. Codex helped author and test the project. The app has no runtime AI model or paid dependency. All system names, topology, teams, and planned changes are synthetic.
