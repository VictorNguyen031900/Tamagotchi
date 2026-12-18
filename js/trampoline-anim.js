/* ===================================================================
    trampoline-anim.js — the Play bounce show: when Play is pressed a
    trampoline pops in under the pet's feet and the pet squash-bounces
    on it for a couple of seconds while the play-row sprite animation
    loops above (js/sheet.js). Roaming pauses for the duration, just
    like the bed show.

    The art is procedural pixels drawn by tools/gen_sheets.py into
    sprites-v2/trampoline.png — same generator & grid rules as bed.png
    and cleanCrew.png. This file only builds the overlay and drives the
    bounce with a requestAnimationFrame loop: every transform (pet lift,
    trampoline pop-in and sink-away) is applied inline by JS each frame,
    so nothing here animates through CSS.

    Entry points:
      startTrampolineShow()   — called by js/actions.js on Play; returns
                                false when the pet is dead, the sheet is
                                missing or reduced motion was requested
      isTrampolineActive()    — true while the show owns the screen
                                (js/wandering.js pauses roaming on it)
      cancelTrampolineShow()  — call on restart / pet switch / death / any
                                other action key, like js/bed-anim.js

    Reduced motion gets no show at all: Play keeps its old sprite swap.
    =================================================================== */

const TRAMP = {
    popInMs: 240,      // trampoline rises in before the first bounce
    bounceMs: 540,     // time per full airborne cycle — three of these plus
                       // the pop-in and sink-away fit inside the 2 s action
                       // window js/actions.js resets to idle on
    bounces: 3,        // how many up-and-down hops to play
    decay: 0.78,       // amplitude multiplier after each bounce so it settles down
    maxRisePx: 58,     // highest the pet leaves the mat on its first bounce
    gapPx: 12,         // air gap between the pet's feet and the mat surface — the
                       // pet bounces ABOVE the trampoline instead of standing on it.
                       // Must match TRAMP_PLACEMENT.hoverPx in tools/gen_sheets.py.
    fadeMs: 140        // trampoline sinks away while the last landing settles
};

/* Sprite sheet — keep in sync with tools/gen_sheets.py (TRAMP_ROWS / make_tramp_sheet).
   One PNG: 4 columns x 1 row of native 128px cells, drawn at TRAMP_SHEET.framePx
   per cell on screen. Columns are the bounce phases: 0 taut rest, 1 compressed
   on landing, 2 rebound stretch, 3 settled ripple. */
const TRAMP_SHEET = {
    file: './sprites-v2/trampoline.png',
    cols: 4,            // grid columns of the sheet (matches GRID_COLS in the generator)
    framePx: 112,       // display size of one sheet cell
    rows: ['bounce'],   // single row of bounce phases
    frames: { bounce: 4 }
};

/* Placement contract with tools/gen_sheets.py (TRAMP_PLACEMENT): TRAMP_LAND_SPOT is
   a logical point (sheet-cell coordinates) on the mat surface; the show parks that
   surface TRAMP.gapPx BELOW the pet's foot line, so the pet bounces above the
   trampoline instead of standing on it. TRAMP_ANCHOR_Y is the native y in a PET cell
   measured from its feet — same convention as the bed's BED_SLEEP_SPOT / PET_ANCHOR_Y.
   Both must match the generator's numbers. */
const TRAMP_LAND_SPOT = { x: 64, y: 70 };
const TRAMP_ANCHOR_Y = 96;

// Preload the sheet once at page load so it's warm by the first Play press.
let trampSheetOk = false;
const trampSheetImg = new Image();
trampSheetImg.onload = () => { trampSheetOk = true; };
trampSheetImg.onerror = () => {
    console.warn('trampoline-anim.js: sprites-v2/trampoline.png is missing — Play will keep its old sprite swap');
};
trampSheetImg.src = TRAMP_SHEET.file;

/* Internal state ---------------------------------------------------------- */

let TRAMP_ACTIVE = false;  // true while a show owns the screen — js/wandering.js pauses roaming on it
let trampEl = null;        // live overlay element of the trampoline currently on screen (null when idle)
let trampRun = null;       // this performance's record: start timestamp, placement box and bounce bookkeeping
let trampRafId = null;     // requestAnimationFrame handle of the bounce loop
let trampTimers = [];      // pending step timers — cancelTrampolineShow() clears them all

// Schedule a choreography step after ms; tracked so cancelTrampolineShow()
// always catches it. Named laterTramp, not the generic `later` other modules
// declare — classic scripts share one global scope and duplicate declarations
// would silently clobber each other (see js/bed-anim.js).
function laterTramp(fn, ms) {
    const id = setTimeout(() => {
        trampTimers = trampTimers.filter(t => t !== id);
        fn();
    }, ms);
    trampTimers.push(id);
}

