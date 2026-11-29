# Kennel vs. The Bad Neighbor

An idle game built with [Phaser 4](https://phaser.io), TypeScript and [Vite](https://vite.dev). Desktop only.

Your kennels on the left release dogs on a cooldown. The dogs charge across the lawn and bite the bad neighbor on the right, who throws junk at them and stomps the ones at his ankles. He also has special attacks: a roar (brul) that dazes nearby dogs, a fire hose (brandslang) that blasts the dogs at the front line a long way back across the lawn, a weapon he grabs from his shed at random (baseball bat, shovel, rake or broom) for hard swings, a two-handed ground slam and a whirlwind, and a rage (woede) outburst when his meter fills up. The meter only rises from what the dogs do to him (bites and stealing his things), not on its own over time. A dog can snatch the weapon and run it home to its kennel, which makes him angrier. Sometimes, when he opens the shed, his ginger tomcat bolts out and runs at the dogs: they all pile onto it and leave him alone until the cat, which has a lot of health, gives up and flees over the fence. He can also get health back: his wife throws a first-aid kit from the window that he catches and is healed by at once, and he eats sausages off his barbecue. Now and then a pizza courier puts a pizza of six slices next to the barbecue, and he has a slice now and then; dogs sometimes run over to snatch a slice and eat it halfway across the lawn, which makes him stamp the ground, just like when his weapon is stolen. Your kennels wear out slowly: you see it on the kennel (cracks, holes, loose planks, a lean) and in a second bar under it. Hover over a worn kennel to see what fixing it up costs, and click to repair it for some bones. A kennel that is never fixed up collapses and disappears, and a bought one has to be bought again (the very last kennel is rebuilt for free after a few seconds). Every bite earns bones. Spend bones in the always-visible upgrade panel (click a card or press `1`–`0`). Each time the neighbor is evicted, a tougher and more unhinged version of him gets back up. Every dog is born with a name and a character (bulldozer, angsthaas, snuffelaar, speelvogel or luilak), shown on a small name tag now and then. Characters change how a dog runs and reacts (a bulldozer charges head down and barely gets knocked back, an angsthaas is quick but leaps away and trembles when hit, a snuffelaar stops to sniff on the way), with only small stat nudges that cancel out across the pack. When there is nothing to bite, between neighbors or while he is at his shed, dogs scratch, sniff around, shake themselves off, nap or play tag with each other. The lawn reacts to the fight: grass gets trodden flat where the dogs run (and turns to mud when it is wet), flowers get squashed and slowly stand back up, plastic garden chairs tip over when a dog, a stomp or a gust of storm wind hits them, and the smoke from his barbecue drifts along with the wind.

There are no image files: every texture (dogs, neighbor, kennels, scenery, icons, particles) is drawn at runtime with the Canvas 2D API, and every animation is procedural.

## Getting started

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev      # start the dev server at http://localhost:5173
npm run build    # type-check and build to dist/
npm run preview  # serve the production build locally
```

Progress is saved to `localStorage`. Handy URL flags (see `src/debug.ts`):

| Flag | Effect |
| --- | --- |
| `?reset` | Wipe the save and start over |
| `?speed=4` | Run the battle 4x faster |
| `?nofx` | Skip the bloom and vignette filters, for slow GPUs |
| `?maxtex=1` | Limit WebGL texture units; works around rendering glitches in software renderers such as SwiftShader |

In dev builds, `window.kennel` exposes the game state for poking at from the console (for example `kennel.state.addBones(1e6)`).

## How the code is organised

```
src/
  main.ts            Phaser game config
  debug.ts           URL flags and dev hooks
  config/            Pure data and balance: layout, breeds, upgrades, neighbor scaling
  core/              Game state (bones, upgrade levels, save/load), derived stats, typed event bus
  art/               Procedural texture generators (Canvas 2D), one module per subject
  entities/          Dog, Neighbor, NeighborYard, Garden, Kennel, Projectile: rigs of part images animated in code
  systems/           FrenzySystem and the BattleContext interface entities use
  fx/Effects.ts      Every particle burst, floating number and screen effect
  fx/motion.ts       Animation helpers: springs, smoothing, pose blending between actions, smooth screen shake
  ui/                HUD, upgrade cards and panel, announcement banner
  scenes/            Boot (generates textures, loads save), Battle (simulation), UI (overlay)
```

The main ideas:

- **One source of truth.** `GameState` holds bones, upgrade levels and the neighbor's level. `deriveStats()` turns upgrade levels into battle numbers as a pure function.
- **Scenes talk through typed events.** The battle and the UI never reference each other; they share the `GameState` and its `EventBus` (`bones:changed`, `upgrade:purchased`, `neighbor:defeated`, `frenzy:start`, ...).
- **Entities only see a `BattleContext`.** Dogs and the neighbor ask the context to damage, throw or spawn effects, so they are not tied to the scene class.
- **The UI is its own scene.** Camera shake, slow motion and bloom on the battlefield never touch the HUD or the shop.
- **Rigs, not sprite sheets.** Dogs and the neighbor are containers of part images (body, head, legs, tail, arms) posed every frame: gallops, bites, wagging, throws, ground slams, knockbacks, deaths and the neighbor standing back up.

## Tuning

- Dog breeds and their looks: `src/config/breeds.ts`
- Upgrade costs, caps and effects: `src/config/upgrades.ts` and `src/core/stats.ts`
- Neighbor health, damage, attack rate and how his look escalates: `src/config/neighbor.ts`
