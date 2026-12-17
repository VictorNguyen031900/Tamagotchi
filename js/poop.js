/* ===================================================================
   poop.js — poop mechanic: feed your pet a few times and it leaves a
   mess on screen, just like the original handheld. While that's there
   its health drains until you press Clean, and feeding on top of the
   mess makes the pet sick instead.

   The art is sprite-based now: each pile is one cell from
   sprites-v2/poopSheet.png (drawn with tools/gen_sheets.py), and its
   stink wisps are a child element looping through the sheet's stink
   row — same background-position trick as js/xp-anim.js. Nothing draws
   any of it in CSS anymore; see .poop / .poop-stink in style.css.

   Uses POOP config, screenBounds()/WALK from wandering.js and
   gameState/showStatusMessage/saveGameState from state.js & storage.js.
   =================================================================== */
const POOP = {
    mealsBeforePoop: 2,          // feeds since the last clean before a mess appears
    healthDecayPerSec: 0.35,     // extra health lost per second while dirty (scaled by level)
    sickPenaltyPerFeed: -8       // health lost when the pet eats its own mess
};

/* Mess sprite sheet — keep in sync with tools/gen_sheets.py (POOP_ROWS /
   PILE_VARIANTS / STINK_* constants). Every cell displays at cellPx; row 0
   holds the pile variants js/poop.js picks a random column from, row 1 is
   the stink loop stepped by CSS keyframes (.poop-stink in style.css). */
const POOP_SHEET = {
    file: './sprites-v2/poopSheet.png',
    cols: 4,                     // grid columns — matches the generator's GRID_COLS
    rows: ['pile', 'stink'],     // keep in sync with POOP_ROWS there
    frames: { pile: 4, stink: 4 },   // pile variants / frames per loop
    cellPx: 44,                  // display size of one sheet cell — keep in sync
                                  // with .poop and .poop-stink in style.css
};

// Preload the sheet once at page load so a mess is warm by its first appearance.
let poopSheetOk = false;
const poopSheetImg = new Image();
poopSheetImg.onload = () => { poopSheetOk = true; };
poopSheetImg.onerror = () => {
    console.warn('poop.js: sprites-v2/poopSheet.png is missing — messes will be invisible (the status messages still announce them)');
};
poopSheetImg.src = POOP_SHEET.file;

let poops = []; // live DOM elements — one div per mess inside .poop-layer

// The sheet's pile cells are drawn grounded at their bottom edge, so an
// element anchored that way puts the mound exactly where the old 16x8 CSS
// box used to sit. These helpers translate between element coords and the
// pile's footprint — js/clean-anim.js uses them when routing the mop over.
function pileFootprint(el) {
    return {
        x: parseFloat(el.style.left) + POOP_SHEET.cellPx / 2,   // mound centre x
        y: parseFloat(el.style.top) + POOP_SHEET.cellPx         // ground line (element bottom)
    };
}

// Pick a spot for a new mess, away from existing ones. Spots near the
// bottom of the walkable band are preferred so it looks like it fell
// on the floor rather than floating mid-air.
function makeRandomPoopSpot() {
    const b = screenBounds();
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
        x = Math.floor(Math.random() * (b.maxX / WALK.gridPx)) * WALK.gridPx;
        const dropDistance = Math.round((8 + Math.random() * Math.max(12, b.maxY * 0.45)) / WALK.gridPx) * WALK.gridPx;
        y = Math.min(b.maxY, Math.max(0, b.maxY - dropDistance));
        x = Math.max(0, Math.min(x, b.maxX));
        y = Math.max(0, Math.min(y, b.maxY));
        const crowded = poops.some(el => {
            const fp = pileFootprint(el);
            return Math.hypot(x - fp.x, y - fp.y) < 26;
        });
        if (!crowded) break; // found an open spot (otherwise keep retrying)
    }
    return { x: x, y: y };
}

// Create one mess on screen at a random spot
function addPoop() {
    const spot = makeRandomPoopSpot();
    const S = POOP_SHEET.cellPx;

    const el = document.createElement('div');
    el.className = 'poop pop-in';
    // Anchor the 44px cell so its bottom edge lands on the old pile's ground
    // line (spot.y + 8) and it stays centred where the old 16px box was.
    el.style.left = (spot.x + 8 - S / 2) + 'px';
    el.style.top = (spot.y + 8 - S) + 'px';

    if (poopSheetOk) {
        // A random pile variant — no two messes look exactly alike
        const col = Math.floor(Math.random() * POOP_SHEET.frames.pile);
        Object.assign(el.style, {
            backgroundImage: `url('${POOP_SHEET.file}')`,
            backgroundSize: `${POOP_SHEET.cols * S}px ${POOP_SHEET.rows.length * S}px`,
            backgroundPosition: `-${col * S}px 0px`
        });

        // One animated wisp overlay per mess — both trails and their rise,
        // sway and fades are baked into the stink row's cells; CSS steps
        // through them (see .poop-stink in style.css). Same box as the pile.
        const wisp = document.createElement('div');
        wisp.className = 'poop-stink';
        Object.assign(wisp.style, {
            backgroundImage: `url('${POOP_SHEET.file}')`,
            backgroundSize: `${POOP_SHEET.cols * S}px ${POOP_SHEET.rows.length * S}px`
        });
        el.appendChild(wisp);
    }

    poopLayer.appendChild(el);
    poops.push(el);
}

// Rebuild the messes on screen to match the saved count
// (used after loading a game or switching pets)
function syncPoopElements() {
    clearAllPoops();
    for (let i = 0; i < gameState.poopCount; i++) addPoop();
}

// Wipe every mess off the screen without touching the stats
function clearAllPoops() {
    for (const el of poops) el.remove();
    poops = [];
}

// Called when the meal tracker reaches the threshold — the pet "goes"
function triggerPoop() {
    gameState.poopCount++;
    gameState.mealTracker = 0;
    addPoop();
    SFX.poop(); // noisy "plop" as it lands, sad wobble right after
    showStatusMessage("Uh oh... it left a mess! Press Clean to clean up.");
    saveGameState();
}

// Extra health cost while any mess is on screen (per second, before level scaling)
function applyPoopDecay(timeDiffSeconds, decayMultiplier) {
    if (gameState.poopCount > 0) {
        gameState.health = Math.max(0,
            gameState.health - timeDiffSeconds * POOP.healthDecayPerSec * decayMultiplier);
    }
}