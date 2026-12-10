/**
 * Verification script for Tamagotchi Game Implementation
 * This script checks all the requirements and fixes implemented
 */

// Configuration
const PROJECT_ROOT = 'C:\\Users\\VecturAI\\Documents\\Default Project';
const PET_COUNT = 9;

// Read files
function readFile(path) {
    const fs = require('fs');
    try {
        return fs.readFileSync(path, 'utf8');
    } catch (e) {
        console.error(`Error reading ${path}:`, e.message);
        return null;
    }
}

// Check if sprite exists
function spriteExists(pet, action) {
    const fs = require('fs');
    const path = `${PROJECT_ROOT}/sprites/${pet}/${action}.png`;
    return fs.existsSync(path);
}

console.log('='.repeat(60));
console.log('TAMAGOTCHI GAME IMPLEMENTATION VERIFICATION');
console.log('='.repeat(60));
console.log();

// 1. Check HTML structure
console.log('1. HTML STRUCTURE CHECK');
console.log('-'.repeat(60));
const htmlContent = readFile(`${PROJECT_ROOT}/index.html`);
if (htmlContent) {
    const checks = [
        { name: 'Modal container', pattern: /<div id="gameOverModal"/ },
        { name: 'Restart button', pattern: /<button id="restartBtn"/ },
        { name: 'Pet sprite container', pattern: /<div id="petSprite" class="pet-sprite"/ },
        { name: 'Hunger bar', pattern: /<div class="stat-fill hunger" id="hungerBar"/ },
        { name: 'Action buttons', pattern: /<button id="feedBtn"/ }
    ];
    
    checks.forEach(check => {
        const passed = check.pattern.test(htmlContent);
        console.log(`  ${passed ? '✓' : '✗'} ${check.name}: ${passed ? 'FOUND' : 'MISSING'}`);
    });
} else {
    console.log('  ✗ Could not read index.html');
}
console.log();

// 2. Check CSS styling
console.log('2. CSS STYLING CHECK');
console.log('-'.repeat(60));
const cssContent = readFile(`${PROJECT_ROOT}/style.css`);
if (cssContent) {
    const checks = [
        { name: 'Modal styles', pattern: /\.modal \{/ },
        { name: 'Pet sprite styles', pattern: /\.pet-sprite \{/ },
        { name: 'Stat bar styles', pattern: /\.stat-bar \{/ },
        { name: 'Action button styles', pattern: /\.action-btn \{/ }
    ];
    
    checks.forEach(check => {
        const passed = check.pattern.test(cssContent);
        console.log(`  ${passed ? '✓' : '✗'} ${check.name}: ${passed ? 'FOUND' : 'MISSING'}`);
    });
} else {
    console.log('  ✗ Could not read style.css');
}
console.log();

// 3. Check JavaScript implementation
console.log('3. JAVASCRIPT IMPLEMENTATION CHECK');
console.log('-'.repeat(60));
const jsContent = readFile(`${PROJECT_ROOT}/script.js`);
if (jsContent) {
    const checks = [
        { 
            name: 'updatePetSprite function', 
            pattern: /function updatePetSprite\(\)\s*\{[\s\S]*?gameState\.currentAction\s*[\w\s]*?spriteName/ 
        },
        { 
            name: 'saveGameState with currentAction', 
            pattern: /currentAction[\w\s]*:[\w\s]*?gameState\.currentAction/ 
        },
        { 
            name: 'loadGameState with currentAction', 
            pattern: /currentAction[\w\s]*:[\w\s]*?parsedState\.currentAction/ 
        },
        { 
            name: 'showGameOverModal function', 
            pattern: /function showGameOverModal\(\)/ 
        },
        { 
            name: 'restartGame function', 
            pattern: /function restartGame\(\)/ 
        },
        { 
            name: 'Action mapping for feed->eat', 
            pattern: /case\s+['"]feed['"]\s*:\s*gameState\.currentAction\s*=\s*['"]eat['"]/ 
        },
        { 
            name: 'Modal display logic', 
            pattern: /if\s*\(\s*!gameState\.isAlive\s*\)\s*\{[\s\S]*?showGameOverModal/ 
        }
    ];
    
    checks.forEach(check => {
        const passed = check.pattern.test(jsContent);
        console.log(`  ${passed ? '✓' : '✗'} ${check.name}: ${passed ? 'FOUND' : 'MISSING'}`);
    });
} else {
    console.log('  ✗ Could not read script.js');
}
console.log();

// 4. Check sprite files
console.log('4. SPRITES VERIFICATION');
console.log('-'.repeat(60));

// Check eat sprites for all pets
console.log('  Checking eat.png sprites for all pets:');
let allEatSpritesExist = true;
for (let i = 1; i <= PET_COUNT; i++) {
    const pet = `pet${i}`;
    const exists = spriteExists(pet, 'eat');
    console.log(`    ${exists ? '✓' : '✗'} ${pet}/eat.png: ${exists ? 'EXISTS' : 'MISSING'}`);
    if (!exists) allEatSpritesExist = false;
}

console.log();

// Check other essential sprites for a sample pet
console.log('  Checking essential sprites for pet1:');
const essentialSprites = ['idle', 'sleep', 'play', 'happy', 'dead'];
let allEssentialSpritesExist = true;
essentialSprites.forEach(sprite => {
    const exists = spriteExists('pet1', sprite);
    console.log(`    ${exists ? '✓' : '✗'} pet1/${sprite}.png: ${exists ? 'EXISTS' : 'MISSING'}`);
    if (!exists) allEssentialSpritesExist = false;
});
console.log();

// 5. Summary
console.log('='.repeat(60));
console.log('VERIFICATION SUMMARY');
console.log('='.repeat(60));

const summary = [];

if (htmlContent && checks.every(c => c.pattern.test(htmlContent))) {
    summary.push('✓ HTML structure: ALL CHECKS PASSED');
} else {
    summary.push('✗ HTML structure: SOME CHECKS FAILED');
}

if (cssContent && checks.every(c => c.pattern.test(cssContent))) {
    summary.push('✓ CSS styling: ALL CHECKS PASSED');
} else {
    summary.push('✗ CSS styling: SOME CHECKS FAILED');
}

if (jsContent && checks.every(c => c.pattern.test(jsContent))) {
    summary.push('✓ JavaScript implementation: ALL CHECKS PASSED');
} else {
    summary.push('✗ JavaScript implementation: SOME CHECKS FAILED');
}

if (allEatSpritesExist) {
    summary.push('✓ Eat sprites: ALL 9 PETS HAVE eat.png');
} else {
    summary.push('✗ Eat sprites: SOME MISSING');
}

if (allEssentialSpritesExist) {
    summary.push('✓ Essential sprites: ALL PRESENT FOR PET1');
} else {
    summary.push('✗ Essential sprites: SOME MISSING');
}

summary.forEach(item => console.log(item));
console.log();

// Overall status
const allPassed = summary.every(item => item.startsWith('✓'));
console.log('='.repeat(60));
console.log(`OVERALL STATUS: ${allPassed ? '✓ ALL CHECKS PASSED' : '✗ SOME CHECKS FAILED'}`);
console.log('='.repeat(60));
