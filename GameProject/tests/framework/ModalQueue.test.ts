import { test, assertEquals, assertTrue, assertFalse } from './run-tests';
import { ModalQueue } from '../../assets/scripts/framework/ModalQueue';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { ModalController } from '../../assets/scripts/game/ui/ModalController';
import { StarEventController } from '../../assets/scripts/game/event/StarEventController';
import { StarEventConfig } from '../../assets/scripts/framework/config/ConfigLoader';

test('ModalQueue 入队与展示', () => {
    const q = new ModalQueue();
    const r = q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    assertEquals(r, 'shown');
    assertEquals(q.current?.eventId, 'e1');
});

test('ModalQueue 低优先级入队', () => {
    const q = new ModalQueue();
    q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    const r = q.enqueue({ eventId: 'e2', modalType: 'shop', priority: 5, createdAtEffectiveMs: 0 });
    assertEquals(r, 'queued');
    assertEquals(q.getQueue().length, 1);
});

test('ModalQueue 去重', () => {
    const q = new ModalQueue();
    q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    const r = q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    assertEquals(r, 'duplicate');
});

test('ModalQueue 过期丢弃', () => {
    const q = new ModalQueue();
    const r = q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 100, expireAtEffectiveMs: 50 });
    assertEquals(r, 'expired');
});

test('ModalQueue 高优先级插队', () => {
    const q = new ModalQueue();
    q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 5, createdAtEffectiveMs: 0 });
    q.enqueue({ eventId: 'e2', modalType: 'shop', priority: 10, createdAtEffectiveMs: 0 });
    assertEquals(q.getQueue()[0].eventId, 'e2');
});

test('ModalQueue 清理低优先级', () => {
    const q = new ModalQueue();
    q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 5, createdAtEffectiveMs: 0 });
    q.enqueue({ eventId: 'e2', modalType: 'shop', priority: 10, createdAtEffectiveMs: 0 });
    q.clearBelowPriority(10);
    assertEquals(q.getQueue().length, 1);
});

test('ModalQueue 消费过期', () => {
    const q = new ModalQueue();
    q.enqueue({ eventId: 'e1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    q.close('e1', 0);
    q.enqueue({ eventId: 'e2', modalType: 'shop', priority: 5, createdAtEffectiveMs: 0, expireAtEffectiveMs: 50 });
    const next = q.consumeNext(100);
    assertEquals(next, null);
});

// ── P0-05 新增测试 ──────────────────────────────────────────────

const TEST_STAR_CFG: StarEventConfig = {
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
    ],
};

test('P0-05 ModalController 打开弹窗发出 modal_opened 携带 modalType 与 eventId', () => {
    const bus = new EventBus();
    const ctrl = new ModalController(bus);
    const events: { type: string; payload: unknown; eventId: string }[] = [];
    bus.on('*', (e) => events.push({ type: e.type, payload: e.payload, eventId: e.eventId }));

    const res = ctrl.requestModal({ eventId: 'm1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    assertEquals(res, 'shown');

    const opened = events.filter((e) => e.type === 'modal_opened');
    assertEquals(opened.length, 1);
    assertEquals(opened[0].eventId, 'm1');
    assertEquals((opened[0].payload as { modalType: string; eventId: string }).modalType, 'levelup');
    assertEquals((opened[0].payload as { modalType: string; eventId: string }).eventId, 'm1');
});

test('P0-05 ModalController 多个弹窗排队时不提前解冻，依次打开与关闭', () => {
    const bus = new EventBus();
    const ctrl = new ModalController(bus);
    const starCtrl = new StarEventController(bus, new SeededRandom(1), TEST_STAR_CFG, {
        warningSeconds: 1,
        modalPriority: 40,
        pendingMaxHoldSeconds: 5,
        selectionFreezesTime: true,
    });
    starCtrl.start();

    // 弹窗 1：打开 levelup（高优先级）
    ctrl.requestModal({ eventId: 'm1', modalType: 'levelup', priority: 10, createdAtEffectiveMs: 0 });
    assertTrue(ctrl.isOpen('m1'));

    // 验证 StarEventController 冻结（击杀不增加充能）
    bus.emit({ eventId: 'k1', runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    assertEquals(starCtrl.getState().charge, 0, '弹窗 1 打开期间充能必须被冻结');

    // 弹窗 2：入队 shop（低优先级排队）
    const res2 = ctrl.requestModal({ eventId: 'm2', modalType: 'shop', priority: 5, createdAtEffectiveMs: 0 });
    assertEquals(res2, 'queued');
    assertTrue(!ctrl.isOpen('m2'), '弹窗 2 处于排队，不应提前打开');

    // 关闭弹窗 1：此时弹窗 2 应自动被弹出打开
    const next = ctrl.closeModal('m1');
    assertTrue(next !== null);
    assertEquals(next!.eventId, 'm2');
    assertTrue(ctrl.isOpen('m2'), '弹窗 2 应该被自动打开');

    // 弹窗 2 开启期间，充能仍然处于冻结状态（不能提前解冻！）
    bus.emit({ eventId: 'k2', runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    assertEquals(starCtrl.getState().charge, 0, '排队弹窗无缝切换期间不能提前解冻');

    // 关闭弹窗 2：全部弹窗关闭
    const finalNext = ctrl.closeModal('m2');
    assertEquals(finalNext, null);
    assertEquals(ctrl.getCurrent(), null);

    // 全部关闭后，解冻生效，充能恢复正常
    bus.emit({ eventId: 'k3', runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: {} });
    assertEquals(starCtrl.getState().charge, 10, '全部弹窗关闭后充能正常推进');
});

test('P0-05 ModalController 重复打开与重复关闭不产生重复事件', () => {
    const bus = new EventBus();
    const ctrl = new ModalController(bus);
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));

    // 打开 m1
    ctrl.requestModal({ eventId: 'm1', modalType: 'chest', priority: 10, createdAtEffectiveMs: 0 });
    // 重复请求 m1
    const dupRes = ctrl.requestModal({ eventId: 'm1', modalType: 'chest', priority: 10, createdAtEffectiveMs: 0 });
    assertEquals(dupRes, 'duplicate');
    assertEquals(events.filter((t) => t === 'modal_opened').length, 1, '重复请求不得产生额外 modal_opened');

    // 关闭 m1
    ctrl.closeModal('m1');
    assertEquals(events.filter((t) => t === 'modal_closed').length, 1);

    // 重复关闭 m1
    ctrl.closeModal('m1');
    assertEquals(events.filter((t) => t === 'modal_closed').length, 1, '重复关闭不得产生额外 modal_closed');
});



