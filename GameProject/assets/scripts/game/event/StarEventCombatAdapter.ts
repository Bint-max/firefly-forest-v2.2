import { CombatStatService } from '../../framework/CombatStatService';
import { EventBus } from '../../framework/EventBus';
import { DomainEvent, ModalRequest } from '../../framework/types';
import { StarEventConfig } from '../../framework/config/ConfigLoader';
import { EnemySystem } from '../enemy/EnemySystem';
import { PlayerController } from '../player/PlayerController';
import { SkillSystem } from '../skill/SkillSystem';
import { SkillCard } from '../skill/SkillCardPool';
import { ModalController } from '../ui/ModalController';

export interface StarEventCombatAdapterDependencies {
    enemySystem: EnemySystem;
    playerController: PlayerController;
    stats: CombatStatService;
    modal: ModalController;
    skills: SkillSystem;
}

export interface StarEventCombatAdapterConfig {
    chestPriority?: number;
    chestTimeoutMs?: number;
    meteorDamage?: number;
}

interface MeteorRuntime {
    uid: number;
    warningAtMs: number;
    impactAtMs: number;
    x: number;
    y: number;
    radius: number;
}

interface ActiveEventRuntime {
    eventId: string;
    instanceId: string;
    startMs: number;
    endMs: number;
    started: boolean;
    nextPeriodicMs?: number;
    sourceId: string;
    meteors: MeteorRuntime[];
}

/**
 * 星象事件与现有战斗系统之间的薄适配层。
 * 事件控制器只负责时序，本类负责效果登记、实体生成、伤害和宝箱交互。
 */
export class StarEventCombatAdapter {
    private readonly eventConfigs: ReadonlyMap<string, StarEventConfig['events'][number]>;
    private readonly adapterConfig: Required<StarEventCombatAdapterConfig>;
    private readonly activeEvents = new Map<string, ActiveEventRuntime>();
    private readonly consumedChestInstances = new Set<string>();
    private unsubscribe: (() => void) | null = null;
    private stopped = false;
    private meteorSequence = 0;

    constructor(
        private readonly bus: EventBus,
        private readonly deps: StarEventCombatAdapterDependencies,
        config: StarEventConfig,
        adapterConfig: StarEventCombatAdapterConfig = {},
    ) {
        this.eventConfigs = new Map(config.events.map((event) => [event.id, event]));
        this.adapterConfig = {
            chestPriority: adapterConfig.chestPriority ?? 70,
            chestTimeoutMs: adapterConfig.chestTimeoutMs ?? 15000,
            meteorDamage: adapterConfig.meteorDamage ?? 20,
        };
        this.start();
    }

    /** 开始监听，重复调用不会重复注册。 */
    start(): void {
        if (this.unsubscribe) return;
        this.stopped = false;
        this.unsubscribe = this.bus.on('*', (event) => this.handleEvent(event));
    }

    /** 停止监听并清理当前事件效果。 */
    stop(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
        this.cleanupAll();
        this.stopped = true;
    }

    destroy(): void {
        this.stop();
    }

    /**
     * 重置适配层状态并重新开启监听（用于连续多局重开）。
     */
    reset(): void {
        this.cleanupAll();
        this.consumedChestInstances.clear();
        this.meteorSequence = 0;
        this.stopped = false;
        this.start();
    }

    /**
     * 推进周期效果。调用方传入运行时有效时间，适配层不创建独立时钟。
     */
    update(effectiveTimeMs: number): void {
        if (this.stopped || !Number.isFinite(effectiveTimeMs)) return;
        for (const runtime of this.activeEvents.values()) {
            if (!runtime.started || effectiveTimeMs < runtime.startMs || effectiveTimeMs >= runtime.endMs) continue;
            const cfg = this.eventConfigs.get(runtime.eventId);
            if (!cfg) continue;

            if (runtime.eventId === 'firefly_bounty') this.updateFirefly(runtime, cfg, effectiveTimeMs);
            if (runtime.eventId === 'moon_meteor') this.updateMeteors(runtime, cfg, effectiveTimeMs);
        }
    }

