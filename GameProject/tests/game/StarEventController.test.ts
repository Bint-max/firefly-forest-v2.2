import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { StarEventController } from '../../assets/scripts/game/event/StarEventController';
import { StarEventConfig } from '../../assets/scripts/framework/config/ConfigLoader';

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

test('StarEventController Boss UID 完成只充能一次', () => {
    const { bus, ctrl } = createController();
    ctrl.start();
    bus.emit({ eventId: 'boss-spawn', runId: '', effectiveTimeMs: 7000, sourceId: 'boss', type: 'boss_spawned', payload: { bossId: 'deer', uid: 42 } });
    bus.emit({ eventId: 'boss-kill', runId: '', effectiveTimeMs: 7000, sourceId: 'boss', type: 'enemy_killed', payload: { boss: true, elite: true } });
    assertEquals(ctrl.getState().charge, 0);
    bus.emit({ eventId: 'boss-complete', runId: '', effectiveTimeMs: 7000, sourceId: 'boss', type: 'boss_completed', payload: { bossId: 'deer', bossUid: 42 } });
    assertEquals(ctrl.getState().charge, 30);
    bus.emit({ eventId: 'boss-complete-duplicate', runId: '', effectiveTimeMs: 7000, sourceId: 'boss', type: 'boss_completed', payload: { bossId: 'deer', bossUid: 42 } });
    assertEquals(ctrl.getState().charge, 30);
});

test('StarEventController 预警冻结保留完整窗口', () => {
    const { bus, ctrl } = createController();
    ctrl.start();
    ctrl.addCharge(100, 7000);
    ctrl.update(7000, 0);
    assertEquals(ctrl.getState().phase, 'warning');
    ctrl.freeze('levelup');
    ctrl.update(12000, 5000);
    assertEquals(ctrl.getState().phase, 'warning');
    ctrl.unfreeze('levelup');
    ctrl.update(12999, 999);
    assertEquals(ctrl.getState().phase, 'warning');
    ctrl.update(13000, 1);
    assertEquals(ctrl.getState().phase, 'running');
    assertTrue(ctrl.getState().eventStartMs !== undefined);
    void bus;
});

test('StarEventController running 冻结暂停有效事件时间', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.addCharge(100, 7000);
    ctrl.update(7000, 0);
    ctrl.update(8000, 1000);
    assertEquals(ctrl.getState().phase, 'running');
    const before = ctrl.getState().eventEndMs!;
    ctrl.freeze('modal');
    ctrl.update(18000, 10000);
    assertEquals(ctrl.getState().phase, 'running');
    assertEquals(ctrl.getState().eventEndMs, before + 10000);
    ctrl.unfreeze('modal');
    ctrl.update(27999, 9999);
    assertEquals(ctrl.getState().phase, 'running');
});

test('StarEventController event_end 先于 event_completed 且取消幂等', () => {
    const { bus, ctrl } = createController();
    const events: string[] = [];
    bus.on('*', (event) => {
        if (event.type === 'event_end' || event.type === 'event_completed') events.push(event.type);
    });
    ctrl.start();
    ctrl.addCharge(100, 7000);
    ctrl.update(7000, 0);
    ctrl.update(8000, 1000);
    ctrl.completeEvent(9000);
    ctrl.completeEvent(9000);
    assertEquals(events.join(','), 'event_end,event_completed');
});
