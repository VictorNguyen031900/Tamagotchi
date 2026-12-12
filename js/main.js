/* ===================================================================
   main.js — app entry point: boots the game, wires up all event
   listeners and intervals, and restarts a single pet on demand.

   Loads last; everything else here is available once this file runs.
   =================================================================== */

// Initialize game
function initGame() {
    // Load saved game state or use defaults
    loadGameState();

    // Greet the player on page load — fades out on its own like every other pop-up
    showStatusMessage('Welcome to your virtual pet!');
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

    // Greet the revived pet — otherwise the old "passed away" notice lingers
    showStatusMessage('Welcome back!');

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

// Initialize the game when page loads
window.onload = initGame;