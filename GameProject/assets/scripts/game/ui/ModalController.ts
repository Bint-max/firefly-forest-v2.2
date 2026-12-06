import { EventBus } from '../../framework/EventBus';
import { ModalQueue } from '../../framework/ModalQueue';
import { ModalRequest } from '../../framework/types';

/**
 * 模态弹窗控制器（UI 与 ModalQueue 的统一接口）。
 * - 统一管理弹窗生命周期。
 * - UI 打开弹窗时发出 modal_opened。
 * - UI 关闭弹窗时发出 modal_closed。
 * - 携带 modalType 与 eventId。
 * - 多个弹窗排队时不提前解冻，关闭当前弹窗后自动推进并打开下一个。
 * - 防重复打开与防重复关闭。
 */
export class ModalController {
    private readonly queue: ModalQueue;
    private readonly openModalEventIds = new Set<string>();

    constructor(
        private readonly bus: EventBus,
        modalQueue?: ModalQueue
    ) {
        this.queue = modalQueue ?? new ModalQueue();
    }

    /**
     * 获取底层 ModalQueue 实例。
     */
    getQueue(): ModalQueue {
        return this.queue;
    }

    /**
     * 获取当前正在展示的模态弹窗请求。
     */
    getCurrent(): ModalRequest | null {
        return this.queue.current;
    }

    /**
     * 判断指定 eventId 的弹窗是否已打开展示中。
     */
    isOpen(eventId: string): boolean {
        return this.openModalEventIds.has(eventId) && this.queue.current?.eventId === eventId;
    }

    /**
     * 判断弹窗是否在队列中（展示中或排队中）。
     */
    has(eventId: string): boolean {
        return this.queue.has(eventId);
    }

    /**
     * 请求打开一个模态弹窗。
     * @returns 'shown' 立即展示；'queued' 进入排队；'duplicate' 重复；'expired' 已过期
     */
    requestModal(request: ModalRequest, nowEffectiveMs = 0): 'shown' | 'queued' | 'duplicate' | 'expired' {
        const result = this.queue.enqueue(request);
        if (result === 'shown') {
            this.notifyOpen(request, nowEffectiveMs);
        }
        return result;
    }

    /**
     * 关闭指定弹窗。
     * - 若该弹窗正在展示，发出 modal_closed。
     * - 关闭后若有排队的下一个弹窗，自动展示并发出对应的 modal_opened。
     * - 重复调用 close 不会重复发出事件。
     */
    closeModal(eventId: string, nowEffectiveMs = 0): ModalRequest | null {
        if (!this.openModalEventIds.has(eventId)) {
            // 若在排队但未展示，直接从队列移出，不发 modal_closed
            if (this.queue.has(eventId)) {
                this.queue.close(eventId, nowEffectiveMs);
            }
            return this.queue.current;
        }

        const current = this.queue.current;
        if (!current || current.eventId !== eventId) return null;

        this.openModalEventIds.delete(eventId);
        const next = this.queue.close(eventId, nowEffectiveMs);

        // 发出 modal_closed 事件
        this.bus.emit({
            eventId,
            runId: '',
            effectiveTimeMs: nowEffectiveMs,
            sourceId: 'ModalController',
            type: 'modal_closed',
            payload: {
                modalType: current.modalType,
                eventId: current.eventId,
                priority: current.priority,
            },
        });

        // 若有下一个弹窗排队，自动展示并通知
        if (next && !this.openModalEventIds.has(next.eventId)) {
            this.notifyOpen(next, nowEffectiveMs);
        }

        return next;
    }

    /**
     * 清理所有低于指定优先级的请求（例如死亡时清理所有低优先级弹窗）。
     */
    clearBelowPriority(priority: number, nowEffectiveMs = 0): boolean {
        const current = this.queue.current;
        const clearedCurrent = this.queue.clearBelowPriority(priority);
        if (clearedCurrent && current && this.openModalEventIds.has(current.eventId)) {
            this.openModalEventIds.delete(current.eventId);
            this.bus.emit({
                eventId: current.eventId,
                runId: '',
                effectiveTimeMs: nowEffectiveMs,
                sourceId: 'ModalController',
                type: 'modal_closed',
                payload: {
                    modalType: current.modalType,
                    eventId: current.eventId,
                    priority: current.priority,
                },
            });
        }
        return clearedCurrent;
    }

    /**
     * 清空所有弹窗状态与队列（用于多局重开或销毁）。
     */
    reset(): void {
        this.openModalEventIds.clear();
        this.queue.clearBelowPriority(Number.MAX_SAFE_INTEGER);
    }

    private notifyOpen(request: ModalRequest, nowEffectiveMs: number): void {
        if (this.openModalEventIds.has(request.eventId)) return;
        this.openModalEventIds.add(request.eventId);
        this.bus.emit({
            eventId: request.eventId,
            runId: '',
            effectiveTimeMs: nowEffectiveMs,
            sourceId: 'ModalController',
            type: 'modal_opened',
            payload: {
                modalType: request.modalType,
                eventId: request.eventId,
                priority: request.priority,
                payload: request.payload,
            },
        });
    }
}
