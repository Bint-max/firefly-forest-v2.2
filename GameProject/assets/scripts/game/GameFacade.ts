import { GameRuntime } from '../framework/GameRuntime';
import { DifficultyId, DomainEvent } from '../framework/types';
import {
    BestiaryConfig,
    DifficultyEntry,
    EnemyEntry,
    PlayerConfig,
    ShopConfig,
    SpawnThemeEntry,
    StageGoalConfig,
    StageRewardConfig,
    StarEventConfig,
    XpCurveConfig,
} from '../framework/config/ConfigLoader';
import { PlayerController } from './player/PlayerController';
import { EnemySystem, EnemySystemConfig } from './enemy/EnemySystem';
import { BossSystem } from './boss/BossSystem';
import { DamageSystem } from './combat/DamageSystem';
import { ProjectileSystem } from './combat/ProjectileSystem';
import { SkillBehaviorExecutor } from './combat/SkillBehaviorExecutor';
import { SkillSystem, SkillSystemConfig } from './skill/SkillSystem';
import { XpSystem } from './progression/XpSystem';
import { BlessingController } from './progression/BlessingController';
import { BestiaryController } from './progression/BestiaryController';
import { StageController } from './stage/StageController';
import { StarEventController } from './event/StarEventController';
import { StarEventCombatAdapter } from './event/StarEventCombatAdapter';
import { ShopController } from './shop/ShopController';
import { SaveService } from './save/SaveService';
import { ModalController } from './ui/ModalController';
import { UINavigationController } from './ui/UINavigationController';
import { BattleHUDModel, BattleHUDSnapshot } from './ui/BattleHUDModel';
import {
    LevelUpModalViewModel,
    FusionModalViewModel,
    ShopModalViewModel,
    PauseModalViewModel,
    ResultModalViewModel,
} from './ui/ModalViewModels';
import { UIRenderBridge } from './ui/GameUIRenderer';
import { SkillCard } from './skill/SkillCardPool';

export interface GameFacadeConfig {
    seed?: number;
    playerConfig: PlayerConfig;
    difficulty: DifficultyEntry;
    /** 完整三档难度配置，用于在 startRun(difficultyId) 时按所选难度切换倍率 */
    difficulties?: Partial<Record<DifficultyId, DifficultyEntry>>;
    enemyConfig: EnemySystemConfig;
    enemyEntries: Record<string, EnemyEntry>;
    spawnThemes: SpawnThemeEntry[];
    skillConfig: Omit<SkillSystemConfig, 'seed'>;
    xpCurve: XpCurveConfig;
    /** 可选完整业务系统配置（生产环境由 JSON 配置全量注入） */
    stageGoals?: StageGoalConfig[];
    stageRewards?: Record<string, StageRewardConfig>;
    starEventConfig?: StarEventConfig;
    shopConfig?: ShopConfig;
    bestiaryEntries?: BestiaryConfig[];
    /** Boss 自动刷新间隔（秒），默认 300 */
    bossIntervalSeconds?: number;
    /** 阶段周期时长（秒），默认 300 */
    stageDurationSeconds?: number;
}

/**
 * 《萤火软糖森林 V2.2》全系统统一总装入口（GameFacade / GameEntry）。
 *
 * 完整串联：
 * - 框架层：GameRuntime (EventBus / RunClock / GameFlow / ModalQueue / CombatStatService / RewardTransaction / RNG)
 * - 战斗层：PlayerController / EnemySystem / BossSystem(定时调度) / DamageSystem / ProjectileSystem / SkillBehaviorExecutor
 * - 规则层：SkillSystem / XpSystem / StageController / StarEventController + StarEventCombatAdapter / ShopController
 * - 成长层：BlessingController(开局生效) / BestiaryController(事件解锁) / SaveService
 * - 表现层：ModalController / UINavigationController / BattleHUDModel / 全套 ModalViewModels / UIRenderBridge
 */