    /** 提交当前星潮宝箱中展示的候选卡。 */
    submitChestCard(card: SkillCard, eventId?: string): boolean {
        const current = this.deps.modal.getCurrent();
        if (!current || current.modalType !== 'chest') return false;
        if (eventId !== undefined && current.eventId !== eventId) return false;

        const payload = current.payload as { cards?: SkillCard[]; instanceId?: string } | undefined;
        const offered = payload?.cards?.find((candidate) => this.sameCard(candidate, card));
        if (!offered || !payload?.instanceId || this.consumedChestInstances.has(payload.instanceId)) return false;
        if (!this.deps.skills.submitCard(offered)) return false;

        this.consumedChestInstances.add(payload.instanceId);
        this.deps.modal.closeModal(current.eventId, 0);
        return true;
    }

    private handleEvent(event: DomainEvent): void {
        if (this.stopped) return;
        if (event.type === 'player_died') {
            this.cleanupAll();
            this.stopped = true;
            return;
        }

        if (event.type === 'event_warning') {
            this.handleWarning(event);
            return;
        }
        if (event.type === 'event_start') {
            this.handleStart(event);
            return;
        }
        if (event.type === 'event_end') {
            this.handleEnd(event);
            return;
        }
        if (event.type === 'event_completed') {
            this.handleCompleted(event);
        }
    }

    private handleWarning(event: DomainEvent): void {
        const payload = event.payload as {
            eventId?: string;
            instanceId?: string;
            eventStartMs?: number;
            eventEndMs?: number;
        } | undefined;
        const eventId = payload?.eventId;
        const instanceId = payload?.instanceId;
        if (!eventId || !instanceId || this.activeEvents.has(instanceId)) return;

        this.activeEvents.set(instanceId, {
            eventId,
            instanceId,
            startMs: payload.eventStartMs ?? event.effectiveTimeMs,
            endMs: payload.eventEndMs ?? event.effectiveTimeMs,
            started: false,
            sourceId: instanceId,
            meteors: [],
        });
    }

    private handleStart(event: DomainEvent): void {
        const payload = event.payload as {
            eventId?: string;
            instanceId?: string;
            eventStartMs?: number;
            eventEndMs?: number;
        } | undefined;
        const eventId = payload?.eventId;
        const instanceId = payload?.instanceId;
        if (!eventId || !instanceId) return;

        let runtime = this.activeEvents.get(instanceId);
        if (!runtime) {
            runtime = {
                eventId,
                instanceId,
                startMs: payload.eventStartMs ?? event.effectiveTimeMs,
                endMs: payload.eventEndMs ?? event.effectiveTimeMs,
                started: false,
                sourceId: instanceId,
                meteors: [],
            };
            this.activeEvents.set(instanceId, runtime);
        }
        if (runtime.started) return;

        runtime.started = true;
        runtime.startMs = payload.eventStartMs ?? runtime.startMs;
        runtime.endMs = payload.eventEndMs ?? runtime.endMs;
        const cfg = this.eventConfigs.get(eventId);
        if (!cfg) return;

        switch (eventId) {
            case 'firefly_bounty':
                this.deps.enemySystem.setXpMultiplier(runtime.sourceId, this.numberParam(cfg, 'xpMultiplier', 1.5));
                runtime.nextPeriodicMs = runtime.startMs + this.intervalMs(cfg, 'extraXpInterval', 2);
                break;
            case 'twin_hunt':
                this.deps.enemySystem.spawnEventEnemies(
                    this.stringParam(cfg, 'eliteConfigId', 'brute'),
                    this.numberParam(cfg, 'eliteCount', 2),
                    this.deps.playerController.getPosition().x,
                    this.deps.playerController.getPosition().y,
                    true,
                    runtime.sourceId,
                );
                break;
            case 'frost_storm':
                this.deps.stats.addContribution({
                    sourceId: runtime.sourceId,
                    stat: 'moveSpeed',
                    operation: 'multiply',
                    value: this.numberParam(cfg, 'moveSpeedMultiplier', 0.9),
                    expiresAtEffectiveMs: runtime.endMs,
                });
                break;
            case 'moon_meteor':
                runtime.nextPeriodicMs = runtime.startMs + this.intervalMs(cfg, 'meteorInterval', 2);
                break;
            case 'star_tide_assault':
                this.deps.enemySystem.setSpawnRateMultiplier(runtime.sourceId, this.numberParam(cfg, 'spawnRateMultiplier', 1.25));
                this.deps.enemySystem.spawnEventEnemies(
                    this.stringParam(cfg, 'rusherConfigId', 'runner'),
                    this.numberParam(cfg, 'rusherCount', 4),
                    this.deps.playerController.getPosition().x,
                    this.deps.playerController.getPosition().y,
                    false,
                    runtime.sourceId,
                );
                this.deps.enemySystem.spawnXpNearPlayer(
                    this.deps.playerController.getPosition().x,
                    this.deps.playerController.getPosition().y,
                    this.numberParam(cfg, 'extraXpValue', 4),
                    runtime.sourceId,
                );
                break;
        }
    }

