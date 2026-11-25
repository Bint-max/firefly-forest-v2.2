import { EventBus } from '../../framework/EventBus';
import { SeededRandom } from '../../framework/SeededRandom';
import { DomainEvent, ModalRequest, PauseReason } from '../../framework/types';
import { StarEventConfig } from '../../framework/config/ConfigLoader';

export type StarEventPhase = 'idle' | 'charging' | 'warning' | 'running' | 'cooldown';

export interface StarEventRuntimeState {
    phase: StarEventPhase;
    charge: number;
    /** 超出触发阈值的额外充能 */
    overcharge: number;
    /** 当前/待触发事件 ID */
    eventId?: string;
    /** 事件开始有效时间 */
    eventStartMs?: number;
    /** 事件结束有效时间 */
    eventEndMs?: number;
    /** 冷却结束时间 */
    cooldownEndMs?: number;
    /** 待触发队列（当模态冲突时） */
    pendingEventId?: string;
    pendingTriggerMs?: number;
}

export interface StarEventControllerConfig {
    /** 预警时间（秒） */
    warningSeconds: number;
    /** 模态优先级 */
    modalPriority: number;
    /** 待触发事件最大保留时间（秒），超过后取消或重新抽取 */
    pendingMaxHoldSeconds: number;
    /** 事件选择 UI 是否冻结时间 */
    selectionFreezesTime: boolean;
}

/**
 * 星象事件控制器。
 * - 统一处理所有充能来源。
 * - 06:00 后才开始按秒充能，解决萤火丰饶 05:00 冲突。
 * - Boss、升级、商店、事件选择期间冻结充能。
 * - 触发后进入预警，然后事件开始；结束后进入冷却。
 * - 与模态冲突时进入待触发队列，超期后重新抽取或取消。
 */
