# Tactile JSON v1 (draft)

Tactile JSON is the one contract every part of Unseen speaks. The AI produces it, the engine plays it, the 3D UI renders it, Braille and STL exporters print it, the classroom syncs patches of it and the library stores it.

Design rule: **new subjects add templates, not code.** Every diagram in every subject is built from the same small set of primitives.

## Top level

```jsonc
{
  "schema": "unseen.tactile/v1",
  "id": "uuid",
  "meta": {
    "title": "Quadratic y = x^2 - 4x + 3",
    "subject": "math.functions",       // dotted taxonomy, see below
    "locale": "en",
    "source": { "kind": "photo | equation | template | manual", "imageKey": "s3 key or null" },
    "confidence": "high | medium | low",
    "verification": { "status": "draft | ai_verified | teacher_verified", "report": {} }
  },
  "space": {
    "dimensions": 2,                    // 2 now, 3 for molecules and topography later
    "x": { "min": -2, "max": 6, "label": "x", "unit": null },
    "y": { "min": -2, "max": 8, "label": "y", "unit": null },
    "grid": { "major": 1, "minor": 0.5 }
  },
  "elements": [ /* primitives */ ],
  "landmarks": [ /* points of interest the engine can jump to */ ],
  "params": [ /* live sliders, used by classroom sync and homework */ ],
  "narration": { "summary": "one sentence", "tour": ["step 1", "step 2"] },
  "task": null                          // homework spec when used as an assignment
}
```

## Primitives (`elements[]`)

| `type` | Fields | Used for |
|---|---|---|
| `function` | `expr` (math.js compatible subset, see below), `domain?` | graphs with a known equation (exact, preferred) |
| `curve` | `points[]`, `closed` | graphs without an equation, outlines |
| `point` | `at [x, y]`, `style` | plotted points, roots |
| `segment` | `from`, `to` | lines, vectors, geometry sides |
| `polygon` | `points[]` | geometry shapes, regions |
| `node` | `at`, `label` | circuit junctions, graph vertices, tree nodes |
| `edge` | `from` node id, `to` node id, `component?` (`resistor`, `battery`, `capacitor`, `switch`, `bulb`, `wire`), `value?` | circuits, data structures, flowcharts |
| `label` | `at`, `text`, `math?` (LaTeX) | text and math labels, converted to Braille |
| `region` | `bounds`, `fill` (texture id) | shaded areas, inequalities |

Every element has `id`, optional `label`, optional `sound` (timbre override) and optional `relief` (`height_mm`, `texture`).

### Expression syntax

`@unseen/engine` compiles expressions with its own safe parser (no eval): numbers, `x`, param ids, `pi`, `e`, `tau`, `+ - * / ^` (and `**`), parentheses, implicit multiplication (`2x`, `a(x-h)^2 + k`) and the functions `sin cos tan asin acos atan sinh cosh tanh sqrt cbrt abs exp ln log log10 log2 floor ceil round sign min max pow`.

## Landmarks

```json
{ "id": "vertex", "kind": "vertex", "at": [2, -1], "on": "f1", "say": "Vertex at 2, minus 1" }
```

Kinds: `vertex`, `root`, `intercept`, `intersection`, `max`, `min`, `inflection`, `node`, `corner`, `custom`. For `function` elements, landmarks are always **recomputed deterministically** by the verifier and never trusted from the AI alone.

## Params (live controls)

```json
{ "id": "a", "label": "coefficient a", "value": 1, "min": -5, "max": 5, "step": 0.1 }
```

`expr` may reference params (`a*x^2 + b*x + c`). A classroom event is just `{ "param": "a", "value": 1.5, "seq": 42 }`.

## Subject taxonomy (examples)

`math.functions`, `math.geometry`, `math.statistics`, `physics.circuits`, `physics.motion`, `chemistry.molecules`, `biology.cells`, `geography.topography`, `cs.trees`, `cs.graphs`, `cs.flowcharts`.

## Versioning

- The `schema` field is required. Breaking changes create `unseen.tactile/v2` with a migration function in `@unseen/tactile-schema`.
- The JSON Schema file is published so other tools can adopt Tactile JSON as an open standard.

## Open standard and embedding (ADR-035)

- The JSON Schema (draft 2020-12) is served at `/schema/tactile-v1.json` on every Unseen environment, readable from any origin (`Access-Control-Allow-Origin: *`). Tactile JSON is free to use under the MIT licence.
- Any web page can play a diagram with a frame: `<iframe src="https://<unseen host>/embed#doc=<base64url of the document's UTF-8 JSON>" title="Hear this diagram: <title>">`. `?preset=<id>` and `?topic=<curriculum id>` work too. `embedCode` and `embedUrl` in `@unseen/tactile-schema` build the code.
- The document travels in the fragment (after `#`), which browsers never send to a server, so it is not stored or logged. Links longer than `SHARE_MAX_CHARS` (60,000 characters) are refused.

## Open questions

- 3D primitives (`mesh`, `atom`, `bond`) for chemistry: design in Phase 2.
- Texture vocabulary shared by audio timbre, haptic pattern and STL relief.
