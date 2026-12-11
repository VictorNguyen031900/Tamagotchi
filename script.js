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

/* ===================================================================
   Pet wandering — the pet hops randomly across the screen in chunky,
   old-school LCD-style steps, pausing between walks and holding still
   only while it's asleep or dead. Tune these to change how lively
   the pet feels.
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

// Runs every tick: take one chunky grid step unless sleeping or dead
function wanderStep() {
    if (!gameState.isAlive || gameState.currentAction === 'sleep') return;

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

/* ===================================================================
   Poop mechanic — feed your pet a few times and it leaves a mess on
   screen, just like the original handheld. While that's there its
   health drains until you press Clean, and feeding on top of the mess
   makes the pet sick instead. Messes are drawn with CSS (see .poop in
   style.css), so no extra sprites are needed for any pet.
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
    statusMessage.textContent = "Uh oh... it left a mess! Press Clean to clean up.";
    saveGameState();
}

// Extra health cost while any mess is on screen (per second, before level scaling)
function applyPoopDecay(timeDiffSeconds, decayMultiplier) {
    if (gameState.poopCount > 0) {
        gameState.health = Math.max(0,
            gameState.health - timeDiffSeconds * POOP.healthDecayPerSec * decayMultiplier);
    }
}

/* ===================================================================
   Pet catalogue — add, remove or reorder entries here to change the
   dropdown. Each pet needs a sprite folder at ./sprites/<id>/ containing
   idle.png, eat.png, happy.png, play.png, sleep.png and dead.png.
   A saved pet that was removed from this list falls back to the first
   entry instead of breaking the game.
   =================================================================== */
const AVAILABLE_PETS = [
    { id: 'pet1', name: 'Alien' },
    { id: 'pet2', name: 'Bunny' },
    { id: 'pet3', name: 'Cat' },
    { id: 'pet4', name: 'Dog' },
    { id: 'pet5', name: 'Dino' },
    { id: 'pet6', name: 'Fox' },
    { id: 'pet7', name: 'Hamster' },
    { id: 'pet8', name: 'Peguin' },
    { id: 'pet9', name: 'Dragon' }
];

// Fill the dropdown from AVAILABLE_PETS and restore the saved choice
function buildPetDropdown() {
    petSelect.innerHTML = '';
    for (const pet of AVAILABLE_PETS) {
        const option = document.createElement('option');
        option.value = pet.id;
        option.textContent = pet.name;
        petSelect.appendChild(option);
    }
    // Use the saved pet if it still exists in the catalogue, otherwise the first one
    petSelect.value = AVAILABLE_PETS.some(p => p.id === gameState.currentPet)
        ? gameState.currentPet
        : (AVAILABLE_PETS[0] ? AVAILABLE_PETS[0].id : 'pet1');
    gameState.currentPet = petSelect.value;
}

/* ===================================================================
   XP & LEVELING — every caring action earns experience, and each
   level-up slows stat decay a little (capped), so keeping your pet
   cared for is how it actually grows. Tune these numbers to change
   the pace of progression.
   =================================================================== */
const XP = {
    // Experience granted by each completed action
    gainPerAction: { feed: 10, play: 15, clean: 8, sleep: 6 }
};

// Total xp needed to advance from a given level to the next one
function xpNeededForLevel(level) {
    return Math.floor(80 * Math.pow(1.5, level - 1));
}

// Add xp to the pet; any levels that fill up are gained right away.
// Returns true when at least one level-up happened.
function grantXp(amount) {
    if (!gameState.isAlive || amount <= 0) return false;

    gameState.xp += amount;

    let leveledUp = false;
    while (gameState.xp >= xpNeededForLevel(gameState.level)) {
        gameState.xp -= xpNeededForLevel(gameState.level);
        gameState.level++;
        leveledUp = true;
    }

    if (leveledUp) celebrateLevelUp();
    return leveledUp;
}

