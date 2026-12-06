interface TestCase {
    name: string;
    fn: () => void | Promise<void>;
}

const tests: TestCase[] = [];
let passed = 0;
let failed = 0;

export function test(name: string, fn: () => void | Promise<void>): void {
    tests.push({ name, fn });
}

export function assertEquals(actual: unknown, expected: unknown, message?: string): void {
    if (actual !== expected) {
        throw new Error(message ?? `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}

export function assertTrue(value: boolean | undefined, message?: string): void {
    if (value !== true) throw new Error(message ?? 'expected true');
}

export function assertFalse(value: boolean | undefined, message?: string): void {
    if (value !== false) throw new Error(message ?? 'expected false');
}

export function assertThrows(fn: () => void, message?: string): void {
    try {
        fn();
    } catch {
        return;
    }
    throw new Error(message ?? 'expected function to throw');
}

async function runAll(): Promise<void> {
    for (const t of tests) {
        try {
            await t.fn();
            passed++;
            console.log(`  ✓ ${t.name}`);
        } catch (err) {
            failed++;
            console.error(`  ✗ ${t.name}:`, err instanceof Error ? err.message : err);
        }
    }
}

// Framework tests
import './EventBus.test';
import './RunClock.test';
import './GameFlowController.test';
import './ModalQueue.test';
import './CombatStatService.test';
import './RewardTransaction.test';
import './SeededRandom.test';
import './GameRuntime.test';
import './ConfigLoader.test';

// Game tests
import '../game/SaveService.test';
import '../game/SkillSystem.test';
import '../game/CombatSystem.test';
import '../game/StageController.test';
import '../game/StarEventController.test';
import '../game/StarEventCombatAdapter.test';
import '../game/ProgressionController.test';
import '../game/ShopController.test';
import '../game/XpSystem.test';
import '../game/ProjectileSystem.test';
import '../game/P0CorrectnessFixes.test';
import '../game/UISystem.test';
import '../game/GameFacadeAndPlatform.test';
import '../game/UILayoutAndBackground.test';

(async () => {
    await runAll();
    console.log(`\n${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
})();
