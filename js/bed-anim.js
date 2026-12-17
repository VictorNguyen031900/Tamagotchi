/* ===================================================================
    bed-anim.js — the sleep choreography: when Sleep is pressed a bed
    pops in beside the pet, the pet hops over onto it and settles into
    the sheet's sleep animation. Pressing Sleep again (or tapping the
    sleeping pet, or any other action key) wakes it up and sends the bed
    off to dream land.

    The bed art is procedural pixels drawn by tools/gen_sheets.py into
    sprites-v2/bed.png — same generator & grid rules as cleanCrew.png and
    the shop icons. This file only builds the overlay, walks the pet to
    the mattress and schedules each step: same ticker & tracked-timer
    cancel pattern as js/clean-anim.js and js/xp-anim.js. It reuses
    screenBounds()/petPos/petFacingLeft/renderPetTransform() from
    js/wandering.js, poopLayer from state.js and spawnSparkles() from
    js/clean-anim.js.

    Entry points:
      startBedSequence()   — called by js/actions.js on Sleep; returns
                            false when the pet is dead or the bed sheet is
                            missing (the caller then keeps the old frozen
                            sleep pose)
      wakeFromBed()        — pet hops back to where it slept from and the
                            bed fades out; roaming resumes afterwards
      isBedActive()        — true while a tuck-in or wake show owns the screen
      cancelBedSequence()  — call on restart / pet switch / death, like the
                            mop and chomp shows (js/main.js, js/pets.js,
                            js/stats.js)

    Reduced motion gets the silent version: bed + pet are placed instantly,
    no pop-in, no walk, no breathing frames.
    =================================================================== */

const BED = {
    popInMs: 320,      // bounce-in time before the pet starts its stroll to the bed
    spawnOffsetPx: 150,// how far from the pet the bed pops in — clamped to fit the LCD
    legMinMs: 200,     // shortest hop onto the mattress
    legMaxMs: 560,     // longest — a short stroll shouldn't crawl
    pxPerMs: 1.7,      // walk speed; distance × this = travel time (clamped)
    settleMs: 240,     // little pause after landing before the sleep pose takes over
    wakeHopMs: 380,    // hop-off length when waking up
    bedFadeMs: 520     // fade-out of the bed while the pet hops away
};

/* Bed geometry — keep in sync with BED_PLACEMENT / draw_bed() in tools/gen_sheets.py.
   BED_SLEEP_SPOT is a logical point (sheet-cell coordinates) where the sleeping
   pet's anchor lands: x sits right of the pillow on bare mattress, y mid-slab so
   the belly sinks into it instead of hovering above. PET_ANCHOR_Y is the native
   y in the PET cell placed there — its x is always the cell centre (64). */
const BED_SLEEP_SPOT = { x: 92, y: 84 };
const PET_ANCHOR_Y = 96;

/* Sprite sheet — keep in sync with tools/gen_sheets.py (BED_ROWS / make_bed_sheet).
   One PNG: 4 columns × 1 row of native 128px cells, drawn at BED_SHEET.framePx
   per cell on screen. */
const BED_SHEET = {
    file: './sprites-v2/bed.png',
    cols: 4,            // grid columns of the sheet (matches GRID_COLS in the generator)
    framePx: 120,       // display size of one sheet cell
    rows: ['rest'],     // single row of breathing frames
    frames: { rest: 4 },
    tickMs: { rest: 340 }   // frame pacing for the "breathing" cycle
};

// js/sheet.js already declares this global — redeclaring const here would be a
// duplicate-declaration SyntaxError that kills the whole script, so we reuse it.

// Preload the sheet once at page load so it's warm by the first Sleep press.
let bedSheetOk = false;
const bedSheetImg = new Image();
bedSheetImg.onload = () => { bedSheetOk = true; };
bedSheetImg.onerror = () => {
    console.warn('bed-anim.js: sprites-v2/bed.png is missing — sleep will fall back to the old frozen pose');
};
bedSheetImg.src = BED_SHEET.file;

/* Internal state ---------------------------------------------------------- */

let BED_ACTIVE = false;  // true while a show owns the screen — js/wandering.js pauses roaming on it
let bedEl = null;        // live overlay element of the bed currently on screen (null when idle)
let sleepRun = null;     // this performance's record: where the pet came from, or null when idle
let bedTimers = [];      // pending step timers — cancelBedSequence() clears them all
let bedFrameChain = null;// frame-chain timer for the bed's breathing row
let bedFrame = 0;        // current column of the "rest" row

// Schedule a choreography step after ms; tracked so cancelBedSequence() always
// catches it. Named laterBed, not the generic `later` that js/clean-anim.js
// declares too — both are classic scripts sharing one global scope, and with
// duplicate declarations the last-loaded copy wins. Every mop timer once landed
// in bedTimers instead of cleanTimers, so a Sleep-key press mid-clean-up then
// cleared all of them and froze the show in place.
function laterBed(fn, ms) {
    const id = setTimeout(() => {
        bedTimers = bedTimers.filter(t => t !== id);
        fn();
    }, ms);
    bedTimers.push(id);
}