// Status message + a brief glow over the stats panel when a level-up happens
function celebrateLevelUp() {
    const petEntry = AVAILABLE_PETS.find(p => p.id === gameState.currentPet);
    const petName = petEntry ? petEntry.name : 'Your pet';
    statusMessage.textContent = `${petName} leveled up to Level ${gameState.level}! Stat decay slowed a bit.`;

    statsPanel.classList.add('level-up-flash');
    setTimeout(() => statsPanel.classList.remove('level-up-flash'), 900);
}

// Every level above 1 slows stat decay a little, so leveling pays off.
// The cap keeps progression from becoming trivial in the late game.
const LEVEL_DECAY_REDUCTION_PER_LEVEL = 0.07; // fraction of decay removed per level
const MAX_DECAY_REDUCTION = 0.35;             // never reduce decay by more than this

function currentDecayMultiplier() {
    const reduction = Math.min(
        (gameState.level - 1) * LEVEL_DECAY_REDUCTION_PER_LEVEL,
        MAX_DECAY_REDUCTION
    );
    return 1 - reduction;
}

// Initialize game
function initGame() {
    // Load saved game state or use defaults
    loadGameState();
    buildPetDropdown(); // sync the dropdown with the catalogue + saved pet
    updateStats();
    updatePetSprite();

    centerPetSprite();  // drop the pet in the middle of the screen

    // A saved pet can still have food pending — if so, it goes right now
    if (gameState.mealTracker >= POOP.mealsBeforePoop && gameState.poopCount === 0) {
        triggerPoop();
    }

    syncPoopElements(); // recreate any messes this pet left behind on screen
    startWandering();   // let it roam until sleep or death
    
    // Set up intervals for stat decay
    setInterval(updateStats, 3000);
    
    // Set up event listeners for buttons
    feedBtn.addEventListener('click', () => performAction('feed'));
    playBtn.addEventListener('click', () => performAction('play'));
    sleepBtn.addEventListener('click', () => performAction('sleep'));
    cleanBtn.addEventListener('click', () => performAction('clean'));
    
    // Set up pet click interaction
    petSprite.addEventListener('click', () => {
        if (gameState.isAlive) {
            performAction('play');
        }
    });
    
    // Set up pet selection (dropdown)
    petSelect.addEventListener('change', () => {
        // Park the outgoing pet's stats before switching
        saveCurrentPetStats();
        // Set current pet from the dropdown choice
        gameState.currentPet = petSelect.value;
        // Bring in the new pet's own stats
        loadPetStats(petSelect.value);
        // Recreate any messes this pet left on screen before you last saw it
        syncPoopElements();
        // Save game state
        saveGameState();
        // Update UI (bars, values and sprite)
        updateUI();

        // Show the new pet in the middle of the screen
        centerPetSprite();
    });
    
    // Set up restart buttons event listeners (modal "Restart Game" + anytime-restart confirmation)
    restartBtn.addEventListener('click', restartGame);
    resetBtn.addEventListener('click', showConfirmReset);

    // Restart confirmation dialog: cancel, confirm, backdrop click, or Escape all close it
    cancelResetBtn.addEventListener('click', hideConfirmReset);
    confirmResetBtn.addEventListener('click', () => {
        hideConfirmReset();
        restartGame();
    });
    confirmResetModal.addEventListener('click', e => {
        if (e.target === confirmResetModal) hideConfirmReset();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && confirmResetModal.style.display === 'flex') {
            hideConfirmReset();
        }
    });
}

/* ================= Per-pet stats helpers ================= */

function defaultPetStats() {
    return { hunger: 100, happiness: 100, health: 100, energy: 100, poopCount: 0, mealTracker: 0, level: 1, xp: 0 };
}

// Reset every available pet's stats to a fresh game
function initPetStats() {
    for (const pet of AVAILABLE_PETS) {
        petStats[pet.id] = defaultPetStats();
    }
}

