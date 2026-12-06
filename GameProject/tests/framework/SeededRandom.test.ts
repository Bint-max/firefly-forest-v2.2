import { test, assertEquals, assertTrue } from './run-tests';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';

test('SeededRandom 固定 seed 可复现', () => {
    const a = new SeededRandom(12345);
    const b = new SeededRandom(12345);
    const seqA: number[] = [];
    const seqB: number[] = [];
    for (let i = 0; i < 10; i++) {
        seqA.push(a.next());
        seqB.push(b.next());
    }
    assertEquals(JSON.stringify(seqA), JSON.stringify(seqB));
});

test('SeededRandom nextInt 范围', () => {
    const rng = new SeededRandom(1);
    for (let i = 0; i < 100; i++) {
        const v = rng.nextInt(5, 10);
        assertTrue(v >= 5 && v < 10);
    }
});

test('SeededRandom pickWeighted 零权重兜底', () => {
    const rng = new SeededRandom(1);
    const item = rng.pickWeighted(['a', 'b'], [0, 0]);
    assertEquals(item, 'a');
});

test('SeededRandom shuffle 不丢失元素', () => {
    const rng = new SeededRandom(1);
    const arr = [1, 2, 3, 4, 5];
    rng.shuffle(arr);
    assertEquals(arr.length, 5);
    assertEquals(arr.reduce((a, b) => a + b, 0), 15);
});



