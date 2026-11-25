/**
 * 有种子伪随机数生成器（Mulberry32 变体）。
 * 保证固定 seed 下结果可复现，用于测试和调试模式。
 */
export class SeededRandom {
    private state: number;

    constructor(seed: number) {
        this.state = seed >>> 0;
        if (this.state === 0) this.state = 0x51a7c0de;
    }

    /** 返回 [0, 1) 浮点随机数 */
    next(): number {
        let t = (this.state += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** 返回 [min, max) 整数 */
    nextInt(min: number, max: number): number {
        if (max <= min) return min;
        return min + Math.floor(this.next() * (max - min));
    }

    /** 从数组中按均匀权重随机选取一项 */
    pick<T>(items: readonly T[]): T {
        if (items.length === 0) {
            throw new Error('[SeededRandom] pick from empty array');
        }
        return items[this.nextInt(0, items.length)];
    }

    /** 按权重随机选取一项。weights 长度必须与 items 相同。 */
    pickWeighted<T>(items: readonly T[], weights: readonly number[]): T {
        if (items.length === 0) throw new Error('[SeededRandom] pickWeighted from empty array');
        if (items.length !== weights.length) {
            throw new Error('[SeededRandom] items and weights length mismatch');
        }
        let total = 0;
        for (const w of weights) {
            if (w < 0) throw new Error('[SeededRandom] negative weight');
            total += w;
        }
        if (total <= 0) return items[0];
        let cursor = this.next() * total;
        for (let i = 0; i < items.length; i++) {
            cursor -= weights[i];
            if (cursor <= 0) return items[i];
        }
        return items[items.length - 1];
    }

    /** Fisher-Yates 洗牌，原地修改并返回 */
    shuffle<T>(items: T[]): T[] {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(this.next() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
        return items;
    }

    /** 获取当前内部状态快照，可用于恢复 */
    getState(): number {
        return this.state;
    }

    /** 恢复到指定状态 */
    setState(state: number): void {
        this.state = state >>> 0;
    }
}
