import { EventBus } from './EventBus';
import { RunClock } from './RunClock';
import { GameFlowController } from './GameFlowController';
import { ModalQueue } from './ModalQueue';
import { CombatStatService } from './CombatStatService';
import { RewardTransaction } from './RewardTransaction';
import { SeededRandom } from './SeededRandom';
import { DomainEvent, RunStartConfig, StatKey } from './types';

/**
 * 游戏运行时总线。
 * 将核心框架模块组合在一起，提供统一入口。
 * 暂时不依赖 Cocos 节点，可独立测试。
 */
export class GameRuntime {
    readonly bus = new EventBus();
    readonly clock = new RunClock();
    readonly flow = new GameFlowController(this.bus);
    readonly modals = new ModalQueue();
    readonly stats: CombatStatService;
    readonly rewards = new RewardTransaction();
    readonly rng: SeededRandom;
    private unsubscribeRunState: (() => void) | null = null;
    private destroyed = false;

    private baseStats: Partial<Record<StatKey, number>> = {
        maxHp: 100,
        moveSpeed: 220,
        damage: 0,
        attackSpeed: 1,
        attackRadius: 360,
        pickupRadius: 340,
        shield: 0,
    };

    constructor(seed = Date.now()) {
        this.rng = new SeededRandom(seed);
        this.stats = new CombatStatService(this.baseStats);
        this.bindEvents();
    }

    /**
     * 开始一局游戏。
     */
    startRun(config: RunStartConfig): void {
        if (this.destroyed) throw new Error('[GameRuntime] cannot start after destroy');
        this.flow.startRun(config);
    }

    /**
     * 每帧更新（仅在 running 状态推进有效时间，防止 ready/paused/ended 误推时钟）。
     */
    update(deltaMs: number): void {
        if (this.destroyed || this.flow.state !== 'running') return;
        this.clock.update(deltaMs);
        this.stats.removeExpired(this.clock.effectiveTimeMs);
        this.modals.consumeNext(this.clock.effectiveTimeMs);
    }

    /**
     * 暂停有效时间和流程。
     */
    pause(reason: Parameters<RunClock['pause']>[0]): void {
        if (this.destroyed) return;
        this.flow.pause();
        this.clock.pause(reason);
    }

    /**
     * 恢复。
     */
    resume(reason: Parameters<RunClock['resume']>[0]): void {
        if (this.destroyed) return;
        this.flow.resume();
        this.clock.resume(reason);
    }

    /**
     * 结束本局。
     */
    endRun(reason: 'death' | 'manual'): void {
        if (this.destroyed) return;
        this.flow.endRun(reason);
    }

    /**
     * 释放运行时内部监听。
     * 外部订阅者仍由调用方负责管理，避免意外清空共享事件总线。
     */
    destroy(): void {
        if (this.destroyed) return;
        this.unsubscribeRunState?.();
        this.unsubscribeRunState = null;
        this.destroyed = true;
    }

    /**
     * 发布领域事件。
     */
    emit(event: DomainEvent): void {
        this.bus.emit(event);
    }

    /**
     * 设置基础属性值（用于难度/存档恢复）。
     */
    setBaseStats(stats: Partial<Record<StatKey, number>>): void {
        for (const [key, value] of Object.entries(stats)) {
            this.baseStats[key as StatKey] = value;
        }
        this.stats.rebuild();
    }

    private bindEvents(): void {
        // 当流程进入非 running 状态时冻结有效时间
        this.unsubscribeRunState = this.bus.on('run_state_changed', (event) => {
            const payload = event.payload as { current: string; previous: string } | undefined;
            if (!payload) return;
            if (payload.current !== 'running' && payload.previous === 'running') {
                this.clock.pause('modal');
            } else if (payload.current === 'running' && payload.previous === 'paused') {
                this.clock.resume('modal');
            }
        });
    }
}


