/* ===================================================================
    clean-anim.js — the mop-and-bucket clean-up show: when Clean is
    pressed with messes on screen, a bucket + mop hop onto the LCD,
    glide over to each mess in turn, scrub it away under a spray of
    sparkles, take a victory twirl and then head for the exit.

    The artwork is sprite-based: walk/scrub/joy frames from
    sprites-v2/cleanCrew.png, drawn with the same tools as the pet sheets
    (tools/gen_sheets.py). This file only builds the crew overlay, moves it
    and schedules each step of the choreography. It reuses screenBounds()
    from wandering.js, poopLayer from state.js, the poops list and
    clearAllPoops() from poop.js, and playNoise() from sound.js for a
    subtle swish per scrub stroke.

    Entry points:
      startCleaningAnimation()  — called by js/actions.js on clean-up;
                                   falls back to a plain wipe when there
                                   is nothing to sweep (or reduced motion)
      cancelCleaningAnimation() — call whenever the screen resets
                                   (restart, pet switch, death) so a
                                   leftover crew can't walk off with the
                                   next pet's messes
    =================================================================== */

const CLEAN = {
    popInMs: 320,      // bounce-in time before the first leg of the walk
    legMinMs: 160,     // shortest glide between two spots
    legMaxMs: 460,     // longest — short hops never slow down more than this
    pxPerMs: 1.5,      // walk speed; distance × this = leg duration (clamped)
    strokesPerPile: 3, // swish strokes per mess before it's gone
    strokeMs: 200,     // one stroke — scrub row frames tick at this same pace
    pauseBetweenMs: 170, // little pause after a mess is finished
    victoryPauseMs: 300, // twirl time before the crew leaves
    leaveMs: 480       // slide out of the screen
};

/* Crew geometry — these numbers anchor JS positioning. The sheet's mop-head
   ground point (MOP_BASE in tools/gen_sheets.py, logical 80,100) is what gets
   planted on the pile being scrubbed; .sprite-crew's screen-space offset in
   style.css lands it at exactly (MOP_CENTER_X, HEAD_DROP_Y) from the box's
   top-left corner. */
const CREW_W = 92;         // .clean-crew box width (px) — keep in sync with CSS
const MOP_CENTER_X = 46;   // x offset of the mop-head ground point from the box edge
const HEAD_DROP_Y = 58;    // y offset from the box top down to the mop-head floor point

/* Sprite sheet — keep in sync with tools/gen_sheets.py (CREW_ROWS / CREW_POSES).
   One PNG: 4 columns × 3 rows of 128px cells, each cell drawn at display size
   .sprite-crew framePx below. */
const CREW_SHEET = {
    file: './sprites-v2/cleanCrew.png',
    cols: 4,        // grid columns of the sheet (matches GRID_COLS in the generator)
    framePx: 96,    // display size of one sheet cell
    rows: ['walk', 'scrub', 'joy'],
    frames: { walk: 4, scrub: 3, joy: 4 },
    tickMs: { walk: 150, scrub: CLEAN.strokeMs, joy: 120 } // frame pacing per phase
};

// Preload the sprite sheet once at page load so it's warm by the first
// Clean press. The browser fetches frames on demand while a show runs.
const crewSheetImg = new Image();
crewSheetImg.onerror = () => {
    console.warn('clean-anim.js: sprites-v2/cleanCrew.png is missing — the cleaning show will render blank');
};
crewSheetImg.src = CREW_SHEET.file;

let spritePhase = 'walk';  // which sheet row the ticker should cycle through
let spriteFrame = 0;       // current frame column for that phase
let spriteChainTimer = null; // pending next-frame timer, cancelled on phase change

// Start cycling a sheet row. Called at every choreography phase change.
function setSpritePhase(phase) {
    if (!crewEl) return;
    spritePhase = phase;
    spriteFrame = 0;
    clearTimeout(spriteChainTimer);    // retire the previous phase's frame chain
    showSpriteFrame(phase, 0);
    scheduleSpriteNext();
}

// Advance the current row at its per-phase cadence (scrub strokes stay in
// step with the swish timing because both use CLEAN.strokeMs)
function scheduleSpriteNext() {
    spriteChainTimer = later(() => {
        if (!crewEl) return;
        const n = CREW_SHEET.frames[spritePhase];
        spriteFrame = (spriteFrame + 1) % n;
        showSpriteFrame(spritePhase, spriteFrame);
        scheduleSpriteNext();
    }, CREW_SHEET.tickMs[spritePhase]);
}

// Park the overlay on one sheet cell — same background-position trick as js/sheet.js
function showSpriteFrame(phase, col) {
    const el = crewEl.querySelector('.sprite-crew');
    if (!el || !CREW_SHEET.rows.includes(phase)) return;
    el.style.backgroundImage = `url('${CREW_SHEET.file}')`;
    el.style.backgroundSize = `${CREW_SHEET.cols * CREW_SHEET.framePx}px ${CREW_SHEET.rows.length * CREW_SHEET.framePx}px`;
    el.style.backgroundPosition = `-${col * CREW_SHEET.framePx}px -${CREW_SHEET.rows.indexOf(phase) * CREW_SHEET.framePx}px`;
}

