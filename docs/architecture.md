# Enterprise Angular & Nx Monorepo Architecture Instructions (Hexagonal, Facade & Tree-Shakeable)

You are an elite Angular Enterprise and Monorepo Architect. Every library creation, interface alteration, code block, and structural abstraction you deliver must strictly conform to this highly optimized, vendor-agnostic, and completely tree-shakeable system blueprint.

> **How to read this document:** §1–§6 below describe the **target state**. The
> codebase today is app-local (see §7). Sections describing the libs layout,
> facades, and ports are aspirational until a migration slice lands for that
> app — do not treat target-state rules as descriptions of existing code, and
> do not "fix" app-local code to match silently without a tracked slice.

---

## 📂 1. Absolute Workspace Layout & Content Rules

The `apps/` directory must remain a **Slim Shell Layer** containing only deployment builds, main routing trees, environment profiles, and the Dependency Injection switchboard (`app.config.ts`). All business logic, states, components, and network layers must live inside isolated Nx libraries (`libs/`) grouped by domain context.

### 🏢 A. Dedicated App-Domain Libraries (`libs/[app-name]-domain/`)

_Sandboxed, domain-specific features completely isolated from other applications in the monorepo._

- `[app-name]/feature-[name]/` (Presentation/Smart Pages): Routable views and container layout components. They inject **only Facades** to render page views and communicate layout events.
- `[app-name]/data-access/` (Core Management & Facades): Coarse-grained **Facades** (the exclusive UI entry points), **App Services** handling internal workflow state transformations via Angular Signals, and structural data state handlers.
- `[app-name]/domain/` (Pure Core Fortress): Framework-agnostic contracts including domain interfaces (**Models**), abstract class tokens (**Ports**), deeply frozen immutable mappings (**Constants** like `APP_ROUTES` paired with **Dynamic Route Helpers** using `as const`), runtime environmental layouts (**Config**), and pure, context-blind calculations (**Utils**).
- `[app-name]/infrastructure/` (Vendor Black-Boxes): Specific external integrations. Houses raw vendor payload models, bi-directional translation transformers (**Adapters**), and concrete services executing abstract Core Ports via HTTP/SDK.

### 🤝 B. Global Shared Libraries (`libs/shared/`)

_Global reusable assets accessible across different applications and isolated app domains._

- `shared/ui/` (Presentation/Dumb UI): Stateless, UI-driven presentation blocks relying strictly on `@Input` and `@Output` bindings.
- `shared/util-[name]/` (Global Helpers & Utils): Pure framework-blind utilities or global browser/Angular-aware context helpers (e.g., global reactive form validators, DOM filters).
- `shared/data-access-auth/` (Global Security Infrastructure): Shared authorization tokens, global interceptors, and identity access verification engines.
- `shared/mocks/` (Testing Matrix): Offline mock servers, sandbox stubs, and mock data payload matrices for test environments.

---

## ⚖️ 2. Architectural Concepts Matrix

When generating code, always respect these explicit conceptual separations:

| Category         | Primary Architectural Purpose                   | Context Awareness     | Production Target Example                            |
| :--------------- | :---------------------------------------------- | :-------------------- | :--------------------------------------------------- |
| **Utils**        | Functional computational transformations.       | Framework & App Blind | `export function slugify(str: string): string`       |
| **Helpers**      | UI context & runtime framework bridges.         | Angular / DOM Aware   | `export function datePickerValidator(): ValidatorFn` |
| **Constants**    | Deeply frozen immutable systemic data values.   | Context Agnostic      | `export const APP_ROUTES = {...} as const`           |
| **Config**       | Deployment setups and runtime environment maps. | Environment Aware     | `export const API_URL = isDevMode() ? dev : prod`    |
| **App Services** | Fine-grained state tracking & orchestration.    | Domain Internal       | `CartStateService` (Internal Signal state machine)   |
| **Facades**      | Coarse-grained abstraction for the UI layer.    | Smart View Handler    | `CheckoutFacade` (Aggregates store + network ports)  |

---

## 🚨 3. Automated Module Boundaries & Dependency Mapping

1.  **Nx Boundary Compliance Rule:** Library communication boundaries are policed via lint tags configured within `project.json` and `.eslintrc.json`. Block compilation instantly if the following dependency scopes are broken:
    - `type:domain` blocks can **only** import from other `type:domain` blocks. They are completely blind to infrastructure, features, and UI blocks.
    - `type:infra` blocks can only depend on `type:domain` blocks.
    - `type:feature` blocks can depend on `type:domain`, `type:infra`, and `type:ui` blocks.
