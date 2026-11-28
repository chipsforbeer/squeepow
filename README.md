# SQUEEPOW!

The world's first pressure-sensitive dermatological entertainment platform™.

A Candy Crush style zit popping game you play with a MacBook trackpad. Pinch to **squeeze**, press down to **push**. In Safari, Force Touch reads how hard you press.

Live at **https://badprompts.pages.dev/squeepow/**

> **Meant to be played on a Mac laptop in Safari.** It needs a MacBook Force Touch trackpad, and only Safari passes trackpad pressure to web pages. Other browsers and devices get fallback controls (see below), but that's not the real squeeze.

## How it plays
- Each zit has a progress meter: how far the core has risen. It only moves when your **squeeze** and **pressure** are inside its requirements, and those requirements shift as it rises. Hard zits want a gentle start and a firm finish.
- The bars float next to the zit you're working on, with a yellow ring on the zit for pop progress. Pushing above the green pressure band is faster, but it hurts. Fill the OUCH meter and you faint.
- Every level has a timer, because Mom is coming. Faster pops, less pain and combos earn more points and stars.
- 100 levels over 5 worlds (Forehead, T-Zone, Nose, Chin, Back). A boss every 10th level, shown in perspective. Some levels are microscope cross-sections, picked at random.
- Species: Rookie Whitehead, Blackheadus Maximus, The Yellow Volcano, Angry Red Bump, Ingrown Hairbert, Shy Guy (it hides if you push too hard), The Deep State (a cyst) and Mount Zitsuvius (three chambers).

## Input
| Device | Squeeze | Pressure |
| --- | --- | --- |
| Mac + Safari | trackpad pinch (or click + drag) | Force Touch (`webkitForce`) |
| Mac + Chrome/Firefox | trackpad pinch | hold SPACE, or click + drag: sideways = squeeze, up = push |
| Phone / tablet | two-finger pinch | builds while held (or real touch force where available) |
| Mouse | click + drag sideways | drag up |

**Grip order on a Mac: click and hold first, then pinch.** macOS only reports Force Touch pressure while the trackpad is clicked, and once a two-finger pinch has started it won't register a click until you lift. macOS also cancels the deep press if the clicked finger slides after the click, so keep it still and squeeze with the other finger. A web page can't override either rule, so the game spots both and coaches you.

The **Squeeze Lab** on the title screen shows which sensors your browser exposes, draws a live force trace and calibrates your max force.

## Dev
```bash
npm install
npm run dev
npm run build   # builds with base /squeepow/ for badprompts
```
Vite + three.js. The "3D 8-bit" look is a low-res render target plus a post pass: depth outlines, ordered dithering, a limited palette and a microscope lens. All sound is synthesized with WebAudio.

Not medical advice. Please see a dermatologist.
