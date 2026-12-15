# ADR-0018 — Opt-in parallel API lane, exclusive visual lane and offline OpenAPI 3.1 contract validator

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** project owner: approved the framework plan in chat on 2026-12-15 (option "Aprobado, ejecutá"), scoping the parallel lane to the API read-only allowlist and deferring the E2E read-only lane
- **Tags:** parallelization, isolation, visual-regression, openapi, contract-validation, framework-development
- **Supersedes:** —
- **Superseded by:** —

---

## Context

Mutating test lanes share mutable staging data (workspaces, projects, modules, bugs, Tests, PATs, sessions, Runs and story edits), so the default Playwright configuration keeps `fullyParallel: false` and `workers: 1` to avoid cross-test interference. That serial default also slows genuinely read-only integration specs that only GET stable fixtures. Separately, `tests/e2e/` has no visual-regression lane, and any spec placed under `tests/e2e/visual/**` would be collected by the existing `e2e`, `smoke-ui` and `quarantine-ui` projects, inheriting `ui-setup` and authenticated storage state. Finally, `api/openapi.json` declares OpenAPI `3.1.0` with JSON Schema 2020-12 semantics, while the project declares neither `ajv` nor `ajv-formats`; only transitive `ajv@6` (from ESLint) and `@redocly/ajv` exist in `node_modules`, and neither is a supported project dependency for 2020-12 validation.

## Decision

We keep `fullyParallel: false` and `workers: 1` as the default for all mutating test lanes, and move speed and contract confidence into explicitly selected, non-overlapping Playwright projects. `parallel-api` runs only the allowlisted read-only integration specs with `fullyParallel: true` and a `--workers` override via `test:parallel`; `visual` owns only `tests/e2e/visual/**` with public unauthenticated state and project-owned screenshot settings via `test:visual`, while existing UI projects exclude that folder. A pure `tests/utils/openapiContract.ts` utility backed by direct `ajv@^8` and `ajv-formats` devDependencies validates `{method, path, status, body}` responses against the local OpenAPI 3.1 / JSON Schema 2020-12 document and is consumed by offline Bun unit tests, leaving KATA fixtures, `kata-manifest.json`, the generated OpenAPI type pipeline and all FORBIDDEN spec paths untouched. Visual specs and baselines remain a `/test-automation` follow-up.

## Consequences

- **Positive:** read-only integration specs can run in parallel through an explicit allowlist project without loosening the serial default for mutating lanes; the `visual` project owns its specs, viewport, screenshot settings and unauthenticated state exclusively; OpenAPI response validation runs offline and deterministically on a declared Ajv 2020-12 dependency with format coverage; KATA fixtures, `kata-manifest.json` and generated OpenAPI types stay unchanged.
- **Negative / trade-offs:** a dedicated `parallel-api` project and `visual` project add configuration surface, and every future UI project matching `**/e2e/**/*.test.ts` must also exclude `**/e2e/visual/**` or it will re-collect visual specs. Adding `ajv@^8` and `ajv-formats` changes the dependency graph; future OpenAPI 3.1 keywords beyond those exercised by the unit tests (for example `prefixItems`, `$dynamicRef` or unevaluated keywords) would need coverage. `api/openapi.json` is a gitignored local cache, so a clean clone or CI without it cannot load the default document until `bun run api:sync` populates it.
- **Neutral / follow-ups:** `parallel-api` is opt-in (`test:parallel`), runs only the read-only allowlist and is never a release gate; changes to allowlisted specs must be reviewed as contract changes. `visual` uses `--pass-with-no-tests` while `tests/e2e/visual/` is empty; `/test-automation` authors the visual specs and commits baselines in a follow-up. The read-only E2E candidate list is preserved for a possible later framework change. Live suites still require the live environment, credentials and auth state; the offline verifier matrix is the acceptance evidence for this change.

## Alternatives considered

- **CLI-only parallel selection (`--workers=N` plus grep/testMatch filters in a script).** Rejected: no durable project boundary, a missing or mistyped filter silently runs mutating specs concurrently, shared tags such as `@regression` and `@critical` cross mutating specs, and `fullyParallel` is per project.
- **Visual assertions inside the `e2e` lane.** Rejected: `e2e` depends on `ui-setup`, embeds an authenticated session, is filtered by `@critical`/`@quarantine`, and would make visual baselines part of the ordinary UI regression lane instead of an exclusive lane.
- **Reusing transitive `ajv@6` (or `@redocly/ajv`).** Rejected: `ajv@6` is not a declared dependency and validates draft-07-era schemas rather than JSON Schema 2020-12, silently weakening or rejecting 2020-12 constructs; `@redocly/ajv` is owned by `@redocly/openapi-core`, not a supported project dependency.
- **Exposing the validator as an `ApiFixture` method.** Rejected for this change: a new fixture API requires the matching fixture file, an updated `kata-manifest.json` (FORBIDDEN generated artifact) and a consumer spec under FORBIDDEN `tests/e2e/` or `tests/integration/`, and would couple an agnostic schema check to `APIRequestContext`/Playwright lifecycle.
- **Hand-rolled recursive schema checker.** Rejected: it would reimplement 2020-12, `$ref`, composition and format semantics against a document that already uses substantial vocabulary; a maintained validator is safer.

## References

- Approved framework plan: `.session/framework-development/saga2-defense-gaps/plan.md` (local, gitignored), §"Chosen approach" and §"5. ADR decision".
- KATA invariants: `.agents/skills/framework-development/references/kata-invariants.md` §10.
- OpenAPI document: `api/openapi.json` (gitignored local cache) and `scripts/sync-openapi.ts`.
- `.context/ADR/README.md`
