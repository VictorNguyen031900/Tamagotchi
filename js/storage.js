/* ===================================================================
   storage.js — save / load game state to & from localStorage,
   including the per-pet stats store. Older saves (before messes and
   leveling existed) are merged with sensible defaults.

   Uses gameState/petStats from state.js and initPetStats from pets.js.
   =================================================================== */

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
            gold: gameState.gold,
            inventory: gameState.inventory,
            poopCount: gameState.poopCount,
            mealTracker: gameState.mealTracker,
            gameHours: gameState.gameHours, // in-game day/night clock (js/day-night.js)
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
            // Coins and the bag arrived later — older saves start empty-handed
            gameState.gold = Math.max(0, parsedState.gold || 0);
            gameState.inventory = Object.assign({}, parsedState.inventory || {});
            gameState.isAlive = parsedState.isAlive !== false; // Default to true
            // The in-game clock arrived later than everything else — older saves
            // without it keep the default morning start time (js/state.js)
            if (Number.isFinite(parsedState.gameHours)) {
                gameState.gameHours = ((parsedState.gameHours % 24) + 24) % 24;
            }
            gameState.currentPet = parsedState.currentPet || 'pet1';
            // A saved pet removed from AVAILABLE_PETS falls back to the first entry,
            // like it used to when the dropdown rebuilt itself on every load
            if (!AVAILABLE_PETS.some(p => p.id === gameState.currentPet) && AVAILABLE_PETS.length > 0) {
                gameState.currentPet = AVAILABLE_PETS[0].id;
            }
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
                // Wallet & items are per-pet too — each pet carries its own purse and stuff
                gold: gameState.gold,
                inventory: gameState.inventory,
                poopCount: gameState.poopCount,
                mealTracker: gameState.mealTracker
            };
        }
    } catch (e) {
        console.error('Failed to load game state:', e);
    }
}