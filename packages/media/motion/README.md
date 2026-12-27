# Motion videos

`learn-code-media motion <spec.json>` renders a video you describe scene by scene. Mix any of these in one video:

- **Launch reel**: short, bold and fast, for a release or a post. Usually no narration. Kinds: `hero`, `statement`, `metric`, `list`, `wipe`, `outro`.
- **Concept animation**: shapes, graphs, arrays and math drawn on black, with narration, in the manner of 3Blue1Brown. Kind: `concept`.
- **Anything else**: a `custom` scene draws its own SVG for each moment.

The command checks every claim it can before it draws anything. Code is read from the spec's commit. Diff counts come from `git diff`. PR titles and states come from GitHub. Every metric must name a source that exists. Errors say what to change. `--check-only` runs the checks and the layout check without voicing or rendering.

## The spec

```json
{
  "title": "learn-code 0.2",
  "commit": "<full SHA the code and diffs are read at>",
  "accent": "#FF5A1F",
  "captions": true,
  "pronounce": [{ "word": "tenacity", "say": "tuh-nass-ity" }],
  "scenes": [ { "id": "hero", "kind": "hero", ... } ]
}
```

Every scene has an `id` (lowercase, digits, hyphens) and a `kind`. Optional fields on any scene:

- `tone`: `paper`, `ink`, `accent` or `black`.
- `dur`: seconds.
- `say`: narration, voiced locally by Kokoro and shown as captions. A scene is always long enough for its narration.

Launch scenes also take `eyebrow` (top left, after `///`), `corner` (top right) and `foot` (bottom left).

| Kind | Fields |
|---|---|
| `hero` | `title` (at most 40 characters), `subtitle`, `chip: { label (at most 8), small }` |
| `statement` | `lines` (1 to 4, each at most 40 characters), `accent` (line indexes in the accent colour), `checks` (at most 5), `note`, `card` |
| `metric` | `label`, `metric: { before: { value, unit }, after: { value, unit }, source }` |
| `list` | `title`, `items`: strings or `{ "pr": 12, "label": "short name" }`, `merged: true` to require every PR to be merged |
| `wipe` | an accent band sweeping across: a transition |
| `outro` | `title`, `subtitle`, `url`, `chip` |
| `concept` | `objects`, `actions` |
| `custom` | `draw`: a function body of `(t, p, lib)` returning SVG markup for a 1920 by 1080 frame |

### Statement cards

| Card type | Fields | Notes |
|---|---|---|
| `code` | `file`, `start`, `end` | At most 12 lines, read from the commit |
| `diff` | `file`, `base` | Added and removed lines between `base` and the commit |
| `terminal` | `lines` | Prefix a line with `>` to highlight it, or `~` to dim it |
| `list` | `items: [{ label, note, mark }]` | |
| `clip` | `file`, `from`, `to`, `label` | A piece of a video (at most 10 seconds) that plays when the card lands, such as a concept video you made. `file` is relative to the spec |

### Metrics

A metric's `source` is one of:

- `#12` or `PR #12`
- a commit
- `path:line` at the spec's commit
- a URL

Before and after in the same kind of unit (`ns` to `h`, or `B` to `GiB`) get bars to scale and a ratio such as "4.0× faster". If a list's title starts with a number, it must match the number of items.

## Concept scenes

Positions are in Manim's units: the frame runs from -7.1 to 7.1 across and from -4 to 4 up, with the origin at the centre. Keep content above y = -2.8 when the scene is narrated, because captions sit below that. Colours are Manim's names (`blue`, `teal`, `green`, `yellow`, `gold`, `red`, `maroon`, `purple`, `pink`, `orange`, `grey`, `white`) or any CSS colour.

Objects start hidden unless they have `"visible": true`.