// Park the overlay on one cell of the "rest" row — same background-position
// trick as js/sheet.js and js/clean-anim.js
function showBedFrame(col) {
    const sprite = bedEl && bedEl.querySelector('.bed-sprite');
    if (!sprite || !BED_SHEET.rows.includes('rest')) return;
    Object.assign(sprite.style, {
        backgroundImage: `url('${BED_SHEET.file}')`,
        backgroundSize: `${BED_SHEET.cols * BED_SHEET.framePx}px ${BED_SHEET.rows.length * BED_SHEET.framePx}px`,
        backgroundPosition: `-${col * BED_SHEET.framePx}px 0`
    });
}

// Cycle the bed's breathing frames; a missing overlay ends the chain quietly
function scheduleBedFrameNext() {
    bedFrameChain = setTimeout(() => {
        if (!bedEl) return;   // bed gone (cancelled or faded out mid-show)
        bedFrame = (bedFrame + 1) % BED_SHEET.frames['rest'];
        showBedFrame(bedFrame);
        scheduleBedFrameNext();
    }, BED_SHEET.tickMs['rest']);
}

function startBedBreathing() {
    if (REDUCED_MOTION) return;   // static rest frame only — respect the preference
    bedFrame = 0;
    showBedFrame(0);
    scheduleBedFrameNext();
}

// Start a fresh tuck-in performance. Returns false when it can't run.
function startBedSequence() {
    cancelBedSequence(); // any earlier show is already done

    if (!gameState.isAlive) return false;        // dead pets don't tuck in
    if (!bedSheetOk) return false;               // no bed art — caller keeps the old pose

    const b = screenBounds();
    sleepRun = { origin: { x: petPos.x, y: petPos.y } };  // where to hop back to on wake-up

    clearTimeout(retargetTimeout);   // roaming picks a new destination every few
                                     // seconds — don't let that flip the sprite's
                                     // facing mid-stroll (startWandering() re-arms it
                                     // once the pet is awake again)

    buildBedElement(b);

    if (REDUCED_MOTION) {
        bedEl.classList.remove('entering');   // no bounce-in for folks who ask for less motion
        snapPetOntoBed();                     // bed + pet land silently, side by side
        gameState.currentAction = 'sleep';
        BED_ACTIVE = true;
        return true;
    }

    BED_ACTIVE = true;
    gameState.currentAction = 'idle';       // pet watches the bed land…
    laterBed(() => {
        if (!bedEl || !sleepRun) return;
        gameState.currentAction = 'walk';   // …then hops over (sheet row animates it)
        walkPetToBed(settleOnBed);
    }, BED.popInMs + 20);

    return true;
}

// Build the bed overlay and drop it in at its resting spot with a bounce-in.
// .bed-overlay's z-index keeps it under the roaming sprite (see style.css), so
// the pet ends up visibly lying on top of the mattress rather than behind it.
function buildBedElement(b) {
    const el = document.createElement('div');
    el.className = 'bed-overlay entering';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="bed-sprite"></div>';
    poopLayer.appendChild(el);
    bedEl = el;

    placeBedAtSpawn(b);   // park the overlay (left/top like the messes do)
    startBedBreathing();  // z-bubbles drift while the pet walks over
}

// Where the bed should rest: a step or two from the pet, toward the roomier
// half of the screen, clamped so the whole box stays on the LCD.
function placeBedAtSpawn(b) {
    const k = BED_SHEET.framePx / 128;   // sheet-cell -> screen scale
    const petCenterX = petPos.x + WALK.spriteSize / 2;
    const side = petCenterX < b.maxX / 2 ? 1 : -1;

    // Put the mattress's sleep spot just past the pet's edge, then clamp the box
    const bx = Math.min(Math.max(
        petCenterX + side * (BED.spawnOffsetPx - WALK.spriteSize / 2) - BED_SLEEP_SPOT.x * k,
        4), Math.max(4, b.maxX - BED_SHEET.framePx));
    // Let the bed's bottom edge sit on the LCD floor — like furniture would —
    // but never let the box tip past that floor into the status line below
    const by = Math.max(4, Math.min(b.maxY + WALK.spriteSize - BED_SHEET.framePx, b.maxY));

    sleepRun.bedBox = { x: bx, y: by };
    bedEl.style.left = Math.round(bx) + 'px';
    bedEl.style.top = Math.round(by) + 'px';
}

// Pet's box top-left that puts its native anchor point exactly on the mattress surface
function petSpotOnBed(bedBox) {
    const k = BED_SHEET.framePx / 128;   // bed sheet-cell -> screen scale
    const s = WALK.spriteSize / 128;     // pet sheet-cell -> screen scale
    return {
        x: bedBox.x + BED_SLEEP_SPOT.x * k - 64 * s,
        y: bedBox.y + BED_SLEEP_SPOT.y * k - PET_ANCHOR_Y * s
    };
}

