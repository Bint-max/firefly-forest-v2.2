import { GameRuntime } from '../framework/GameRuntime';
import { DifficultyId, DomainEvent } from '../framework/types';
import {
    DifficultyEntry,
    EnemyEntry,
    PlayerConfig,
    SpawnThemeEntry,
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
    enemyConfig: EnemySystemConfig;
    enemyEntries: Record<string, EnemyEntry>;
    spawnThemes: SpawnThemeEntry[];
    skillConfig: Omit<SkillSystemConfig, 'seed'>;
    xpCurve: XpCurveConfig;
}

/**
 * 《萤火软糖森林 V2.2》统一总装入口（GameFacade / GameEntry）。
 *
 * 职责：
 * 1. 串联核心框架（GameRuntime）与全部战斗/成长/UI 系统。
 * 2. 提供完整单局与连续多局生命周期：startRun -> update -> pause/resume -> onAppHide/onAppShow -> endRun -> 第二局重开 -> destroy。
 * 3. 打通关键事件链路：敌人/Boss 伤害 -> 玩家受击、玩家死亡 -> 清理低优先级弹窗与 XpSystem 队列 -> 结算写档。
 * 4. 严格隔离每局 runId，重开时彻底清空实体、技能、弹道、Boss、模态与计数。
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
    readonly enemies: EnemySystem;
    readonly bosses: BossSystem;
    readonly damage: DamageSystem;
    readonly skills: SkillSystem;
    readonly projectiles: ProjectileSystem;
    readonly behaviors: SkillBehaviorExecutor;
    readonly xp: XpSystem;

    private runCounter = 0;
    private currentRunId = '';
    private kills = 0;
    private stardust = 0;
    private destroyed = false;
    private unsubscribers: Array<() => void> = [];

    constructor(
        private readonly config: GameFacadeConfig,
        private readonly save: SaveService
    ) {
        const seed = config.seed ?? 1024;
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
        this.enemies = new EnemySystem(
            this.runtime.bus,
            this.runtime.rng,
            config.enemyConfig,
            config.enemyEntries,
            config.spawnThemes,
            config.difficulty
        );
        this.bosses = new BossSystem(this.runtime.bus, this.runtime.rng, config.difficulty);
        this.damage = new DamageSystem(this.runtime.bus);
        this.skills = new SkillSystem(
            { ...config.skillConfig, seed },
            this.runtime.bus,
            this.runtime.stats
        );
        this.projectiles = new ProjectileSystem(this.skills, this.enemies, this.damage, this.runtime.rng);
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

        this.bindCoreLinks();
    }

    /**
     * 开始一局全新生存（支持连续多局重开，自动彻底清理上局所有残留状态）。
     */
    startRun(difficulty: DifficultyId = this.config.difficulty.id): string {
        if (this.destroyed) {
            throw new Error('[GameFacade] cannot startRun after destroy');
        }
        if (!this.navigation.beginStartRun()) {
            return this.currentRunId;
        }

        // 重置所有局内系统，防止上局状态泄漏
        this.resetRunSystems();

        this.runCounter += 1;
        this.currentRunId = `run-${this.runCounter}-${Date.now()}`;

        // 重置时钟与流程状态
        this.runtime.clock.reset();
        this.runtime.flow.reset();
        this.runtime.startRun({
            runId: this.currentRunId,
            difficulty,
            seed: (this.config.seed ?? 1024) + this.runCounter,
        });

        this.skills.initialize();
        this.player.reset(0, 0);
        this.enemies.spawnOpeningWave(0, 0);
        this.xp.start();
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

        this.player.update(dtSec);
        this.enemies.update(dtSec, effSec, playerState, this.computeThreatLevel(effSec));
        this.bosses.update(dtSec, playerState);
        this.projectiles.update(dtSec, playerState);
        this.behaviors.update(dtSec, playerState.position, effMs);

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

        this.syncHudAndPush();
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
        // 若关闭暂停后没有其他阻断弹窗（例如升级三选一），则恢复战斗运行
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
     * 注意：若经验溢出连续升级，submitLevelUp 会自动打开下一级弹窗，此时不可误关闭新弹窗状态。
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
        this.player.destroy();
        this.projectiles.destroy();
        this.navigation.destroy();
        this.runtime.destroy();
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
                this.stardust += Math.max(0, payload?.amount ?? 0);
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
            this.runtime.bus.on('modal_opened', (event: DomainEvent) => {
                const payload = event.payload as { modalType?: string; eventId?: string; payload?: { cards?: SkillCard[] } } | undefined;
                const modalType = payload?.modalType;
                if ((modalType === 'levelup' || modalType === 'level_up') && payload?.eventId && payload.payload?.cards) {
                    this.levelUpModal.open(payload.eventId, payload.payload.cards);
                }
                // 任意阻断性战斗弹窗（升级/融合/商店/宝箱/星象）打开时立即暂停游戏与时钟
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
            difficultyName: this.config.difficulty.name,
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

        // 异步记录本局最佳成绩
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
            })),
            this.skills.getFusionSkills().map((f) => ({
                id: f.id,
                name: this.config.skillConfig.fusions[f.id]?.name ?? f.id,
                level: f.level,
                maxLevel: 3,
                isFusion: true,
            }))
        );

        this.renderBridge.pushFrame(this.navigation.getState(), this.hud.getSnapshot());
    }

    private computeThreatLevel(effectiveSeconds: number): number {
        return Math.max(1, Math.floor(effectiveSeconds / 180) + 1);
    }
}
