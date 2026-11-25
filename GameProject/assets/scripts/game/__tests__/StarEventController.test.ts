import { test, assertEquals, assertTrue, assertFalse } from '../../framework/__tests__/run-tests';
import { EventBus } from '../../framework/EventBus';
import { SeededRandom } from '../../framework/SeededRandom';
import { StarEventController } from '../event/StarEventController';
import { StarEventConfig } from '../../framework/config/ConfigLoader';

const TEST_CFG: StarEventConfig = {
    chargeRules: {
        normalKill: 10,
        eliteKill: 20,
        bossKill: 30,
        playerLevelUp: 5,
        fusionCreated: 5,
        survivalChargePerSecond: 1,
        survivalChargeStartSeconds: 6,
        maxCharge: 100,
        triggerThreshold: 100,
        cooldownSeconds: 2,
        overchargeCap: 20,
    },
    events: [
        { id: 'firefly_bounty', title: '萤火丰饶', description: '', minStartSeconds: 6, durationSeconds: 10, weight: 10, enabled: true },
        { id: 'twin_hunt', title: '双子猎场', description: '', minStartSeconds: 10, durationSeconds: 10, weight: 10, enabled: true },
    ],
};

function createController(seed = 1) {
    const bus = new EventBus();
    const rng = new SeededRandom(seed);
    const cfg = { warningSeconds: 1, modalPriority: 40, pendingMaxHoldSeconds: 5, selectionFreezesTime: true };
    return { bus, ctrl: new StarEventController(bus, rng, TEST_CFG, cfg) };
}

test('StarEventController 初始化状态', () => {
    const { ctrl } = createController();
    ctrl.start();
    const s = ctrl.getState();
    assertEquals(s.phase, 'idle');
    assertEquals(s.charge, 0);
});

test('StarEventController 击杀充能', () => {
    const { bus, ctrl } = createController();
    ctrl.start();
    for (let i = 0; i < 10; i++) {
        bus.emit({ eventId: 'k-' + i, runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    }
    const s = ctrl.getState();
    assertEquals(s.charge, 100);
});

test('StarEventController 06:00 前不生存充能', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.update(5999, 1000);
    assertEquals(ctrl.getState().charge, 0);
    ctrl.update(6000, 1000);
    assertTrue(ctrl.getState().charge > 0);
});

test('StarEventController 触发后进入冷却', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.addCharge(100, 7000);
    ctrl.update(7000, 0);
    assertTrue(['warning', 'running', 'cooldown'].includes(ctrl.getState().phase));
});

test('StarEventController 冻结期间不充能', () => {
    const { bus, ctrl } = createController();
    ctrl.start();
    ctrl.freeze('levelup');
    bus.emit({ eventId: 'k', runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    assertEquals(ctrl.getState().charge, 0);
    ctrl.unfreeze('levelup');
    bus.emit({ eventId: 'k2', runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    assertTrue(ctrl.getState().charge > 0);
});

test('StarEventController 额外充能上限', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.addCharge(150, 7000);
    const s = ctrl.getState();
    assertEquals(s.charge, 100);
    assertEquals(s.overcharge, 20);
});
