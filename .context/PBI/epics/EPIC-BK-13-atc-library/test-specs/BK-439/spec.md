# BK-439: ATC Library access

| Case | Preconditions | Action | Expected |
| --- | --- | --- | --- |
| BK-1443 / TC22 | Visitor has no authenticated browser state. | Request the ATC Library and inspect the initial response. | HTTP 307, same-origin Location at /login, and decoded next parameter /atcs. |
| BK-1443 control | Same anonymous context. | Request /projects and inspect the initial response. | HTTP 307, same-origin Location at /login, and decoded next parameter /projects. |

Source: signed Jira Test BK-1443, comment 14503, Xray staging execution BK-1988, and the ATC Library E2E map. This is one regression case with a control route. The signed-in partition remains covered by the sprint evidence for BK-1423 and is outside this smoke.
