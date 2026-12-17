# GiraffeBench re-run — DeepSeek V4.1 Flash + Muse Ember 1.1

Static site with six runs of the [GiraffeBench 1.0](https://giraffebench.net/)
prompt, built in OpenCode Desktop on an OpenCode Go subscription.

- DeepSeek V4.1 Flash, 17 Oct 2026 (`1017`): High and Max
- DeepSeek V4.1 Flash, 14 Dec 2026 (`1214`): High and Max
- Muse Ember 1.1, 17 Dec 2026: High and Max

Live: https://wegow.github.io/giraffe-bench/

Every folder is a self-contained Three.js scene. Open its `index.html` directly,
or serve the repo root with `python3 -m http.server` and click through the cards.
The DeepSeek runs vendor Three.js locally and work offline. The Muse Ember 1.1
runs load Three.js 0.160 from a CDN at runtime and need an internet connection.

The landing page (`index.html`, `assets/landing.css`, `assets/landing.js`) has no
dependencies and no external requests. Run times and token rates are copied
from the `## Speed` section of each run's README.