// Snap the pet straight onto the mattress (reduced-motion path)
function snapPetOntoBed() {
    const spot = petSpotOnBed(sleepRun.bedBox);
    const b = screenBounds();
    petPos.x = Math.min(Math.max(spot.x, 0), b.maxX);
    petPos.y = Math.min(Math.max(spot.y, 0), b.maxY);
    petSprite.style.transition = 'none';
    void petSprite.offsetWidth;   // commit the new spot without sliding into it
    renderPetTransform();
}

// Glide the pet onto the mattress cycling the walk row, facing the right way
function walkPetToBed(onArrive) {
    const dest = petSpotOnBed(sleepRun.bedBox);
    const b = screenBounds();
    dest.x = Math.min(Math.max(dest.x, 0), b.maxX);
    dest.y = Math.min(Math.max(dest.y, 0), b.maxY);

    facePetToward(dest.x);   // flip the sprite when it strolls left

    const dist = Math.hypot(dest.x - petPos.x, dest.y - petPos.y);
    petPos = { x: dest.x, y: dest.y };   // roaming bookkeeping follows the stroll
    if (dist < WALK.gridPx * 3) {
        // Bed landed right beside the pet after clamping — no stroll needed
        petSprite.style.transition = 'none';
        void petSprite.offsetWidth;   // commit the new spot without sliding into it
    } else {
        const legMs = Math.min(BED.legMaxMs, Math.max(BED.legMinMs, Math.round(dist * BED.pxPerMs)));
        petSprite.style.transition = `transform ${legMs}ms linear`;
    }
    renderPetTransform();
    laterBed(onArrive, dist < WALK.gridPx * 3 ? 0 : 20);   // arrive flag trails the glide by a hair
}

// Landing: commit without a glide, hand over to the sleep row and poof some fluff
function settleOnBed() {
    if (!bedEl || !sleepRun) return;

    petSprite.style.transition = 'none';
    void petSprite.offsetWidth;   // the hop-bounce ends where it landed

    gameState.currentAction = 'sleep';   // sheet.js takes over: closed eyes + z's

    // A little fluff of dust rising off the mattress where it landed —
    // sparkles at the anchor point on the bed's surface (same coord space)
    const k = BED_SHEET.framePx / 128;
    spawnSparkles(sleepRun.bedBox.x + BED_SLEEP_SPOT.x * k,
                  sleepRun.bedBox.y + BED_SLEEP_SPOT.y * k - 12, ['w', 'b']);
}

/* Wake-up ------------------------------------------------------------------ */

// Hop the pet back to where it came from and fade the bed out; roaming resumes
function wakeFromBed() {
    if (!sleepRun || !bedEl) return;   // nothing to wake from — a second press is a no-op
    const run = sleepRun;
    sleepRun = null;                   // one wake per performance

    const b = screenBounds();
    const dest = {
        x: Math.min(Math.max(run.origin.x, 0), b.maxX),
        y: Math.min(Math.max(run.origin.y, 0), b.maxY)
    };

    gameState.currentAction = 'walk';
    facePetToward(dest.x);

    // The bed drifts away as the pet hops off — fade it in parallel with the stroll
    bedEl.style.transition = `opacity ${BED.bedFadeMs}ms ease-out`;
    bedEl.style.opacity = '0';
    laterBed(() => { if (bedEl) bedEl.remove(); }, BED.bedFadeMs + 40);

    petPos = dest;
    petSprite.style.transition = `transform ${BED.wakeHopMs}ms linear`;
    renderPetTransform();
    laterBed(completeWake, BED.wakeHopMs + 20);
}

function completeWake() {
    petSprite.style.transition = 'none';
    void petSprite.offsetWidth;   // the hop lands where it started the show from

    gameState.currentAction = 'idle';
    updatePetSprite();
    showStatusMessage('Rise and shine!');
    SFX.select();

    BED_ACTIVE = false;   // release the screen before roaming resumes below…
    startWandering();     // …so js/wandering.js can start hopping again
}

// Stop everything mid-show (restart, pet switch, death...). Idempotent.
function cancelBedSequence() {
    for (const t of bedTimers) clearTimeout(t);
    bedTimers = [];
    clearTimeout(bedFrameChain);   // the breathing chain can outlive the overlay itself
    bedFrameChain = null;
    if (bedEl) bedEl.remove();
    bedEl = null;
    sleepRun = null;
    BED_ACTIVE = false;

    // Interrupted mid-stroll? Drop back to the idle row so a cancelled hop
    // doesn't leave the walk cycle looping forever over a standing pet.
    // (Guarded on 'walk' so a death pose is never stomped — stats.js calls
    // cancel after flipping currentAction to 'dead'.)
    if (gameState.currentAction === 'walk') {
        gameState.currentAction = 'idle';
        updatePetSprite();
    }

    petSprite.style.transition = 'none';   // a cancelled stroll must not glide on
}

// Read by js/wandering.js to pause roaming while a show owns the screen
function isBedActive() {
    return BED_ACTIVE;
}

// Set the sprite's facing based on which way it travels (same flag wandering.js uses)
function facePetToward(targetX) {
    petFacingLeft = targetX < petPos.x;
}