export class GameFacade {
    readonly runtime: GameRuntime;
    readonly modals: ModalController;
    readonly navigation: UINavigationController;
    readonly hud = new BattleHUDModel();
    readonly renderBridge = new UIRenderBridge();

    // 弹窗视图模型
    readonly levelUpModal = new LevelUpModalViewModel();
    readonly fusionModal = new FusionModalViewModel();
    readonly shopModal = new ShopModalViewModel();
    readonly pauseModal = new PauseModalViewModel();
    readonly resultModal = new ResultModalViewModel();

    // 玩法子系统
    readonly player: PlayerController;
    enemies: EnemySystem;
    bosses: BossSystem;
    readonly damage: DamageSystem;
    readonly skills: SkillSystem;
    projectiles: ProjectileSystem;
    behaviors: SkillBehaviorExecutor;
    readonly xp: XpSystem;

    // 完整 V2.2 业务控制器（按配置自动装配）
    stage: StageController | null = null;
    starEvent: StarEventController | null = null;
    starEventAdapter: StarEventCombatAdapter | null = null;
    shop: ShopController | null = null;
    bestiary: BestiaryController | null = null;

    private blessingController: BlessingController | null = null;
    private activeDifficulty: DifficultyEntry;
    private bossIntervalMs: number;
    private nextBossAtMs: number;
    private bossRound = 0;

    private runCounter = 0;
    private currentRunId = '';
    private kills = 0;
    private stardust = 0;
    private hudSyncAccumMs = 0;
    private destroyed = false;
    private unsubscribers: Array<() => void> = [];

    constructor(
        private readonly config: GameFacadeConfig,
        private readonly save: SaveService
    ) {
        const seed = config.seed ?? 1024;
        this.activeDifficulty = config.difficulty;
        this.bossIntervalMs = Math.max(30, config.bossIntervalSeconds ?? 240) * 1000;
        this.nextBossAtMs = this.bossIntervalMs;

        this.runtime = new GameRuntime(seed);
        this.runtime.setBaseStats({
            maxHp: config.playerConfig.baseHp,
            moveSpeed: config.playerConfig.baseMoveSpeed,
            attackRadius: config.playerConfig.baseAttackRadius,
            pickupRadius: config.playerConfig.basePickupRadius,
        });

        this.modals = new ModalController(this.runtime.bus, this.runtime.modals);
        this.navigation = new UINavigationController(this.runtime.bus, this.modals);

        this.player = new PlayerController(this.runtime.bus, this.runtime.stats, config.playerConfig);
        this.damage = new DamageSystem(this.runtime.bus);
        this.skills = new SkillSystem(
            { ...config.skillConfig, seed },
            this.runtime.bus,
            this.runtime.stats
        );
        this.enemies = this.createEnemySystem(this.activeDifficulty);
        this.bosses = this.createBossSystem(this.activeDifficulty);
        this.projectiles = new ProjectileSystem(
            this.skills,
            this.enemies,
            this.damage,
            this.runtime.rng,
            this.runtime.bus
        );
        this.behaviors = new SkillBehaviorExecutor(
            this.skills,
            this.enemies,
            this.runtime.stats,
            this.runtime.bus,
            this.bosses
        );
        this.xp = new XpSystem(this.runtime.bus, this.modals, this.skills, {
            curve: config.xpCurve,
        });

        this.initOptionalSubsystems();
        this.bindCoreLinks();
    }

    /**
     * 挂载森林祝福控制器，保证每次开局自动将已购永久祝福应用到属性服务。
     */
    attachBlessingController(controller: BlessingController): void {
        this.blessingController = controller;
    }

