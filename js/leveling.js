/* ===================================================================
   leveling.js — XP & LEVELING: every caring action earns experience,
   and each level-up slows stat decay a little (capped), so keeping
   your pet cared for is how it actually grows.

   Tune these numbers to change the pace of progression. Uses
   gameState/showStatusMessage/statsPanel from state.js & pets.js.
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
    SFX.levelUp();
    const petEntry = AVAILABLE_PETS.find(p => p.id === gameState.currentPet);
    const petName = petEntry ? petEntry.name : 'Your pet';
    showStatusMessage(`${petName} leveled up to Level ${gameState.level}! Stat decay slowed a bit.`);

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