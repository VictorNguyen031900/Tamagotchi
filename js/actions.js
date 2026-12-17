/* ===================================================================
   actions.js — what happens when the player feeds, plays, sleeps or
   cleans: stat changes, sprite swaps, XP gain, mess triggers and
   sweep-up. This is where you balance the buttons' effects.

   Uses gameState/poopLayer from state.js plus POOP from poop.js,
   XP/grantXp from leveling.js and storage/ui helpers.
   =================================================================== */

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

    // Update stats based on action. Flavor text collects in statusText —
    // one line is shown below, after whatever coins this action paid out.
    let hungerChange = 0;
    let happinessChange = 0;
    let healthChange = 0;
    let energyChange = 0;
    let statusText = '';
    let actionRefused = false; // feeding a mess is turned down and pays no gold

    switch(action) {
        case 'feed':
            if (gameState.poopCount > 0) {
                // The pet refuses to eat its own mess — food makes it sick instead
                healthChange = POOP.sickPenaltyPerFeed;
                SFX.refuse();
                statusText = "Yuck! Don't eat before cleaning up!";
                actionRefused = true;
            } else {
                // The Organic Food Jar upgrade (js/shop.js) adds a little extra to every meal
                hungerChange = 20 + (gameState.inventory['organicFoodJar'] ? 5 : 0);
                energyChange = 5;
                SFX.feed();
                statusText = "Yum! That was delicious!";
            }
            break;
        case 'play':
            happinessChange = 15;
            energyChange = -10;
            SFX.play();
            statusText = "That was so much fun!";
            break;
        case 'sleep':
            energyChange = 25;
            hungerChange = -5;
            SFX.sleep();
            statusText = "Zzz... I feel refreshed!";
            break;
        case 'clean':
            healthChange = 15;
            happinessChange = 5;
            SFX.clean();
            if (gameState.poopCount > 0) {
                statusText = "All cleaned up! That was a relief.";
            } else {
                statusText = "Clean and fresh!";
            }
            break;
    }

    // Apply changes with clamping
    gameState.hunger = Math.min(100, Math.max(0, gameState.hunger + hungerChange));
    gameState.happiness = Math.min(100, Math.max(0, gameState.happiness + happinessChange));
    gameState.health = Math.min(100, Math.max(0, gameState.health + healthChange));
    gameState.energy = Math.min(100, Math.max(0, gameState.energy + energyChange));

    // A caring action that wasn't turned down pays a few coins (see js/gold.js),
    // tacked onto the status line so you can see what just came in
    if (!actionRefused) {
        const goldGain = GOLD.perAction[action] || 0;
        if (goldGain > 0) {
            grantGold(goldGain);
            statusText += ` +${goldGain}g`;
        }
    }

    // If nothing set a message the action wasn't one of ours — leave everything alone
    if (!statusText) return;
    showStatusMessage(statusText);

    // Caring for the pet earns experience toward its next level; the gold
    // chip floating up over the LCD shows what just came in (js/xp-anim.js)
    const xpGain = XP.gainPerAction[action] || 0;
    if (xpGain > 0) {
        grantXp(xpGain);
        showXpGainPopup(xpGain);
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
        // A bucket-and-mop show sweeps the messes away on screen; with nothing
        // to sweep it falls back to a plain wipe (see js/clean-anim.js)
        startCleaningAnimation();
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