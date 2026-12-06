import { test, assertEquals, assertTrue } from './run-tests';
import { RunClock } from '../../assets/scripts/framework/RunClock';

test('RunClock 推进有效时间', () => {
    const clock = new RunClock();
    clock.update(16);
    clock.update(16);
    assertEquals(clock.effectiveTimeMs, 32);
});

test('RunClock 暂停冻结时间', () => {
    const clock = new RunClock();
    clock.update(100);
    clock.pause('modal');
    clock.update(1000);
    assertEquals(clock.effectiveTimeMs, 100);
    clock.resume('modal');
    clock.update(50);
    assertEquals(clock.effectiveTimeMs, 150);
});

test('RunClock 计数式暂停', () => {
    const clock = new RunClock();
    clock.pause('modal');
    clock.pause('shop');
    clock.resume('modal');
    clock.update(100);
    assertEquals(clock.effectiveTimeMs, 0);
    clock.resume('shop');
    clock.update(100);
    assertEquals(clock.effectiveTimeMs, 100);
});

test('RunClock 异常大帧截断', () => {
    const clock = new RunClock();
    clock.update(5000);
    assertEquals(clock.effectiveTimeMs, 200);
});

test('RunClock 定时任务触发', () => {
    const clock = new RunClock();
    let fired = 0;
    clock.schedule('t1', 150, () => fired++);
    clock.update(100);
    assertEquals(fired, 0);
    clock.update(100);
    assertEquals(fired, 1);
});

test('RunClock 暂停期间不触发任务', () => {
    const clock = new RunClock();
    let fired = 0;
    clock.schedule('t1', 100, () => fired++);
    clock.pause('modal');
    clock.update(200);
    assertEquals(fired, 0);
    clock.resume('modal');
    clock.update(100);
    assertEquals(fired, 1);
});

test('RunClock 同一 ID 重排', () => {
    const clock = new RunClock();
    let fired = 0;
    clock.schedule('t1', 50, () => fired++);
    clock.schedule('t1', 200, () => fired++);
    clock.update(100);
    assertEquals(fired, 0);
    clock.update(100);
    assertEquals(fired, 1);
});



