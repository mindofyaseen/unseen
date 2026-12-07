# Frontend Handoff (read this first, frontend team and coding agents)

You are building the visual and 3D layer of Unseen: Next.js, Three.js, WebGL, GLSL shaders, HTML, CSS and JS. The core team owns all logic, data, AI and AWS. This file tells you what you can use, what you own and the rules you must not break.

Status: `@unseen/tactile-schema` and `@unseen/engine` are implemented and tested. `@unseen/sdk`, `@unseen/braille` and `@unseen/relief` are planned. A working example of every engine call is in `app/reference/challenge/ChallengeClient.tsx`.

## 1. Who owns what

| Path | Owner | Notes |
|---|---|---|
| `app/(site)/**` | Frontend | pages, layouts, routes for the UI |
| `components/**` | Frontend | React components |
| `scenes/**`, `shaders/**` | Frontend | Three.js scenes, GLSL |
| `styles/**`, `public/assets/**` | Frontend | CSS, images, models |
| `app/api/**`, `server/**` | Core | do not edit, open an issue instead |
| `migrations/**`, `amplify.jsonc`, `next.config.ts`, `app/layout.tsx` | Core | do not edit |
| `packages/**`, `infra/**`, `tools/**` | Core | import from packages, never copy their code |
| `docs/**` | Both | propose changes by PR |

Work on feature branches and open PRs into `main`. Never commit secrets or `.env*` files.

## 2. What you import

```ts
import { TactileDoc } from "@unseen/tactile-schema";        // types for every diagram
import { createExplorer } from "@unseen/engine";            // audio, haptics, navigation
import { createUnseenClient } from "@unseen/sdk";           // API, auth, classroom realtime
import { toBrailleSvg } from "@unseen/braille";             // export
import { toStl } from "@unseen/relief";                     // export
```

### Engine (implemented)

```ts
import { createExplorer, AudioRenderer, Haptics, SpeechBridge, keyToAction, BlindfoldChallenge } from "@unseen/engine";

const explorer = createExplorer(doc);                 // mode "trace" for curves, "free" otherwise
const audio = new AudioRenderer();
await audio.start();                                  // call inside a click or key handler
audio.attach(explorer);                               // sound
new Haptics().attach(explorer);                       // vibration or gamepad rumble when available
new SpeechBridge({ mode: "voice", politeRegion, assertiveRegion }).attach(explorer); // speech + live regions

explorer.on("cursor", ({ at, mode, elementId }) => {/* move your 3D cursor to at = [x, y] */});
explorer.on("cue", ({ kind, pan, landmark }) => {/* visual echo: axis click, landmark glow */});
explorer.on("tone", ({ hz, pan, gain, active }) => {/* optional: drive a shader from the sound */});
explorer.on("params", ({ values }) => {/* a slider changed (teacher or student) */});

window.addEventListener("keydown", (e) => {
  const action = keyToAction(e, explorer.currentMode);
  if (action?.kind === "command") { e.preventDefault(); explorer.command(action.command); }
});
explorer.command({ type: "moveTo", x: 1.5 });         // pointer and touch input
explorer.command({ type: "setParam", id: "a", value: 2 });
explorer.dispose();
```

Events: `cursor`, `tone`, `cue`, `speech`, `params`, `landmarks`. Commands: `move`, `moveTo`, `home`, `end`, `nextElement`, `prevElement`, `nextLandmark`, `prevLandmark`, `setMode`, `toggleMode`, `whereAmI`, `describe`, `setParam`. Key bindings for help screens: `KEY_BINDINGS`.

### SDK (planned shape)

```ts
const unseen = createUnseenClient();
await unseen.diagrams.fromPhoto(file, { onStep });        // AI pipeline with progress
await unseen.classrooms.join("482913", { onParam });       // live updates
await unseen.homework.submit(assignmentId, doc, actionLog);
```

## 3. Accessibility contract (non-negotiable)

Unseen is a product for blind users. A beautiful UI that a screen reader cannot use is a failed feature.

1. Every action works with the keyboard alone. Visible focus at all times.
2. 3D canvases are decorative: `aria-hidden="true"` plus a text equivalent provided by the engine.
3. Never convey information only by color, motion or position.
4. Respect `prefers-reduced-motion` and `prefers-contrast`. Shaders must have a static fallback.
5. Do not steal focus or announce things yourself; the engine owns the ARIA live region.
6. Blindfold mode means a truly black screen with nothing that reveals the answer.
7. Test every PR with NVDA (Windows) or VoiceOver (Mac and iOS) and keyboard only. Write how you tested in the PR.
8. Target WCAG 2.2 AA minimum.

## 4. Performance budget

- Landing page interactive in under 2 seconds on a mid laptop. Lazy-load Three.js scenes after first paint.
- Audio timing has priority: never block the main thread for more than 50 ms while the engine is running.

## 5. Asking for something

Need a new API field, event or command? Open a GitHub issue labeled `contract` describing the user story. The core team updates the package and this file.

## 6. Changelog

- 2026-12-07: first draft of ownership, imports and accessibility contract.
- 2026-12-07: `@unseen/engine` implemented (explorer, audio, haptics, speech, keymap, Blindfold Challenge). `POST /api/challenge/runs` and `GET /api/challenge/runs` (stats). Reference client at `/reference/challenge`.
- 2026-12-07: app lives at the repo root (ADR-011). `@unseen/tactile-schema` v1 is implemented with fixtures `parabola`, `sineCosine` and `parallelResistors` (`@unseen/tactile-schema/fixtures`). `GET /api/health` is live.