// Park the overlay under the pet with its mat surface a gapPx below the pet's
// foot line — same placement math js/bed-anim.js uses for the mattress. The box
// is clamped inside the LCD, but only against the roaming sprite's own floor
// (b.maxY + spriteSize), never against the sprite-roaming maxY: short screens
// can't fit a full trampoline *and* a hovering pet inside the roaming band, so
// js/trampoline-anim.js glides the pet into the feasible band first (see
// bounceSpotGlide) and this clamp simply guarantees the box stays visible.
function placeTrampUnderPet() {
    const b = screenBounds();
    const k = TRAMP_SHEET.framePx / 128;   // sheet-cell -> screen scale
    const s = WALK.spriteSize / 128;       // pet sheet-cell -> screen scale

    const footX = petPos.x + WALK.spriteSize / 2;      // screen x where the feet are
    const footY = petPos.y + TRAMP_ANCHOR_Y * s;       // …and its native "foot" line

    let bx = footX - TRAMP_LAND_SPOT.x * k;   // centred under the pet…
    let by = footY + TRAMP.gapPx - TRAMP_LAND_SPOT.y * k;  // …with the mat surface a gapPx below their feet

    const lcdH = b.maxY + WALK.spriteSize;   // .pet's full height (roaming maxY excludes the sprite box)
    bx = Math.min(Math.max(4, bx), Math.max(4, b.maxX - TRAMP_SHEET.framePx));
    by = Math.min(Math.max(4, by), Math.max(4, lcdH - TRAMP_SHEET.framePx));

    trampRun.box = { x: bx, y: by };
    trampEl.style.left = Math.round(bx) + 'px';
    trampEl.style.top = Math.round(by) + 'px';
}

// The pet's foot line has to land inside a narrow vertical band for the whole
// trampoline box to fit on the LCD while staying gapPx above their feet:
// [by 4 .. lcdH-framePx] inverted through the placement formula. Outside that
// band (only the extremes on short screens) the pet glides into it bed-style —
// roaming is already paused, so this reads as the pet hopping into position.
function bounceSpotGlide(b) {
    const s = WALK.spriteSize / 128;
    const k = TRAMP_SHEET.framePx / 128;
    const lcdH = b.maxY + WALK.spriteSize;

    const footYMin = 4 - TRAMP.gapPx + TRAMP_LAND_SPOT.y * k;              // box pinned at the top edge…
    const footYMax = (lcdH - TRAMP_SHEET.framePx) - TRAMP.gapPx + TRAMP_LAND_SPOT.y * k;  // …or legs on the LCD floor

    const footY = petPos.y + TRAMP_ANCHOR_Y * s;
    if (footY < footYMin || footY > footYMax) {
        const targetFootY = Math.min(Math.max(footY, footYMin), footYMax);
        const targetY = Math.min(Math.max(targetFootY - TRAMP_ANCHOR_Y * s, 0), b.maxY);

        const dist = Math.abs(targetY - petPos.y);
        petPos.y = targetY;   // roaming bookkeeping follows the hop…
        let glideMs = 0;      // zero when the pet is already a step from its spot
        if (dist < WALK.gridPx * 3) {
            petSprite.style.transition = 'none';
            void petSprite.offsetWidth;   // commit without sliding
        } else {
            glideMs = Math.min(560, Math.max(200, Math.round(dist * 1.7)));   // bed's walk pacing
            petSprite.style.transition = `transform ${glideMs}ms linear`;
            laterTramp(() => {
                petSprite.style.transition = 'none';
                void petSprite.offsetWidth;   // the hop lands where it was promised
            }, glideMs + 20);
        }
        renderPetTransform();
        return glideMs;
    }
    return 0;   // already in the band — start immediately
}

// Start a fresh bounce performance. Returns false when it can't run.
function startTrampolineShow() {
    cancelTrampolineShow();   // any earlier show is already done

    if (!gameState.isAlive) return false;          // dead pets don't bounce
    if (!trampSheetOk) return false;               // no trampoline art — caller keeps the plain swap
    if (REDUCED_MOTION) return false;              // less motion was asked for — no show at all

    trampRun = { start: 0, lastBounce: -1, faded: false };   // clock + bounce bookkeeping
    clearTimeout(retargetTimeout);   // roaming picks a new destination every few seconds —
                                     // don't let that flip the sprite's facing mid-bounce…

    TRAMP_ACTIVE = true;           // roaming pauses immediately — on short screens the pet
                                   // may first hop into the band where the show fits (see bounceSpotGlide)
    const glideMs = bounceSpotGlide(screenBounds());
    if (glideMs > 0) {
        laterTramp(startBounce, glideMs + 30);   // …then the trampoline lands and the bounces begin
    } else {
        startBounce();
    }
    return true;
}

// Drop the trampoline in under the pet and hand off to the bounce loop.
function startBounce() {
    buildTrampElement();
    trampRafId = requestAnimationFrame(trampTick);
}

// Build the trampoline overlay and spring it in from below. .tramp-overlay's
// z-index keeps it under the roaming sprite (see style.css), so the pet ends up
// bouncing ON the mat rather than hiding behind it.
function buildTrampElement() {
    const el = document.createElement('div');
    el.className = 'tramp-overlay';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="tramp-sprite"></div>';
    el.style.opacity = '0';                  // JS pop-in fades it up from nothing…
    el.style.transform = 'translateY(18px)';  // …and springs it in like a landing
    poopLayer.appendChild(el);
    trampEl = el;

    placeTrampUnderPet();   // park the overlay under the pet's feet
    showTrampFrame(0);      // taut rest while it pops in
}

