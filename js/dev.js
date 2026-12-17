/* ===================================================================
   dev.js — the developer menu: direct controls for this pet's stats,
   level/XP, wallet and bag.

   Opened by the discreet DEV key pinned to a page corner (deliberately
   outside the device shell so it never reads as part of the toy). Every
   change writes straight into gameState and saves immediately via
   js/storage.js, so the menu doubles as a sanity check on save/load.
   =================================================================== */

// Tiny element-fetch shortcut used inside this file only
const devEl = id => document.getElementById(id);

/* ================= Immortal Mode (a testing aid) ================= */

// A per-session "keep my pet alive" switch — handy while poking around other
// systems without risking a test pal. Stats decay as usual but nothing dies
// until you flip it off, so death still works exactly like normal when you
// want to test it. Deliberately not saved: it resets on page reload so it can
// never leak into real play. js/stats.js reads this flag on every decay tick.
let immortalMode = false;

// Flip the mode and keep the DEV key's look/label in sync
function setImmortal(on) {
    immortalMode = on;
    const btn = devEl('devToggleImmortal');
    if (btn) {
        btn.textContent = on ? 'ON' : 'OFF';
        btn.classList.toggle('dev-on', on);
        btn.title = on ? 'Turn immortal mode off' : 'Turn immortal mode on';
    }
    showStatusMessage(on ? 'Immortal Mode ON — your pet won’t die.' : 'Immortal Mode off. Death enabled again.');
}

function toggleImmortal() { setImmortal(!immortalMode); }

/* ================= Show / hide ================= */

function showDevMenu() {
    if (!gameState.isAlive) return;  // same gate as the shop & bag: dead pets stay out of the menu

    renderDevStats();      // prefill every input with this pet's live values
    renderDevInventory();  // rebuild the bag rows from the live inventory
    hidePetPicker();       // never stack modals
    hideConfirmReset();
    hideShop();            // close the store too if it was left open
    hideInventory();
    devModal.style.display = 'flex';
}

function hideDevMenu() {
    devModal.style.display = 'none';
}

/* ================= Stats & progress ================= */

// Round and clamp a stat to 0–100, exactly like care actions do
function clampStat(value) {
    const n = Math.round(Number(value));
    return Number.isNaN(n) ? 0 : Math.min(100, Math.max(0, n));
}

// Clamp any non-negative integer (level/XP/gold/item counts)
function clampInt(value) {
    const n = Math.floor(Number(value));
    return Number.isNaN(n) ? 0 : Math.max(0, n);
}

// Fill the Vitals + Progress inputs from gameState before opening
function renderDevStats() {
    devEl('devHunger').value = gameState.hunger;
    devEl('devHappiness').value = gameState.happiness;
    devEl('devHealth').value = gameState.health;
    devEl('devEnergy').value = gameState.energy;
    devEl('devLevel').value = gameState.level;
    devEl('devExp').value = gameState.xp;
    devEl('devGold').value = gameState.gold;

    // Keep the immortal key's look/label truthful if it was toggled earlier
    const immBtn = devEl('devToggleImmortal');
    if (immBtn) {
        immBtn.textContent = immortalMode ? 'ON' : 'OFF';
        immBtn.classList.toggle('dev-on', immortalMode);
    }
}

// Push the four Vitals inputs into gameState
function applyDevVitals() {
    gameState.hunger = clampStat(devEl('devHunger').value);
    gameState.happiness = clampStat(devEl('devHappiness').value);
    gameState.health = clampStat(devEl('devHealth').value);
    gameState.energy = clampStat(devEl('devEnergy').value);

    saveGameState();
    updateUI(); // bars, values and the wallet/bag counts all refresh
    SFX.select();
    showStatusMessage('Stats updated.');
}

// Push Level & EXP directly — useful for testing decay scaling (see currentDecayMultiplier())
function applyDevProgress() {
    gameState.level = Math.max(1, clampInt(devEl('devLevel').value));
    gameState.xp = clampInt(devEl('devExp').value);

    saveGameState();
    updateUI();
    SFX.select();
    showStatusMessage(`Set to Level ${gameState.level}, ${gameState.xp} XP.`);
}

// Overwrite the wallet with an exact amount (the shop always checks affordability)
function applyDevGold() {
    gameState.gold = clampInt(devEl('devGold').value);

    saveGameState();
    updateUI(); // SHOP key label follows along
    SFX.coin();
    showStatusMessage(`Wallet set to ${gameState.gold}g.`);
}

// Quick top-up buttons: drop coins in the current pet's purse
function devAddGold(amount) {
    grantGold(amount);
    devEl('devGold').value = gameState.gold; // keep the input truthful
    saveGameState();
    updateUI();
    SFX.coin();
    showStatusMessage(`+${amount}g dropped in!`);
}

