# Prod Is Down Runner

A pixel-art endless runner about a very bad on-call shift. Production is on fire, you asked the AI for help, and it replied:

> “You’re absolutely right, production is down. Sorry!”

So you run. Dodge bad commands, grab coffee, and stay ahead of the fire for as long as you can.

**Play it:** https://prod-is-down.vercel.app

## How to play

| Action | Keyboard | Touch |
|---|---|---|
| Jump | Space, ↑ or W | Tap the game, or the JUMP button |
| Duck (falls fast when in the air) | ↓ or S | Swipe down, or hold DUCK |
| Pause | P or Esc | Pause button |
| Mute | M | Sound button |

After a crash, Enter or Space starts a new run.

## Threats

| Obstacle | What to do |
|---|---|
| `rm -rf /` | Jump |
| Friday 5PM Deploy | Jump. It is tall. |
| `git push --force` | Duck. It flies at head height. |
| "works on my machine" | Jump or duck |
| Hallucinated import | Jump. It flashes a warning, then pops out of the floor. |

## Pickups and scoring

- **Coffee:** +10. Grab them close together to build a streak, up to x5.
- **Tests passed:** a 3-second shield that blocks one hit.
- **Near miss:** clear an obstacle by a hair for +25.

Your score is distance plus bonuses. Best score and badges are saved in your browser.

## Incident levels

The longer you survive, the worse the incident gets: SEV-3, then SEV-2 at 30 s, SEV-1 at 60 s and SEV-0 at 120 s. Each level speeds up the music, and the fire behind you keeps creeping closer.

The AI also "helps" along the way: it rolls back the wrong service (everything slows down), hands out double points, wrote tests that all assert true, and adds more logging. To the fire.

There are 10 badges to unlock, from First Responder (survive 30 seconds) to Meltdown Survivor (survive 120 seconds).

When you crash, the incident chat shows the AI's reply. You can regenerate it (it does not help) or copy an incident report to share.

## Settings

Music and sound volume, screen shake, CRT scanlines, high contrast, motion and on-screen touch buttons. Motion follows your system's reduce-motion setting by default.

## Run it locally

It is a single HTML file with no dependencies and no build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Tech

- Plain JavaScript and the Canvas 2D API, all in `index.html`
- Pixel sprites and icons are defined in code, then drawn to canvas and inline SVG
- Sound effects and the chiptune loop are synthesized with the Web Audio API
- No frameworks, libraries, image files, web fonts or audio files

## License

[MIT](LICENSE)
