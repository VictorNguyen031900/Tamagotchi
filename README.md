# 🥚 Virtual Pet Tamagotchi

A browser-based virtual pet that recreates the classic 1996 **Tamagotchi** handheld experience — retro LCD screen, smoothly-animated sprite sheets (soft flat-shaded art, no chunky pixels), and a plastic shell complete with scanline effect. Keep it fed, keep it happy, and try not to let it starve.

No frameworks, no build steps — just plain **HTML, CSS, and JavaScript**.

## 🎮 Overview

Choose one of **9 pets**, then do your best to keep its four vital stats alive:

- 🍔 **Hunger**
- 😊 **Happiness**
- ❤️ **Health**
- ⚡ **Energy**

Stats decay in real time while you're away. Feed, play with, and clean your pet — but if hunger or health hits zero, it's game over. Caring for the pet also earns **gold coins**, which you can spend on snacks and permanent upgrades in the shop. Your pet's progress is saved in your browser (`localStorage`), so switching pets never loses anyone else's stats.

## ✨ Current Features

| Feature | Description |
|---|---|
| **9 collectable pets** | Pick from a modal picker of 9 animated pet sheets (Alien, Bunny, Cat, Dog, Dino, Fox, Hamster, Penguin, Dragon), each with their own persistent progress |
| **Live stat simulation** | Hunger, happiness, health & energy decay every few seconds in real time |
| **Interactive actions** | 🍽️ Feed, 🎮 Play, 💤 Sleep, 🧼 Clean — plus click the pet directly to play |
| **💰 Gold economy** | Caring for your pet pays coins; spend them in the item shop on consumables and one-time upgrades — all per-pet and saved |
| **💩 Poop mechanics** | Feed a few times and the pet leaves a mess on screen (with animated stink lines curling off it); leave it and health drains, feed over it and it gets sick — Clean removes it |
| **Animated sprite states** | Each state swaps in automatically — and now it actually animates: blinks & bobs while idle, chewing while eating, z's while sleeping, squash-and-stretch hops while playing, sparkles when happy |
| **Retro roaming** | The pet hops randomly across the screen in chunky old-school LCD steps, pausing between walks and while sleeping or dead |
| **🌙 Day/night cycle** | An in-game day passes every ~8 minutes — the LCD washes through dawn → dusk → night, the pet ambles slower after dark and takes itself to bed at nightfall ("The sun has set… goodnight."), then greets each new morning |
| **Persistence** | Full save/restore via `localStorage`, including per-pet stats and the selected pet |
| **Retro LCD shell** | Green-tinted screen with scanline overlay, plastic-device bezel, and a pixel font |
| **8-bit audio** | Chiptune beeps, jingles & fanfares synthesized live via the Web Audio API — no sound files, offline-friendly; toggle with the discreet SND key on the shell (your preference is saved) |
| **Game over & restart** | Death when hunger or health hits 0, with a Game Over dialog and an anytime-reset button (with confirmation) |
| **Graceful fallbacks** | A generated placeholder sprite shows up instead of broken images if a PNG is missing |

### Actions & their effects

| Button | Effect | Coins | Sprite state shown |
|---|---|---|---|
| **Feed** | +20 Hunger, +5 Energy — refuses to eat while there's a mess (−8 Health instead) | +2g | `eat` row |
| **Play** | +15 Happiness, −10 Energy | +3g | `play` row |
| **Sleep** | +25 Energy, −5 Hunger | +1g | `sleep` row |
| **Clean** | +15 Health, +5 Happiness — also sweeps away every mess on screen | +4g | `happy` row |

