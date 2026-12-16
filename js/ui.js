/* ===================================================================
   ui.js — rendering: stat bars & values, the pet sprite (including a
   generated fallback when a PNG is missing), and showing/hiding the
   game-over & restart-confirmation modals.

   Uses gameState + DOM refs from state.js and xpNeededForLevel from
   leveling.js.
   =================================================================== */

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

    // Wallet balance rides along on the SHOP key so it's visible at a glance
    shopGoldLabel.textContent = gameState.gold + 'g';

    // Item count rides along on the BAG key; hidden until this pet carries something
    const itemsCarried = Object.values(gameState.inventory).reduce((sum, qty) => sum + qty, 0);
    if (itemsCarried > 0) {
        bagCountLabel.textContent = '×' + itemsCarried;
        bagCountLabel.style.display = '';
    } else {
        bagCountLabel.style.display = 'none';
    }

    // Update pet sprite based on state
    updatePetSprite();
}

// Update pet sprite based on current pet and action.
// Rendering lives in js/sheet.js: it picks the animation-sheet frame for
// the current state, with legacy per-state PNGs (sprites/) as fallback.
function updatePetSprite() {
    renderPetSprite();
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

// Show / hide the pet picker modal (cards are rebuilt by js/pets.js)
function showPetPicker() {
    buildPetPicker(); // rebuild so the current pick is always highlighted
    petPickerModal.style.display = 'flex';
}

function hidePetPicker() {
    petPickerModal.style.display = 'none';
}