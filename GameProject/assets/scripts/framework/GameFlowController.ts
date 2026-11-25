import { DomainEvent, RunContext, RunStartConfig, RunState } from './types';
import { EventBus } from './EventBus';

const VALID_TRANSITIONS: Record<RunState, RunState[]> = {
    ready: ['running'],
    running: ['paused', 'dead', 'settling', 'ended'],
    paused: ['running', 'dead', 'settling', 'ended'],
    dead: ['settling', 'ended'],
    settling: ['ended'],
    ended: ['ready'],
};

/**
 * 本局流程控制器。
 * - 集中管理 RunState 转换。
 * - startRun 在无法开始时抛出错误；其余状态方法对非法转换静默不执行。
 * - 死亡状态一旦设置，不能被升级/商店/事件恢复覆盖。
 */
export class GameFlowController {
    get state(): RunState {
        return this._state;
    }

    get context(): RunContext | null {
        return this._context;
    }

    private _state: RunState = 'ready';
    private _context: RunContext | null = null;

    constructor(private readonly bus: EventBus) {}

    /**
     * 开始一局新游戏。
     */
    startRun(config: RunStartConfig): RunContext {
        if (!this.canTransitionTo('running')) {
            throw new Error(`[GameFlowController] cannot start from ${this._state}`);
        }
        const ctx: RunContext = {
            runId: config.runId,
            difficulty: config.difficulty,
            seed: config.seed,
            startEffectiveMs: 0,
        };
        this._context = ctx;
        this.transitionTo('running', { context: ctx });
        return ctx;
    }

    /**
     * 暂停。
     */
    pause(): void {
        if (this._state === 'running') {
            this.transitionTo('paused');
        }
    }

    /**
     * 恢复。
     */
    resume(): void {
        if (this._state === 'paused') {
            this.transitionTo('running');
        }
    }

    /**
     * 主动结束（二次确认后）。
     */
    endRun(reason: 'death' | 'manual'): void {
        if (this._state === 'dead' || this._state === 'settling' || this._state === 'ended') {
            return;
        }
        if (reason === 'death' && this.canTransitionTo('dead')) {
            this.transitionTo('dead', { reason });
        } else if (this.canTransitionTo('settling')) {
            this.transitionTo('settling', { reason });
        }
    }

    /**
     * 结算完成，进入 ended 状态。
     */
    finishSettlement(): void {
        if (this._state === 'settling' || this._state === 'dead') {
            this.transitionTo('ended');
        }
    }

    /**
     * 重置控制器，准备下一局。此操作会绕过状态机校验直接回到 ready。
     */
    reset(): void {
        this._context = null;
        const previous = this._state;
        this._state = 'ready';
        const event: DomainEvent = {
            eventId: this.generateEventId(),
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'GameFlowController',
            type: 'run_state_changed',
            payload: { previous, current: 'ready', context: null },
        };
        this.bus.emit(event);
    }

    /**
     * 判断是否可以转换到目标状态。
     */
    canTransitionTo(target: RunState): boolean {
        return VALID_TRANSITIONS[this._state].includes(target);
    }

    private transitionTo(target: RunState, payload?: Record<string, unknown>): void {
        if (!this.canTransitionTo(target)) {
            console.error(`[GameFlowController] invalid transition ${this._state} -> ${target}`);
            return;
        }
        const previous = this._state;
        this._state = target;
        const event: DomainEvent = {
            eventId: this.generateEventId(),
            runId: this._context?.runId ?? '',
            effectiveTimeMs: 0,
            sourceId: 'GameFlowController',
            type: 'run_state_changed',
            payload: {
                previous,
                current: target,
                context: this._context,
                ...payload,
            },
        };
        this.bus.emit(event);
    }

    private generateEventId(): string {
        return `evt-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    }
}
