import { test, assertEquals, assertThrows, assertTrue } from './run-tests';
import { GameFlowController } from '../../assets/scripts/framework/GameFlowController';
import { EventBus } from '../../assets/scripts/framework/EventBus';

test('GameFlowController 正常开始', () => {
    const bus = new EventBus();
    const ctrl = new GameFlowController(bus);
    const ctx = ctrl.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    assertEquals(ctrl.state, 'running');
    assertEquals(ctx.runId, 'r1');
});

test('GameFlowController 暂停与恢复', () => {
    const bus = new EventBus();
    const ctrl = new GameFlowController(bus);
    ctrl.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    ctrl.pause();
    assertEquals(ctrl.state, 'paused');
    ctrl.resume();
    assertEquals(ctrl.state, 'running');
});

test('GameFlowController 死亡后不可恢复', () => {
    const bus = new EventBus();
    const ctrl = new GameFlowController(bus);
    ctrl.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    ctrl.endRun('death');
    assertEquals(ctrl.state, 'dead');
    ctrl.resume();
    assertEquals(ctrl.state, 'dead');
});

test('GameFlowController 非法转换被拒绝', () => {
    const bus = new EventBus();
    const ctrl = new GameFlowController(bus);
    ctrl.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    assertThrows(() => ctrl.startRun({ runId: 'r2', difficulty: 'simple', seed: 456 }));
    assertTrue(!ctrl.canTransitionTo('home' as any));
});

test('GameFlowController 状态变更事件', () => {
    const bus = new EventBus();
    const ctrl = new GameFlowController(bus);
    let events = 0;
    bus.on('run_state_changed', () => events++);
    ctrl.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    ctrl.pause();
    assertEquals(events, 2);
});

