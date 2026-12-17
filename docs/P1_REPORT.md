# Phase 1 report — playable loop

Date: 17–18 December 2026

The greybox stage was folded into the full build: the loop was wired once against the real asset pipeline instead of being rebuilt twice. The loop is verified on the final build by `tools/qa_flow.mjs` (headed Chromium, 540×960, real GPU).

## What works

- Date → season from one config (`src/seasons/config.ts`). Default `2027-12-31` → winter; `2027-10-15` → autumn; `2028-04-15` → spring; `2028-07-15` → summer.
- Rover auto-forwards, drag / arrow keys steer within the path, body rolls while pods stay level.
- Collectibles: pink rings, gold octahedrons, cyan crystals; counter and progress bar update.
- Pause / Resume, Skip (jump to destination), Agenda, Back (date sheet), Menu.
- Arrival: "Reached destination" pill, Date Tree card, four hanging tags with DOM labels (Reflect & Plan, Year-End Review, Gratitude List, Goals `<year+1>`).
- Look Around: drag to orbit, yaw clamped to ±110°, pitch clamped to −10°…35°.
- Reminders: add, edit, delete in the Agenda sheet, stored in `localStorage` per date, survive reload.
- Sheets close with Escape, the close button or the backdrop.

## Gate: playable start to end

`node tools/qa_flow.mjs --url http://127.0.0.1:4173` → **31 checks passed, 0 failed**, 0 console errors, 0 page errors.

Report: [`docs/proof/flow-report.json`](proof/flow-report.json). Screenshots: `flow-date.png`, `flow-agenda.png`, `flow-look.png`, `flow-menu.png`.
