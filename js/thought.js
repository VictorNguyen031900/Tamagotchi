/* ===================================================================
    thought.js — ambient & reaction "thought bubbles": a speech bubble
    pops over the pet's head carrying whatever it's mulling over, then
    drifts away like real Zzz's do at sleep time.

    The art is procedural pixels drawn by tools/gen_sheets.py into
    sprites-v2/thoughtBubbles.png (one four-cell pop sequence per emotion:
    emerge → hold → drift & fade → ghost). This file only positions an
    overlay over the LCD, cycles the sheet's frames while it plays and
    schedules cleanup — same ticker approach as js/xp-anim.js. Reuses
    screenBounds()/petPos from js/wandering.js and poopLayer from state.js.

    Entry points:
      initThoughts()         — called by js/main.js on boot & after restart
      cancelThoughtBubble()  — call on restart / pet switch (js/main.js,
                               js/pets.js), like the mop and chomp shows

    If sprites-v2/thoughtBubbles.png is missing we stay quiet instead of
    popping blank rectangles.
   =================================================================== */

const THOUGHT = {
    file: './sprites-v2/thoughtBubbles.png',
    cols: 4,        // grid columns — the one pop sequence per emotion (matches tools/gen_sheets.py)
    rows: ['neutral', 'happy', 'sad', 'sick', 'hungry'],   // keep in sync with THOUGHT_EMOTIONS there
    frames: 4,      // cells per row: emerge → hold → drift & fade → ghost
    tickMs: 300,    // base frame pacing for the pop-in and the drift steps
    holdMs: 900,    // extra linger on the formed icon before it starts to fade — slow enough to actually read the emotion
    sizePx: 72,     // on-screen cell size (sheet cells are native 128px) — keep in sync with .thought-bubble in style.css

    ambientMinMs: 20000,   // shortest gap between idle musings...
    ambientMaxMs: 45000,   // ...and the longest jittered one
    retryMs: 6000,         // re-check cadence when a thought had to wait (bed show, clean-up...)

    reactMinMs: 12000,     // cooldown between two stat-warning bubbles so they never spam
};

// Stat lines that trigger an instant reaction bubble the moment they dip under
// them; `clear` is where a stat has to recover before it can warn again.
const THOUGHT_REACT = {
    hunger:  { warn: 40, clear: 50, emotion: 'hungry' },
    health: { warn: 35, clear: 45, emotion: 'sick' },
};

// Preload the sheet once at page load so the first thought is warm by then.
let thoughtSheetOk = false;
const thoughtSheetImg = new Image();
thoughtSheetImg.onload = () => { thoughtSheetOk = true; };
thoughtSheetImg.onerror = () => {
    console.warn('thought.js: sprites-v2/thoughtBubbles.png is missing — thoughts will stay quiet');
};
thoughtSheetImg.src = THOUGHT.file;

/* Overlay + ticker state ---------------------------------------------- */

let bubbleEl = null;         // live bubble element (null when idle)
let bubbleEmotion = null;    // which sheet row it's playing
let bubbleFrameTimer = null; // frame-chain timer for the pop sequence
let bubbleFrame = 0;         // current column of the active emotion's row
let ambientTimer = null;     // pending next idle musing
let triggerInterval = null;  // stat-watcher pulse (2s)
const bubbleWarned = { hunger: false, health: false };  // hysteresis flags — see watchThoughtTriggers()
let lastReactAt = 0;         // ms of the last reaction bubble (shared cooldown)

// Park the overlay on one sheet cell — same background-position trick as js/xp-anim.js
function showBubbleFrame(col) {
    if (!bubbleEl || !bubbleEmotion) return;
    Object.assign(bubbleEl.style, {
        backgroundImage: `url('${THOUGHT.file}')`,
        backgroundSize: `${THOUGHT.cols * THOUGHT.sizePx}px ${THOUGHT.rows.length * THOUGHT.sizePx}px`,
        backgroundPosition: `-${col * THOUGHT.sizePx}px -${THOUGHT.rows.indexOf(bubbleEmotion) * THOUGHT.sizePx}px`
    });
}

// Re-aim the bubble as the pet hops around while it's up
function placeThoughtBubble() {
    if (!bubbleEl) return;
    const b = screenBounds();   // .pet-relative play area (js/wandering.js)
    bubbleEl.style.left = Math.min(Math.max(petPos.x + 48, 1),
                                   b.maxX + WALK.spriteSize - THOUGHT.sizePx) + 'px';
    bubbleEl.style.top = Math.max(2, petPos.y - 56) + 'px';
}

// Pause after showing frame f before advancing: pop-in and drift steps stay snappy,
// but the formed emotion icon gets the whole hold window so it can actually be read.
function bubbleDelayAfterFrame(f) {
    return f === 1 ? THOUGHT.holdMs : THOUGHT.tickMs;
}

// Total time a bubble is on screen — used to retire the element after its last frame
function bubbleLifeMs() {
    let ms = 0;
    for (let f = 0; f < THOUGHT.frames - 1; f++) ms += bubbleDelayAfterFrame(f);
    return ms + THOUGHT.tickMs + 250;   // ghost frame holds, plus a small retire margin
}

