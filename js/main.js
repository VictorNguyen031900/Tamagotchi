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
    initThoughts();     // let the pet mull things over as it goes (js/thought.js)

    // Set up intervals for stat decay
    setInterval(updateStats, 3000);

    // Start the in-game day/night clock: tints the LCD as phases turn and puts
    // the pet to bed at nightfall (see js/day-night.js)
    initDayNight();
    startDayNightClock();

    // Set up event listeners for buttons
    feedBtn.addEventListener('click', () => performAction('feed'));
    playBtn.addEventListener('click', () => performAction('play'));
    sleepBtn.addEventListener('click', () => performAction('sleep'));
    cleanBtn.addEventListener('click', () => performAction('clean'));

    // Set up pet click interaction — a sleeping pet gets woken up by a tap
    petSprite.addEventListener('click', () => {
        if (gameState.isAlive) {
            if (isBedActive()) {
                wakeFromBed();   // tapping the sleeping pet wakes it, like a gentle poke
            } else {
                performAction('play');
            }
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

    // Developer menu key opens the corner modal; all its controls wire themselves up in js/dev.js
    devBtn.addEventListener('click', showDevMenu);
    wireDevMenu();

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
        actionTimer: null,
        gameHours: DAYNIGHT.startHour // a fresh day starts at morning for this pet's world
    };

    // Only the restarted pet gets a fresh start; per-pet saves mean the
    // others remember exactly how you left them.
    petStats[restartingPet] = defaultPetStats();

    // Rebuild the picker to highlight the revived pet (and refresh its label)
    buildPetPicker();

    cancelCleaningAnimation(); // stop any mop show that was mid-sweep
    cancelConsumeAnimation();  // …or a treat that was still being chewed
    cancelXpPopups();          // …or an XP chip still floating up
    cancelBedSequence();       // …or a bed mid-tuck-in for the pet before it died
    cancelTrampolineShow();    // …or a trampoline mid-bounce when the old pet died
    initThoughts();            // fresh start — let this revived pet think again too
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