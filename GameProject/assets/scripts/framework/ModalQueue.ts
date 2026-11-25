import { ModalRequest } from './types';

/**
 * 统一模态队列。
 * - 同一 eventId 去重。
 * - 支持优先级、过期时间和插队。
 * - 高优先级可清理低优先级请求。
 * - 不绑定任何 UI 表现，仅维护队列状态。
 */
export class ModalQueue {
    /** 当前正在展示的请求（外部设置） */
    current: ModalRequest | null = null;

    private queue: ModalRequest[] = [];

    /**
     * 入队一个模态请求。
     * @returns 'shown' 当前可直接展示；'queued' 已入队；'duplicate' 重复；'expired' 已过期
     */
    enqueue(request: ModalRequest): 'shown' | 'queued' | 'duplicate' | 'expired' {
        if (request.expireAtEffectiveMs !== undefined && request.expireAtEffectiveMs <= request.createdAtEffectiveMs) {
            return 'expired';
        }
        if (this.findByEventId(request.eventId)) {
            return 'duplicate';
        }
        if (!this.current) {
            this.current = request;
            return 'shown';
        }
        this.insertByPriority(request);
        return 'queued';
    }

    /**
     * 关闭当前展示的模态，并尝试消费下一个。
     */
    close(eventId: string, nowEffectiveMs: number): ModalRequest | null {
        if (this.current?.eventId === eventId) {
            this.current = null;
            return this.consumeNext(nowEffectiveMs);
        }
        this.removeFromQueue(eventId);
        return this.current;
    }

    /**
     * 清理所有低于指定优先级的请求（含当前展示）。
     * @returns 当前是否被清理
     */
    clearBelowPriority(priority: number): boolean {
        this.queue = this.queue.filter((r) => r.priority >= priority);
        if (this.current && this.current.priority < priority) {
            this.current = null;
            return true;
        }
        return false;
    }

    /**
     * 消费队列中的下一个合法请求。
     */
    consumeNext(nowEffectiveMs: number): ModalRequest | null {
        // 当前展示若已过期，清空
        if (
            this.current &&
            this.current.expireAtEffectiveMs !== undefined &&
            this.current.expireAtEffectiveMs <= nowEffectiveMs
        ) {
            this.current = null;
        }
        this.queue = this.queue.filter(
            (r) => r.expireAtEffectiveMs === undefined || r.expireAtEffectiveMs > nowEffectiveMs
        );
        if (this.current) return this.current;
        const next = this.queue.shift() ?? null;
        this.current = next;
        return next;
    }

    /**
     * 判断某个 eventId 是否已在队列或当前展示。
     */
    has(eventId: string): boolean {
        return this.current?.eventId === eventId || this.queue.some((r) => r.eventId === eventId);
    }

    /**
     * 获取当前队列副本（不含当前展示）。
     */
    getQueue(): ModalRequest[] {
        return [...this.queue];
    }

    /**
     * 清空全部。
     */
    clear(): void {
        this.current = null;
        this.queue = [];
    }

    private findByEventId(eventId: string): ModalRequest | undefined {
        if (this.current?.eventId === eventId) return this.current;
        return this.queue.find((r) => r.eventId === eventId);
    }

    private insertByPriority(request: ModalRequest): void {
        const index = this.queue.findIndex((r) => r.priority < request.priority);
        if (index === -1) {
            this.queue.push(request);
        } else {
            this.queue.splice(index, 0, request);
        }
    }

    private removeFromQueue(eventId: string): void {
        this.queue = this.queue.filter((r) => r.eventId !== eventId);
    }
}