    /**
     * 开始一局全新生存（支持动态切换难度、应用森林祝福、重置全部子系统）。
     */
    startRun(difficulty: DifficultyId = this.activeDifficulty.id): string {
        if (this.destroyed) {
            throw new Error('[GameFacade] cannot startRun after destroy');
        }
        if (!this.navigation.beginStartRun()) {
            return this.currentRunId;
        }

        // 1. 解析并应用所选难度（重建难度敏感子系统）
        const resolvedDiff = this.config.difficulties?.[difficulty] ?? this.config.difficulty;
        this.activeDifficulty = resolvedDiff;
        this.rebuildDifficultyBoundSystems(resolvedDiff);

        // 2. 重置所有局内系统，防止上局状态泄漏
        this.resetRunSystems();

        this.runCounter += 1;
        this.currentRunId = `run-${this.runCounter}-${Date.now()}`;
        this.bossRound = 0;
        this.nextBossAtMs = this.bossIntervalMs;

        // 3. 重置时钟与流程状态
        this.runtime.clock.reset();
        this.runtime.flow.reset();
        this.runtime.startRun({
            runId: this.currentRunId,
            difficulty: resolvedDiff.id,
            seed: (this.config.seed ?? 1024) + this.runCounter,
        });

        // 4. 应用永久森林祝福属性 + 初始化开局技能与玩家
        this.blessingController?.applyAllToStats();
        this.skills.initialize();
        this.player.reset(0, 0);
        this.enemies.spawnOpeningWave(0, 0);
        this.xp.start();

        // 5. 启动阶段目标、星象事件与周期商店
        this.stage?.start(0);
        this.starEvent?.start();
        this.starEventAdapter?.reset();
        this.shop?.start();

        this.navigation.enterBattle();
        this.syncHudAndPush();
        return this.currentRunId;
    }

    /**
     * 战斗移动输入（受 UINavigationController.isBattleInputAllowed 统一门控）。
     */
    setMoveInput(dx: number, dy: number, dtSeconds: number): boolean {
        if (this.destroyed || !this.navigation.isBattleInputAllowed()) return false;
        this.player.setMoveInput(dx, dy, dtSeconds);
        return true;
    }

    /**
     * 主帧循环更新（传入毫秒 deltaMs）。
     * 只要游戏非 running 状态或存在任意阻断性模态弹窗，均严格冻结战斗与计时。
     */
    update(deltaMs: number): void {
        if (this.destroyed || !Number.isFinite(deltaMs) || deltaMs <= 0) return;

        // 非 running 状态或有弹窗展示时，绝不推进时钟和战斗逻辑
        if (this.runtime.flow.state !== 'running' || this.modals.getCurrent() !== null) {
            this.syncHudAndPush();
            return;
        }

        this.runtime.update(deltaMs);
        const dtSec = Math.min(0.1, deltaMs / 1000);
        const effMs = this.runtime.clock.effectiveTimeMs;
        const effSec = effMs / 1000;
        const playerState = this.player.getPlayer();

        // Boss 定时自动刷新（每 bossIntervalMs 刷一只 Boss，场上无 Boss 时触发）
        if (effMs >= this.nextBossAtMs && this.bosses.getActiveBosses().length === 0) {
            this.bossRound += 1;
            this.bosses.spawnBoss(this.bossRound, playerState.position.x, playerState.position.y);
            this.nextBossAtMs += this.bossIntervalMs;
        }

        this.player.update(dtSec);
        this.enemies.update(dtSec, effSec, playerState, this.computeThreatLevel(effSec));
        this.bosses.update(dtSec, playerState);
        this.projectiles.update(dtSec, playerState);
        this.behaviors.update(dtSec, playerState.position, effMs);

        // 驱动阶段目标、星象事件与周期商店
        this.stage?.update(effMs);
        this.starEvent?.update(effMs, deltaMs);
        this.starEventAdapter?.update(effMs);
        this.shop?.update(effMs);

        // 检查玩家与活动敌人的接触伤害
        for (const enemy of this.enemies.getEnemies()) {
            if (!enemy.active) continue;
            const dx = enemy.position.x - playerState.position.x;
            const dy = enemy.position.y - playerState.position.y;
            const hitDist = enemy.radius + playerState.radius;
            if (dx * dx + dy * dy <= hitDist * hitDist) {
                this.player.takeDamage(enemy.damage, enemy.uid);
            }
        }

        // 节流同步 HUD 与渲染帧（每 100ms 一次），避免每帧 60 次分配快照对象造成 GC 抽帧
        this.hudSyncAccumMs += deltaMs;
        if (this.hudSyncAccumMs >= 100) {
            this.hudSyncAccumMs = 0;
            this.syncHudAndPush();
        }
    }