/* ================= Day & Night ================= */

// Nudge the in-game clock by one whole hour so phase changes are easy to watch
// (see js/day-night.js). The announcement line is skipped when the nudge itself
// crosses a boundary and already says something.
function devAddHour() {
    const phaseChanged = advanceDayHours(1);
    SFX.select();
    if (!phaseChanged) {
        showStatusMessage(`Clock nudged to ${formatDayTime(gameState.gameHours)}.`);
    }
}

// The mirror of devAddHour: step the clock back an hour, wrapping midnight.
function devSubHour() {
    const phaseChanged = advanceDayHours(-1);
    SFX.select();
    if (!phaseChanged) {
        showStatusMessage(`Clock nudged back to ${formatDayTime(gameState.gameHours)}.`);
    }
}

// Skip ahead until it's night — the fastest way to see the nightfall tint and
// auto-sleep without waiting for dusk. Landing right on 21:00 counts as already
// being there, so no phase change fires and we say so instead.
function devSetNight() {
    const hoursAhead = (DAYNIGHT.phases.find(p => p.id === 'night').from - gameState.gameHours + 24) % 24;
    const phaseChanged = advanceDayHours(hoursAhead);
    SFX.select();
    if (!phaseChanged) {
        showStatusMessage(`It's already night — ${formatDayTime(gameState.gameHours)}.`);
    }
}

/* ================= Inventory ================= */

// Rebuild one row per catalogue entry: name + qty input + Set
function renderDevInventory() {
    const list = devEl('devInventoryList');
    list.innerHTML = '';

    for (const item of SHOP_ITEMS) {
        const row = document.createElement('div');
        row.className = 'dev-item-row';

        const name = document.createElement('span');
        name.className = 'dev-item-name';
        name.textContent = item.name; // e.g. "Berry Snack"
        row.appendChild(name);

        const input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.step = '1';
        input.value = itemCount(item.id);
        input.title = item.desc;
        row.appendChild(input);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dev-key';
        btn.textContent = 'Set';
        btn.addEventListener('click', () => applyDevItemQty(item, input));
        row.appendChild(btn);

        list.appendChild(row);
    }
}

// Write one item's quantity: 0 removes it from the bag entirely (an empty slot is no inventory)
function applyDevItemQty(item, inputEl) {
    const qty = clampInt(inputEl.value);
    if (qty === 0) delete gameState.inventory[item.id];
    else gameState.inventory[item.id] = qty;

    saveGameState();
    refreshBagViews(); // store lists + bag modal counts stay truthful
    updateUI();        // BAG key item count as well
    SFX.select();
    showStatusMessage(`${item.name} set to ${qty}.`);
}

// Bulk convenience: hand out 5 of every catalogue entry, consumables and upgrades alike
function devStockAllItems() {
    for (const item of SHOP_ITEMS) gameState.inventory[item.id] = 5;
    saveGameState();
    refreshBagViews();
    updateUI();
    renderDevInventory(); // rows re-prefill with the new counts
    SFX.coin();
    showStatusMessage('Bag stocked to 5 of everything!');
}

// Bulk convenience: empty the purse of items
function devEmptyBag() {
    gameState.inventory = {};
    saveGameState();
    refreshBagViews();
    updateUI();
    renderDevInventory(); // rows re-prefill with zeros
    SFX.select();
    showStatusMessage('Bag emptied.');
}

/* ================= Wiring ================= */

// All event listeners for the DEV modal; called once by initGame() (main.js).
// Escape-to-close and backdrop clicks are wired here too, keeping main.js lean.
function wireDevMenu() {
    const add = (id, fn) => devEl(id).addEventListener('click', fn);

    add('closeDevBtn', hideDevMenu);
    add('devApplyVitals', applyDevVitals);
    add('devApplyProgress', applyDevProgress);
    add('devApplyGold', applyDevGold);
    add('devToggleImmortal', toggleImmortal);
    add('devAddHour', devAddHour);
    add('devSubHour', devSubHour);
    add('devSetNight', devSetNight);
    add('devAdd10', () => devAddGold(10));
    add('devAdd100', () => devAddGold(100));
    add('devAdd1000', () => devAddGold(1000));
    add('devStockAll', devStockAllItems);
    add('devEmptyBag', devEmptyBag);

    // Clicking the backdrop closes the menu, like every other dialog
    devModal.addEventListener('click', e => {
        if (e.target === devModal) hideDevMenu();
    });

    // Escape also works (the main keydown handler defers to this listener's modal)
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && devModal.style.display === 'flex') {
            hideDevMenu();
        }
    });
}