// Copy the live gameState into the outgoing pet's entry
function saveCurrentPetStats() {
    petStats[gameState.currentPet] = {
        hunger: gameState.hunger,
        happiness: gameState.happiness,
        health: gameState.health,
        energy: gameState.energy,
        poopCount: gameState.poopCount,
        mealTracker: gameState.mealTracker,
        level: gameState.level,
        xp: gameState.xp
    };
}

// Copy a pet's stored stats into gameState for play
function loadPetStats(id) {
    const s = petStats[id] || defaultPetStats();
    gameState.hunger = s.hunger;
    gameState.happiness = s.happiness;
    gameState.health = s.health;
    gameState.energy = s.energy;
    gameState.poopCount = s.poopCount || 0;
    gameState.mealTracker = s.mealTracker || 0;
    // Level & experience are part of each pet's own progress too
    gameState.level = s.level || 1;
    gameState.xp = s.xp || 0;
    // Don't carry over decay time from the previous pet
    gameState.lastUpdate = Date.now();
}

// Update all stats
function updateStats() {
    const now = Date.now();
    const timeDiff = (now - gameState.lastUpdate) / 1000; // in seconds
    
    // Decay stats over time; each level above 1 slows this down (capped)
    const decayMult = currentDecayMultiplier();
    gameState.hunger = Math.max(0, gameState.hunger - (timeDiff * 0.5 * decayMult));
    gameState.happiness = Math.max(0, gameState.happiness - (timeDiff * 0.3 * decayMult));
    gameState.health = Math.max(0, gameState.health - (timeDiff * 0.2 * decayMult));
    gameState.energy = Math.max(0, gameState.energy - (timeDiff * 0.4 * decayMult));

    // A mess on screen keeps eating health until it's cleaned up
    applyPoopDecay(timeDiff, decayMult);

    gameState.lastUpdate = now;
    
    // Update UI
    updateUI();
    
    // Check if pet is still alive
    if (gameState.hunger <= 0 || gameState.health <= 0) {
        gameState.isAlive = false;
        statusMessage.textContent = "Your pet has passed away... :(";
        clearAllPoops(); // even messes go unclean in the afterlife
        // Update sprite to dead state
        updatePetSprite();
        // Show game over modal
        showGameOverModal();
    }
}

// Update UI elements
function updateUI() {
    // Update bars
    hungerBar.style.width = gameState.hunger + '%';
    happinessBar.style.width = gameState.happiness + '%';
    healthBar.style.width = gameState.health + '%';
    energyBar.style.width = gameState.energy + '%';
    
    // Update values
    hungerValue.textContent = Math.round(gameState.hunger) + '%';
    happinessValue.textContent = Math.round(gameState.happiness) + '%';
    healthValue.textContent = Math.round(gameState.health) + '%';
    energyValue.textContent = Math.round(gameState.energy) + '%';

    // Experience bar fills up toward the next level, with the level shown beside it
    const expNeeded = xpNeededForLevel(gameState.level);
    expBar.style.width = Math.min(100, (gameState.xp / expNeeded) * 100) + '%';
    expValue.textContent = 'LV ' + gameState.level;
    
    // Update pet sprite based on state
    updatePetSprite();
}

// Update pet sprite based on current pet and action
function updatePetSprite() {
    if (!gameState.isAlive) {
        // Show dead pet
        const deadSpritePath = `./sprites/${gameState.currentPet}/dead.png`;
        petSprite.style.backgroundImage = `url('${deadSpritePath}')`;
        return;
    }
    
    const spritePath = `./sprites/${gameState.currentPet}/${gameState.currentAction}.png`;
    
    // Set the background image directly
    petSprite.style.backgroundImage = `url('${spritePath}')`;
    
    // Try to load the sprite to check if it exists
    const img = new Image();
    img.onload = function() {
        // Image loaded successfully
    };
    img.onerror = function() {
        // If the sprite fails to load, show a default sprite
        console.warn(`Failed to load sprite: ${spritePath}`);
        petSprite.style.backgroundImage = `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="%23ffd93d"/><rect x="20" y="20" width="60" height="60" fill="%23ffd93d"/><rect x="30" y="30" width="10" height="10" fill="%23333"/><rect x="60" y="30" width="10" height="10" fill="%23333"/><rect x="35" y="55" width="30" height="10" fill="%23ff6b6b"/></svg>')`;
    };
    img.src = spritePath;
}

