# Meteor Dash

Mobile-first rocket dodging arcade game built with the Next.js App Router, strict TypeScript, and Phaser 3.

## Run locally

Use Node.js 20.9 or newer.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Drag anywhere on the flight area, hold the on-screen arrows, or use the left and right arrow keys or A and D. Use Escape or the pause button to pause or resume.

In PowerShell, use `npm.cmd` if your execution policy blocks `npm.ps1`.

## Build and preview

```sh
npm run typecheck
npm run build
npm run preview
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Stop the dev server first, or start the preview with `npm run preview -- 4173`. The static site lives in `out/`. Serve that directory as the site root or use it as Capacitor’s `webDir`. The export bundles its artwork and fonts locally and needs no API or server runtime. Use an HTTP origin or the Capacitor WebView to load it.

Endless best scores use the prototype’s `meteorDashBest` key. The new profile also stores mission ratings, cosmetic purchases, the equipped skin, and settings in local storage. Browser storage is scoped to the origin, so a score saved by the old local-file prototype will not be visible automatically from a new localhost or Capacitor origin. To carry a score between origins, copy the old `meteorDashBest` value into the new origin’s local storage. The original `index.html`, `style.css`, and `game.js` remain available as the standalone prototype.

## Artwork

Built-in ImageGen produced the menu art in `public/art/`. The prompts used a wide painterly arcade composition with dark space reserved for UI text and no embedded lettering.

- `flight-cover.webp` depicts a white-and-gold rocket with a cyan cockpit and amber exhaust flying past meteors over a cobalt Earth.
- `earth-orbit.webp` shows a close Earth with a turquoise orbital rim and a thin band of orbital debris.
- `asteroid-belt.webp` shows a stream of rust-colored rocks and copper dust.
- `deep-space.webp` shows a distant violet ringed planet through a lilac nebula.

The animated hero uses four additional ImageGen layers in `public/art/`. The original cover is used for Reduced Effects.

- `hero-orbit-plate.webp` uses the original cover as a reference, with the rocket, exhaust, and meteors removed. The shader moves the planet surface while retaining the dark lighting and blue atmosphere.
- `hero-rocket.webp` isolates the cover's brass-and-white spacecraft with its cyan canopy, leaving its exhaust for the live animation.
- `hero-meteor.webp` isolates one charcoal asteroid with silver ridges and ember-red cracks, reused at different depths.
- `hero-exhaust.webp` uses a white-hot source and an amber filament trail that fades into transparency.
