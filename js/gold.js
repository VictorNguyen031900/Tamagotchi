/* ===================================================================
   gold.js — the wallet economy: caring for your pet earns a few coins
   per action, and those coins buy items from the shop in js/shop.js.

   Gold is part of each pet's own progress, like hunger or xp: it lives
   on gameState (the current values) and is copied into/from the matching
   petStats entry when you switch pets or save. Tune GOLD.perAction to
   change the earning pace; shop prices live in js/shop.js.
   =================================================================== */

const GOLD = {
    // Coins paid out per completed caring action (see js/actions.js)
    perAction: { feed: 2, play: 3, clean: 4, sleep: 1 }
};

// Add coins to the current pet's wallet. Never let it go below zero —
// callers (js/shop.js) check affordability before spending.
function grantGold(amount) {
    gameState.gold = Math.max(0, (gameState.gold || 0) + amount);
    return gameState.gold;
}
