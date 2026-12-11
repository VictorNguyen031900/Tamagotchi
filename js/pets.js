/* ===================================================================
   pets.js — pet catalogue, dropdown building & per-pet stats store.

   Add, remove or reorder entries in AVAILABLE_PETS to change the
   dropdown. Each pet needs a sprite folder at ./sprites/<id>/
   containing idle.png, eat.png, happy.png, play.png, sleep.png and
   dead.png. A saved pet that was removed from this list falls back to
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