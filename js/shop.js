/* ===================================================================
   shop.js — the item shop & bag: what coins can buy, where they go and
   how items change the game.

   Every entry in SHOP_ITEMS is one of two kinds:
     • 'consumable' — a unit lands in this pet's bag (gameState.inventory)
       and is spent later with USE, applying its stat boost right away.
     • 'upgrade'    — a one-time buy whose effect lasts for that pet's
       life. Upgrades change how stats drain each tick (decayMult, read by
       js/stats.js via statDecayMult()) or what actions give (the Organic
       Food Jar feed bonus is checked in js/actions.js).

   The bag is per-pet: switching pets swaps gameState.inventory for that
   pet's stored copy (js/pets.js), and both are persisted by js/storage.js.
   =================================================================== */

const SHOP_ITEMS = [
    // ---- Consumables: instant boosts you can stockpile and spend later ----
    { id: 'berrySnack',  name: 'Berry Snack',     desc: '+10 Hunger',                price: 10, kind: 'consumable', stats: { hunger: 10 } },
    { id: 'happyCandy',  name: 'Happiness Candy', desc: '+25 Happiness',             price: 15, kind: 'consumable', stats: { happiness: 25 } },
    { id: 'energyDrink', name: 'Energy Drink',    desc: '+30 Energy',                price: 20, kind: 'consumable', stats: { energy: 30 } },
    { id: 'deluxeMeal',  name: 'Deluxe Meal',     desc: '+40 Hunger, +5 Energy',     price: 25, kind: 'consumable', stats: { hunger: 40, energy: 5 } },
    { id: 'medicineKit', name: 'Medicine Kit',    desc: '+30 Health',                price: 30, kind: 'consumable', stats: { health: 30 } },

    // ---- Upgrades: bought once, apply to this pet forever (per-pet too) ----
    { id: 'toyBall',       name: 'Toy Ball',         desc: 'Happiness drains half as fast',                    price: 60,  kind: 'upgrade', decayMult: { happiness: 0.5 } },
    { id: 'comfyBed',      name: 'Comfy Bed',        desc: 'Energy drains half as fast',                        price: 80,  kind: 'upgrade', decayMult: { energy: 0.5 } },
    // Organic Food Jar also sweetens every future feed — handled in js/actions.js
    { id: 'organicFoodJar', name: 'Organic Food Jar', desc: 'Hunger drains half as fast; Feed restores more',   price: 100, kind: 'upgrade', decayMult: { hunger: 0.5 }, feedBonus: 5 }
];

/* ================= Inventory helpers ================= */

function itemCount(id) {
    return gameState.inventory[id] || 0;
}

// A one-time upgrade counts as owned the moment any of it has been bought
function hasUpgrade(id) {
    return itemCount(id) > 0;
}

function getShopItem(id) {
    return SHOP_ITEMS.find(item => item.id === id);
}

/* Combined decay multiplier for a stat (1 = no effect). Read every tick by js/stats.js */
function statDecayMult(statName) {
    let mult = 1;
    for (const item of SHOP_ITEMS) {
        const boost = item.decayMult && item.decayMult[statName];
        if (boost !== undefined && hasUpgrade(item.id)) {
            mult *= boost;
        }
    }
    return mult;
}

/* ================= Store modal: show / hide ================= */

let shopTab = 'shop'; // which pane the store is showing ('shop' | 'bag')

function showShop() {
    if (!gameState.isAlive) return;  // a dead pet doesn't go shopping
    hidePetPicker();                 // never stack two modals on top of each other
    hideConfirmReset();
    setActiveShopTab('shop');        // always open on the shelf, not the bag
    shopModal.style.display = 'flex';
}

function hideShop() {
    shopModal.style.display = 'none';
}

// Flip between the Shop and Bag panes (wired in js/main.js)
function setActiveShopTab(tab) {
    shopTab = tab;
    shopTabBuy.classList.toggle('active', tab === 'shop');
    shopTabBag.classList.toggle('active', tab === 'bag');
    shopList.classList.toggle('hidden', tab !== 'shop');
    bagList.classList.toggle('hidden', tab !== 'bag');
    renderShopLists();
}

/* ================= Standalone inventory (BAG key) ================= */

function showInventory() {
    if (!gameState.isAlive) return;  // a dead pet doesn't carry things around
    hidePetPicker();                 // never stack two modals on top of each other
    hideConfirmReset();
    renderInventory();               // rebuild the contents before showing
    bagModal.style.display = 'flex';
}

function hideInventory() {
    bagModal.style.display = 'none';
}

/* ================= Building & refreshing views ================= */

// Rebuild the BAG key's standalone modal from scratch — same entries as the store's Bag tab
function renderInventory() {
    inventoryList.innerHTML = '';
    const rowsAdded = fillBagEntries(inventoryList);

    if (rowsAdded === 0) {
        const empty = document.createElement('p');
        empty.className = 'bag-empty';
        empty.textContent = 'Your bag is empty. Visit the shop to fill it!';
        inventoryList.appendChild(empty);
    }
}

/* After any buy or use: refresh the store's lists AND, if it's open,
   the standalone BAG modal so its counts and rows stay truthful */
function refreshBagViews() {
    renderShopLists();
    if (bagModal.style.display === 'flex') renderInventory();
}