// Start a fresh performance for this press. Returns false when there's nothing to sweep.
function startCleaningAnimation() {
    cancelCleaningAnimation(); // any earlier show is already done

    // Nothing on screen (or the player asked for less motion) — plain wipe, as always
    const piles = poops.filter(el => el.isConnected);
    if (piles.length === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        clearAllPoops();
        return false;
    }

    buildCrewElement();

    // Drop the crew in at the bottom centre of the screen, then choreograph from there
    const b = screenBounds();
    const startX = b.maxX / 2 + 4 - MOP_CENTER_X;
    const startY = b.maxY - 14 - HEAD_DROP_Y;

    placeCrew(startX, startY);
    crewEl.classList.add('entering'); // little bounce-in

    run = { piles: orderPilesNearby(piles, startX + MOP_CENTER_X, b.maxY - 14), i: 0 };
    later(() => {
        if (!run || !crewEl) return;
        crewEl.classList.remove('entering');
        stepRun();
    }, CLEAN.popInMs);

    return true;
}

// Stop everything mid-show (restart, pet switch, death...). Idempotent.
function cancelCleaningAnimation() {
    for (const t of cleanTimers) clearTimeout(t);
    cleanTimers = [];
    run = null;
    if (crewEl) crewEl.remove();
    crewEl = null;
}

/* Internal state ---------------------------------------------------------- */

let crewEl = null;    // the live mop-and-bucket overlay element
let cleanTimers = []; // pending step timers — cancel() clears them all
let run = null;       // this performance's ordered pile list + progress, or null when idle

// Schedule a choreography step after ms; tracked so cancel() always catches it
function later(fn, ms) {
    const id = setTimeout(() => {
        cleanTimers = cleanTimers.filter(t => t !== id);
        fn();
    }, ms);
    cleanTimers.push(id);
}

// Build the sprite-sheet crew overlay and drop it into the messes' coordinate
// space. .crew-inner mirrors when walking left (.clean-crew.flip), while
// .crew-hop keeps its own transforms for the bounce-in and walk-bounce effects.
function buildCrewElement() {
    const crew = document.createElement('div');
    crew.className = 'clean-crew';
    crew.setAttribute('aria-hidden', 'true');
    crew.innerHTML =
        '<div class="crew-inner">' +
            '<div class="crew-hop">' +
                '<div class="sprite-crew"></div>' +
                '<div class="crew-shadow"></div>' +
            '</div>' +
        '</div>';

    crewEl = crew;
    poopLayer.appendChild(crew);

    // Park the overlay on the sheet's walk row and start cycling it
    showSpriteFrame('walk', 0);
}

// Walk order: closest mess first, then whatever is nearest the next spot
function orderPilesNearby(piles, fromX, fromY) {
    const remaining = piles.slice();
    const route = [];
    let cx = fromX;
    let cy = fromY;
    while (remaining.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
            const d = Math.hypot(parseFloat(remaining[i].style.left) - cx,
                                  parseFloat(remaining[i].style.top) - cy);
            if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        const pile = remaining.splice(bestIdx, 1)[0];
        route.push(pile);
        // The mop stays parked at this pile, so the next leg starts from here.
        // Piles are 44px sprite cells (POOP_SHEET in js/poop.js) grounded at
        // their bottom edge — footprint centre/ground come from its helper.
        const fp = pileFootprint(pile);
        cx = fp.x;
        cy = fp.y;
    }
    return route;
}

// Put the crew at (x, y) — the coordinates of its box's top-left corner
function placeCrew(x, y, animateMs) {
    const b = screenBounds();
    // Keep it on-screen — but anchor the side clamp to the mop head's planted
    // point (box edge + MOP_CENTER_X), not the whole 92px box. Clamping the
    // box itself drags the crew short of piles near an LCD edge, which reads
    // as them scrubbing beside (not over) the mess. The bounds below cover
    // every spot makeRandomPoopSpot() can produce, so no pile ever gets
    // nudged off target; a flipped bucket can still poke a few px past one
    // edge when it drags behind, just like before. The mop head mustn't dive
    // through the floor at the very bottom, so y stays clamped too.
    const headX = x + MOP_CENTER_X;
    x = Math.min(Math.max(headX, -8), b.maxX + 22) - MOP_CENTER_X;
    y = Math.min(Math.max(y, -12), b.maxY - HEAD_DROP_Y + 40);
    if (animateMs) {
        crewEl.style.transition = 'transform ' + animateMs + 'ms linear';
    } else {
        crewEl.style.transition = 'none';
        void crewEl.offsetWidth; // commit the new spot without sliding into it
    }
    crewEl.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
}

// The current pile's scrub point in .pet coordinates (crew-box top-left that puts
// the mop-head floor-line exactly on the middle of the pile's footprint — see
// pileFootprint() in js/poop.js for where a mess's mound actually sits)
function pileScrubSpot(pile) {
    const fp = pileFootprint(pile);
    return { x: fp.x - MOP_CENTER_X, y: fp.y - HEAD_DROP_Y };
}

