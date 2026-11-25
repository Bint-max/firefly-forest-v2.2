import { EventBus } from '../../framework/EventBus';
import { RewardTransaction } from '../../framework/RewardTransaction';
import { SeededRandom } from '../../framework/SeededRandom';
import { DifficultyId, DomainEvent, ModalRequest } from '../../framework/types';
import { StageGoalConfig, StageRewardConfig } from '../../framework/config/ConfigLoader';

export type StageGoalStatus = 'active' | 'completed' | 'expired' | 'cancelled';

export interface StageRuntimeState {
    stageIndex: number;
    startEffectiveTime: number;
    endEffectiveTime: number;
    mainGoalId: string;
    optionalGoalId?: string;
    mainGoalProgress: number;
    optionalGoalProgress: number;
    status: StageGoalStatus;
    rewardClaimed: boolean;
}

export interface StageCompleteResult {
    success: boolean;
    stageIndex?: number;
    rewardClaimed?: boolean;
    error?: string;
}

export interface StageControllerConfig {
    /** 阶段周期长度（秒），默认 300 */
    stageDurationSeconds: number;
    /** 难度 */
    difficulty: DifficultyId;
    /** 模态优先级 */
    modalPriority: number;
    /** 阶段完成 UI 过期时间（秒），默认 60 */
    rewardModalTimeoutSeconds: number;
}

/**
 * 阶段目标控制器。
 * - 每 5 分钟切换一个阶段。
 * - 阶段开始时从合法目标池抽取主目标和可选目标。
 * - 目标进度由事件总线驱动，不每帧遍历实体。
 * - 阶段奖励只发放一次，通过 RewardTransaction 保证幂等。
 * - 边界存在 Boss/模态 UI 时，阶段结算进入调度队列。
 */