    private handleEnd(event: DomainEvent): void {
        const payload = event.payload as { instanceId?: string } | undefined;
        const instanceId = payload?.instanceId;
        if (!instanceId) return;
        const runtime = this.activeEvents.get(instanceId);
        if (!runtime) return;
        this.cleanupRuntime(runtime);
        this.activeEvents.delete(instanceId);
    }

    private handleCompleted(event: DomainEvent): void {
        const payload = event.payload as { eventId?: string; instanceId?: string } | undefined;
        if (payload?.eventId !== 'star_tide_assault' || !payload.instanceId) return;
        this.requestChest(payload.instanceId, event.effectiveTimeMs);
    }

    private updateFirefly(runtime: ActiveEventRuntime, cfg: StarEventConfig['events'][number], nowMs: number): void {
        const intervalMs = this.intervalMs(cfg, 'extraXpInterval', 2);
        while (runtime.nextPeriodicMs !== undefined && nowMs >= runtime.nextPeriodicMs && runtime.nextPeriodicMs < runtime.endMs) {
            const player = this.deps.playerController.getPosition();
            this.deps.enemySystem.spawnXpNearPlayer(
                player.x,
                player.y,
                this.numberParam(cfg, 'extraXpValue', 1),
                runtime.sourceId,
            );
            runtime.nextPeriodicMs += intervalMs;
        }
    }