// Where the crew's box top-left currently is (read back from its inline transform)
function parseCrewPos() {
    const m = /translate\((-?\d+(?:\.\d+)?)px,\s*(-?\d+(?:\.\d+)?)px\)/.exec(crewEl.style.transform);
    return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 0, y: 0 };
}

/* Choreography ----------------------------------------------------------- */

// One step of the show: walk to the next mess, or finish when it's all gone
function stepRun() {
    if (!crewEl || !run) return;

    // Done with the route → take a bow and get off the screen
    if (run.i >= run.piles.length) {
        victoryTwirlAndLeave();
        return;
    }

    const pile = run.piles[run.i];

    // A mess may have vanished while we were walking (pet switch / restart wiped
    // the screen mid-show) — skip past it and carry on with the next one
    if (!pile.isConnected) {
        run.i++;
        stepRun();
        return;
    }

    const spot = pileScrubSpot(pile);
    walkToSpot(spot, () => scrubPile());
}

// Glide the crew to (x, y), facing the right way along the way
function walkToSpot(spot, onArrive) {
    setSpritePhase('walk');
    const cur = parseCrewPos();
    if (spot.x - cur.x < -4) crewEl.classList.add('flip');  // bucket drags behind when heading left
    else crewEl.classList.remove('flip');

    const dist = Math.hypot(spot.x - cur.x, spot.y - cur.y);
    const legMs = Math.min(CLEAN.legMaxMs, Math.max(CLEAN.legMinMs, Math.round(dist * CLEAN.pxPerMs)));

    placeCrew(spot.x, spot.y, legMs);
    crewEl.querySelector('.crew-hop').classList.add('walking'); // little hop-bounce while moving
    later(() => {
        if (!crewEl) return;
        crewEl.querySelector('.crew-hop').classList.remove('walking');
        onArrive();
    }, legMs + 20);
}

// Three swish strokes, then the mess is swept away
function scrubPile() {
    setSpritePhase('scrub');
    const pile = run.piles[run.i];
    let stroke = 0;

    function nextStroke() {
        if (!crewEl || !run || stroke >= CLEAN.strokesPerPile) return finish();

        if (stroke === 1) {
            // Halfway through: the pile starts shrinking under the mop
            pile.classList.add('wiping');
        }
        playNoise({ dur: 0.045, vol: 0.09, filterType: 'highpass', cutoff: 2600 }); // soft shush

        stroke++;
        later(nextStroke, CLEAN.strokeMs);
    }

    function finish() {
        if (!crewEl || !run) return;
        spawnSparkles(parseCrewPos().x + MOP_CENTER_X, parseCrewPos().y + HEAD_DROP_Y); // sparkle burst on the spot
        pile.remove();
        run.i++;
        later(stepRun, CLEAN.pauseBetweenMs);
    }

    nextStroke();
}

// Last mess gone: hop the crew around for joy, then slide it up and out
function victoryTwirlAndLeave() {
    setSpritePhase('joy'); // the sheet's joy row hops about while we twinkle off
    later(() => {
        if (!crewEl) return;
        spawnSparkles(parseCrewPos().x + MOP_CENTER_X, parseCrewPos().y + HEAD_DROP_Y - 8); // a final shimmer
        later(() => {
            if (!crewEl) return;
            const cur = parseCrewPos();
            crewEl.style.transition = 'transform ' + CLEAN.leaveMs + 'ms ease-in, opacity ' + CLEAN.leaveMs + 'ms ease-out';
            crewEl.style.transform = 'translate(' + Math.round(cur.x) + 'px,' + Math.round(cur.y - 96) + 'px)';
            crewEl.style.opacity = '0';
            later(() => {
                if (crewEl) { crewEl.remove(); crewEl = null; } // the last timer out of cleanTimers
                run = null;
            }, CLEAN.leaveMs);
        }, CLEAN.victoryPauseMs + 40);
    }, CLEAN.victoryPauseMs - 120);
}

/* Sparkle spray ------------------------------------------------------------ */

// Pop a few pixel sparkles up from (cx, cy) — colours rotate so it doesn't look identical.
// cx/cy are screen-pixel coords inside .pet (the same space the messes live in).
// Optional palette overrides the default white/gold/blue mix (js/xp-anim.js asks for gold).
function spawnSparkles(cx, cy, palette) {
    const colors = palette || ['w', 'y', 'b'];
    for (let i = 0; i < 4; i++) {
        const s = document.createElement('span');
        s.className = 'sparkle sparkle-' + colors[i % colors.length];
        const ang = Math.random() * Math.PI - Math.PI / 2; // mostly upward-ish fan
        s.style.left = (cx + Math.round(Math.cos(ang) * (5 + i))) + 'px';
        s.style.top = (cy - 4) + 'px';
        s.style.setProperty('--dx', Math.round(Math.sin(ang) * 10 + (i - 1.5) * 6) + 'px');
        poopLayer.appendChild(s);
        setTimeout(() => s.remove(), 700); // sparkles outlive the choreography; clean them up here
    }
}