// Show game over modal
function showGameOverModal() {
    gameOverModal.style.display = 'flex';
    hideConfirmReset(); // a pending restart confirmation never overlaps with death
}

// Hide game over modal
function hideGameOverModal() {
    gameOverModal.style.display = 'none';
}

// Show / hide the anytime-restart confirmation dialog
function showConfirmReset() {
    confirmResetModal.style.display = 'flex';
}

function hideConfirmReset() {
    confirmResetModal.style.display = 'none';
}

// Restart game — revives the current pet only; every other pet keeps
// its own saved progress.
function restartGame() {
    // Hide the modal
    hideGameOverModal();

    // The pet being restarted — if a save holds an id no longer in the
    // catalogue, fall back to the first entry
    const restartingPet = AVAILABLE_PETS.some(p => p.id === gameState.currentPet)
        ? gameState.currentPet
        : (AVAILABLE_PETS.length > 0 ? AVAILABLE_PETS[0].id : gameState.currentPet);

    // Reset game state for this pet only — other pets are untouched
    gameState = {
        hunger: 100,
        happiness: 100,
        health: 100,
        energy: 100,
        poopCount: 0,
        mealTracker: 0,
        level: 1,
        xp: 0,
        isAlive: true,
        lastUpdate: Date.now(),
        currentPet: restartingPet,
        currentAction: 'idle',
        actionTimer: null
    };

    // Only the restarted pet gets a fresh start; per-pet saves mean the
    // others remember exactly how you left them.
    petStats[restartingPet] = defaultPetStats();

    // Keep the dropdown and the screen in sync with the revived pet
    petSelect.value = restartingPet;

    clearAllPoops(); // a fresh start has no messes on screen

    // Update UI
    updateStats();
    updatePetSprite();

    // Drop the fresh pet in the middle of the screen and let it roam again
    centerPetSprite();
    
    // Clear any existing action timer
    if (gameState.actionTimer) {
        clearTimeout(gameState.actionTimer);
    }
    
    // Save the new game state
    saveGameState();
}

// Perform an action
function performAction(action) {
    if (!gameState.isAlive) return;
    
    // Clear previous action timer
    if (gameState.actionTimer) {
        clearTimeout(gameState.actionTimer);
    }
    
    // Check if pet is already dead
    if (!gameState.isAlive) {
        showGameOverModal();
        return;
    }
    
    // Map actions to sprite names (for clean action)
    let spriteAction = action;
    if (action === 'clean') {
        spriteAction = 'happy'; // Use happy sprite for clean action
    } else if (action === 'feed') {
        spriteAction = 'eat'; // Use eat sprite for feed action
    }
    
    // Set current action for sprite
    gameState.currentAction = spriteAction;
    
    // Update stats based on action
    let hungerChange = 0;
    let happinessChange = 0;
    let healthChange = 0;
    let energyChange = 0;
    
    switch(action) {
        case 'feed':
            if (gameState.poopCount > 0) {
                // The pet refuses to eat its own mess — food makes it sick instead
                healthChange = POOP.sickPenaltyPerFeed;
                statusMessage.textContent = "Yuck! Don't eat before cleaning up!";
            } else {
                hungerChange = 20;
                energyChange = 5;
                statusMessage.textContent = "Yum! That was delicious!";
            }
            break;
        case 'play':
            happinessChange = 15;
            energyChange = -10;
            statusMessage.textContent = "That was so much fun!";
            break;
        case 'sleep':
            energyChange = 25;
            hungerChange = -5;
            statusMessage.textContent = "Zzz... I feel refreshed!";
            break;
        case 'clean':
            healthChange = 15;
            happinessChange = 5;
            if (gameState.poopCount > 0) {
                statusMessage.textContent = "All cleaned up! That was a relief.";
            } else {
                statusMessage.textContent = "Clean and fresh!";
            }
            break;
    }
    
    // Apply changes with clamping
    gameState.hunger = Math.min(100, Math.max(0, gameState.hunger + hungerChange));
    gameState.happiness = Math.min(100, Math.max(0, gameState.happiness + happinessChange));
    gameState.health = Math.min(100, Math.max(0, gameState.health + healthChange));
    gameState.energy = Math.min(100, Math.max(0, gameState.energy + energyChange));
    
    // Caring for the pet earns experience toward its next level
    const xpGain = XP.gainPerAction[action] || 0;
    if (xpGain > 0) {
        grantXp(xpGain);
    }

    // Feeding while clean pushes the mess meter toward an accident
    if (action === 'feed' && gameState.poopCount === 0) {
        gameState.mealTracker++;
        if (gameState.mealTracker >= POOP.mealsBeforePoop) triggerPoop();
    }

    // Cleaning up sweeps away every mess and starts a fresh meal count
    if (action === 'clean') {
        gameState.poopCount = 0;
        gameState.mealTracker = 0;
        clearAllPoops();
    }

    // Save game state after action
    saveGameState();
    
    // Update UI immediately after action
    updateUI();
    
    // Reset to idle state after 2 seconds
    gameState.actionTimer = setTimeout(() => {
        if (gameState.isAlive && gameState.currentAction !== 'idle') {
            gameState.currentAction = 'idle';
            updatePetSprite();
        }
    }, 2000);
}