(States are rows in the animation sheets; see [Sprite sheets](#sprite-sheets-sprites-v2).)

Refusing to eat a mess and actions on a dead pet pay nothing.

The pet also dies when hunger or health reaches 0 — there's no way to cheat the simulation. 🙂

### 🪙 Gold & the item shop

Every caring action pays a small amount of gold (see the table above) into that pet's wallet, which is shown on the **SHOP** key of the shell and inside the store. The **BAG** key opens your pet's carried items directly without visiting the shop — handy for topping up stats mid-playthrough.

Items fall into two categories:

| Item | Type | Price | Effect |
|---|---|---|---|
| Berry Snack | Consumable | 10g | +10 Hunger |
| Happiness Candy | Consumable | 15g | +25 Happiness |
| Energy Drink | Consumable | 20g | +30 Energy |
| Deluxe Meal | Consumable | 25g | +40 Hunger, +5 Energy |
| Medicine Kit | Consumable | 30g | +30 Health |
| Toy Ball | Upgrade | 60g | Happiness drains half as fast |
| Comfy Bed | Upgrade | 80g | Energy drains half as fast |
| Organic Food Jar | Upgrade | 100g | Hunger drains half as fast; every future feed restores +5 extra |

- **Consumables** are stackable — buy as many as you like, they land in the bag, and using one applies its boost instantly. The shop shows how much of each item you already carry so you don't double-stock up.
- **Upgrades** are one-time buys (marked `OWNED` once purchased) whose effect lasts for that pet forever — decay multipliers are applied every stat tick, and the Organic Food Jar's feed bonus kicks in automatically whenever you feed.
- Coins, the wallet, upgrade ownership and bag contents are all saved per-pet alongside stats, so switching pets swaps to that pet's own economy.

Dead pets don't go shopping. 💀

### 🌙 Day & Night Cycle

An in-game clock runs alongside real play, and a full 24-hour day passes in about **8 minutes**. The screen shifts as the phases turn:

| Phase | Time of day | Mood |
|---|---|---|
| Night | 21:00 – 5:30 | Deep blue-green wash over the LCD |
| Dawn | 5:30 – 7:30 | Soft peach morning light |
| Daytime | 7:30 – 16:30 | The classic green screen — no tint at all |
| Dusk | 16:30 – 21:00 | Warm amber sunset glow |

At nightfall the pet takes itself into bed on its own (with a gentle "The sun has set… goodnight."), tap it or press **Sleep** again to wake it, and roaming halves after dark for a drowsier stroll. Coming out of night earns a quiet "A new day dawns." — you don't get woken up at dawn though; that's your call.

- The clock only advances while the page is open (just like stat decay) and is saved alongside your progress, so it resumes exactly where you left off on reload. A fresh game — or a restart — begins at 9:00 in the morning.
- Phases cross-fade over ~2.5 seconds. Gradients can't animate, so a tint overlay does the blending — see `.sky-tint` in [`style.css`](style.css).
- Testing aid: **DEV → Day & Night** offers `-1 hour`, `+1 hour` and `jump to nightfall` chips for stepping through transitions without waiting.

Tuning knobs live at the top of [`js/day-night.js`](js/day-night.js): raise `msPerHour` for a slower clock, edit the `phases` boundaries, or soften/deepen each tint in the stylesheet.

## 🚀 Getting Started

No installation required — open [`index.html`](index.html) in any modern browser and go.

For local development with live reload or cleaner path handling, run a static server from the project folder:

```bash
# Python (any version)
python -m http.server 8080

# or with Node.js
npx serve .
```

Then visit `http://localhost:8080`.

## 📁 Project Structure

```
Tamagotchi/
├── index.html          # Game layout, device shell & modals
├── style.css           # Handheld-device styling, LCD effect, pixel font fallbacks
├── js/                 # All game logic, split into focused modules
│   ├── sound.js        # Chiptune SFX engine, synthesized live via Web Audio
│   ├── state.js        # Shared game state + DOM element references
│   ├── wandering.js    # Pet roaming across the screen
│   ├── day-night.js    # In-game clock, sky phases & nightfall (see "Day & Night Cycle")
│   ├── poop.js         # Messes & the extra health drain they cause
│   ├── clean-anim.js   # Mop-and-bucket sweep choreography
│   ├── xp-anim.js      # "+N XP" chips + coin-flip sprite effects
│   ├── bed-anim.js     # Bed pop-in, walk-to-bed & wake-up shows
│   ├── pets.js         # Pet catalogue, modal picker & per-pet stats store
│   ├── leveling.js     # XP, level-ups & decay scaling
│   ├── gold.js         # Gold economy — coin payouts & wallet grants
│   ├── shop.js         # Item catalogue, store modal & bag
│   ├── dev.js          # Developer menu: vitals/gold/bag + clock test chips
│   ├── storage.js      # localStorage save/load (incl. per-pet progress)
│   ├── sheet.js        # Sprite-sheet rendering, frame ticker & legacy fallback
│   ├── ui.js           # Stat bars, sprite rendering & modals
│   ├── stats.js        # Stat decay tick + death check
│   ├── actions.js      # Feed / play / sleep / clean effects
│   └── main.js         # Boot: initGame(), event wiring & restart
├── LICENSE             # Apache License 2.0
├── tools/              # Python helpers for asset generation
│   └── gen_sheets.py   # Regenerates sprites-v2/ (see "Sprite sheets" below)
├── sprites/            # Original per-state pixel sprites — legacy fallback only
    ├── pet1/ … pet9/   # Each folder needs these PNG files:
    │   ├── idle.png      # Default resting state
    │   ├── eat.png       # While eating
    │   ├── happy.png     # Playing / being cleaned
    │   ├── play.png      # Play action sprite
    │   ├── sleep.png     # Sleeping / low energy
    │   └── dead.png      # Game over
└── sprites-v2/         # Active sprite sheets (soft flat-shaded art, one PNG per pet)
    └── pet1.png … pet9.png  # 4 cols x 6 rows animation grid — see below
```

## 🎞️ Sprite sheets (sprites-v2/)

The roster now runs on **animated sprite sheets** instead of static per-state PNGs. Each pet gets one `sprites-v2/petN.png`: a 4-column × 6-row grid of 128px frames drawn at 4× supersampling, so the art stays smooth (no chunky pixels). Rows top-to-bottom are `dead / eat / happy / idle / play / sleep`, and the columns animate — idle blinks and bobs, eating chews on a berry, sleeping z's rise, playing hops with squash-and-stretch, happy sparkles.

The item shop gets its own sheet too — `sprites-v2/shopItems.png` — one icon cell per catalogue entry (consumables and upgrades alike), drawn by the same generator and shown at the start of each row in the store and bag. If that PNG is missing, rows gracefully fall back to plain text.

The messes got their own sheet as well — `sprites-v2/poopSheet.png` — which replaced the old pure-CSS `.poop` shapes and inline-SVG stink lines (drawn procedurally, like everything else in here). Row 0 holds four pile variants sharing one ground line; `js/poop.js` picks a random column per accident so no two messes look identical. Row 1 is the stink loop: two wavy trails that rise, sway and dissipate, with the fades baked straight into the alpha channel — like the thought bubbles — so `style.css` only steps `background-position` through them and needs no drawing or timers at all.

And every so often the pet says what it's thinking: `sprites-v2/thoughtBubbles.png` holds one pop sequence per emotion (`neutral / happy / sad / sick / hungry`) that [`js/thought.js`](js/thought.js) floats over the pet's head — an ambient musing every ~20–45 seconds plus instant reactions when hunger or health dips below a warning line. The emotions are read straight from live stats, and the pops themselves are pure Pillow art with the fades baked into the alpha channel.

### How they're made

Every pet in the roster is **drawn entirely by code** — no drawing app, no downloaded assets, and no AI image generation. [`tools/gen_sheets.py`](tools/gen_sheets.py) builds each sprite with plain `ImageDraw` primitives (ellipses, rounded rectangles, polygons, arcs) at 4× supersampling: shapes are described in readable logical coordinates on a 128px canvas, rendered four times larger, then box-filtered back down — which is what turns crisp edges into smooth anti-aliased ones. The soft flat-shaded look comes from deriving light and dark variants automatically from each pet's base color instead of hand-painting gradients.

Everything else is data-driven, so the whole roster stays consistent: `ROSTER` lists each pet's palette and feature flags (`antenna`, `ears`, `spikes`, `wings`, …), and `POSES` defines the exact animation frames per state — one definition shared by all nine pets, which is why blinks, chews and hops look identical across the board.

Tools used: **Python 3 + Pillow** (the generator's only dependency; no Node, no image editors). Fully FOSS with no build step — run it and you get fresh PNGs.

```bash
pip install pillow
python tools/gen_sheets.py            # rewrites sprites-v2/pet1..9.png
```

It also has `--preview DIR` to dump contact sheets for eyeballing, and `--out DIR` if you ever want the roster somewhere else.

Missing sheets degrade gracefully: `js/sheet.js` falls back to the old per-state PNGs in `sprites/`, then to a generated placeholder — so deleting a sheet never leaves you with a blank screen. To go back to plain PNG rendering, set `SHEET_DIR = ''` at the top of [`js/sheet.js`](js/sheet.js) and re-add nothing (the fallback chain handles it).

### Adding a pet

The easy way — let the generator draw it:

1. Add an entry to `ROSTER` in [`tools/gen_sheets.py`](tools/gen_sheets.py): pick colors, choose features (`antenna`, `ears`, `spikes`, `wings`, …) or mix-and-match existing ones.
2. Run `python tools/gen_sheets.py` — it writes a fresh `sprites-v2/petN.png`.

Legacy route (hand-drawn PNGs still work as fallback): drop a folder named `pet10` into `sprites/` with the six per-state PNG files, and missing-sheet fallback will serve them.

Either way, register the ID in the `AVAILABLE_PETS` array in [`js/pets.js`](js/pets.js):

```js
const AVAILABLE_PETS = [
    { id: 'pet10', name: 'My New Pet' },
    // ...
];
```

That's it — the picker and save system pick it up automatically.

## 🛠️ Roadmap / Future Ideas

Things that would make this virtual pet even better:

- **🌱 Evolution stages** — pets grow through baby → child → adult forms based on care history, like the original device
- **🕹️ Mini-games** — memory or reaction mini-games that boost happiness more than plain play
- **📜 Care history & achievements** — an event log plus milestones ("Survived 7 days!", "Fed 100 meals")
- **🔔 Notifications** — browser notifications when hunger gets critical while you're away
- **💾 Export/import saves** — share or back up your pet in a single JSON file
- **📱 PWA support** — make it installable so it works offline like a real Tamagotchi

## 📄 License

This project is licensed under the [Apache License 2.0](LICENSE).

---

*Built with vanilla JavaScript and nostalgia. Care for your pet responsibly.* 💜