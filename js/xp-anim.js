/* ===================================================================
   xp-anim.js — XP-gain FX: when a caring action pays experience, a gold
   coin flips & twinkles above the pet's head while a "+N" chip rides
   along showing how much landed.

   The coin art is procedural pixels drawn by tools/gen_sheets.py into
   sprites-v2/xpFx.png (a 4-frame "pop" flip sequence). This file only
   positions an overlay over the LCD, cycles the sheet's frames while it
   plays and schedules cleanup — same ticker approach as js/clean-anim.js
   and the shop icons in js/shop.js. Reuses screenBounds()/petPos from
   js/wandering.js, poopLayer from state.js and spawnSparkles() from
   js/clean-anim.js.

   Entry points:
     showXpGainPopup(amount) — called by js/actions.js after grantXp()
     cancelXpPopups()        — call on restart / pet switch (js/main.js,
                               js/pets.js), like the mop and chomp shows

   If sprites-v2/xpFx.png is missing the show degrades gracefully: just
   the "+N" chip pops up and floats away, no coin.
   =================================================================== */

const XPPop = {
    widthPx: 64,   // "+N" chip width; keeps text centred for +5 … +9999 — keep in sync with .xp-popup in style.css
    riseMs: 950    // overlay float-up length (@keyframes xpRise in style.css); cleanup trails it a touch
};

const XP_FX = {
    file: './sprites-v2/xpFx.png',
    cols: 4,        // grid columns of the sheet (matches tools/gen_sheets.py)
    rows: ['pop'],  // single flip sequence row
    frames: { pop: 4 },
    tickMs: 150,    // frame pacing — the coin show runs ~600ms before the chip drifts off
    sizePx: 64      // on-screen cell size (sheet cells are native 128px) — keep in sync with .sprite-xp
};

// Preload the sheet once at page load so the coin is warm by the first XP gain.
let xpSheetOk = false;
const xpSheetImg = new Image();
xpSheetImg.onload = () => { xpSheetOk = true; };
xpSheetImg.onerror = () => {
    console.warn('xp-anim.js: sprites-v2/xpFx.png is missing — the XP show will fall back to a plain chip');
};
xpSheetImg.src = XP_FX.file;

/* Overlay + ticker state ---------------------------------------------- */

let fxEl = null;         // live overlay of the show currently running (null when idle)
let xpTimers = [];       // pending cleanup steps — cancelXpPopups() clears them all
let fxFrameTimer = null; // frame-chain timer for the coin ticker
let fxFrame = 0;         // current column of the "pop" row

// Schedule a step of the current show; tracked so cancel() always catches it
function laterXp(fn, ms) {
    const id = setTimeout(() => {
        xpTimers = xpTimers.filter(t => t !== id);
        fn();
    }, ms);
    xpTimers.push(id);
}

// Park the overlay's coin on one sheet cell — same background-position trick as js/clean-anim.js
function showSpriteXpFrame(col) {
    if (!fxEl) return;
    const sprite = fxEl.querySelector('.sprite-xp');
    if (!sprite || !XP_FX.rows.includes('pop')) return;
    Object.assign(sprite.style, {
        backgroundImage: `url('${XP_FX.file}')`,
        backgroundSize: `${XP_FX.cols * XP_FX.sizePx}px ${XP_FX.rows.length * XP_FX.sizePx}px`,
        backgroundPosition: `-${col * XP_FX.sizePx}px 0`
    });
}

// Advance the sequence at its cadence; hold on the final twinkle frame
function scheduleSpriteXpNext() {
    fxFrameTimer = setTimeout(() => {
        if (!fxEl) return;
        const n = XP_FX.frames['pop'];
        if (fxFrame >= n - 1) {   // last sparkles already hold — chain ends, cleanup takes over
            fxFrameTimer = null;
            return;
        }
        fxFrame++;
        showSpriteXpFrame(fxFrame);
        scheduleSpriteXpNext();
    }, XP_FX.tickMs);
}

/* Show / hide --------------------------------------------------------- */

// Float a gold coin + "+N" chip over the pet's head when an action pays XP.
function showXpGainPopup(amount) {
    if (!gameState.isAlive || amount <= 0) return; // nothing to celebrate otherwise

    cancelXpPopups();   // any earlier chip has already finished floating away

    // Reduced motion: the XP still lands silently, same courtesy as the mop & chomp shows
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const b = screenBounds();          // .pet-relative play area (js/wandering.js)
    const headX = petPos.x + WALK.spriteSize / 2; // sprite's horizontal centre

    const el = document.createElement('div');
    el.className = 'xp-fx';
    el.setAttribute('aria-hidden', 'true');

    if (xpSheetOk) {   // coin only once its sheet has loaded; chip still shows either way
        const sprite = document.createElement('div');
        sprite.className = 'sprite-xp';
        el.appendChild(sprite);
    }

    const chip = document.createElement('div');
    chip.className = 'xp-popup';
    chip.textContent = '+' + amount;
    el.appendChild(chip);

    // Park the overlay just above the pet's head (the sprite's top edge is petPos.y),
    // centred on it and clamped so it never hangs off the LCD even when the pet hugs an edge
    const startX = Math.min(Math.max(headX - XPPop.widthPx / 2, 1), b.maxX + WALK.spriteSize - XPPop.widthPx);
    el.style.left = startX + 'px';
    el.style.top = Math.max(4, petPos.y - 60) + 'px';

    poopLayer.appendChild(el);
    fxEl = el;

    // Cycle the coin's flip sequence from frame 0
    if (xpSheetOk) {
        fxFrame = 0;
        showSpriteXpFrame(0);
        scheduleSpriteXpNext();
    }

    // A little gold sparkle burst around the pet as the coin launches
    spawnSparkles(headX, petPos.y + 26, ['y', 'w']);

    // Lift the whole overlay away once its float-up has played out (the chip's riseMs)
    laterXp(() => {
        if (!fxEl) return;
        clearTimeout(fxFrameTimer);   // retire any frame chain still ticking
        fxFrameTimer = null;
        fxEl.remove();
        fxEl = null;
    }, XPPop.riseMs + 60);
}

// Stop any coin/chip still mid-float (restart, pet switch...). Idempotent.
function cancelXpPopups() {
    for (const t of xpTimers) clearTimeout(t);
    xpTimers = [];
    clearTimeout(fxFrameTimer);   // a ticker chain can outlive the overlay's own timer
    fxFrameTimer = null;
    if (fxEl) { fxEl.remove(); fxEl = null; }
}