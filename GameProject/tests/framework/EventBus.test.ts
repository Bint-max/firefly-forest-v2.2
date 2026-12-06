import { test, assertEquals, assertTrue } from './run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';

test('EventBus 订阅并触发', () => {
    const bus = new EventBus();
    let received = 0;
    bus.on('damage', () => received++);
    bus.emit({ eventId: '1', runId: 'r1', effectiveTimeMs: 0, sourceId: 's', type: 'damage' });
    assertEquals(received, 1);
});

test('EventBus 一次性订阅', () => {
    const bus = new EventBus();
    let count = 0;
    bus.once('xp', () => count++);
    bus.emit({ eventId: '1', runId: 'r1', effectiveTimeMs: 0, sourceId: 's', type: 'xp' });
    bus.emit({ eventId: '2', runId: 'r1', effectiveTimeMs: 0, sourceId: 's', type: 'xp' });
    assertEquals(count, 1);
});

test('EventBus 取消订阅', () => {
    const bus = new EventBus();
    let count = 0;
    const off = bus.on('kill', () => count++);
    off();
    bus.emit({ eventId: '1', runId: 'r1', effectiveTimeMs: 0, sourceId: 's', type: 'kill' });
    assertEquals(count, 0);
});

test('EventBus 异常不阻塞其他订阅者', () => {
    const bus = new EventBus();
    let count = 0;
    bus.on('test', () => { throw new Error('boom'); });
    bus.on('test', () => count++);
    bus.emit({ eventId: '1', runId: 'r1', effectiveTimeMs: 0, sourceId: 's', type: 'test' });
    assertEquals(count, 1);
});



