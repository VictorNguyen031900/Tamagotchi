/* ===================================================================
    sound.js — 8-bit chiptune SFX engine. Every effect is synthesized
    live via the Web Audio API (square/triangle waves + filtered noise),
    so the game stays asset-free and offline-friendly while sounding
    like a real retro handheld.

    Public entry points hang off the `SFX` object and are safe to call
    anytime: until the browser allows audio (first user gesture) they
    do nothing, after which they play. Muting is toggled with
    SFX.toggleMuted() and remembered in localStorage.
    =================================================================== */

let audioCtx = null;
let masterGain = null;
let noiseBuffer = null;   // one cached second of white noise, reused by thuds/shimmers
let muted = false;        // loaded from localStorage at the bottom of this file

const MASTER_VOLUME = 0.85;            // leaves headroom for overlapping effects
const MUTE_KEY = 'tamagotchiSoundMuted';

// Browser autoplay policy: any first interaction unlocks audio. Both
// pointer and key events count as a gesture; the listeners stay attached so
// a context that Chrome suspended in the background (e.g., an unfocused tab)
// self-heals on the next click or keypress, too. ensureAudio() is idempotent
// and cheap when nothing needs fixing.
function unlockAudio() {
    ensureAudio();
}
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);

// Create (once) and resume the shared AudioContext + noise buffer
function ensureAudio() {
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();

        masterGain = audioCtx.createGain();
        masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
        masterGain.connect(audioCtx.destination);

        const length = audioCtx.sampleRate;
        noiseBuffer = audioCtx.createBuffer(1, length, length);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

const SEMITONES = { C: 0, D: 2, E: 3, F: 5, G: 7, A: 9, B: 11 };

// Turn a note name like "C5" into Hz (A4 = 440)
function noteFreq(name) {
    const semis = SEMITONES[name[0]];
    const oct = parseInt(name.slice(1), 10);
    return 440 * Math.pow(2, (semis + 12 * (oct + 1) - 69) / 12);
}

/* One classic chiptune note: instant attack, NES-style decay.
   dur = total length in seconds; hold > 0 keeps the volume flat before
   releasing (sustained notes like level-ups and the death ending). */
function playNote({ freq, type = 'square', t = 0, dur = 0.15, vol = 0.5, attack = 0.004, hold = 0, vibDepth = 0 }) {
    if (!audioCtx || muted) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const startAt = audioCtx.currentTime + t;

    osc.type = type;
    osc.frequency.value = freq;

    // A slow LFO wobbles the pitch — the familiar NES "warble" on long notes
    if (vibDepth > 0) {
        const lfo = audioCtx.createOscillator();
        const lfoAmount = audioCtx.createGain();
        lfo.frequency.value = 8;
        lfoAmount.gain.value = freq * vibDepth;
        lfo.connect(lfoAmount);
        lfoAmount.connect(osc.frequency);
        lfo.start(startAt);
        lfo.stop(startAt + dur);
    }

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(vol, startAt + attack); // snap on quickly
    if (hold > 0) {
        const releaseStart = Math.max(startAt + attack, startAt + dur - 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, releaseStart + 0.05);
    } else {
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur); // bleed off by the end
    }

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(startAt);
    osc.stop(startAt + dur + 0.06);
}