/* ================= Building the store's lists ================= */

// One row of goods — shared by both panes; what changes is which button sits on the right
function buildItemRow(item, tab) {
    const row = document.createElement('div');
    row.className = 'shop-item';

    // Left side: name (with stock count in the bag) plus what the item actually does
    const info = document.createElement('div');
    info.className = 'shop-item-info';

    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    let displayName = item.name;
    if (tab === 'bag' && item.kind === 'consumable') {
        displayName += ' ×' + itemCount(item.id); // e.g. "Berry Snack ×2"
    }
    nameEl.textContent = displayName;

    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    let descText = item.desc;
    if (tab === 'shop' && itemCount(item.id) > 0) {
        // Little stock hint so you can see what you're already carrying before topping up
        descText += ' · ×' + itemCount(item.id) + ' in bag';
    }
    descEl.textContent = descText;

    info.appendChild(nameEl);
    info.appendChild(descEl);
    row.appendChild(info);

    // Right side: price tag + one button (BUY on the shelf, USE in the bag).
    // Upgrades you already own are marked OWNED instead of being resold.
    const side = document.createElement('div');
    side.className = 'shop-item-side';

    if (item.kind === 'upgrade' && hasUpgrade(item.id)) {
        const tag = document.createElement('span');
        tag.className = 'shop-owned-tag';
        tag.textContent = 'OWNED';
        side.appendChild(tag);
    } else {
        if (tab === 'shop') {
            const price = document.createElement('span');
            price.className = 'shop-item-price';
            price.textContent = item.price + 'g';
            side.appendChild(price);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'shop-item-btn';
        if (tab === 'bag') {
            btn.textContent = 'Use';
            btn.addEventListener('click', () => useItem(item.id));
        } else {
            btn.textContent = 'Buy';
            btn.addEventListener('click', () => buyItem(item.id));
        }
        side.appendChild(btn);
    }

    // Finally hook the whole right-hand cluster onto the row itself
    row.appendChild(side);

    return row;
}

// Rebuild both panes plus the wallet line — called on open, tab switch, and after every buy/use
function renderShopLists() {
    shopList.innerHTML = '';
    for (const item of SHOP_ITEMS) {
        shopList.appendChild(buildItemRow(item, 'shop'));
    }

    bagList.innerHTML = '';
    const rowsAdded = fillBagEntries(bagList); // same entries the BAG key shows in its own modal

    if (rowsAdded === 0) {
        const empty = document.createElement('p');
        empty.className = 'bag-empty';
        empty.textContent = 'Your bag is empty.';
        bagList.appendChild(empty); // it's a div, not a ul — any node will do
    }

    // Wallet line at the top of the store always shows what you've got
    shopWallet.textContent = gameState.gold + 'g';
}

/* Fills a target list with everything this pet carries — consumables first (with
   counts & Use buttons), then owned upgrades. Shared by the store's Bag tab and
   the standalone BAG modal so both views stay identical. Returns the number of
   rows added, letting callers show an empty-bag note when it's zero. */
function fillBagEntries(target) {
    let rowsAdded = 0;

    // Consumables first — only what's actually in stock has a Use button
    for (const item of SHOP_ITEMS) {
        if (item.kind === 'consumable' && itemCount(item.id) > 0) {
            target.appendChild(buildItemRow(item, 'bag'));
            rowsAdded++;
        }
    }

    // Then any permanent upgrades this pet owns
    for (const item of SHOP_ITEMS) {
        if (item.kind === 'upgrade' && hasUpgrade(item.id)) {
            target.appendChild(buildItemRow(item, 'bag'));
            rowsAdded++;
        }
    }

    return rowsAdded;
}

/* ================= Buying & using items ================= */

function buyItem(id) {
    if (!gameState.isAlive) return;
    const item = getShopItem(id);
    if (!item) return;

    // Upgrades are single purchases — you can't stock up on a bed
    if (item.kind === 'upgrade' && hasUpgrade(id)) return;

    if (gameState.gold < item.price) {
        SFX.refuse();                      // same buzz as refusing to eat
        showStatusMessage('Not enough gold for that!');
        return;
    }

    gameState.gold -= item.price;
    gameState.inventory[id] = itemCount(id) + 1;

    SFX.coin();                            // ka-ching
    showStatusMessage(`Bought ${item.name}!`);

    saveGameState();
    refreshBagViews();
    updateUI(); // keep the SHOP key's wallet count and the BAG key's item count in sync
}

function useItem(id) {
    if (!gameState.isAlive) return;
    const item = getShopItem(id);
    if (!item || item.kind !== 'consumable' || itemCount(id) <= 0) return;

    gameState.inventory[id] -= 1; // one unit leaves the bag

    // An empty slot is no inventory — drop the key so saves stay tidy
    if (gameState.inventory[id] <= 0) delete gameState.inventory[id];

    // Whatever this treat boosts goes onto the pet right away, clamped like care actions
    for (const [stat, amount] of Object.entries(item.stats || {})) {
        gameState[stat] = Math.min(100, Math.max(0, gameState[stat] + amount));
    }

    SFX.feed(); // munch — every consumable here is food or medicine
    showStatusMessage(`Used ${item.name}!`);

    saveGameState();
    refreshBagViews();
    updateUI(); // keep the BAG key's item count in sync too
}
