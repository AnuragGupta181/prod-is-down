# Prod Is Down Runner

A 3D lane runner about a very bad on-call shift. Production is on fire, you asked the AI for help, and it replied:

> “You’re absolutely right, production is down. Sorry!”

So you run through the burning server hall. Switch lanes, jump, slide, surf on deploy pipelines, grab coffee and stay ahead of the fire.

**Play it:** https://prod-is-down.vercel.app

The original 2D pixel version is still playable at [/classic](https://prod-is-down.vercel.app/classic/).

## How to play

| Action | Keyboard | Touch |
|---|---|---|
| Change lane | ← → or A D | Swipe left or right |
| Jump | ↑, W or Space | Swipe up |
| Slide (slams down when in the air) | ↓ or S | Swipe down |
| Pause | P or Esc | Pause button |
| Mute | M | Sound button |

Bump into the side of something and you stumble. The fire catches up. Stumble again before it falls back and the run is over. Hit anything head-on and the run is over too.

## Threats

| Obstacle | What to do |
|---|---|
| `rm -rf /` barrier | Jump |
| `git push --force` beam | Slide under it |
| Friday 5PM Deploy wall | Change lane |
| "works on my machine" ghost | Jump over or slide under |
| Hallucinated import | Jump. It pops out of the floor. |
| Deploy pipeline | Change lane, or run up the ramp and surf on top. Red ones move toward you. |

## Power-ups

| Power-up | Effect |
|---|---|
| Tests passed (✓) | Blocks one hit |
| Autocomplete ({ }) | Pulls nearby coffee to you |
| Double points (2X) | Doubles your multiplier |
| Hotfix rush (⚡) | Sprint and smash through everything |

## Scoring and progress

- Score comes from distance times your multiplier, plus coffee and near misses.
- The multiplier rises with the incident level: SEV-3, then SEV-2 at 30 s, SEV-1 at 70 s and SEV-0 at 130 s. The music speeds up and the alarms start.
- Collect coffee in quick chains for a streak bonus up to x5.
- Coffee goes into your bank. Spend it on hoodies in the Wardrobe, or on a rollback after a crash to keep running.
- Three daily on-call goals (the same for everyone on a given date) pay out bonus coffee.
- 12 badges to unlock. Best score, bank, wardrobe and badges are saved in your browser.

## Tech

- [Vite](https://vite.dev) + [React 19](https://react.dev) + TypeScript for the app and UI
- [Three.js](https://threejs.org) for the 3D scene: procedural low-poly models, a curved-world vertex shader, bloom on high quality, pooled objects and merged geometry to keep draw calls low
- Web Audio for all sound and music. There are no image or audio files.

Graphics quality is set to Auto by default: glow on desktop, the fast mode on phones, and it drops to fast mode if the frame rate stays low.

## Run it locally

```bash
npm install
npm run dev      # dev server at http://localhost:5173
npm run build    # type-check and build to dist/
npm run preview  # serve the build
```

## Project layout

```
src/
  game/
    engine.ts   scene, player physics, collisions, camera, effects, game loop
    track.ts    procedural track: obstacles, trains, ramps, pickups, fair-lane rules
    models.ts   procedural models, materials, label textures, curved-world shader
    audio.ts    synthesized sound effects and music
    data.ts     levels, obstacles, power-ups, AI lines, badges
    store.ts    saved data, settings and the HUD state shared with React
    skins.ts    wardrobe hoodies
    goals.ts    daily on-call goals
  ui/           React screens: menu, HUD, pause, post-mortem, settings, badges, wardrobe
public/classic/ the original single-file 2D game
```