export class StarEventController {
    private state: StarEventRuntimeState;
    private readonly rules: StarEventConfig['chargeRules'];
    private readonly events: StarEventConfig['events'];
    private readonly warningMs: number;
    private readonly pendingMaxHoldMs: number;
    private frozenReasons = new Set<PauseReason>();
    private activeModals = new Map<string, PauseReason>();
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly bus: EventBus,
        private readonly rng: SeededRandom,
        private readonly cfg: StarEventConfig,
        private readonly config: StarEventControllerConfig
    ) {
        this.rules = cfg.chargeRules;
        this.events = cfg.events.filter((e) => e.enabled);
        this.warningMs = config.warningSeconds * 1000;
        this.pendingMaxHoldMs = (config.pendingMaxHoldSeconds ?? 30) * 1000;
        this.state = {
            phase: 'idle',
            charge: 0,
            overcharge: 0,
        };
    }

    /**
     * 重置控制器。
     */
    reset(): void {
        this.state = { phase: 'idle', charge: 0, overcharge: 0 };
        this.frozenReasons.clear();
        this.activeModals.clear();
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 开始监听事件。
     */
    start(): void {
        this.reset();
        this.bindEvents();
    }

    /**
     * 每帧更新。
     * @param effectiveTimeMs 当前有效时间（毫秒）
     * @param dtMs 本帧有效推进时间（毫秒）
     */
    update(effectiveTimeMs: number, dtMs: number): void {
        if (this.isFrozen()) return;

        // 生存充能（仅 06:00 后）
        const chargeStartMs = this.rules.survivalChargeStartSeconds * 1000;
        if (effectiveTimeMs >= chargeStartMs) {
            const previous = this.state.charge;
            this.addCharge(this.rules.survivalChargePerSecond * (dtMs / 1000), effectiveTimeMs);
        }

        this.checkTrigger(effectiveTimeMs);
        this.checkPendingExpiry(effectiveTimeMs);
        this.checkEventEnd(effectiveTimeMs);
        this.checkCooldownEnd(effectiveTimeMs);
    }

    /**
     * 手动添加充能。
     */
    addCharge(amount: number, effectiveTimeMs: number): void {
        if (this.state.phase === 'cooldown') return;
        if (this.state.phase === 'running') return;

        const total = this.state.charge + this.state.overcharge + amount;
        const threshold = this.rules.triggerThreshold;
        if (total > threshold) {
            this.state.charge = threshold;
            this.state.overcharge = Math.min(this.rules.overchargeCap, total - threshold);
        } else {
            this.state.charge = total;
            this.state.overcharge = 0;
        }
    }

    /**
     * 冻结充能（Boss/升级/商店/事件选择等）。
     */
    freeze(reason: PauseReason): void {
        this.frozenReasons.add(reason);
    }

    /**
     * 解除冻结。
     */
    unfreeze(reason: PauseReason): void {
        this.frozenReasons.delete(reason);
    }

    /**
     * 获取当前状态副本。
     */
    getState(): StarEventRuntimeState {
        return { ...this.state };
    }

    /**
     * 获取当前事件配置（若事件进行中）。
     */
    getActiveEventConfig(): StarEventConfig['events'][0] | undefined {
        if (!this.state.eventId) return undefined;
        return this.events.find((e) => e.id === this.state.eventId);
    }

    /**
     * 外部调用：事件完成（例如玩家完成事件挑战）。
     */
    completeEvent(effectiveTimeMs: number): void {
        if (this.state.phase !== 'running' || !this.state.eventId) return;
        this.emitEvent('event_completed', { eventId: this.state.eventId });
        this.endEvent(effectiveTimeMs);
    }

    private bindEvents(): void {
        const handler = (event: DomainEvent) => this.handleEvent(event);
        this.unsubscribe = this.bus.on('*', handler);
    }

    private handleEvent(event: DomainEvent): void {
        if (event.type === 'modal_opened') {
            const payload = event.payload as { modalType?: string; eventId?: string } | undefined;
            const modalType = payload?.modalType;
            let reason: PauseReason = 'modal';
            if (modalType === 'levelup') reason = 'levelup';
            else if (modalType === 'shop') reason = 'shop';
            else if (modalType === 'chest' || modalType === 'boss_reward' || modalType === 'event_selection') reason = 'modal';

            const modalId = event.eventId || payload?.eventId || `modal_${Date.now()}`;
            this.activeModals.set(modalId, reason);
            this.freeze(reason);
            return;
        }

        if (event.type === 'modal_closed') {
            const payload = event.payload as { modalType?: string; eventId?: string } | undefined;
            const modalId = event.eventId || payload?.eventId;
            if (modalId && this.activeModals.has(modalId)) {
                const reason = this.activeModals.get(modalId)!;
                this.activeModals.delete(modalId);
                const remainingReasons = Array.from(this.activeModals.values());
                if (!remainingReasons.includes(reason)) {
                    this.unfreeze(reason);
                }
            } else if (payload?.modalType) {
                if (payload.modalType === 'levelup') this.unfreeze('levelup');
                else if (payload.modalType === 'shop') this.unfreeze('shop');
                else this.unfreeze('modal');
            }
            return;
        }

        if (this.isFrozen()) return;

        switch (event.type) {
            case 'enemy_killed': {
                const payload = event.payload as { elite?: boolean; boss?: boolean } | undefined;
                if (payload?.boss) {
                    this.addCharge(this.rules.bossKill, event.effectiveTimeMs);
                } else if (payload?.elite) {
                    this.addCharge(this.rules.eliteKill, event.effectiveTimeMs);
                } else {
                    this.addCharge(this.rules.normalKill, event.effectiveTimeMs);
                }
                break;
            }
            case 'player_leveled_up': {
                this.addCharge(this.rules.playerLevelUp, event.effectiveTimeMs);
                break;
            }
            case 'fusion_created': {
                this.addCharge(this.rules.fusionCreated, event.effectiveTimeMs);
                break;
            }
        }
    }

    private checkTrigger(effectiveTimeMs: number): void {
        if (this.state.phase !== 'idle' && this.state.phase !== 'charging') return;
        if (this.state.charge < this.rules.triggerThreshold) return;

        const eventId = this.pickLegalEvent(effectiveTimeMs);
        if (!eventId) {
            // 没有合法事件时保留充能，但不触发
            return;
        }

        this.state.charge -= this.rules.triggerThreshold;
        this.state.phase = 'warning';
        this.state.eventId = eventId;
        this.state.eventStartMs = effectiveTimeMs + this.warningMs;
        this.state.eventEndMs = effectiveTimeMs + this.warningMs + this.getEventDuration(eventId) * 1000;

        this.emitEvent('event_warning', {
            eventId,
            warningEndMs: this.state.eventStartMs,
            eventEndMs: this.state.eventEndMs,
        });

        // 若存在冲突模态，进入待触发队列
        const modalOpen = this.isAnyModalOpen();
        if (modalOpen) {
            this.state.pendingEventId = eventId;
            this.state.pendingTriggerMs = effectiveTimeMs;
            this.state.phase = 'idle';
        }
    }

    private checkPendingExpiry(effectiveTimeMs: number): void {
        if (!this.state.pendingEventId || !this.state.pendingTriggerMs) return;
        if (effectiveTimeMs - this.state.pendingTriggerMs > this.pendingMaxHoldMs) {
            // 超期：重新抽取或取消
            const replacement = this.pickLegalEvent(effectiveTimeMs);
            if (replacement && replacement !== this.state.pendingEventId) {
                this.state.pendingEventId = replacement;
                this.state.pendingTriggerMs = effectiveTimeMs;
            } else {
                this.state.pendingEventId = undefined;
                this.state.pendingTriggerMs = undefined;
            }
        }
    }

    private checkEventEnd(effectiveTimeMs: number): void {
        if (this.state.phase !== 'running') return;
        if (this.state.eventEndMs !== undefined && effectiveTimeMs >= this.state.eventEndMs) {
            this.endEvent(effectiveTimeMs);
        }
    }

    private checkCooldownEnd(effectiveTimeMs: number): void {
        if (this.state.phase !== 'cooldown') return;
        if (this.state.cooldownEndMs !== undefined && effectiveTimeMs >= this.state.cooldownEndMs) {
            this.state.phase = 'idle';
            this.state.cooldownEndMs = undefined;
        }
    }

    private endEvent(effectiveTimeMs: number): void {
        const eventId = this.state.eventId;
        this.state.phase = 'cooldown';
        this.state.cooldownEndMs = effectiveTimeMs + this.rules.cooldownSeconds * 1000;
        this.state.eventId = undefined;
        this.state.eventStartMs = undefined;
        this.state.eventEndMs = undefined;
        this.state.pendingEventId = undefined;
        this.state.pendingTriggerMs = undefined;
        this.emitEvent('event_end', { eventId, cooldownEndMs: this.state.cooldownEndMs });
    }

    private pickLegalEvent(effectiveTimeMs: number): string | null {
        const sec = effectiveTimeMs / 1000;
        const candidates = this.events.filter((e) => sec >= e.minStartSeconds);
        if (candidates.length === 0) return null;
        const weights = candidates.map((e) => e.weight);
        return this.rng.pickWeighted(candidates.map((e) => e.id), weights);
    }

    private getEventDuration(eventId: string): number {
        return this.events.find((e) => e.id === eventId)?.durationSeconds ?? 30;
    }

    private isFrozen(): boolean {
        return this.frozenReasons.size > 0;
    }

    private isAnyModalOpen(): boolean {
        // 简单实现：通过 frozenReasons 推断模态状态
        return this.frozenReasons.size > 0;
    }

    private emitEvent(type: string, payload: Record<string, unknown>): void {
        this.bus.emit({
            eventId: type + '-' + Date.now(),
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'StarEventController',
            type,
            payload,
        });
    }
}
