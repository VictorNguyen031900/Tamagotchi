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
    isAlive: true,
    lastUpdate: Date.now(),
    currentPet: 'pet1',
    currentAction: 'idle',
    actionTimer: null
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
const petSelect = document.getElementById('petSelect');
const gameOverModal = document.getElementById('gameOverModal');
const restartBtn = document.getElementById('restartBtn');

// Action buttons
const feedBtn = document.getElementById('feedBtn');
const playBtn = document.getElementById('playBtn');
const sleepBtn = document.getElementById('sleepBtn');
const cleanBtn = document.getElementById('cleanBtn');
const resetBtn = document.getElementById('resetBtn');
const confirmResetModal = document.getElementById('confirmResetModal');
const cancelResetBtn = document.getElementById('cancelResetBtn');
const confirmResetBtn = document.getElementById('confirmResetBtn');
const petElement = document.getElementById('pet'); // .pet — roaming area for the sprite
const poopLayer = document.getElementById('poopLayer'); // .poop-layer — messes are dropped in here