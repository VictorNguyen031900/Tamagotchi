/* ===================================================================
   stats.js — the game's heartbeat: applies time-based stat decay on
   every tick, extra health drain while there are messes on screen,
   and checks whether the pet has died.

   Called every 3s by initGame() in main.js. Uses gameState from
   state.js plus leveling/poop/ui helpers.
   =================================================================== */

// Update all stats
function updateStats() {
    if (!gameState.isAlive) return; // once dead, nothing decays and the death block must never re-fire

    const now = Date.now();
    const timeDiff = (now - gameState.lastUpdate) / 1000; // in seconds

    // Decay stats over time; each level above 1 slows this down (capped).
    // Shop upgrades owned by this pet (Toy Ball, Comfy Bed, ...) hold some of
    // those stats back too — see statDecayMult() in js/shop.js.
    const decayMult = currentDecayMultiplier();
    gameState.hunger = Math.max(0, gameState.hunger - (timeDiff * 0.5 * decayMult * statDecayMult('hunger')));
    gameState.happiness = Math.max(0, gameState.happiness - (timeDiff * 0.3 * decayMult * statDecayMult('happiness')));
    gameState.health = Math.max(0, gameState.health - (timeDiff * 0.2 * decayMult * statDecayMult('health')));
    gameState.energy = Math.max(0, gameState.energy - (timeDiff * 0.4 * decayMult * statDecayMult('energy')));

    // A mess on screen keeps eating health until it's cleaned up
    applyPoopDecay(timeDiff, decayMult);

    gameState.lastUpdate = now;

    // Update UI
    updateUI();

    // Check if pet is still alive — Immortal mode (DEV menu, js/dev.js) holds
    // this back so you can experiment without losing your test pal; turn it
    // off to watch death actually fire. Decay above still runs either way.
    if (!immortalMode && (gameState.hunger <= 0 || gameState.health <= 0)) {
        gameState.isAlive = false;
        SFX.gameOver(); // slow minor descent as the screen fades to dead-pet
        showStatusMessage("Your pet has passed away... :(", { persist: true });
        cancelCleaningAnimation(); // the mop stops sweeping as life leaves the LCD
        cancelBedSequence();       // a bed mid-show would only outlive its sleeper
        cancelTrampolineShow();   // a trampoline mid-show would only outlive its bouncer
        clearAllPoops(); // even messes go unclean in the afterlife
        // Update sprite to dead state
        updatePetSprite();
        // Show game over modal
        showGameOverModal();
    }
}