| Type | Fields |
|---|---|
| `text` | `text`, `at`, `size` (px), `font` (`serif`, `sans` or `mono`), `align` |
| `tex` | `tex` (KaTeX), `at`, `size` |
| `number` | `value`, `at`, `decimals` |
| `circle`, `dot`, `rect` | `at`, plus `r` or `w` and `h`; `fill` (0 to 1), `width`, `corner` |
| `line`, `arrow` | `from`, `to` |
| `polygon`, `path` | `points` |
| `array` | `values` (at most 12), `at`, `cell` (size in units), `labels` (`true`, or one label per value) |
| `code` | `file`, `start`, `end` (read from the commit, at most 14 lines), or `lines` and `lang` for an illustration |
| `axes` | `at`, `w`, `h`, `x: [min, max, step]`, `y: [min, max, step]`, `xlabel`, `ylabel` |
| `plot` | `axes`, `fn` (a JavaScript arrow function of x), `range` |
| `bars` | `axes`, `values: [[x, y], ...]`, `barWidth` |

Give any shape or label `"axes": "<id>"` to place it in that chart's own numbers. For example, `"from": [0, 30], "to": [8, 30]` draws a line at y = 30.

An action has `do`, a `target` (an object id, an array's id for all its cells, or `id[k]` for one cell), `at` and `dur` (seconds). `at` is seconds into the scene, or an exact phrase from the narration, so the action starts when the voice says it.

| `do` | Fields |
|---|---|
| `create` or `write` | Draw it in: stroke then fill, or text from left to right. An array's cells go one by one (`lag`). |
| `fadeIn`, `fadeOut` | `shift: [x, y]` |
| `move` | `to: [x, y]` |
| `shift` | `by: [x, y]` |
| `scale` | `by` |
| `color` | `color` |
| `indicate` | Pulse and flash; `color` |
| `set` | `value`: new text for a text or a cell |
| `count` | `from`, `to`: a number counting |
| `transform` | `into`: becomes another object, which takes its place |
| `along` | `plot`, `x: [from, to]`: moves a dot along a curve |
| `swap` | `i`, `j`: two cells of an array trade places |

## Custom scenes

`draw` runs for every frame with `t` (seconds into the scene), `p` (0 to 1 through the scene) and `lib`. `lib` holds the easing functions (`eo`, `eio`, `smooth`, `eob`), `seg(t, a, b)`, `lerp`, `clamp`, `esc`, `col` (colour names), `toX` and `toY` (units to pixels) and `U` (pixels per unit). It returns SVG markup. It must be a pure function of time, so the same `t` always draws the same frame.

## Output

Each video is saved in `~/.learn-code/runs/<slug>/`, which contains:

- `spec.json`
- `stills/` (one per scene, at its end)
- `video.mp4` (1920 by 1080, 30 fps)
- `captions.srt`, when any scene is narrated

`--music <file>` lays an audio bed under the whole video, quieter when there is narration. Use music you have the rights to. `--music-start <seconds>` (or the spec's `musicStart`) skips the music's lead-in, so a cut can land on a beat: give each scene a `dur` that is a whole number of beats.

## Examples

- [examples/launch-learn-code.json](examples/launch-learn-code.json): a 27-second launch reel for learn-code, checked against this repository.
- [examples/concept-tenacity-backoff.json](examples/concept-tenacity-backoff.json): a 34-second narrated concept animation of tenacity's `wait_exponential`, checked against [jd/tenacity](https://github.com/jd/tenacity) at the commit it names.

## From a lesson

Use `learn-code-media motion lesson.json --lesson-step 1 --repo /path/to/clone --check-only` on an exported walkthrough. Repeat without --check-only to narrate the question, answer and optional principle. The last step includes the challenge. Use short spoken sentences, with one pinned repository per step. The first cited line and consecutive lines from that file appear on the card, up to twelve lines.

For a short non-sensitive spec in a read-only session, use `learn-code-media motion --json '<single-line JSON>' --check-only`. Command arguments can be logged. Prefer a file or standard input for private or lengthy specs.