// One filtered noise burst: a lowpass reads as a thud/plop, a highpass as shimmer
function playNoise({ t = 0, dur = 0.08, vol = 0.3, filterType = null, cutoff = 4000 }) {
    if (!audioCtx || muted || !noiseBuffer) return;

    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;

    let head = src;
    if (filterType) {
        const filter = audioCtx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = cutoff;
        src.connect(filter);
        head = filter;
    }

    const gain = audioCtx.createGain();
    const startAt = audioCtx.currentTime + t;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(vol, startAt + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    head.connect(gain);
    gain.connect(masterGain);
    src.start(startAt);
    src.stop(startAt + dur + 0.02);
}

/* ================= The effects themselves ================= */

const SFX = {
    // Tiny tick for button presses and UI confirmations
    click() {
        playNote({ freq: noteFreq('C6'), dur: 0.03, vol: 0.4 });
    },

    // Menu-confirm blip — the classic coin sound (B5 -> E6)
    select() {
        playNote({ freq: noteFreq('B5'), dur: 0.09, vol: 0.5 });
        playNote({ freq: noteFreq('E6'), t: 0.085, dur: 0.16, vol: 0.55 });
    },

    // Coin chime for shop purchases — two bright, quick pings (E6 -> G6)
    coin() {
        playNote({ freq: noteFreq('E6'), dur: 0.05, vol: 0.45 });
        playNote({ freq: noteFreq('G6'), t: 0.045, dur: 0.08, vol: 0.5 });
    },

    // Feed: a quick crunch-chomp followed by a happy ascending run
    feed() {
        playNoise({ dur: 0.025, vol: 0.18, filterType: 'lowpass', cutoff: 900 });
        playNote({ freq: noteFreq('E5'), t: 0.03, dur: 0.06, vol: 0.4 });
        playNote({ freq: noteFreq('G5'), t: 0.1, dur: 0.06, vol: 0.42 });
        playNote({ freq: noteFreq('C6'), t: 0.17, dur: 0.09, vol: 0.45 });
    },

    // Refusing to eat a mess on screen: a low "wrong answer" buzz
    refuse() {
        playNote({ freq: noteFreq('G4'), dur: 0.13, vol: 0.45 });
        playNote({ freq: noteFreq('D4'), t: 0.12, dur: 0.24, vol: 0.45, vibDepth: 0.015 });
    },

    // Play time: bright ascending jingle with a held, wobbling final note
    play() {
        playNote({ freq: noteFreq('C5'), dur: 0.07, vol: 0.45 });
        playNote({ freq: noteFreq('E5'), t: 0.07, dur: 0.07, vol: 0.45 });
        playNote({ freq: noteFreq('G5'), t: 0.14, dur: 0.07, vol: 0.45 });
        playNote({ freq: noteFreq('C6'), t: 0.21, dur: 0.35, vol: 0.5, hold: 0.3, vibDepth: 0.012 });
    },

    // Play's trampoline: a springy two-tone wobble — low thump, bouncy rebound
    boing() {
        playNote({ freq: noteFreq('G4'), dur: 0.13, vol: 0.4, vibDepth: 0.02 });
        playNote({ freq: noteFreq('E5'), t: 0.08, dur: 0.1, vol: 0.36, vibDepth: 0.015 });
    },

    // Sleep: soft descending triangle-wave lullaby
    sleep() {
        playNote({ freq: noteFreq('C5'), type: 'triangle', dur: 0.28, vol: 0.3, attack: 0.012 });
        playNote({ freq: noteFreq('A4'), type: 'triangle', t: 0.26, dur: 0.28, vol: 0.28, attack: 0.012 });
        playNote({ freq: noteFreq('E4'), type: 'triangle', t: 0.5, dur: 0.4, vol: 0.25, attack: 0.012 });
    },

    // Clean: a fast sparkle run over a high noise shimmer
    clean() {
        playNoise({ dur: 0.12, vol: 0.1, filterType: 'highpass', cutoff: 6000 });
        playNote({ freq: noteFreq('C6'), t: 0.01, dur: 0.045, vol: 0.4 });
        playNote({ freq: noteFreq('E6'), t: 0.06, dur: 0.045, vol: 0.42 });
        playNote({ freq: noteFreq('G6'), t: 0.11, dur: 0.045, vol: 0.44 });
        playNote({ freq: noteFreq('C7'), t: 0.16, dur: 0.09, vol: 0.46 });
    },

    // Level up: fast ascending run, held high note with vibrato and a warm bass underneath
    levelUp() {
        playNote({ freq: noteFreq('C5'), t: 0, dur: 0.08, vol: 0.42 });
        playNote({ freq: noteFreq('E5'), t: 0.075, dur: 0.08, vol: 0.42 });
        playNote({ freq: noteFreq('G5'), t: 0.15, dur: 0.08, vol: 0.44 });
        playNote({ freq: noteFreq('C6'), t: 0.225, dur: 0.5, vol: 0.5, hold: 0.42, vibDepth: 0.018 });
        playNote({ freq: noteFreq('C4'), type: 'triangle', t: 0.3, dur: 0.35, vol: 0.16, attack: 0.01 });
    },

    // A mess appeared: dull noise thud + sad descending wobble
    poop() {
        playNoise({ dur: 0.07, vol: 0.28, filterType: 'lowpass', cutoff: 350 });
        playNote({ freq: noteFreq('A4'), t: 0.06, dur: 0.15, vol: 0.38 });
        playNote({ freq: noteFreq('F4'), t: 0.2, dur: 0.26, vol: 0.38, vibDepth: 0.012 });
    },

    // Death: slow minor descent into a long, fading final note
    gameOver() {
        playNote({ freq: noteFreq('A4'), t: 0, dur: 0.36, vol: 0.42 });
        playNote({ freq: noteFreq('F4'), t: 0.34, dur: 0.36, vol: 0.42 });
        playNote({ freq: noteFreq('E4'), t: 0.68, dur: 0.36, vol: 0.4 });
        playNote({ freq: noteFreq('D4'), t: 1.02, dur: 0.7, vol: 0.4, hold: 0.55, vibDepth: 0.01 });
    },

    // Revive chime for the restarted pet ("Welcome back!")
    revive() {
        playNote({ freq: noteFreq('C5'), type: 'triangle', dur: 0.12, vol: 0.32, attack: 0.012 });
        playNote({ freq: noteFreq('E5'), type: 'triangle', t: 0.09, dur: 0.2, vol: 0.3, attack: 0.012 });
    },

    // Flip the mute switch. Silence is feedback when turning sound off;
    // a small pip confirms coming back on.
    toggleMuted() {
        muted = !muted;
        try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
        if (masterGain) masterGain.gain.value = muted ? 0 : MASTER_VOLUME; // also silences anything already playing
        if (!muted) SFX.click();
        return muted;
    },

    isMuted() {
        return muted;
    }
};

// Read the saved mute preference before any effect can play
try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
} catch (e) {}