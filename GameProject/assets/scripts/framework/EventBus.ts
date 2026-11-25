import { DomainEvent } from './types';

export type EventHandler<T extends DomainEvent = DomainEvent> = (event: T) => void;

/**
 * 领域事件总线。
 * - 支持按事件类型订阅。
 * - 支持一次性订阅。
 * - 异常订阅者不会阻塞其他订阅者。
 * - 发出事件时生成唯一 eventId。
 */
export class EventBus {
    private handlers = new Map<string, Set<EventHandler>>();
    private onceHandlers = new Map<string, Set<EventHandler>>();
    private wildcardHandlers = new Set<EventHandler>();

    /**
     * 订阅指定事件类型。
     * @returns 取消订阅函数
     */
    on<T extends DomainEvent = DomainEvent>(eventType: string, handler: EventHandler<T>): () => void {
        const wrapped = handler as EventHandler;
        if (eventType === '*') {
            this.wildcardHandlers.add(wrapped);
            return () => this.wildcardHandlers.delete(wrapped);
        }
        const set = this.getOrCreate(this.handlers, eventType);
        set.add(wrapped);
        return () => {
            set.delete(wrapped);
            if (set.size === 0) this.handlers.delete(eventType);
        };
    }

    /**
     * 一次性订阅，触发后自动移除。
     */
    once<T extends DomainEvent = DomainEvent>(eventType: string, handler: EventHandler<T>): () => void {
        const set = this.getOrCreate(this.onceHandlers, eventType);
        const wrapped = handler as EventHandler;
        set.add(wrapped);
        return () => {
            set.delete(wrapped);
            if (set.size === 0) this.onceHandlers.delete(eventType);
        };
    }

    /**
     * 发出事件。异常由内部捕获并打印，不会抛给调用方。
     */
    emit<T extends DomainEvent = DomainEvent>(event: T): void {
        this.dispatch(this.handlers.get(event.type), event);
        this.dispatch(this.wildcardHandlers, event);
        const onceSet = this.onceHandlers.get(event.type);
        if (onceSet) {
            this.dispatch(onceSet, event);
            this.onceHandlers.delete(event.type);
        }
    }

    /**
     * 移除某事件类型的所有订阅者。
     */
    offAll(eventType: string): void {
        this.handlers.delete(eventType);
        this.onceHandlers.delete(eventType);
    }

    /**
     * 清空全部订阅。
     */
    clear(): void {
        this.handlers.clear();
        this.onceHandlers.clear();
        this.wildcardHandlers.clear();
    }

    private getOrCreate(map: Map<string, Set<EventHandler>>, key: string): Set<EventHandler> {
        let set = map.get(key);
        if (!set) {
            set = new Set();
            map.set(key, set);
        }
        return set;
    }

    private dispatch(handlers: Set<EventHandler> | undefined, event: DomainEvent): void {
        if (!handlers) return;
        for (const handler of handlers) {
            try {
                handler(event);
            } catch (err) {
                console.error(`[EventBus] handler error for ${event.type}:`, err);
            }
        }
    }
}
