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
    buildPetPicker(); // rebuild the modal picker from the catalogue + saved pet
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

    // Set up pet selection (modal picker) — switching itself happens in selectPet()
    openPetPickerBtn.addEventListener('click', showPetPicker);
    cancelPetPickerBtn.addEventListener('click', hidePetPicker);

    // Clicking the backdrop closes the picker
    petPickerModal.addEventListener('click', e => {
        if (e.target === petPickerModal) hidePetPicker();
    });

    // Shop key opens the store; tab buttons switch between shelf and bag
    shopBtn.addEventListener('click', showShop);
    closeShopBtn.addEventListener('click', hideShop);
    shopTabBuy.addEventListener('click', () => setActiveShopTab('shop'));
    shopTabBag.addEventListener('click', () => setActiveShopTab('bag'));

    // Clicking the backdrop closes the store too
    shopModal.addEventListener('click', e => {
        if (e.target === shopModal) hideShop();
    });

    // BAG key opens this pet's inventory straight from its own modal — no trip to the shop
    bagBtn.addEventListener('click', showInventory);
    closeBagBtn.addEventListener('click', hideInventory);
    bagModal.addEventListener('click', e => {
        if (e.target === bagModal) hideInventory();
    });

    // Set up restart buttons event listeners (modal "Restart Game" + anytime-restart confirmation)
    restartBtn.addEventListener('click', restartGame);
    resetBtn.addEventListener('click', showConfirmReset);

    // Sound button toggles the chiptune effects (see js/sound.js) and reflects any saved mute preference
    soundBtn.addEventListener('click', toggleSound);
    syncSoundButton();

    // Style key flips between CSS-art and sprite versions of the mop-and-bucket show
    styleBtn.addEventListener('click', () => {
        const mode = toggleCleanStyle(); // see js/clean-anim.js — persists to localStorage
        syncStyleButton();
        showStatusMessage(mode === 'sprite' ? 'Cleaning show: sprites.' : 'Cleaning show: CSS mop.');
    });
    syncStyleButton();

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
        if (e.key !== 'Escape') return;
        if (confirmResetModal.style.display === 'flex') {
            hideConfirmReset();
        } else if (petPickerModal.style.display === 'flex') {
            hidePetPicker();
        } else if (shopModal.style.display === 'flex') {
            hideShop();
        } else if (bagModal.style.display === 'flex') {
            hideInventory();
        }
    });
}

/* Sound button helpers */

// Flip the mute state and keep the little SND key's look/label in sync
function toggleSound() {
    const nowMuted = SFX.toggleMuted();
    soundBtn.classList.toggle('muted', nowMuted);
    soundBtn.title = nowMuted ? 'Turn sound on' : 'Turn sound off';
    soundBtn.setAttribute('aria-label', soundBtn.title);
}

// Reflect the stored mute preference when the page boots
function syncSoundButton() {
    soundBtn.classList.toggle('muted', SFX.isMuted());
}

// Keep the style key's dot/tooltip in sync with which show version is active
function syncStyleButton() {
    const sprite = isSpriteStyle(); // see js/clean-anim.js
    styleBtn.classList.toggle('is-sprite', sprite);
    styleBtn.title = sprite
        ? 'Currently: sprites — switch to CSS art'
        : 'Currently: CSS mop — switch to sprites';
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
        gold: 0,
        inventory: {},
        isAlive: true,
        lastUpdate: Date.now(),
        currentPet: restartingPet,
        currentAction: 'idle',
        actionTimer: null
    };

    // Only the restarted pet gets a fresh start; per-pet saves mean the
    // others remember exactly how you left them.
    petStats[restartingPet] = defaultPetStats();

    // Rebuild the picker to highlight the revived pet (and refresh its label)
    buildPetPicker();

    cancelCleaningAnimation(); // stop any mop show that was mid-sweep
    clearAllPoops(); // a fresh start has no messes on screen

    // Greet the revived pet — otherwise the old "passed away" notice lingers
    showStatusMessage('Welcome back!');
    SFX.revive();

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