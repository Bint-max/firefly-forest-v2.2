import { test, assertEquals, assertTrue } from './run-tests';
import { GameRuntime } from '../../assets/scripts/framework/GameRuntime';

test('GameRuntime 初始状态', () => {
    const runtime = new GameRuntime(123);
    assertEquals(runtime.flow.state, 'ready');
    assertEquals(runtime.clock.effectiveTimeMs, 0);
});

test('GameRuntime 开始与更新', () => {
    const runtime = new GameRuntime(123);
    runtime.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    runtime.update(100);
    assertEquals(runtime.clock.effectiveTimeMs, 100);
});

test('GameRuntime 暂停联动', () => {
    const runtime = new GameRuntime(123);
    runtime.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    runtime.update(100);
    runtime.pause('modal');
    runtime.update(1000);
    assertEquals(runtime.clock.effectiveTimeMs, 100);
});

test('GameRuntime 死亡冻结', () => {
    const runtime = new GameRuntime(123);
    runtime.startRun({ runId: 'r1', difficulty: 'simple', seed: 123 });
    runtime.update(100);
    runtime.endRun('death');
    runtime.update(1000);
    assertEquals(runtime.clock.effectiveTimeMs, 100);
});
