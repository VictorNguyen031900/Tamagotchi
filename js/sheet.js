/* ===================================================================
    sheet.js — renders the animated sprite sheets from sprites-v2/
    into the .pet-sprite element.

    Each pet has one PNG (512 x 896): a 4-column x 7-row grid of 128px
    cells, drawn at 4x supersampling for smooth anti-aliased art.

    Rows top-to-bottom: dead, eat, happy, idle, walk, play, sleep — keep in
    sync with tools/gen_sheets.py (POSES / ROW_ORDER). Columns are the
    animation frames per state; unused cells stay transparent.

    If a sheet fails to load we fall back to the legacy per-state PNGs
    in sprites/, and finally to an inline SVG placeholder, so nothing
    ever shows up blank. Point SHEET_DIR at '' to disable this module.
    =================================================================== */

const SHEET_DIR = './sprites-v2';   // set to '' to go back to plain per-state PNGs
const FRAME_PX = 100;               // on-screen size of one animation frame
const GRID_COLS = 4;                // must match the sheet grid width
const ROW_ORDER = ['dead', 'eat', 'happy', 'idle', 'walk', 'play', 'sleep'];

// Frames per state — mirrors tools/gen_sheets.py POSES
const ANIM = { dead: 1, eat: 3, happy: 2, idle: 3, walk: 2, play: 4, sleep: 2 };

const FRAME_MS = 140;   // animation tick speed
// Frame that reads best as a still (used when animations are paused)
const STATIC_FRAME = { dead: 0, eat: 0, happy: 0, idle: 0, walk: 0, play: 1, sleep: 0 };

let sheetFrame = 0;      // current frame column for the active state
let lastState = null;    // remembered action so we can reset on switch
let tickerRunning = false;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;


// Current display state: 'dead' when the pet is gone, else its current action
function sheetState() {
    return gameState.isAlive ? gameState.currentAction : 'dead';
}

// Place the element on (row, col) of the sheet. The whole grid is laid out
// at FRAME_PX per cell, so any unused column/row just sits there transparent.
function showFrame(row, col) {
    const url = `${SHEET_DIR}/${gameState.currentPet}.png`;
    petSprite.style.backgroundImage = `url('${url}')`;
    petSprite.style.backgroundSize = `${GRID_COLS * FRAME_PX}px ${ROW_ORDER.length * FRAME_PX}px`;
    petSprite.style.backgroundPosition = `-${col * FRAME_PX}px -${row * FRAME_PX}px`;
    petSprite.style.backgroundRepeat = 'no-repeat';
    petSprite.style.imageRendering = 'auto';   // smooth art, not chunky pixels
}

// Start/stop the animation ticker; frames reset whenever the state changes.
function pumpTicker() {
    const state = sheetState();
    if (lastState !== null && state !== lastState) {
        sheetFrame = 0;                 // new action -> back to first frame
    }
    lastState = state;

    if (!tickerRunning && !REDUCED_MOTION) {
        tickerRunning = true;
        setInterval(() => {
            const s = sheetState();
            sheetFrame = (sheetFrame + 1) % ANIM[s];
            showFrame(ROW_ORDER.indexOf(s), sheetFrame);
        }, FRAME_MS);
    }

    if (REDUCED_MOTION) {
        showFrame(ROW_ORDER.indexOf(state), STATIC_FRAME[state]);
    } else {
        showFrame(ROW_ORDER.indexOf(state), sheetFrame);
    }
}

// Fallback when a sheet is missing: old-style ./sprites/petN/action.png
function legacySprite() {
    const path = `./sprites/${gameState.currentPet}/${sheetState()}.png`;
    petSprite.style.backgroundImage = `url('${path}')`;
    petSprite.style.imageRendering = 'pixelated';

    const img = new Image();
    img.onerror = function () {
        // Nothing on disk — show the same yellow placeholder ui.js always fell back to
        console.warn(`Failed to load sprite: ${path}`);
        petSprite.style.backgroundImage = `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="%23ffd93d"/><rect x="20" y="20" width="60" height="60" fill="%23ffd93d"/><rect x="30" y="30" width="10" height="10" fill="%23333"/><rect x="60" y="30" width="10" height="10" fill="%23333"/><rect x="35" y="55" width="30" height="10" fill="%23ff6b6b"/></svg>')`;
        petSprite.style.imageRendering = 'pixelated';
    };
    img.src = path;
}

// Called from ui.js whenever the sprite needs refreshing (state, action or pet changed)
function renderPetSprite() {
    if (!SHEET_DIR) {                  // sheets disabled -> old behaviour
        legacySprite();
        return;
    }

    const url = `${SHEET_DIR}/${gameState.currentPet}.png`;
    const img = new Image();
    img.onload = pumpTicker;           // sheet exists -> animate it
    img.onerror = legacySprite;        // no sheet -> legacy PNGs, then SVG
    img.src = url;
}