// Same background-position trick as js/bed-anim.js — one row, four phase cells.
function showTrampFrame(col) {
    const sprite = trampEl && trampEl.querySelector('.tramp-sprite');
    if (!sprite || !TRAMP_SHEET.rows.includes('bounce')) return;
    Object.assign(sprite.style, {
        backgroundImage: `url('${TRAMP_SHEET.file}')`,
        backgroundSize: `${TRAMP_SHEET.cols * TRAMP_SHEET.framePx}px ${TRAMP_SHEET.rows.length * TRAMP_SHEET.framePx}px`,
        backgroundPosition: `-${col * TRAMP_SHEET.framePx}px 0`
    });
}

// Which of the four sheet cells matches this moment of the bounce. p is the phase
// inside the current cycle (0 at a landing, back to 1 on it), r is how far up the
// pet is right now relative to that bounce's amplitude.
function trampFrameFor(p, r) {
    if (r < 0.06 || p > 0.9) return 1;                 // compressed — landing squash
    if (p < 0.45 && r > 0.2) return 2;                  // rebound stretch on the way up
    if (p >= 0.45 && p < 0.78 && r > 0.1) return 3;     // settled ripple around the apex
    return 0;                                           // taut rest / falling through
}

// One frame of the show: pop-in, then a sine arc per bounce with the sheet's
// squash frames synced to contact and rebound.
function trampTick(ts) {
    if (!TRAMP_ACTIVE || !trampEl) return;   // cancelled or faded out mid-frame
    trampRafId = requestAnimationFrame(trampTick);

    if (!trampRun.start) trampRun.start = ts;   // first frame anchors the clock
    const t = ts - trampRun.start;
    const k = TRAMP_SHEET.framePx / 128;

    // Pet transform baseline — the exact string js/wandering.js would write, so
    // the show only adds the vertical hop on top of where roaming left it
    const base = `translate(${petPos.x}px, ${petPos.y}px)` + (petFacingLeft ? ' scaleX(-1)' : '');

    let rise = 0;
    let col = 0;

    if (t < TRAMP.popInMs) {
        // Pop-in: the trampoline springs up from below as it fades in
        const q = t / TRAMP.popInMs;
        trampEl.style.opacity = String(q);
        trampEl.style.transform = `translateY(${Math.round((1 - q) * 18)}px)`;
    } else {
        const tb = t - TRAMP.popInMs;
        const i = Math.floor(tb / TRAMP.bounceMs);   // which bounce we're on

        if (i >= TRAMP.bounces) {
            // The last landing is done — sink the trampoline away over the fade window
            const f = Math.min(1, (tb - TRAMP.bounces * TRAMP.bounceMs) / TRAMP.fadeMs);
            trampEl.style.opacity = String(1 - f);

            if (!trampRun.faded) {
                trampRun.faded = true;
                SFX.boing();   // one final springy wobble as it sinks
                spawnSparkles(trampRun.box.x + TRAMP_LAND_SPOT.x * k,   // a little fluff
                              trampRun.box.y + TRAMP_LAND_SPOT.y * k - 8, ['w']);
            }

            if (f >= 1) { finishTrampShow(); return; }   // the loop stops itself here
        } else {
            const p = (tb % TRAMP.bounceMs) / TRAMP.bounceMs;   // phase inside this cycle
            const amp = TRAMP.maxRisePx * Math.pow(TRAMP.decay, i);
            rise = amp * Math.sin(Math.PI * p);

            if (i > trampRun.lastBounce) {          // just landed — spring back up
                SFX.boing();
                trampRun.lastBounce = i;
            }
            col = trampFrameFor(p, rise / amp);
        }
    }

    showTrampFrame(col);
    petSprite.style.transform = base + ` translateY(${(-rise).toFixed(2)}px)`;
}

// The show is over: take the overlay away, hand the transform back to roaming
// and let js/wandering.js hop again underneath it.
function finishTrampShow() {
    if (trampRafId !== null) { cancelAnimationFrame(trampRafId); trampRafId = null; }
    TRAMP_ACTIVE = false;

    renderPetTransform();       // pet back on its exact pre-show spot, grounded
    startWandering();           // …so roaming re-arms itself after the pause

    if (trampEl) { trampEl.remove(); trampEl = null; }
    trampRun = null;
}

// Stop everything mid-show (restart, pet switch, death...). Idempotent.
function cancelTrampolineShow() {
    for (const t of trampTimers) clearTimeout(t);
    trampTimers = [];
    if (trampRafId !== null) { cancelAnimationFrame(trampRafId); trampRafId = null; }
    if (trampEl) trampEl.remove();
    trampEl = null;
    trampRun = null;
    TRAMP_ACTIVE = false;

    // Interrupted mid-glide? Stop sliding, the way a cancelled bed stroll does.
    petSprite.style.transition = 'none';
    void petSprite.offsetWidth;   // commit the spot without sliding into it
}

// Read by js/wandering.js to pause roaming while a show owns the screen
function isTrampolineActive() {
    return TRAMP_ACTIVE;
}