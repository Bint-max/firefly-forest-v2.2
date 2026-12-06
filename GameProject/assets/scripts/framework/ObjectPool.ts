/**
 * 通用高性能对象池。
 * - 支持最大活跃预算上限（例如 80 活动敌人 / 80 弹道）。
 * - 回收时强制执行 resetFn，避免跨生命周期状态污染。
 * - 提供实时采样统计（active / pooled / created / reused），便于长局性能监控。
 */
export interface ObjectPoolStats {
    activeCount: number;
    pooledCount: number;
    maxActive: number;
    totalCreated: number;
    totalReused: number;
    droppedByLimit: number;
}

export class ObjectPool<T> {
    private readonly freeList: T[] = [];
    private readonly activeSet = new Set<T>();
    private totalCreated = 0;
    private totalReused = 0;
    private droppedByLimit = 0;

    constructor(
        private readonly factory: () => T,
        private readonly resetFn: (item: T) => void,
        private readonly maxActive = 80,
        private readonly maxPooled = 120
    ) {}

    /**
     * 预热指定数量的对象进入空闲池。
     */
    prewarm(count: number): void {
        const target = Math.min(Math.max(0, count), this.maxPooled);
        while (this.freeList.length < target) {
            this.freeList.push(this.factory());
            this.totalCreated++;
        }
    }

    /**
     * 申请一个对象；若已达 maxActive 上限则返回 null。
     */
    acquire(): T | null {
        if (this.activeSet.size >= this.maxActive) {
            this.droppedByLimit++;
            return null;
        }
        let item: T;
        if (this.freeList.length > 0) {
            item = this.freeList.pop()!;
            this.totalReused++;
        } else {
            item = this.factory();
            this.totalCreated++;
        }
        this.activeSet.add(item);
        return item;
    }

    /**
     * 回收一个活跃对象（幂等，重复回收忽略）。
     */
    release(item: T): boolean {
        if (!this.activeSet.delete(item)) return false;
        this.resetFn(item);
        if (this.freeList.length < this.maxPooled) {
            this.freeList.push(item);
        }
        return true;
    }

    /**
     * 一键回收所有活跃对象（用于多局重开或清场）。
     */
    releaseAll(): void {
        for (const item of Array.from(this.activeSet)) {
            this.release(item);
        }
    }

    getActiveItems(): T[] {
        return Array.from(this.activeSet);
    }

    getStats(): ObjectPoolStats {
        return {
            activeCount: this.activeSet.size,
            pooledCount: this.freeList.length,
            maxActive: this.maxActive,
            totalCreated: this.totalCreated,
            totalReused: this.totalReused,
            droppedByLimit: this.droppedByLimit,
        };
    }
}