export class StageController {
    private current: StageRuntimeState | null = null;
    private pendingSettle = false;
    private nextStageIndex = 0;
    private isRunEnded = false;
    private isPaused = false;
    private lastEffectiveMs = -1;
    private readonly goalMap = new Map<string, StageGoalConfig>();
    private readonly rewardMap = new Map<string, StageRewardConfig>();
    private readonly stageDurationMs: number;
    private readonly rewardModalTimeoutMs: number;
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly bus: EventBus,
        private readonly rewards: RewardTransaction,
        private readonly rng: SeededRandom,
        goals: StageGoalConfig[],
        rewardsConfig: Record<string, StageRewardConfig>,
        private readonly config: StageControllerConfig
    ) {
        this.stageDurationMs = config.stageDurationSeconds * 1000;
        this.rewardModalTimeoutMs = (config.rewardModalTimeoutSeconds ?? 60) * 1000;
        for (const goal of goals) {
            if (goal.enabled) this.goalMap.set(goal.id, goal);
        }
        for (const [id, reward] of Object.entries(rewardsConfig)) {
            this.rewardMap.set(id, reward);
        }
    }

    /**
     * 重置控制器。
     */
    reset(): void {
        this.current = null;
        this.pendingSettle = false;
        this.nextStageIndex = 0;
        this.isRunEnded = false;
        this.isPaused = false;
        this.lastEffectiveMs = -1;
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 开始第一阶段的计时与监听。
     */
    start(initialEffectiveMs = 0): void {
        this.reset();
        this.bindEvents();
        this.lastEffectiveMs = initialEffectiveMs - 1;
        this.advanceStage(initialEffectiveMs);
    }

    /**
     * 每帧更新。在 running 状态下由外部调用。
     */
    update(effectiveTimeMs: number): void {
        if (!this.current) return;
        if (this.isRunEnded) return;
        if (this.current.status !== 'active' && this.current.status !== 'completed') return;

        // 如果处于暂停状态，有效时间不推进
        if (this.isPaused) return;

        // 处理时间跳变与重复 update：若时间未推进或出现时间倒退，不更新
        if (effectiveTimeMs <= this.lastEffectiveMs) return;

        this.lastEffectiveMs = effectiveTimeMs;

        // 当阶段处于 active 状态时，累计有效生存秒数
        if (this.current.status === 'active') {
            const stageElapsedMs = Math.max(0, effectiveTimeMs - this.current.startEffectiveTime);
            const stageSeconds = Math.floor(stageElapsedMs / 1000);
            this.setProgress('survive_timer', stageSeconds);
        }

        // 检查阶段边界
        if (effectiveTimeMs >= this.current.endEffectiveTime && !this.pendingSettle) {
            this.settleStage(effectiveTimeMs);
        }
    }

    /**
     * 手动推进到下一阶段（例如阶段完成后）。
     */
    nextStage(effectiveTimeMs: number): StageRuntimeState | null {
        this.settleStage(effectiveTimeMs);
        return this.current;
    }

    /**
     * 领取当前阶段奖励（若已完成且未领取）。
     */
    claimReward(effectiveTimeMs: number): StageCompleteResult {
        if (!this.current) return { success: false, error: 'no active stage' };
        if (this.current.status !== 'completed' && this.current.status !== 'expired') {
            return { success: false, error: 'stage not settled' };
        }
        if (this.current.rewardClaimed) {
            return { success: true, stageIndex: this.current.stageIndex, rewardClaimed: true };
        }

        const mainGoal = this.goalMap.get(this.current.mainGoalId);
        if (!mainGoal) {
            return { success: false, error: 'main goal config missing' };
        }

        const rewardCfg = this.rewardMap.get(mainGoal.rewardId);
        if (!rewardCfg) {
            return { success: false, error: 'reward config missing: ' + mainGoal.rewardId };
        }

        const transactionId = 'stage-reward-' + this.current.stageIndex + '-' + effectiveTimeMs;
        const result = this.rewards.submit({
            transactionId,
            idempotencyKey: transactionId,
            sourceType: 'stage_goal',
            sourceId: mainGoal.id,
            rewards: this.buildRewards(rewardCfg),
        });

        if (result.success) {
            this.current.rewardClaimed = true;
            this.emitStageEvent('stage_goal_reward_claimed', {
                stageIndex: this.current.stageIndex,
                goalId: mainGoal.id,
                rewardId: rewardCfg.id,
                balances: result.balances,
            });
            return { success: true, stageIndex: this.current.stageIndex, rewardClaimed: true };
        }
        return { success: false, error: result.error };
    }

    /**
     * 获取当前阶段状态副本。
     */
    getCurrentStage(): StageRuntimeState | null {
        return this.current ? { ...this.current } : null;
    }

    /**
     * 获取当前阶段索引。
     */
    getStageIndex(): number {
        return this.current?.stageIndex ?? -1;
    }

    /**
     * 添加目标进度。可由外部系统直接调用，也可通过事件总线自动统计。
     */
    addProgress(type: StageGoalConfig['type'], amount = 1, tags?: { elite?: boolean; boss?: boolean }): void {
        if (!this.current || this.current.status !== 'active') return;
        this.applyProgressToGoal(this.current.mainGoalId, 'mainGoalProgress', type, amount, tags);
        if (this.current.optionalGoalId) {
            this.applyProgressToGoal(this.current.optionalGoalId, 'optionalGoalProgress', type, amount, tags);
        }
    }

    /**
     * 设置某个目标类型的绝对进度（用于时间类目标等直接设定进度，避免重复累计）。
     */
    setProgress(type: StageGoalConfig['type'], value: number): void {
        if (!this.current || this.current.status !== 'active') return;
        this.applyAbsoluteProgressToGoal(this.current.mainGoalId, 'mainGoalProgress', type, value);
        if (this.current.optionalGoalId) {
            this.applyAbsoluteProgressToGoal(this.current.optionalGoalId, 'optionalGoalProgress', type, value);
        }
    }

    private bindEvents(): void {
        const handler = (event: DomainEvent) => this.handleEvent(event);
        this.unsubscribe = this.bus.on('*', handler);
    }

    private handleEvent(event: DomainEvent): void {
        if (event.type === 'run_state_changed') {
            const payload = event.payload as { current?: string } | undefined;
            if (payload?.current === 'dead' || payload?.current === 'ended') {
                this.isRunEnded = true;
            } else if (payload?.current === 'paused') {
                this.isPaused = true;
            } else if (payload?.current === 'running') {
                this.isPaused = false;
            }
            return;
        }

        if (event.type === 'player_died') {
            this.isRunEnded = true;
            return;
        }

        if (!this.current || this.current.status !== 'active') return;
        switch (event.type) {
            case 'enemy_killed': {
                const payload = event.payload as { elite?: boolean; configId?: string } | undefined;
                this.addProgress('kill_quota', 1, payload);
                if (payload?.elite) this.addProgress('elite_hunt', 1, payload);
                break;
            }
            case 'stardust_collected': {
                const payload = event.payload as { amount?: number } | undefined;
                this.addProgress('collect_stardust', payload?.amount ?? 1);
                break;
            }
            case 'skill_upgraded': {
                this.addProgress('skill_growth', 1);
                break;
            }
            case 'fusion_created': {
                this.addProgress('fusion_create', 1);
                break;
            }
            case 'event_completed': {
                this.addProgress('event_complete', 1);
                break;
            }
            case 'boss_completed': {
                this.addProgress('boss_survive', 1, { boss: true });
                break;
            }
        }
    }

    private applyAbsoluteProgressToGoal(
        goalId: string,
        progressKey: 'mainGoalProgress' | 'optionalGoalProgress',
        type: StageGoalConfig['type'],
        value: number
    ): void {
        const goal = this.goalMap.get(goalId);
        if (!goal || goal.type !== type) return;

        const previous = this.current![progressKey];
        const next = Math.min(goal.targetValue, Math.max(previous, value));
        if (next !== previous) {
            this.current![progressKey] = next;
            this.emitStageEvent('stage_goal_progress', {
                stageIndex: this.current!.stageIndex,
                goalId,
                progressKey,
                previous,
                current: next,
                target: goal.targetValue,
            });
        }

        if (next >= goal.targetValue) {
            this.tryCompleteStage();
        }
    }

    private applyProgressToGoal(
        goalId: string,
        progressKey: 'mainGoalProgress' | 'optionalGoalProgress',
        type: StageGoalConfig['type'],
        amount: number,
        tags?: { elite?: boolean; boss?: boolean }
    ): void {
        const goal = this.goalMap.get(goalId);
        if (!goal || goal.type !== type) return;
        if (goal.type === 'kill_quota' && tags?.elite) return; // 精英不计入普通击杀

        const previous = this.current![progressKey];
        const next = Math.min(goal.targetValue, previous + amount);
        if (next !== previous) {
            this.current![progressKey] = next;
            this.emitStageEvent('stage_goal_progress', {
                stageIndex: this.current!.stageIndex,
                goalId,
                progressKey,
                previous,
                current: next,
                target: goal.targetValue,
            });
        }

        if (next >= goal.targetValue) {
            this.tryCompleteStage();
        }
    }

    private tryCompleteStage(): void {
        if (!this.current || this.current.status !== 'active') return;
        const mainGoal = this.goalMap.get(this.current.mainGoalId);
        if (mainGoal && this.current.mainGoalProgress < mainGoal.targetValue) return;
        // 可选目标不阻塞完成
        this.current.status = 'completed';
        this.emitStageEvent('stage_goal_complete', {
            stageIndex: this.current.stageIndex,
            mainGoalId: this.current.mainGoalId,
            optionalGoalId: this.current.optionalGoalId,
        });
        this.enqueueRewardModal();
    }

    private settleStage(effectiveTimeMs: number): void {
        if (!this.current || this.pendingSettle) return;
        this.pendingSettle = true;

        const mainGoal = this.goalMap.get(this.current.mainGoalId);
        const wasCompleted = this.current.status === 'completed';

        if (!wasCompleted) {
            this.current.status = 'expired';
            this.emitStageEvent('stage_goal_expire', {
                stageIndex: this.current.stageIndex,
                mainGoalId: this.current.mainGoalId,
                mainGoalProgress: this.current.mainGoalProgress,
                target: mainGoal?.targetValue,
            });
        }

        // 自动领取奖励（若完成）
        if (wasCompleted && !this.current.rewardClaimed) {
            this.claimReward(effectiveTimeMs);
        }

        // 进入下一阶段
        this.advanceStage(effectiveTimeMs);
        this.pendingSettle = false;
    }

    private advanceStage(effectiveTimeMs: number): void {
        const index = this.nextStageIndex++;
        const startMs = effectiveTimeMs;
        const endMs = startMs + this.stageDurationMs;
        const mainGoal = this.drawGoal(startMs, endMs, false);
        const optionalGoal = this.drawGoal(startMs, endMs, true);

        this.current = {
            stageIndex: index,
            startEffectiveTime: startMs,
            endEffectiveTime: endMs,
            mainGoalId: mainGoal?.id ?? 'survive_timer_default',
            optionalGoalId: optionalGoal?.id,
            mainGoalProgress: 0,
            optionalGoalProgress: 0,
            status: 'active',
            rewardClaimed: false,
        };

        this.emitStageEvent('stage_goal_start', {
            stageIndex: index,
            startEffectiveTime: startMs,
            endEffectiveTime: endMs,
            mainGoalId: this.current.mainGoalId,
            optionalGoalId: this.current.optionalGoalId,
        });
    }

    private drawGoal(startMs: number, endMs: number, optional: boolean): StageGoalConfig | null {
        const effectiveStartSec = startMs / 1000;
        const effectiveEndSec = endMs / 1000;
        const candidates: StageGoalConfig[] = [];
        const weights: number[] = [];

        for (const goal of this.goalMap.values()) {
            if (!goal.difficultyMask.includes(this.config.difficulty)) continue;
            if (goal.minSurvivalSeconds > effectiveEndSec) continue;
            if (goal.maxSurvivalSeconds !== undefined && goal.maxSurvivalSeconds < effectiveStartSec) continue;
            if (optional && goal.requiresBoss) continue; // 可选目标不选强依赖 Boss 的
            if (optional && goal.requiresEvent) continue;
            if (optional && goal.requiresFusionPath) continue;
            if (this.current?.mainGoalId === goal.id || this.current?.optionalGoalId === goal.id) continue;
            candidates.push(goal);
            weights.push(goal.weight);
        }

        if (candidates.length === 0) return null;
        return this.rng.pickWeighted(candidates, weights);
    }

    private buildRewards(rewardCfg: StageRewardConfig): Array<{ currencyId: 'dust' | 'voucher' | 'fireflyCrystal' | 'xp' | 'shield'; amount: number }> {
        const base = rewardCfg.rewards.map((r) => ({ currencyId: r.currencyId, amount: r.amount }));
        const bonus = rewardCfg.bonusByDifficulty?.[this.config.difficulty] ?? [];
        return [...base, ...bonus.map((r) => ({ currencyId: r.currencyId, amount: r.amount }))];
    }

    private enqueueRewardModal(): void {
        if (!this.current) return;
        const modal: ModalRequest = {
            eventId: 'stage-reward-' + this.current.stageIndex,
            modalType: 'stage_reward',
            priority: this.config.modalPriority,
            createdAtEffectiveMs: this.current.endEffectiveTime,
            expireAtEffectiveMs: this.current.endEffectiveTime + this.rewardModalTimeoutMs,
            payload: {
                stageIndex: this.current.stageIndex,
                mainGoalId: this.current.mainGoalId,
                optionalGoalId: this.current.optionalGoalId,
                rewardId: this.goalMap.get(this.current.mainGoalId)?.rewardId,
            },
        };
        this.bus.emit({
            eventId: 'modal-enqueue-' + modal.eventId,
            runId: '',
            effectiveTimeMs: this.current.endEffectiveTime,
            sourceId: 'StageController',
            type: 'modal_enqueue',
            payload: modal,
        });
    }

    private emitStageEvent(type: string, payload: Record<string, unknown>): void {
        this.bus.emit({
            eventId: type + '-' + (this.current?.stageIndex ?? 0) + '-' + Date.now(),
            runId: '',
            effectiveTimeMs: this.current?.endEffectiveTime ?? 0,
            sourceId: 'StageController',
            type,
            payload,
        });
    }
}
