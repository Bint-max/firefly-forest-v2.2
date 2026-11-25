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
import '../../game/__tests__/SaveService.test';
import '../../game/__tests__/SkillSystem.test';
import '../../game/__tests__/CombatSystem.test';
import '../../game/__tests__/StageController.test';
import '../../game/__tests__/StarEventController.test';
import '../../game/__tests__/StarEventCombatAdapter.test';
import '../../game/__tests__/ProgressionController.test';
import '../../game/__tests__/ShopController.test';
import '../../game/__tests__/XpSystem.test';
import '../../game/__tests__/ProjectileSystem.test';

(async () => {
    await runAll();
    console.log(`\n${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
})();
