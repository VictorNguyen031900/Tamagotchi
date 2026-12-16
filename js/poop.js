/* ===================================================================
   poop.js — poop mechanic: feed your pet a few times and it leaves a
   mess on screen, just like the original handheld. While that's there
   its health drains until you press Clean, and feeding on top of the
   mess makes the pet sick instead. Messes are drawn with CSS (see
   .poop in style.css), so no extra sprites are needed for any pet.

   Uses POOP config, screenBounds()/WALK from wandering.js and
   gameState/showStatusMessage/saveGameState from state.js & storage.js.
   =================================================================== */
const POOP = {
    mealsBeforePoop: 2,          // feeds since the last clean before a mess appears
    healthDecayPerSec: 0.35,     // extra health lost per second while dirty (scaled by level)
    sickPenaltyPerFeed: -8       // health lost when the pet eats its own mess
};

let poops = []; // live DOM elements — one div per mess inside .poop-layer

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
            const px = parseFloat(el.style.left);
            const py = parseFloat(el.style.top);
            return Math.hypot(x - px, y - py) < 26;
        });
        if (!crowded) break; // found an open spot (otherwise keep retrying)
    }
    return { x: x, y: y };
}

// Create one mess on screen at a random spot
function addPoop() {
    const spot = makeRandomPoopSpot();
    const el = document.createElement('div');
    el.className = 'poop pop-in';
    el.style.left = spot.x + 'px';
    el.style.top = spot.y + 'px';

    // Two little stink wisps curl up off the pile — pure CSS, styled as .stink
    for (const cls of ['stink s1', 'stink s2']) {
        const wisp = document.createElement('span');
        wisp.className = cls;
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