    private updateMeteors(runtime: ActiveEventRuntime, cfg: StarEventConfig['events'][number], nowMs: number): void {
        const intervalMs = this.intervalMs(cfg, 'meteorInterval', 2);
        const warningMs = this.intervalMs(cfg, 'warningSeconds', 0.9);
        const maxMeteors = Math.max(1, Math.floor(this.numberParam(cfg, 'maxMeteors', 3)));

        const meteorRadius = Math.max(24, this.numberParam(cfg, 'meteorRadius', 56));
        while (
            runtime.nextPeriodicMs !== undefined
            && nowMs >= runtime.nextPeriodicMs
            && runtime.nextPeriodicMs < runtime.endMs
            && runtime.meteors.length < maxMeteors
        ) {
            const warningAtMs = Math.max(runtime.nextPeriodicMs, nowMs);
            const targetPos = this.deps.playerController.getPosition();
            const meteor: MeteorRuntime = {
                uid: 900000 + (++this.meteorSequence),
                warningAtMs,
                impactAtMs: warningAtMs + warningMs,
                x: targetPos.x,
                y: targetPos.y,
                radius: meteorRadius,
            };
            runtime.meteors.push(meteor);
            this.bus.emit({
                eventId: `meteor-warning-${runtime.instanceId}-${meteor.uid}`,
                runId: '',
                effectiveTimeMs: nowMs,
                sourceId: 'StarEventCombatAdapter',
                type: 'meteor_warning',
                payload: {
                    instanceId: runtime.instanceId,
                    meteorUid: meteor.uid,
                    warningAtMs,
                    impactAtMs: meteor.impactAtMs,
                    x: meteor.x,
                    y: meteor.y,
                    radius: meteor.radius,
                },
            });
            runtime.nextPeriodicMs += intervalMs;
        }

        for (let i = runtime.meteors.length - 1; i >= 0; i--) {
            const meteor = runtime.meteors[i];
            if (nowMs < meteor.impactAtMs) continue;
            const p = this.deps.playerController.getPosition();
            const dx = p.x - meteor.x;
            const dy = p.y - meteor.y;
            const hitDistance = meteor.radius + this.deps.playerController.getRadius();
            const hit = dx * dx + dy * dy <= hitDistance * hitDistance;
            if (hit) {
                this.deps.playerController.takeDamage(this.adapterConfig.meteorDamage, meteor.uid);
            }
            this.bus.emit({
                eventId: `meteor-impact-${runtime.instanceId}-${meteor.uid}`,
                runId: '',
                effectiveTimeMs: nowMs,
                sourceId: 'StarEventCombatAdapter',
                type: 'meteor_impact',
                payload: {
                    instanceId: runtime.instanceId,
                    meteorUid: meteor.uid,
                    damage: hit ? this.adapterConfig.meteorDamage : 0,
                    hit,
                    x: meteor.x,
                    y: meteor.y,
                    radius: meteor.radius,
                },
            });
            runtime.meteors.splice(i, 1);
        }
    }

    private requestChest(instanceId: string, nowMs: number): void {
        if (this.consumedChestInstances.has(instanceId)) return;
        const cards = this.uniqueCards(this.deps.skills.drawCards());
        if (cards.length === 0) return;
        const request: ModalRequest = {
            eventId: `star-chest-${instanceId}`,
            modalType: 'chest',
            priority: this.adapterConfig.chestPriority,
            createdAtEffectiveMs: nowMs,
            expireAtEffectiveMs: nowMs + this.adapterConfig.chestTimeoutMs,
            payload: { instanceId, cards, source: 'star_tide_assault' },
        };
        const result = this.deps.modal.requestModal(request, nowMs);
        if (result === 'duplicate') this.consumedChestInstances.add(instanceId);
    }

    private cleanupRuntime(runtime: ActiveEventRuntime): void {
        this.deps.enemySystem.removeEventEnemies(runtime.sourceId);
        this.deps.enemySystem.removeXpMultiplier(runtime.sourceId);
        this.deps.enemySystem.removeSpawnRateMultiplier(runtime.sourceId);
        this.deps.stats.removeSource(runtime.sourceId);
        runtime.meteors.length = 0;
    }

    private cleanupAll(): void {
        for (const runtime of this.activeEvents.values()) this.cleanupRuntime(runtime);
        this.activeEvents.clear();
    }

    private uniqueCards(cards: SkillCard[]): SkillCard[] {
        const seen = new Set<string>();
        return cards.filter((card) => {
            if (seen.has(card.id)) return false;
            seen.add(card.id);
            return true;
        });
    }

    private sameCard(left: SkillCard, right: SkillCard): boolean {
        return left.id === right.id
            && left.type === right.type
            && left.skillId === right.skillId
            && left.fusionId === right.fusionId
            && left.levelAfter === right.levelAfter;
    }

    private numberParam(cfg: StarEventConfig['events'][number], key: string, fallback: number): number {
        const value = cfg.params?.[key];
        return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    }

    private stringParam(cfg: StarEventConfig['events'][number], key: string, fallback: string): string {
        const value = cfg.params?.[key];
        return typeof value === 'string' && value.length > 0 ? value : fallback;
    }

    private intervalMs(cfg: StarEventConfig['events'][number], key: string, fallbackSeconds: number): number {
        return Math.max(1, this.numberParam(cfg, key, fallbackSeconds) * 1000);
    }
}

