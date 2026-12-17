/* ===================================================================
   state.js — shared game state & DOM element references.

   Loaded first (see the bottom of index.html); every other module
   reads from or writes to these globals.
   =================================================================== */

// Game state
let gameState = {
    hunger: 100,
    happiness: 100,
    health: 100,
    energy: 100,
    poopCount: 0,      // messes currently on screen — each one needs cleaning up
    mealTracker: 0,    // feeds since the last clean; a mess appears when it hits the threshold
    level: 1,
    xp: 0,
    gold: 0,          // coins in this pet's wallet — earned by caring actions, spent at the shop
    inventory: {},    // items this pet owns: { itemId: qty } (upgrades are always 1)
    isAlive: true,
    lastUpdate: Date.now(),
    currentPet: 'pet1',
    currentAction: 'idle',
    actionTimer: null,
    gameHours: 9         // in-game clock (0–24) — day/night cycle; see js/day-night.js
};

// Per-pet stats store: each pet remembers its own hunger/happiness/health/energy and level/xp
let petStats = {};

// DOM elements
const hungerBar = document.getElementById('hungerBar');
const happinessBar = document.getElementById('happinessBar');
const healthBar = document.getElementById('healthBar');
const energyBar = document.getElementById('energyBar');
const hungerValue = document.getElementById('hungerValue');
const happinessValue = document.getElementById('happinessValue');
const healthValue = document.getElementById('healthValue');
const energyValue = document.getElementById('energyValue');
const expBar = document.getElementById('expBar');
const expValue = document.getElementById('expValue');
const statsPanel = document.getElementById('statsPanel');
const statusMessage = document.getElementById('statusMessage');
const petSprite = document.getElementById('petSprite');
// Pet picker modal refs
const openPetPickerBtn = document.getElementById('openPetPickerBtn');
const petPickerModal = document.getElementById('petPickerModal');
const cancelPetPickerBtn = document.getElementById('cancelPetPickerBtn');
const petList = document.getElementById('petList');
const currentPetLabel = document.getElementById('currentPetLabel');
const gameOverModal = document.getElementById('gameOverModal');
const restartBtn = document.getElementById('restartBtn');

// Action buttons
const feedBtn = document.getElementById('feedBtn');
const playBtn = document.getElementById('playBtn');
const sleepBtn = document.getElementById('sleepBtn');
const cleanBtn = document.getElementById('cleanBtn');
const resetBtn = document.getElementById('resetBtn');
const soundBtn = document.getElementById('soundBtn'); // discreet sound on/off key (see js/sound.js)
const confirmResetModal = document.getElementById('confirmResetModal');
const cancelResetBtn = document.getElementById('cancelResetBtn');
const confirmResetBtn = document.getElementById('confirmResetBtn');
const petElement = document.getElementById('pet'); // .pet — roaming area for the sprite
const screenEl = document.getElementById('screen');   // .screen — carries data-phase for the day/night tint (js/day-night.js)
const poopLayer = document.getElementById('poopLayer'); // .poop-layer — messes are dropped in here

// Shop / gold (rendered & wired by js/shop.js; wallet label refreshed by js/ui.js)
const shopBtn = document.getElementById('shopBtn');
const shopGoldLabel = document.getElementById('shopGoldLabel');
const shopModal = document.getElementById('shopModal');
const closeShopBtn = document.getElementById('closeShopBtn');
const shopWallet = document.getElementById('shopWallet');
const shopTabBuy = document.getElementById('shopTabBuy');
const shopTabBag = document.getElementById('shopTabBag');
const shopList = document.getElementById('shopList');
const bagList = document.getElementById('bagList');

// Developer menu — DEV corner key outside the shell + modal (rendered & wired by js/dev.js)
const devBtn = document.getElementById('devBtn');
const devModal = document.getElementById('devModal');

// Standalone inventory view (BAG key → modal; see js/shop.js)
const bagBtn = document.getElementById('bagBtn');
const bagCountLabel = document.getElementById('bagCountLabel'); // item count rides under the BAG label
const bagModal = document.getElementById('bagModal');
const closeBagBtn = document.getElementById('closeBagBtn');
const inventoryList = document.getElementById('inventoryList');

/* Status-message pop-ups -----------------------------------------------------
   Transient status lines fade out automatically after a couple of seconds.
   Pass `persist: true` to keep one up until it's replaced (death notices). */
const STATUS_FADE_MS = 400;    // opacity transition length before a line is wiped
let statusMessageTimer = null; // pending auto-clear for the current pop-up

function showStatusMessage(text, { delayMs = 2000, persist = false } = {}) {
    // Replacing a pop-up also cancels any clear that's queued or in flight
    if (statusMessageTimer !== null) {
        clearTimeout(statusMessageTimer);
        statusMessageTimer = null;
    }
    statusMessage.classList.remove('status-fade-out');
    statusMessage.textContent = text;

    if (!persist && delayMs > 0) {
        // Fade out, then wipe the line once the transition has finished
        statusMessageTimer = setTimeout(() => {
            statusMessage.classList.add('status-fade-out');
            statusMessageTimer = setTimeout(() => {
                statusMessage.textContent = '';
                statusMessage.classList.remove('status-fade-out');
                statusMessageTimer = null;
            }, STATUS_FADE_MS);
        }, delayMs);
    }
}