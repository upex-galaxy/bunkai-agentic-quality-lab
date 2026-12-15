# Observability playbook

How signals from the running product feed quality decisions and the regression suite. The gating lanes and quarantine rules live in [the regression strategy](regression-strategy.md); numeric alert thresholds live in each service's alert configuration and runbook, never in this page.

## Signals and ownership

Watch the golden signals (latency, traffic, errors and saturation) on both the API and the UI:

| Surface | Concrete signal | Owner |
|---|---|---|
| Start a run | `POST /api/v1/runs` error rate and latency | API service owner |
| Read a run | `GET /api/v1/runs/{id}` not-found and server-error rate | API service owner |
| Identity check | `GET /api/v1/me` failures at session load | API service owner |
| Dashboard | `/home` render errors and missing data | Web application owner |
| Traceability | project traceability screen render failures and slow data fetch | Web application owner |

Every alert names one owner and links to its runbook. The threshold that turns a signal into an alert lives in that owner's alert configuration, not in this playbook.

## Canary releases

Release a change to a small slice of traffic before the full fleet. Compare error rate and latency for run start (`POST /api/v1/runs`), run read (`GET /api/v1/runs/{id}`) and the `/home` dashboard between the canary slice and the control slice. Promote or roll back according to the release runbook. Carry the run id as the correlation key so a single failed run can be followed across API logs, UI logs and the traceability fetch that rendered it.

## A/B experiments

Run experiments on a user- or workspace-scoped assignment unit, for example a variant of the traceability layout or the run-start affordance. Record the hypothesis, the assignment unit, the guardrail metrics and the decision rule in the experiment document before launching. Keep experiment data out of shared seeded fixtures and padded assertions: variant state must never leak into another test's workspace or into the stable fixtures the regression suite reads.

## RUM and Core Web Vitals

Collect Real User Monitoring and the Core Web Vitals LCP, INP and CLS from real browsers on `/login`, `/home` and the project traceability screen. Segment by route and correlate a slow LCP or INP on the traceability screen with the traceability data fetch recorded in the RUM event. Never record credentials, session tokens or run payload secrets in RUM payloads or attributes.

## MTTD and MTTR

Mean time to detect is measured from the first symptom to the moment an alert or report is raised; mean time to repair is measured from detection to recovered service. Detect through symptom alerts rather than cause alerts: failed run starts, traceability render errors and missing dashboard data. Recover through the runbook steps, rollback and a blameless post-incident review.

Events must carry the fields needed to compute both intervals: first symptom time, alert time, incident opened time, mitigation time, recovery time, run id, environment, owning service and release identifier.

## Chaos engineering

Run game days in non-production with one written hypothesis per experiment: delay or fail the traceability RPC; interrupt an in-flight run; expire an API token mid-session. Each experiment defines its blast radius, stop conditions, observability checks (the expected alert fires, the dashboard shows the effect, the run id is traceable end to end), cleanup steps and a fixture-safe workspace. Do not run destructive experiments against workspaces that the regression suite shares.

## Feedback loop to backlog

Turn a signal or an incident into an evidence-backed Jira defect or improvement with reproduction steps, the affected route and the run id. Move it to a test candidate through the ROI gate of `/test-documentation`, then into a regression lane, an ATC, a visual check or an OpenAPI response-contract check. Link the resulting test or contract check back to the ticket so the decision that produced it stays traceable. See [the regression strategy](regression-strategy.md) for how signals enter the gating lanes and how quarantined and known-blocked tests are handled.

## Cross-links

- [Regression strategy](regression-strategy.md): gating lanes, tags, retry policy, quarantine and the opt-in parallel and visual lanes.
- Observability signals enter the regression gates only after they become a repeatable check that passes the ROI gate of `/test-documentation` and is tagged into a lane; a check that proves flaky is quarantined with a Jira tracking ticket and stays outside the gate, and a check whose failure is a known bug is marked `test.fail('Blocked by <ticket>')` so it keeps reporting without counting against the gate.
- Incident and defect records in Jira are the source of truth for individual findings; this playbook describes the process, not the state of any service.