// Advance the sequence at its cadence; hold on the ghost frame while cleanup finishes
function scheduleBubbleNext() {
    bubbleFrameTimer = setTimeout(() => {
        if (!bubbleEl) return;
        if (bubbleFrame >= THOUGHT.frames - 1) return;   // last frame already holds — chain ends, cleanup removes it
        bubbleFrame++;
        placeThoughtBubble();   // follow the wandering head while it drifts away
        showBubbleFrame(bubbleFrame);
        scheduleBubbleNext();
    }, bubbleDelayAfterFrame(bubbleFrame));
}

/* Show / hide --------------------------------------------------------- */

// Float a thought bubble up-right of the pet's head and play its pop sequence.
function showThoughtBubble(emotion) {
    if (!thoughtSheetOk || !THOUGHT.rows.includes(emotion)) return;

    // One musing at a time — retire whatever was drifting (schedulers stay alive)
    clearTimeout(bubbleFrameTimer);
    bubbleFrameTimer = null;
    if (bubbleEl) bubbleEl.remove();
    bubbleEl = null;
    bubbleEmotion = null;

    const el = document.createElement('div');
    el.className = 'thought-bubble';
    el.setAttribute('aria-hidden', 'true');

    poopLayer.appendChild(el);
    bubbleEl = el;
    bubbleEmotion = emotion;
    placeThoughtBubble();

    // Reduced motion: the thought still lands, just without the animation —
    // same courtesy as the mop & chomp shows
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        showBubbleFrame(1);   // hold frame; it's only a thought
        setTimeout(() => { if (bubbleEl === el) hideBubbleNow(); }, 2000);
        return;
    }

    bubbleFrame = 0;
    showBubbleFrame(0);
    scheduleBubbleNext();
    // The chain holds on the ghost frame; this retires the element when it's done
    setTimeout(() => { if (bubbleEl === el) hideBubbleNow(); }, bubbleLifeMs());
}

// Tear down the live bubble (frame chain included)
function hideBubbleNow() {
    clearTimeout(bubbleFrameTimer);
    bubbleFrameTimer = null;
    if (bubbleEl) bubbleEl.remove();
    bubbleEl = null;
    bubbleEmotion = null;
}

/* Ambient & reaction scheduling -------------------------------- */

// Is the screen calm enough for a thought? Busy moments keep the pet quiet.
function eligibleForThought() {
    if (!gameState.isAlive || bubbleEl) return false;
    if (gameState.currentAction === 'sleep' || isBedActive()) return false;  // Zzz's already do the talking
    if (typeof crewEl !== 'undefined' && crewEl) return false;               // the mop owns the screen mid-show
    return gameState.currentAction === 'idle';   // mull things over between errands
}

// Which emotion fits right now? Urgent body signals beat mood, then high/low happiness.
function currentEmotion() {
    if (gameState.hunger < THOUGHT_REACT.hunger.warn) return 'hungry';
    if (gameState.health < THOUGHT_REACT.health.warn) return 'sick';
    if (gameState.happiness >= 70) return 'happy';
    if (gameState.happiness < 35) return 'sad';
    return 'neutral';
}

function scheduleAmbientThought(delay) {
    clearTimeout(ambientTimer);
    ambientTimer = setTimeout(fireAmbientThought,
        delay ?? (THOUGHT.ambientMinMs + Math.random() * (THOUGHT.ambientMaxMs - THOUGHT.ambientMinMs)));
}

function fireAmbientThought() {
    if (!eligibleForThought()) {
        scheduleAmbientThought(THOUGHT.retryMs);   // busy screen — check back shortly
        return;
    }
    showThoughtBubble(currentEmotion());
    scheduleAmbientThought();   // fresh jitter for the next one
}

// Pulse every 2s: fire an instant bubble the moment a stat crosses its warning line.
// Hysteresis on both ends (warn → clear) keeps a wobbling stat from machine-gunning bubbles.
function watchThoughtTriggers() {
    if (!gameState.isAlive || bubbleEl) return;

    for (const [stat, cfg] of Object.entries(THOUGHT_REACT)) {
        const value = gameState[stat];
        if (bubbleWarned[stat] && value >= cfg.clear) bubbleWarned[stat] = false;  // recovered — may warn again later
        if (!bubbleWarned[stat] && value < cfg.warn) {
            bubbleWarned[stat] = true;
            if (Date.now() - lastReactAt >= THOUGHT.reactMinMs) {
                lastReactAt = Date.now();
                showThoughtBubble(cfg.emotion);
            }
        }
    }
}

/* Init / cancel ------------------------------------------------ */

// Start listening for thoughts — called on boot and after any restart/pet switch.
function initThoughts() {
    cancelThoughtBubble();   // clear any leftovers from a previous session or pet first
    bubbleWarned.hunger = false;
    bubbleWarned.health = false;
    lastReactAt = 0;
    scheduleAmbientThought();
    triggerInterval = setInterval(watchThoughtTriggers, 2000);
}

// Stop everything a thought session scheduled (restart, pet switch...). Idempotent.
function cancelThoughtBubble() {
    clearTimeout(ambientTimer);
    ambientTimer = null;
    clearInterval(triggerInterval);
    triggerInterval = null;
    hideBubbleNow();
}