// Save game state to localStorage
function saveGameState() {
    try {
        localStorage.setItem('tamagotchiGameState', JSON.stringify({
            hunger: gameState.hunger,
            happiness: gameState.happiness,
            health: gameState.health,
            energy: gameState.energy,
            level: gameState.level,
            xp: gameState.xp,
            poopCount: gameState.poopCount,
            mealTracker: gameState.mealTracker,
            isAlive: gameState.isAlive,
            currentPet: gameState.currentPet,
            petStats: petStats
        }));
    } catch (e) {
        console.error('Failed to save game state:', e);
    }
}

// Load game state from localStorage
function loadGameState() {
    try {
        initPetStats(); // every pet starts fresh unless a save says otherwise
        const savedState = localStorage.getItem('tamagotchiGameState');
        if (savedState) {
            const parsedState = JSON.parse(savedState);
            gameState.hunger = parsedState.hunger || 100;
            gameState.happiness = parsedState.happiness || 100;
            gameState.health = parsedState.health || 100;
            gameState.energy = parsedState.energy || 100;
            // Older saves have no mess data — start clean with an empty tracker
            gameState.poopCount = Math.max(0, parsedState.poopCount || 0);
            gameState.mealTracker = Math.max(0, parsedState.mealTracker || 0);
            // Older saves without a leveling system start at level 1, no xp
            gameState.level = Math.max(1, parsedState.level || 1);
            gameState.xp = Math.max(0, parsedState.xp || 0);
            gameState.isAlive = parsedState.isAlive !== false; // Default to true
            gameState.currentPet = parsedState.currentPet || 'pet1';
            // Don't restore transient action state; the action timer doesn't survive a reload
            gameState.currentAction = 'idle';

            // Merge saved per-pet stats, then treat the current pet's flat
            // values as authoritative for it
            if (parsedState.petStats) {
                for (const [id, s] of Object.entries(parsedState.petStats)) {
                    if (petStats[id]) {
                        petStats[id] = { ...petStats[id], ...s };
                    }
                }
            }
            petStats[gameState.currentPet] = {
                hunger: gameState.hunger,
                happiness: gameState.happiness,
                health: gameState.health,
                energy: gameState.energy,
                level: gameState.level,
                xp: gameState.xp,
                poopCount: gameState.poopCount,
                mealTracker: gameState.mealTracker
            };
        }
    } catch (e) {
        console.error('Failed to load game state:', e);
    }
}

// Initialize the game when page loads
window.onload = initGame;