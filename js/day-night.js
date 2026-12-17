/* ===================================================================
    day-night.js — the in-game clock: a 24-hour game day that ticks by
    real elapsed time, decides which sky phase we're in, tints the LCD,
    slows the pet's wandering after dark and puts it to bed at nightfall.

    The clock is delta-based (like the stat decay in js/stats.js), so it
    keeps pace even when the browser throttles background tabs — but only
    counts while the page is open, exactly like the stats do. Saved time
    resumes where you left off on reload; a fresh game starts at DAYNIGHT
    .startHour (mirrors the gameState default in js/state.js).

    Entry points:
      initDayNight()          — called by main.js on boot; paints the
                               saved phase without announcing anything
      startDayNightClock()    — starts the once-per-second tick
      advanceDayHours(h)      — used by the DEV menu to nudge/jump the
                               clock (see js/dev.js); returns true when
                               a phase boundary was crossed
      isNight()               — read by js/wandering.js to halve roaming
                               pace after dark

    Phases come from DAYNIGHT.phases in order; each phase owns [from, to)
    of the day and 'night' wraps midnight (21:00 → 05:00). The tint itself
    lives in style.css — this file only flips data-phase on .screen.
    =================================================================== */

const DAYNIGHT = {
    msPerHour: 20_000,     // full day ≈ 8 minutes of play — raise for a slower clock
    startHour: 9,          // where a fresh game (or a restart) begins; mirrors js/state.js
    maxJumpHours: 6,       // cap on one catch-up step, so a tab that slept for hours
                          // doesn't fling the pet from midnight straight into evening

    phases: [
        { id: 'night', name: 'Night',   from: 21,   to: 5    },
        { id: 'dawn',  name: 'Dawn',    from: 5,    to: 7.5  },
        { id: 'day',   name: 'Daytime', from: 7.5,  to: 16.5 },
        { id: 'dusk',  name: 'Dusk',    from: 16.5, to: 21   }
    ]
};

let dayNightInterval = null; // the once-per-second clock tick
let lastClockMs = null;      // when the previous tick landed — delta-based advance
let currentPhaseId = 'day';  // phase last applied to the screen (init syncs it)

/* Clock ------------------------------------------------------------------ */

// Which phase owns a given hour of the day — handles the night range that
// wraps midnight (hours >= from or < to, because its [from,to] crosses 0:00)
function getDayPhase(hour) {
    for (const p of DAYNIGHT.phases) {
        const inRange = p.from <= p.to
            ? hour >= p.from && hour < p.to
            : hour >= p.from || hour < p.to;
        if (inRange) return p;
    }
}

// Current time as HH:MM — used by the DEV menu's clock controls
function formatDayTime(hour) {
    const totalMinutes = Math.floor(hour * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function isNight() {
    return currentPhaseId === 'night';
}

// Boot-time sync: show whatever the save left us in visually, but don't
// announce anything — a reload isn't nightfall
function initDayNight() {
    lastClockMs = Date.now();
    currentPhaseId = getDayPhase(gameState.gameHours).id;
    applySkyPhase(currentPhaseId);
}

function startDayNightClock() {
    if (dayNightInterval !== null) clearInterval(dayNightInterval);
    dayNightInterval = setInterval(tickDayNight, 1000);
}

// Every second: measure elapsed time and push it into the clock. Long gaps
// (background tabs, suspended devices) are capped so one callback can't skip
// a nightfall across most of a day — see DAYNIGHT.maxJumpHours.
function tickDayNight() {
    const now = Date.now();
    if (lastClockMs === null) { lastClockMs = now; return; }

    const elapsedMs = Math.max(0, now - lastClockMs);
    lastClockMs = now;

    const hoursAdvanced = Math.min(elapsedMs / DAYNIGHT.msPerHour, DAYNIGHT.maxJumpHours);
    if (hoursAdvanced > 0) {
        advanceDayHours(hoursAdvanced);
    }
}

// Move the clock forward (or backward, with a negative h) by whole-hour steps.
// Steps follow the requested direction so long backsteps announce every phase
// crossing they pass — including the nightfall that puts the pet to bed.
// Returns true when a phase boundary was crossed (used by the DEV menu).
function advanceDayHours(h) {
    let phaseChanged = false;

    const dir = h >= 0 ? 1 : -1;
    let remaining = h;
    while (Math.abs(remaining) >= 1) {
        phaseChanged |= advanceDayStep(dir);
        remaining -= dir;
    }
    if (Math.abs(remaining) > 0.0005) { // leftover fraction — the normal sub-hourly tick path
        phaseChanged |= advanceDayStep(remaining);
    }

    saveGameState(); // one write per advance keeps reloads truthful without a per-tick storm
    return phaseChanged;
}

// Nudge the clock by h and fire whatever announcement that boundary brings.
// The +24 keeps backsteps across midnight inside [0, 24) — plain % returns
// negative remainders in JS (e.g. -0.5 → -0.5, not 23.5).
function advanceDayStep(h) {
    const from = currentPhaseId;
    gameState.gameHours = (gameState.gameHours + h + 24) % 24; // wraps midnight, forwards or back

    const to = getDayPhase(gameState.gameHours);
    if (to.id === currentPhaseId) return false;

    currentPhaseId = to.id;
    applySkyPhase(to.id);
    onDayPhaseChange(from, to.id);
    return true;
}

// Point .screen at the new phase — style.css does all the tinting from there
function applySkyPhase(phaseId) {
    screenEl.dataset.phase = phaseId;
}

// One-line announcements plus the nightfall auto-sleep. Only fires on real
// transitions (a fresh boot paints its saved phase silently — see initDayNight).
function onDayPhaseChange(from, to) {
    if (to === 'night') {
        showStatusMessage('The sun has set… goodnight.');
        putPetToSleep();
    } else if (to === 'dawn' && from === 'night') {
        showStatusMessage('A new day dawns.'); // only greeted coming out of the night proper
    }
}

// Nightfall puts the pet to bed on its own. Tap it or press Sleep again to
// wake up, exactly like a manual tuck-in.
function putPetToSleep() {
    if (!gameState.isAlive) return;
    if (isBedActive() || gameState.currentAction === 'sleep') return; // already tucked in

    SFX.sleep(); // same lullaby as a manual Sleep — you'll hear when the pet heads to bed

    const started = startBedSequence(); // full choreography where the bed art exists…
    if (!started) {
        // No bed sprite — fall back to the classic frozen sleep pose so nights
        // still quiet down even on a machine missing sprites-v2/bed.png
        gameState.currentAction = 'sleep';
        updatePetSprite();
    }
}