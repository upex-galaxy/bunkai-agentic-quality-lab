# BK-439: Deployment smoke plan

- Reuse the `ui` fixture, its `UiBase` URL builder, and the anonymous-context pattern from `TraceabilityPage.expectAnonymousRedirectToLogin`. That existing method follows redirects and is tied to Traceability, so keep its behavior unchanged.
- Add one `AtcLibraryPage` ATC for BK-1443 and one smoke spec under `tests/e2e/atcs/`. Register the page in `UiFixture`. Use the deployment URL from the existing config, an explicitly empty browser context, and its request client with redirects disabled. Assert status, origin, path and decoded `next` for both routes, then close the context in `finally`.
- Test data: no discover, modify or generate steps. No credentials are used by the smoke's anonymous context. The existing smoke project may still run its framework setup.
- Verify: targeted Playwright test against staging, type check, lint, and KATA manifest check. Review the diff independently per the automation skill before any merge.
- Before code: receive approval for this plan and transition BK-1443 from Candidate to In Automation in Jira with `start automation`. RTP membership remains a separate Xray permission issue.