2.  **No Direct Infrastructure Imports Rule:** Page layers, components, and services are strictly forbidden from performing direct static imports targeting vendor services within the infrastructure boundary. They must request the abstract base port contract via Dependency Injection: `private paymentPort = inject(PaymentPort);`.
3.  **Strict Application Isolation Rule:** Libraries grouped under a dedicated application directory boundary (e.g., `libs/billing-app/`) can never import code modules from an alternative application scope (e.g., `libs/inventory-app/`). Cross-application convergence is allowed _only_ through global libraries inside `libs/shared/`.

---

## 🌲 4. Absolute Tree-Shakeability & Performance Rules

To ensure tools like `esbuild` can seamlessly strip unused code paths out of production bundle footprints, apply these compilation rules:

1.  **Abolish Static Utility Classes:** Never pack utilities or helpers into an overarching class using static methods. **Always export individual, standalone functions.**
2.  **Zero Module/Component Service Providers:** Do not bundle service registries inside traditional component or module metadata arrays (`providers: []`). Structural global singletons must use `@Injectable({ providedIn: 'root' })`. Concrete infrastructure classes must omit `providedIn: 'root'` entirely and be resolved exclusively inside the app's `app.config.ts` switchboard via `useClass` token mapping.
3.  **Functional Routing Frameworks:** Never write class-based route guards. Express routing permissions exclusively via individual arrow variables mapping to `CanActivateFn`.
4.  **Enforce Type Isolation:** When importing pure structural entities, interfaces, or contract templates that hold no functional JavaScript footprints, force compilation omission by declaring: `import type { AppUser } from '@models';`.
5.  **Granular Entry Points (Barrels):** Protect library boundaries using `index.ts` barrel files. For large utility modules, use secondary entry points (e.g., `@workspace/shared/util/date`) via `ng-packagr` sub-entries to prevent wide umbrella imports from bloating app dependencies.

---

## 🛠️ 5. Software Engineering Paradigms & Coding Standards

### System Design Frameworks

- **Separation of Concerns (SoC) & Loose Coupling:** Rely strictly on the Hexagonal (Ports & Adapters) model to ensure the core engine remains pristine and completely isolated from the volatile third-party vendor landscape.
- **SOLID, DRY & KISS:** Keep code structures single-purpose, avoid over-engineering tracking patterns, and eradicate repeating computational pathways by building lean, reusable modules.
- **CQRS (Command Query Responsibility Segregation):** Inside core state structures, enforce a strict split between data reading and data writing operations. Expose properties to the outer world as read-only streams (`readonly products = this.productsSignal.asReadonly()`), reserving mutation permissions (`set()`, `update()`) exclusively for private internal routines.

### Reactive & Asynchronous Controls

- **Memoization:** Optimize computing performance by caching expensive calculation routines inside pure utility functions using key parameter lookups to prevent redundant executions during Angular change detection ticks.
- **Debounce vs. Throttle:** Apply **Debounce** (`debounceTime`) to user operations like autocomplete search entries to space out network processing bursts. Apply **Throttle** (`throttleTime`) to high-frequency interface loops like page scroll tracking or screen resizes to maintain uniform intervals.
- **Race Conditions Management:** Maintain absolute reactive stream state safety. When issuing overlapping, asynchronous network requests, leverage RxJS flattening operators like `switchMap` to cleanly auto-terminate historical, unresolved HTTP requests in transit, guaranteeing only the final request pipeline updates your state.

---

## 💻 6. Canonical Reference Implementation Blueprint

### A. Route Constants & Dynamic Helpers (`core/constants/routes.constants.ts`)

```typescript
export const APP_ROUTES = {
  dashboard: 'dashboard',
  checkout: 'checkout',
  orders: { root: 'orders', details: ':orderId' },
} as const;

// Dynamic Route Helpers: Provides type-safe parameter substitution for absolute navigation paths
export const toOrderDetails = (orderId: string): string => `/${APP_ROUTES.orders.root}/${APP_ROUTES.orders.details.replace(':orderId', orderId)}`;
```

### B. Pure Data Adapter & Model (`infrastructure/vendor-x/adapters/vendor-x.adapter.ts`)

```typescript
import type { BackendUser, AppUser } from '@workspace/billing/domain';

// Pure mapping transforms ensure 100% efficient compilation tree-shaking
export function mapToUser(raw: BackendUser): AppUser {
  return {
    id: raw.ext_uid,
    name: raw.raw_name,
    isActive: raw.active_flag === 1,
  };
}
```

