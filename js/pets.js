/* ===================================================================
   pets.js — pet catalogue, modal picker building & per-pet stats store.

   Add, remove or reorder entries in AVAILABLE_PETS to change the
   picker. Each pet is drawn from its animation sheet at ./sprites-v2/<id>.png;
    if that file is missing, js/sheet.js falls back to per-state PNGs in
    ./sprites/<id>/ and then a generated placeholder, so nothing breaks. A saved pet that was removed from this list falls back to
   the first entry instead of breaking the game.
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

// Build the in-modal pet grid from AVAILABLE_PETS, marking the current pick
function buildPetPicker() {
    petList.innerHTML = '';

    for (const pet of AVAILABLE_PETS) {
        const item = document.createElement('li');
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pet-card' + (pet.id === gameState.currentPet ? ' selected' : '');

        // Little dot on the left, like the device's button icons
        const dot = document.createElement('span');
        dot.className = 'pet-card-dot';
        dot.setAttribute('aria-hidden', 'true');
        card.appendChild(dot);
        card.appendChild(document.createTextNode(pet.name));

        // Tapping a card switches straight to that pet and closes the picker
        card.addEventListener('click', () => selectPet(pet.id));

        item.appendChild(card);
        petList.appendChild(item);
    }

    updateCurrentPetLabel();
}

// Keep the "Now playing" line in sync with gameState
function updateCurrentPetLabel() {
    const pet = AVAILABLE_PETS.find(p => p.id === gameState.currentPet);
    currentPetLabel.textContent = 'Now playing: ' + (pet ? pet.name : gameState.currentPet);
}

// Switch to another pet, preserving each pet's own saved progress
function selectPet(id) {
    // Tapping the pet you're already playing just closes the picker
    if (id === gameState.currentPet) {
        SFX.select(); // it's still a confirm — close the picker with the usual blip
        hidePetPicker();
        return;
    }

    // Park the outgoing pet's stats before switching
    saveCurrentPetStats();
    // Set current pet from the picker choice
    gameState.currentPet = id;
    // Bring in the new pet's own stats
    loadPetStats(id);
    cancelCleaningAnimation(); // a mid-show mop would only clean the wrong pet's messes
    cancelConsumeAnimation();  // …or an item still mid-chomp for the old pet
    cancelXpPopups();          // …or an XP chip still floating up for the old pet
    cancelBedSequence();       // …or a bed the old pet was tucked into
    cancelTrampolineShow();    // …or a trampoline mid-bounce for the old pet
    initThoughts();            // fresh ears — start listening for this new pet's musings
    // Recreate any messes this pet left on screen before you last saw it
    syncPoopElements();
    // Save game state, then update the UI (bars, values and sprite)
    saveGameState();
    updateUI();

    // Show the new pet in the middle of the screen
    centerPetSprite();

    // Refresh the label, confirm with a coin-style blip, then close the picker
    updateCurrentPetLabel();
    SFX.select();
    hidePetPicker();
}

/* ================= Per-pet stats helpers ================= */

function defaultPetStats() {
    return { hunger: 100, happiness: 100, health: 100, energy: 100, poopCount: 0, mealTracker: 0, level: 1, xp: 0, gold: 0, inventory: {} };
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
        xp: gameState.xp,
        // Wallet & items are per-pet too — each pet carries its own purse and stuff
        gold: gameState.gold,
        inventory: gameState.inventory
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
    // Wallet & items travel with the pet as well
    gameState.gold = s.gold || 0;
    gameState.inventory = Object.assign({}, s.inventory || {});
    // Don't carry over decay time from the previous pet
    gameState.lastUpdate = Date.now();
}