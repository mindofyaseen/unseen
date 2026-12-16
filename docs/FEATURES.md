# Features, Backlog and Status

The single list of every feature and idea. New ideas go to "Inbox" first, then get a tier.

**Tiers:** `T0` hackathon must-have, `T1` hackathon stretch, `T2` Phase 2 (Feb to Q2 2027), `T3` 2028 vision.
**Status (2026-12-14):** `preview` and `production` (https://unseen.amplify.app, first deploy 2026-12-14) run the same build: Postgres, the AI pipeline with its guardrail, the flagship 3D site and every feature marked done below. 405 unit tests and 25 browser tests pass, also against production.

**Status columns:** Backend (core logic and API), Tests, UI. The backend is "done" for a feature when Backend and Tests are both checked and it works in the headless reference client. Legend: `-` not started, `wip`, `done`.

## Core features

| ID | Feature | Tier | Backend | Tests | UI |
|---|---|---|---|---|---|
| F01 | Blindfold Challenge (3 static diagrams, headphone check, scoring) | T0 | done | done | wip |
| F02 | Engine: cursor, landmarks, stereo pan + pitch sonification | T0 | done | done | wip |
| F03 | Engine: haptics (vibration, gamepad rumble, audio pulse fallback) | T0 | done | - | - |
| F04 | Engine: speech via ARIA live and Web Speech | T0 | done | - | - |
| F05 | Photo to Tactile: upload, extract, verify, confidence | T0 | done | done | wip |
| F06 | Equation to Tactile (type an equation, exact result, no AI) | T0 | done | done | - |
| F07 | Keyboard command grammar (move, mark, connect, undo) | T0 | done | done | wip |
| F08 | Voice commands (Web Speech recognition): push to talk, a fixed grammar, then a whitelisted free form intent (ADR-022, `/api/voice-intent`) | T1 | done | done | done |
| F09 | Solve and Draw Back homework with auto-grading and replay | T0 | done | done | wip |
| F10 | Live Classroom (AppSync Events, 6 digit code, fallback polling) | T0 | done | done | wip |
| F11 | Braille export (Nemeth and UEB) SVG and PDF | T0 | done | done | wip |
| F12 | STL relief export with calibrated heights | T0 | done | done | wip |
| F13 | Open Tactile Library with search and teacher verification | T0 | done | done | wip |
| F14 | Auth: teacher accounts, student guest mode | T0 | done | done | wip |
| F15 | AI Audio Tutor (Socratic, grounded on the document, Guardrails); answers in Urdu, Hindi, Arabic, Spanish or French when the guardrail tier can check the language (ADR-061) | T1 | done | done | wip |
| F16 | Polly narrated guided audio tours (cursor follows the narrator) | T1 | done | done | wip |
| F17 | Impact dashboard (diagrams converted, challenges, library size, charts you can hear) | T1 | done | done | wip |
| F18 | Subjects beyond math: circuits, geometry, statistics charts | T0 | done | done | wip |
| F19 | Subjects: CS trees, graphs, flowcharts; walk mode node by node, flowchart builder | T1 | done | done | done (ADR-052) |
| F20 | Blind Persona Simulator: a model plays a blind student through the accessibility tree and live regions only, on demand, with a step by step report (ADR-058) | T1 | done | done | done (ADR-058) |
| F21 | Golden diagram evaluation set: 15 drawn circuits, shapes, graphs and an injection, scored before and after deterministic repair (`npm run eval`) | T0 | done | n/a | - |
| F22 | Headless reference client (challenge, explore, photo) | T0 | done | - | n/a |
| F23 | Keep-warm ping every 12 hours + uptime alarm (preview live) | T0 | done | done | n/a |
| F24 | Budget circuit breaker + rate limits | T0 | done | done | n/a |
| F25 | Public Tactile JSON standard + read API: shipped as F48 | T1 | done | done | done |
| F26 | Offline PWA: the engine side shipped as F51; guided tours saved for offline listening with their narration audio (ADR-060); a whole curriculum level saved for offline study, size said first (ADR-064) | T2 | done | done | done (ADR-060, ADR-064) |
| F33 | Voice catalog: natural Polly voices by language, gender, accent and style | T1 | done | done | wip |
| F34 | Blindfold Reveal: your path and the real curve, heard and drawn after each challenge | T0 | done | - | wip |
| F35 | Touch and phone exploration: drag a finger to hear the diagram, large screen reader buttons, touch runs recorded | T0 | done | - | wip |
| F36 | Voice control and self-voicing: push to talk commands, a free form fallback that only picks whitelisted actions, pages read aloud on request | T1 | done | done | wip |
| F37 | Word timed tours: Polly speech marks next to cached audio, estimated marks for generative voices, daily tour pre-warm | T1 | done | done | - |
| F38 | Privacy and retention: `/privacy` page, daily cleanup, data export, deletion of a student's work, a class or a teacher account; "Your data" on the teacher page downloads the export and deletes the account after the typed words "delete my account" | T0 | done | wip | done |
| F39 | Structured STEM curriculum: 60 hand built topics from grade 9 to first year university, exact diagrams, study scripts, graded practice, "study grade 11 hyperbola" by voice | T0 | done | done | done (ADR-051) |
| F40 | Study, Practice, Master: progress in the browser, a three rung hint ladder, server graded practice, optional study classes where the teacher sees class mastery, and a tutor that never gives the answer first | T0 | done | done | done (ADR-051) |
| F41 | Personal assistant: one voice or text entry point that picks the right feature from a fixed tool list (ADR-028) | T0 | done | - | - |
| F42 | Ask the diagram: exact spoken answers for slope, roots, vertex, current, power, angles, sides and area, computed by the engine with no model (ADR-029) | T0 | done | - | - |
| F43 | Assistant memory and spoken voice changes: "continue where I left off", "what was I studying", "speak slower", "use a male voice", all kept in the browser (ADR-030) | T0 | done | - | - |
| F44 | Curve fit repair: a graph traced from a photo with no printed equation becomes the exact line, parabola, exponential or sine wave when the points fit one closely, so the student hears exact roots and turning points (ADR-031) | T0 | done | - | - |
| F45 | Draw by ear: a student says a graph, a series or parallel circuit or a triangle, and the engine builds it exactly with computed key points and opens it to explore, with no AI (ADR-032) | T0 | done | - | - |
| F46 | Personal sound profile: pitch, pitch range, stereo or mono and curve speed, set on the Voice page or by voice ("lower the pitch", "mono"), kept in the browser (ADR-033) | T0 | done | - | - |
| F47 | Accessible tests: a teacher builds a timed test from curriculum tasks, every student gets extra time (50 percent by default), the server grades and refuses late answers, the result is spoken (ADR-034). | T1 | done | done | done (ADR-051) |
| F48 | Open standard and embed: the Tactile JSON schema at a public URL, and a "hear this diagram" player any website can put in a frame; the diagram travels in the link and is never stored (ADR-035) | T1 | done | - | - |
| F49 | Hear a 3D surface: walk z = f(x, y) with the arrow keys, height is pitch, rows and columns as sweeps, uphill direction and shape found by the engine (ADR-036) | T1 | done | - | - |
| F50 | Whole textbook page to an audio lesson: one photo read in order, equations spoken in words, each diagram converted on request, a curriculum question at the end (ADR-037) | T1 | done | - | - |
| F51 | Offline mode: curriculum, practice, Explore, Equation, Surfaces and the challenge work with no connection; a notice says what needs the internet (ADR-038) | T1 | done | - | - |
| F52 | Urdu speech: positions, key points, modes and voice replies spoken in Urdu through screen readers or the device Urdu voice; "speak Urdu" by voice (ADR-039); voice commands in Urdu script and Roman Urdu with an Urdu microphone (ADR-059); the assistant and voice control reply in Urdu (ADR-062); lessons found by their Urdu names in search and by voice (ADR-063) | T1 | done | done | done (ADR-059) |
| F53 | Braille line: the traced curve on one line of a refreshable Braille display in 8-dot cells, with the cursor column filled (ADR-040) | T1 | done | - | - |
| F54 | LTI 1.3 launch: open an Unseen lesson from Moodle, Canvas or any LTI 1.3 course page in one click (ADR-041, docs/LTI.md) | T1 | done | - | - |
| F55 | Flagship 3D site foundation: one shared stage, quality tiers, one motion clock, and the touch light on the printable relief plate at /world (ADR-042) | T0 | done (M1 to M4) | - | - |
| F56 | Home page as a tactile STEM world: five stations listed in words with a sticky 3D world that follows reading and focus, and a no-account "Hear it in 60 seconds" tour that plays a graph and downloads its 3D relief (ADR-043) | T0 | done | - | - |
| F57 | Explore and the challenge reveal show the 3D relief plate with the sound made visible: touch light at the cursor, a loudness ring, a pitch column, the searched path and the target and guess markers (ADR-044) | T0 | done | - | - |
| F58 | Flagship site polish: 3D loads late with a still picture first, opt-in world sound, high and forced contrast modes, axe on every page (ADR-045) | T0 | done | - | - |
| F59 | Flagship 3D craft: studio lighting and PBR tactile materials (2A, ADR-046), acoustic shaders (2B, ADR-047), post-processing on the top tier (2C, ADR-048), a scroll driven camera rail (2D, ADR-049) and an editorial HUD and layout (2E, ADR-050) | T0 | done | - | - |
| F27 | Multilingual narration: Urdu (F52), Hindi, Arabic, Spanish and French speech for positions, key points, modes and voice replies (ADR-055) | T2 | done | done | done (ADR-055) |
| F28 | Refreshable Braille displays connected over WebHID (HID Braille page 0x41): the curve line on the display, router keys move the cursor, pan and joystick navigate (ADR-056) | T3 | done | done | done (ADR-056) |
| F29 | LTI 1.3 (Canvas, Moodle, Google Classroom): launch shipped as F54 | T3 | done | done | done |
| F30 | Batch textbook PDF converter: `/book`, pages read in a browser queue, accessible HTML and text download (Step Functions deferred, ADR-054) | T2 | done | done | done (ADR-054) |
| F31 | Chemistry molecules (formula, molar mass, 3D shape by VSEPR), biology layers, topography contour maps | T3 | done | done | done (ADR-053) |
| F32 | Embosser and swell-form presets (BRF key for text embossers), 3D printer presets with layer snapped heights and slicer settings (ADR-057) | T2 | done | done | done (ADR-057) |

## Inbox (unsorted ideas)

- Shareable Blindfold score card for social sharing.
- Gamepad as a $20 haptic device (any game controller with rumble).
- Real user testing sessions with a blind school in Pakistan, with quotes for the article.

## Open questions

- Urdu speech: Polly has no Urdu voice. Options: OS Web Speech voices, Hindi neural voice for spoken Hindustani, or a third-party TTS. Needs a test with real users.
- Free plan monthly BCU-hour limit: read it from `aws amplifygen3 app get` after the app exists.
- Nova 2 Lite image input support for the render-back verifier: confirm with a test call.
