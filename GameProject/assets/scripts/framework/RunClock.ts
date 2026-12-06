import { PauseReason } from './types';

export interface ScheduledTask {
    id: string;
    dueAtMs: number;
    callback: () => void;
}

/**
 * 本局有效时间管理器。
 * - 推进有效时间仅在 running 且无冻结模态时。
 * - 支持计数式 pause/resume：多种原因同时暂停时，需全部 resume 才恢复。
 * - 异常大帧会被截断，避免切后台后补算大量时间。
 * - 任务按有效时间触发，暂停期间不触发；恢复后按有效时间继续。
 */
export class RunClock {
    /** 当前有效时间（毫秒） */
    get effectiveTimeMs(): number {
        return this._effectiveTimeMs;
    }

    /** 是否处于暂停状态 */
    get isPaused(): boolean {
        return this.pauseReasons.size > 0;
    }

    private _effectiveTimeMs = 0;
    private pauseReasons = new Set<PauseReason>();
    private tasks = new Map<string, ScheduledTask>();
    private maxDeltaMs = 200; // 最大允许单帧推进 200ms

    constructor(initialEffectiveMs = 0) {
        this._effectiveTimeMs = initialEffectiveMs;
    }

    /**
     * 推进时间。应在每帧调用一次。
     */
    update(deltaMs: number): void {
        if (this.isPaused) return;
        const dt = Math.max(0, Math.min(deltaMs, this.maxDeltaMs));
        if (dt === 0) return;
        const previous = this._effectiveTimeMs;
        this._effectiveTimeMs += dt;
        this.fireExpiredTasks(previous, this._effectiveTimeMs);
    }

    /**
     * 暂停有效时间。同一原因重复 pause 只计一次。
     */
    pause(reason: PauseReason): void {
        this.pauseReasons.add(reason);
    }

    /**
     * 恢复有效时间。只有该原因存在时才移除；全部移除后才恢复推进。
     */
    resume(reason: PauseReason): void {
        this.pauseReasons.delete(reason);
    }

    /**
     * 强制设置暂停状态，覆盖计数式逻辑。谨慎使用。
     */
    setPaused(paused: boolean): void {
        if (paused) {
            this.pauseReasons.add('manual');
        } else {
            this.pauseReasons.delete('manual');
        }
    }

    /**
     * 注册定时任务。同一 ID 重复注册会先取消旧任务。
     */
    schedule(id: string, dueAtMs: number, callback: () => void): void {
        this.cancel(id);
        this.tasks.set(id, { id, dueAtMs, callback });
    }

    /**
     * 取消定时任务。
     */
    cancel(id: string): void {
        this.tasks.delete(id);
    }

    /**
     * 手动推进有效时间（仅用于测试或快进）。
     */
    advance(ms: number): void {
        const previous = this._effectiveTimeMs;
        this._effectiveTimeMs += Math.max(0, ms);
        this.fireExpiredTasks(previous, this._effectiveTimeMs);
    }

    /**
     * 设置最大允许单帧推进时间。
     */
    setMaxDeltaMs(maxDeltaMs: number): void {
        this.maxDeltaMs = Math.max(1, maxDeltaMs);
    }

    /**
     * 重置时钟、暂停原因集合与所有定时任务（用于多局重开）。
     */
    reset(): void {
        this._effectiveTimeMs = 0;
        this.pauseReasons.clear();
        this.tasks.clear();
    }

    private fireExpiredTasks(previous: number, now: number): void {
        const expired: ScheduledTask[] = [];
        for (const task of this.tasks.values()) {
            if (task.dueAtMs <= now && task.dueAtMs > previous) {
                expired.push(task);
            }
        }
        expired.sort((a, b) => a.dueAtMs - b.dueAtMs);
        for (const task of expired) {
            // 任务可能在回调前已被取消
            if (!this.tasks.has(task.id)) continue;
            this.tasks.delete(task.id);
            try {
                task.callback();
            } catch (err) {
                console.error(`[RunClock] task ${task.id} error:`, err);
            }
        }
    }
}
