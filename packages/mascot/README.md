# @beamling/mascot

Beamling's mascot: a light bulb standing upside down on its round glass, with the screw as a cap. It is flat SVG in the same three tones as the site's isometric blocks (white, pale mint, deeper mint).

- **Expressive.** The eyes, the coil behind them and the light of the glass change with each answer state.
- **Light runtime.** No dependencies. Renders on the server and animates on the client.
- **Quiet at rest.** It redraws at about 30 fps while breathing. Below 40 px wide it is a mark that only blinks and sleeps in between. It pauses off screen and in hidden tabs, and skips DOM writes when nothing changed.
- **Reduced motion.** Respects `prefers-reduced-motion` (or the `reducedMotion` option): static poses, no blinking or pointer following. An explicit `lookAt()` still turns the eyes, without animation.

## Usage

### React / Next.js

```tsx
import { BeamlingMascot } from "@beamling/mascot/react";

<BeamlingMascot state="searching" style={{ width: 120 }} />            // answer states from the product spec (docs/spec/ux.md)
<BeamlingMascot expression="happy" activity="idle" followPointer />
<BeamlingMascot label="" style={{ width: 28 }} />                        // small mark next to the wordmark
```

Props: `state`, `expression`, `activity`, `followPointer`, `blink` (default `true`), `label` (`""` for decorative), `reducedMotion` (`"auto"`, `true` or `false`), `className`, `style`.

Through `ref`: `blink()`, `pulse(strength)` (the coil lights up, e.g. when a citation arrives), `lookAt(x, y, holdSeconds)`, `greet()` (lights up from dark, for a first visit), `squash(amount)` (flattens or stretches the bulb during a jump).

### Any page (custom element)

```html
<script type="module">import "@beamling/mascot/define";</script>
<beamling-mascot expression="curious" activity="thinking" follow-pointer style="width: 160px"></beamling-mascot>
```

A bare specifier needs a bundler or an [import map](https://developer.mozilla.org/docs/Web/HTML/Element/script/type/importmap). Attributes: `expression`, `activity`, `follow-pointer`, `no-blink`, `label`. Use `el.mascot` for the engine. `@beamling/mascot/element` can be imported on the server, where nothing runs.

### Vanilla

```ts
import { Beamling } from "@beamling/mascot";
const b = new Beamling(container, { expression: "neutral" });
b.setActivity("searching");
```

`Beamling` needs the DOM; on the server use `markup(options)` for a static SVG string, which the engine reuses when mounted on the same container.

## Vocabulary

| Expressions | neutral, happy (smile), curious (wider eyes), focused, sleepy (half lit), confused (tilted, uneven eyes), sad (light off, crossed eyes) |
|---|---|
| Activities | idle, thinking (looks up), searching (sweeps, coil on), reading (follows lines), writing (looks down, coil flickers) |

| Answer state | Expression · activity |
|---|---|
| empty | neutral · idle |
| queued | curious · thinking |
| searching | focused · searching |
| reading | focused · reading |
| writing | neutral · writing |
| done | happy · idle |
| stopped | sleepy · idle |
| no-sources | confused · idle |
| error | sad · idle |

## Development

```sh
pnpm install                           # also builds dist/ (prepare script)
pnpm --filter @beamling/mascot dev     # demo at http://localhost:5173
pnpm --filter @beamling/mascot build   # dist/ (ESM + .d.ts)
pnpm --filter @beamling/mascot watch   # rebuild dist/ on change, for packages/web
```

`src/pose.ts` holds the moods and motions as pure functions of time, `src/scene.ts` the drawing and `src/engine.ts` the animation loop.
