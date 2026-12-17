# Phase 4 report — autumn destination

Date: 18 December 2026

Gate screenshot: [`docs/proof/p4-tree.png`](proof/p4-tree.png) (540×960, headed Chromium, `?date=2027-10-15&jump=destination`). Reference: `refs/autumn_tree.png`. Look-around proof: [`docs/proof/p6-look.png`](proof/p6-look.png) (`?look=-70,18`).

## What is in the clearing

- Hero maple (31.6k tris) with a glowing mint ring at the roots.
- Four hanging tags with DOM chips: Reflect & Plan, Year-End Review, Gratitude List, Goals 2028. Chips are projected from the 3D tag anchors every frame and centred on the wooden boards.
- Lantern signpost with a flickering warm point light and additive glow sprite.
- Curved stone path, stream with scrolling shader, waterfall with mist sprite, cliff rocks, three low-poly mountains behind the fog.
- "Reached destination" pill, Date Tree card (reminder count + next reminder), Look Around button, look hint.

## Visual QA rounds

### Round 1

1. **Camera too close** — trunk filled the frame, rover too large. Fix: destination orbit pivot moved back (radius 4.75 → 7.0 m), FOV 56 → 62 at the destination, look target raised to y 3.15.
2. **Tags misaligned** — DOM chips floated above the boards. Fix: anchor is now computed from the board's bounding-box centre (`Box3.setFromObject`) plus 0.24 m toward the camera; chip transform is `translate(-50%, -50%)`.
3. **Stream, waterfall and lantern out of frame** — they sat at x ≈ −7…−11 m, outside the 33° horizontal FOV. Fix: stream, waterfall, cliff rocks and bank stones shifted ~3.5 m toward the centre; lantern moved to local (−2.95, −2.6).
4. **Foreground grass too tall** — clearing grass/fern scales reduced to 0.5–0.9.
5. **Hero canopy too sparse** — leaf count multiplier raised (hero 0.95 of the original 14k cards with larger cards).

### Round 2

- Checked `p4-tree.png`: tree canopy fills the top, stream/waterfall visible at left, lantern at left edge, tags aligned, rover centred in front of the roots, HUD switches to the Date Tree card.
- Look-around checked at yaw −70°, pitch 18°: camera stays inside the clearing, no unbuilt area is visible.

## Remaining differences

- The reference tree is wider and more gnarled, with a visible root flare; ours is a straighter trunk with buttress roots.
- The reference stream is wider and runs across the foreground; ours is a narrower ribbon behind the lantern.
- Mountains are faint behind the fog; the reference has a clearer snow-capped peak.
- The reference has stronger rim light on the trunk and a brighter glow ring.

## Gate numbers

Draw calls 126, triangles 233,760, 4 visible tags, 0 console errors, 0 page errors. Report: [`docs/proof/p4-tree-report.json`](proof/p4-tree-report.json).
