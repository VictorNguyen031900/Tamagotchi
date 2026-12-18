/* ===================================================================
   wandering.js — pet wandering: the pet hops randomly across the
   screen in chunky, old-school LCD-style steps, pausing between walks
   and holding still only while it's asleep or dead.

   Uses WALK config + state/petSprite from state.js. Tune these to
   change how lively the pet feels.
   =================================================================== */
const WALK = {
    spriteSize: 100,      // must match .pet-sprite width/height in style.css
    gridPx: 4,            // pixel-art grid — each hop moves one cell; raise for chunkier steps
    tickMs: 200,          // ~5 steps/sec — slow, stop-motion pace
    retargetMinMs: 2000,  // shortest pause before picking a new destination
    retargetMaxMs: 6000   // longest pause before picking a new destination
};

let wanderInterval = null;
let retargetTimeout = null;
let petPos = { x: 0, y: 0 };        // sprite position, px from .pet's top-left
let petTarget = { x: 0, y: 0 };     // where the sprite is heading next
let petFacingLeft = false;          // cosmetic flip when walking right-to-left
let waitingForRetarget = false;     // true while the pet stands still between destinations
let nightHalfTick = false;          // toggled every tick so roaming halves after dark (js/day-night.js)

// Playable area inside the LCD screen (in .pet-relative pixels)
function screenBounds() {
    const rect = petElement.getBoundingClientRect();
    return {
        maxX: Math.max(0, rect.width - WALK.spriteSize),
        maxY: Math.max(0, rect.height - WALK.spriteSize)
    };
}

// Start the pet in the middle of its new area (load / restart / pet switch),
// then let it stand still until a destination is picked
function centerPetSprite() {
    const b = screenBounds();
    petPos = { x: b.maxX / 2, y: b.maxY / 2 };
    clampToGrid(petPos);
    petTarget = { x: petPos.x, y: petPos.y };
    waitingForRetarget = false;
    renderPetTransform();
}

// Keep the sprite inside the LCD screen and snapped to the pixel grid
function clampToGrid(p) {
    const b = screenBounds();
    p.x = Math.min(Math.floor(b.maxX / WALK.gridPx) * WALK.gridPx, Math.max(0, p.x));
    p.y = Math.min(Math.floor(b.maxY / WALK.gridPx) * WALK.gridPx, Math.max(0, p.y));
}

function renderPetTransform() {
    petSprite.style.transform = `translate(${petPos.x}px, ${petPos.y}px)` +
        (petFacingLeft ? ' scaleX(-1)' : '');
}

// Choose a random destination (grid-aligned) and face the sprite that way
function pickNewTarget() {
    const b = screenBounds();
    petTarget = {
        x: Math.floor(Math.random() * (b.maxX / WALK.gridPx)) * WALK.gridPx,
        y: Math.floor(Math.random() * (b.maxY / WALK.gridPx)) * WALK.gridPx
    };
    petFacingLeft = petTarget.x < petPos.x;
    waitingForRetarget = false;
}

function scheduleRetarget() {
    clearTimeout(retargetTimeout);
    const delay = WALK.retargetMinMs +
        Math.random() * (WALK.retargetMaxMs - WALK.retargetMinMs);
    retargetTimeout = setTimeout(pickNewTarget, delay);
}

// Runs every tick: take one chunky grid step unless sleeping, dead or mid-bed-show
function wanderStep() {
    if (!gameState.isAlive || gameState.currentAction === 'sleep' || isBedActive() || isTrampolineActive()) return;

    // After dark the pet ambles at half speed — it stands still on every other
    // tick so the stroll feels drowsier (see js/day-night.js)
    if (isNight()) {
        nightHalfTick = !nightHalfTick;
        if (nightHalfTick) return;
    }

    const dx = petTarget.x - petPos.x;
    const dy = petTarget.y - petPos.y;
    const dist = Math.hypot(dx, dy);

    // Arrived — stand still and wait for a new destination
    if (dist <= WALK.gridPx * 2) {
        if (!waitingForRetarget) {
            waitingForRetarget = true;
            scheduleRetarget();
        }
        return;
    }

    const from = { x: petPos.x, y: petPos.y };

    // One step on the dominant axis, like an old handheld sprite
    if (Math.abs(dx) >= Math.abs(dy)) {
        petPos.x += Math.sign(dx) * WALK.gridPx;
    } else {
        petPos.y += Math.sign(dy) * WALK.gridPx;
    }

    clampToGrid(petPos);

    // Blocked by the screen edge — wait for a new way out
    if (petPos.x === from.x && petPos.y === from.y) {
        if (!waitingForRetarget) {
            waitingForRetarget = true;
            scheduleRetarget();
        }
        return;
    }

    renderPetTransform();
}

function startWandering() {
    // Respect the "reduce motion" accessibility preference
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    clearInterval(wanderInterval);
    clearTimeout(retargetTimeout);
    wanderInterval = setInterval(wanderStep, WALK.tickMs);
    scheduleRetarget();
}