    /**
     * 玩家主动暂停或打开暂停面板（同步入队 pause 模态弹窗，保证暂停窗口正确展示）。
     */
    pauseGame(fromBackground = false): void {
        if (this.destroyed) return;
        const state = this.runtime.flow.state;
        if (state !== 'running' && state !== 'paused') return;
        if (state === 'running') {
            this.runtime.pause(fromBackground ? 'background' : 'manual');
        }
        this.pauseModal.open(fromBackground);
        this.modals.requestModal(
            {
                eventId: 'pause-modal',
                modalType: 'pause',
                priority: 90,
                createdAtEffectiveMs: this.runtime.clock.effectiveTimeMs,
                payload: { fromBackground },
            },
            this.runtime.clock.effectiveTimeMs
        );
        this.syncHudAndPush();
    }

    /**
     * 玩家手动点击继续（切后台返回不会自动调用，必须由用户触发）。
     */
    resumeGame(): void {
        if (this.destroyed || this.runtime.flow.state !== 'paused') return;
        const wasBg = this.pauseModal.getState().fromBackground;
        this.pauseModal.close();
        this.modals.closeModal('pause-modal', this.runtime.clock.effectiveTimeMs);
        if (this.modals.getCurrent() === null && this.runtime.flow.state === 'paused') {
            this.runtime.resume(wasBg ? 'background' : 'manual');
        }
        this.syncHudAndPush();
    }

    /**
     * 抖音/小游戏切后台回调：立即冻结时钟并保持暂停面板打开。
     */
    onAppHide(): void {
        this.pauseGame(true);
    }

    /**
     * 抖音/小游戏回前台回调：保持暂停状态，不自动恢复，等待玩家点击继续。
     */
    onAppShow(): void {
        this.syncHudAndPush();
    }

    /**
     * 提交升级三选一卡片。
     */
    selectLevelUpCard(card: SkillCard): boolean {
        const current = this.modals.getCurrent();
        if (!current || (current.modalType !== 'levelup' && current.modalType !== 'level_up')) return false;
        const ok = this.xp.submitLevelUp(card, current.eventId);
        if (ok) {
            const next = this.modals.getCurrent();
            if (!next || (next.modalType !== 'levelup' && next.modalType !== 'level_up')) {
                this.levelUpModal.close();
            }
            this.syncHudAndPush();
        }
        return ok;
    }

    /**
     * 购买周期商店商品。
     */
    buyShopItem(itemId: string): boolean {
        if (!this.shop) return false;
        const p = this.player.getPlayer();
        const ok = this.shopModal.buy(
            itemId,
            (id) => {
                const res = this.shop!.buy(id, p.hp, p.maxHp);
                if (res.success) {
                    const bal = this.runtime.rewards.getBalance('dust');
                    this.stardust = bal;
                    return { success: true, remainingStardust: bal };
                }
                return { success: false, error: res.error };
            },
            p.hp >= p.maxHp
        );
        this.syncHudAndPush();
        return ok;
    }

    /**
     * 关闭周期商店弹窗。
     */
    closeShop(): void {
        const current = this.modals.getCurrent();
        this.shop?.close();
        this.shopModal.close();
        if (current?.modalType === 'shop') {
            this.modals.closeModal(current.eventId, this.runtime.clock.effectiveTimeMs);
        }
        this.syncHudAndPush();
    }