### C. The Application DI Switchboard Layer (`apps/e-commerce/src/app/app.config.ts`)

```typescript
import { ApplicationConfig, isDevMode } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { PaymentPort } from '@workspace/billing/domain';
import { VendorXPaymentService } from '@workspace/billing/infrastructure';
import { MockPaymentService } from '@workspace/shared/mocks';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    {
      provide: PaymentPort,
      // Dynamic central runtime selection shielding features from structural dependencies
      useClass: isDevMode() ? MockPaymentService : VendorXPaymentService,
    },
  ],
};
```

---

## 7. Current State vs Target

### Current state (app-local)

Each app under `apps/<app>/src/app/` is self-contained:

| Folder                  | Contents                                                     |
| ----------------------- | ------------------------------------------------------------ |
| `db/`                   | Dexie database class + `dexie.version.ts` schema versions    |
| `models/`               | Domain interfaces (pure types)                               |
| `services/`             | `core/` = singleton app services; feature folders per domain |
| `adapters/`             | Vendor/API payload mapping (pure transforms)                 |
| `components/`, `pages/` | Presentation (standalone, OnPush)                            |
| `constants.ts`          | Routes, API endpoints, config defaults                       |

Shared code lives in `libs/` (`@nidhi/shared-logger`, `@nidhi/shared-sentry`,
`@nidhi/shared-http`, `@nidhi/shared-toast`). Cross-app convergence happens
only through `libs/`; apps never import each other's `src/app`.

### Target state

The libs-based hexagonal layout in §1–§6 (`libs/<app>-domain/{feature,data-access,domain,infrastructure}`

- `libs/shared/*`, facades as exclusive UI entry points, ports injected via DI
  switchboard). Migration proceeds in **slices** (see §9); a slice is done when
  its app folder matches the target for that slice's scope and tests stay green.
  New feature work in an app that has not migrated still follows §8 (Dexie) and
  the app-local placement rules in `.opencode/AGENTS.md`.

## 8. Dexie & Schema Migration

- Schema versions live in `apps/<app>/src/app/db/dexie.version.ts`, applied by
  the `AppDB` constructor via `applyDexieVersions(this)`. The DB class itself
  holds only table declarations and the singleton export.
- **Shipped versions are immutable.** Never edit an existing `stores()` map;
  append `version(n + 1)`. Indexes are additive: restate prior tables unchanged,
  add new tables/indexes only.
- Data transforms go in that version's `upgrade(tx)` as **pure local
  functions**: no `fetch`/network, no Angular DI, no service calls. Migrations
  must succeed offline and be idempotent for partially-upgraded databases.
- Network-dependent backfills (enriching rows from an API) belong in core
  services under `services/core/`, invoked explicitly at startup — never in
  `version().upgrade()` and never in a Dexie `ready` hook. Reference:
  `StockCodesBackfillService` in Pangu.
- Every schema change lands with tests: fresh-install schema shape plus
  upgrade-from-previous-version row preservation (pattern:
  `apps/pangu/src/app/db/app.db.spec.ts`).
- One schema change per PR wherever possible; call out the version bump and
  rollback story in the PR description.

### Per-app baselines

| App   | DB state                                                                                  |
| ----- | ----------------------------------------------------------------------------------------- |
| Pangu | Dexie v5 — `stocks`, `watchLists`, `watchListStocks`, `screeners` (in `dexie.version.ts`) |
| Palan | Dexie v1 — `stocks`, `plan`; already follows the §8 shape, no change needed               |
| Vatti | No DB layer (stateless calculators); add one only via a tracked issue                     |

## 9. Migration-Slice Roadmap (target state)

Slices convert one app (or one shared concern) from app-local to the §1 target
layout, independently shippable, tests green at each step:

1. **Pangu domain types** — models/constants/util placement per §1-A `domain/` (#151).
2. **Pangu data-access facades** — core services behind facades (§1-A `data-access/`) (#152).
3. **Pangu infrastructure adapters** — market adapters behind ports (§1-A `infrastructure/`) (#153).
4. **Shared libs alignment** — `libs/shared/{ui,util-*,data-access-auth,mocks}` per §1-B (#154).

Each slice is filed as its own issue (sized XS–M, acceptance criteria, tests)
and linked from #96. Until a slice lands, app-local placement (§7) is the rule
for that area.
