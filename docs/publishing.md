# Publishing OneDesk

The words in a commit's title decide where a push to `main` goes:

| Commit title | GitHub Pages | onedesk.kairosccl.ai |
| --- | --- | --- |
| `[skip ci] ...` | no | no |
| `[pages only] ...` | yes | no |
| anything else | yes | yes |

A push publishes everything on `main`, including earlier `[skip ci]` commits. Database rules are shared by both sites, so
they are updated by `[pages only]` too. "Run workflow" on the Actions page publishes to both sites.