    /**
     * 关闭阶段提示 / 星象事件通告弹窗。
     */
    dismissActiveAnnouncement(): void {
        const current = this.modals.getCurrent();
        if (!current) return;
        if (
            current.modalType === 'stage' ||
            current.modalType === 'star_event' ||
            current.modalType === 'stage_reward' ||
            current.modalType === 'fusion'
        ) {
            this.modals.closeModal(current.eventId, this.runtime.clock.effectiveTimeMs);
            this.fusionModal.close();
            this.syncHudAndPush();
        }
    }

    /**
     * 主动结束本局并进入结算。
     */
    endRunManually(): void {
        if (this.destroyed) return;
        this.pauseModal.close();
        this.finalizeRun('manual');
    }

    getCurrentRunId(): string {
        return this.currentRunId;
    }

    getActiveDifficulty(): DifficultyEntry {
        return this.activeDifficulty;
    }

    getKills(): number {
        return this.kills;
    }

    getStardust(): number {
        return this.stardust;
    }

    getHudSnapshot(): BattleHUDSnapshot {
        return this.hud.getSnapshot();
    }

    /**
     * 彻底销毁总装实例及所有子系统监听。
     */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        for (const unsub of this.unsubscribers) {
            unsub();
        }
        this.unsubscribers = [];
        this.xp.stop();
        this.stage?.reset();
        this.starEvent?.reset();
        this.starEventAdapter?.destroy();
        this.shop?.reset();
        this.bestiary?.reset();
        this.player.destroy();
        this.projectiles.destroy();
        this.navigation.destroy();
        this.runtime.destroy();
    }

    private createEnemySystem(difficulty: DifficultyEntry): EnemySystem {
        return new EnemySystem(
            this.runtime.bus,
            this.runtime.rng,
            this.config.enemyConfig,
            this.config.enemyEntries,
            this.config.spawnThemes,
            difficulty
        );
    }

    private createBossSystem(difficulty: DifficultyEntry): BossSystem {
        return new BossSystem(this.runtime.bus, this.runtime.rng, difficulty);
    }

    private rebuildDifficultyBoundSystems(difficulty: DifficultyEntry): void {
        this.projectiles.destroy();
        this.enemies = this.createEnemySystem(difficulty);
        this.bosses = this.createBossSystem(difficulty);
        this.projectiles = new ProjectileSystem(
            this.skills,
            this.enemies,
            this.damage,
            this.runtime.rng,
            this.runtime.bus
        );
        this.behaviors = new SkillBehaviorExecutor(
            this.skills,
            this.enemies,
            this.runtime.stats,
            this.runtime.bus,
            this.bosses
        );

        // 重建绑定当前难度的 StageController 与引用当前 EnemySystem 的 StarEventCombatAdapter
        if (this.config.stageGoals && this.config.stageRewards) {
            this.stage?.reset();
            this.stage = new StageController(
                this.runtime.bus,
                this.runtime.rewards,
                this.runtime.rng,
                this.config.stageGoals,
                this.config.stageRewards,
                {
                    stageDurationSeconds: this.config.stageDurationSeconds ?? 300,
                    difficulty: difficulty.id,
                    modalPriority: 60,
                    rewardModalTimeoutSeconds: 60,
                }
            );
        }
        if (this.config.starEventConfig) {
            this.starEventAdapter?.destroy();
            this.starEventAdapter = new StarEventCombatAdapter(
                this.runtime.bus,
                {
                    enemySystem: this.enemies,
                    playerController: this.player,
                    stats: this.runtime.stats,
                    modal: this.modals,
                    skills: this.skills,
                },
                this.config.starEventConfig
            );
        }
    }

    private initOptionalSubsystems(): void {
        if (this.config.stageGoals && this.config.stageRewards) {
            this.stage = new StageController(
                this.runtime.bus,
                this.runtime.rewards,
                this.runtime.rng,
                this.config.stageGoals,
                this.config.stageRewards,
                {
                    stageDurationSeconds: this.config.stageDurationSeconds ?? 300,
                    difficulty: this.activeDifficulty.id,
                    modalPriority: 60,
                    rewardModalTimeoutSeconds: 60,
                }
            );
        }
        if (this.config.starEventConfig) {
            this.starEvent = new StarEventController(
                this.runtime.bus,
                this.runtime.rng,
                this.config.starEventConfig,
                {
                    warningSeconds: 2,
                    modalPriority: 65,
                    pendingMaxHoldSeconds: 30,
                    selectionFreezesTime: true,
                }
            );
            this.starEventAdapter = new StarEventCombatAdapter(
                this.runtime.bus,
                {
                    enemySystem: this.enemies,
                    playerController: this.player,
                    stats: this.runtime.stats,
                    modal: this.modals,
                    skills: this.skills,
                },
                this.config.starEventConfig
            );
        }
        if (this.config.shopConfig) {
            this.shop = new ShopController(
                this.runtime.bus,
                this.runtime.rewards,
                this.runtime.rng,
                this.runtime.stats,
                this.config.shopConfig,
                70
            );
        }
        if (this.config.bestiaryEntries && this.config.bestiaryEntries.length > 0) {
            this.bestiary = new BestiaryController(this.save, this.runtime.bus, this.config.bestiaryEntries);
            this.bestiary.init();
        }
    }

    private resetRunSystems(): void {
        this.kills = 0;
        this.stardust = 0;
        this.xp.stop();
        this.xp.reset();
        this.skills.reset();
        this.enemies.reset();
        this.bosses.reset();
        this.projectiles.reset();
        this.behaviors.reset();
        this.stage?.reset();
        this.starEvent?.reset();
        this.shop?.reset();
        this.modals.reset();
        this.hud.reset();
        this.levelUpModal.close();
        this.fusionModal.close();
        this.shopModal.close();
        this.pauseModal.close();
        this.resultModal.close();
    }

    private bindCoreLinks(): void {
        this.unsubscribers.push(
            this.runtime.bus.on('enemy_killed', () => {
                this.kills += 1;
            }),
            this.runtime.bus.on('stardust_collected', (event: DomainEvent) => {
                const payload = event.payload as { amount?: number } | undefined;
                const amt = Math.max(0, payload?.amount ?? 0);
                this.stardust += amt;
                if (amt > 0) {
                    this.runtime.rewards.submit({
                        transactionId: `dust-${this.currentRunId}-${event.eventId}`,
                        idempotencyKey: `dust-${this.currentRunId}-${event.eventId}`,
                        sourceType: 'pickup',
                        sourceId: 'EnemySystem',
                        rewards: [{ currencyId: 'dust', amount: amt }],
                    });
                }
            }),
            this.runtime.bus.on('boss_attack_hit', (event: DomainEvent) => {
                const payload = event.payload as { damage?: number; bossUid?: number } | undefined;
                if (payload?.damage && payload.damage > 0) {
                    this.player.takeDamage(payload.damage, payload.bossUid ?? 0);
                }
            }),
            this.runtime.bus.on('player_died', () => {
                this.finalizeRun('death');
            }),
            this.runtime.bus.on('fusion_created', (event: DomainEvent) => {
                const payload = event.payload as { fusionId?: string; consumedSkills?: string[] } | undefined;
                if (!payload?.fusionId) return;
                const recipe = this.config.skillConfig.fusions[payload.fusionId];
                if (!recipe) return;
                this.fusionModal.open({
                    eventId: `fusion-modal-${payload.fusionId}-${Date.now()}`,
                    fusionId: payload.fusionId,
                    fusionName: recipe.name,
                    sourceSkills: recipe.pair.map((sid) => ({
                        id: sid,
                        name: this.config.skillConfig.baseSkills[sid]?.name ?? sid,
                    })),
                    coreMechanism: recipe.description,
                });
                this.modals.requestModal(
                    {
                        eventId: `fusion-modal-${payload.fusionId}-${Date.now()}`,
                        modalType: 'fusion',
                        priority: 85,
                        createdAtEffectiveMs: this.runtime.clock.effectiveTimeMs,
                        payload: { fusionId: payload.fusionId },
                    },
                    this.runtime.clock.effectiveTimeMs
                );
            }),
            this.runtime.bus.on('modal_opened', (event: DomainEvent) => {
                const payload = event.payload as { modalType?: string; eventId?: string; payload?: Record<string, unknown> } | undefined;
                const modalType = payload?.modalType;
                if ((modalType === 'levelup' || modalType === 'level_up') && payload?.eventId && Array.isArray(payload.payload?.cards)) {
                    this.levelUpModal.open(payload.eventId, payload.payload.cards as SkillCard[], (card) => {
                        const tags: string[] = [];
                        if (card.skillId) {
                            const entry = this.skills.getBaseLevelEntry(card.skillId, card.levelAfter);
                            if (entry?.mechanicTags) tags.push(...entry.mechanicTags);
                            const partnerRecipe = Object.values(this.config.skillConfig.fusions).find((r) =>
                                r.pair.includes(card.skillId!)
                            );
                            if (partnerRecipe) {
                                const otherId = partnerRecipe.pair[0] === card.skillId ? partnerRecipe.pair[1] : partnerRecipe.pair[0];
                                const otherName = this.config.skillConfig.baseSkills[otherId]?.name ?? otherId;
                                tags.push(`可与${otherName}融合`);
                            }
                        } else if (card.fusionId) {
                            tags.push('释放2基础槽', '进独立融合槽');
                        }
                        return tags;
                    });
                }
                if (modalType === 'shop' && payload?.eventId && this.shop) {
                    const shopState = this.shop.getState();
                    const p = this.player.getPlayer();
                    if (shopState) {
                        this.shopModal.open(
                            payload.eventId,
                            this.runtime.rewards.getBalance('dust'),
                            shopState.items.map((it) => ({
                                itemId: it.id,
                                name: it.title,
                                description: it.description,
                                price: it.price,
                                purchased: shopState.purchasedThisCycle.has(it.id),
                                isHeal: it.type === 'heal',
                            })),
                            p.hp >= p.maxHp
                        );
                    }
                }
                if (
                    modalType &&
                    modalType !== 'death_result' &&
                    modalType !== 'pause' &&
                    this.runtime.flow.state === 'running'
                ) {
                    this.runtime.pause('modal');
                }
            }),
            this.runtime.bus.on('modal_closed', () => {
                const remaining = this.modals.getCurrent();
                if (!remaining) {
                    this.levelUpModal.close();
                    if (this.runtime.flow.state === 'paused' && !this.pauseModal.getState().open) {
                        this.runtime.resume('modal');
                    }
                }
            })
        );
    }

    private finalizeRun(reason: 'death' | 'manual'): void {
        if (this.runtime.flow.state === 'dead' || this.runtime.flow.state === 'ended') return;
        const effMs = this.runtime.clock.effectiveTimeMs;
        this.xp.handleDeath();
        this.runtime.endRun(reason);

        const xpSnap = this.xp.getSnapshot();
        const effSec = Math.floor(effMs / 1000);
        const earnedCrystals = Math.max(1, Math.floor(effSec / 30) + Math.floor(this.kills / 25));

        this.resultModal.open({
            eventId: `result-${this.currentRunId}`,
            endReason: reason,
            formattedTime: this.hud.getSnapshot().formattedTime,
            kills: this.kills,
            level: xpSnap.level,
            difficultyName: this.activeDifficulty.name,
            threatLevel: this.computeThreatLevel(effSec),
            baseSkills: this.skills.getBaseSkills().map((s) => ({
                name: this.config.skillConfig.baseSkills[s.id]?.name ?? s.id,
                level: s.level,
            })),
            fusionSkills: this.skills.getFusionSkills().map((f) => ({
                name: this.config.skillConfig.fusions[f.id]?.name ?? f.id,
                level: f.level,
            })),
            runCrystalsEarned: earnedCrystals,
            permanentCrystalsTotal: this.save.getData().progression.fireflyCrystals,
            leaderboardStatus: 'local_fallback',
        });

        this.navigation.handleDeathAndShowResult(
            `result-${this.currentRunId}`,
            { reason, runId: this.currentRunId, earnedCrystals },
            effMs
        );

        this.save
            .updateRecords({ time: effSec, kills: this.kills, level: xpSnap.level })
            .catch((err) => console.error('[GameFacade] record save failed:', err));

        this.syncHudAndPush();
    }

    private syncHudAndPush(): void {
        const p = this.player.getPlayer();
        const xpSnap = this.xp.getSnapshot();
        const effMs = this.runtime.clock.effectiveTimeMs;

        this.hud.updateVitals(p.hp, p.maxHp, p.shield);
        this.hud.updateProgress(
            xpSnap.level,
            xpSnap.xpIntoLevel,
            Math.max(1, xpSnap.xpIntoLevel + xpSnap.xpToNextLevel)
        );
        this.hud.updateRunStats(effMs, this.kills, this.stardust, this.computeThreatLevel(effMs / 1000));

        // 同步当前阶段目标到 HUD
        const curStage = this.stage?.getCurrentStage();
        if (curStage) {
            const goalCfg = this.config.stageGoals?.find((g) => g.id === curStage.mainGoalId);
            this.hud.updateStageGoal({
                stageIndex: curStage.stageIndex,
                stageName: `第 ${curStage.stageIndex + 1} 阶段`,
                mainTitle: goalCfg?.title ?? curStage.mainGoalId,
                progress: curStage.mainGoalProgress,
                target: goalCfg?.targetValue ?? 1,
                status: curStage.status === 'active' ? 'active' : curStage.status === 'completed' ? 'completed' : curStage.status === 'expired' ? 'expired' : 'cancelled',
            });
        }

        const activeBoss = this.bosses.getActiveBosses()[0];
        if (activeBoss) {
            this.hud.updateBoss({
                visible: true,
                bossId: activeBoss.configId,
                bossName: activeBoss.configId,
                hp: activeBoss.entity.hp,
                maxHp: activeBoss.entity.maxHp,
                phase: activeBoss.phase,
                telegraphActive: activeBoss.telegraphTimer > 0,
                telegraphSkillName: '强力冲击',
                telegraphShape: 'circle',
            });
        } else {
            this.hud.updateBoss({ visible: false });
        }

        this.hud.updateSkillSlots(
            this.skills.getBaseSkills().map((s) => ({
                id: s.id,
                name: this.config.skillConfig.baseSkills[s.id]?.name ?? s.id,
                level: s.level,
                maxLevel: 6,
                isFusion: false,
                iconPath: this.config.skillConfig.baseSkills[s.id]?.iconPath,
            })),
            this.skills.getFusionSkills().map((f) => ({
                id: f.id,
                name: this.config.skillConfig.fusions[f.id]?.name ?? f.id,
                level: f.level,
                maxLevel: 3,
                isFusion: true,
                iconPath: this.config.skillConfig.fusions[f.id]?.iconPath,
            }))
        );

        this.renderBridge.pushFrame(this.navigation.getState(), this.hud.getSnapshot());
    }

    private computeThreatLevel(effectiveSeconds: number): number {
        // 对齐 V2.2 §1.4：每 75 秒提升一个威胁阶段
        return Math.max(1, Math.floor(effectiveSeconds / 75) + 1);
    }
}
