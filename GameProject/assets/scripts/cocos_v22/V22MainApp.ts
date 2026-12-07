import {
    _decorator,
    Component,
    EventTouch,
    Graphics,
    Node,
    Sprite,
    UITransform,
    Vec2,
    profiler,
    view,
} from 'cc';
import { GameFacade, GameFacadeConfig } from '../game/GameFacade';
import { SaveService } from '../game/save/SaveService';
import { PlatformLocalStorageBackend } from '../game/save/PlatformStorageBackend';
import { BlessingController } from '../game/progression/BlessingController';
import { DailyTaskController } from '../game/progression/DailyTaskController';
import { AchievementController } from '../game/progression/AchievementController';
import {
    IUIRenderer,
    MetaUIViewModel,
    UIRenderFrame,
} from '../game/ui';
import {
    AchievementConfig,
    BlessingConfig,
    DailyTaskConfig,
    DifficultyEntry,
} from '../framework/config/ConfigLoader';
import { StorybookUIKit } from './StorybookUIKit';
import { V22BattleCanvasView } from './V22BattleCanvasView';
import { V22ScreenActions, V22ScreenViews } from './V22ScreenViews';
import { V22PersistentHUD } from './V22PersistentHUD';
import { loadAllV22Configs } from './V22ConfigBootstrap';
import { V22AudioManager } from './V22AudioManager';

const { ccclass } = _decorator;

const DEFAULT_DIFFICULTIES: DifficultyEntry[] = [
    { id: 'simple', name: '简单森林', enemyHpMultiplier: 1.0, enemyDamageMultiplier: 1.0, enemySpeedMultiplier: 1.0, spawnRateMultiplier: 1.0, targetCountMultiplier: 1.0, bossHpMultiplier: 1.0, bossMinions: 0, bossPhases: 2, arenaRadius: 900, rewardMultiplier: 1.0, enabled: true },
    { id: 'hard', name: '困难秘境', enemyHpMultiplier: 1.45, enemyDamageMultiplier: 1.35, enemySpeedMultiplier: 1.15, spawnRateMultiplier: 1.25, targetCountMultiplier: 1.2, bossHpMultiplier: 1.5, bossMinions: 2, bossPhases: 3, arenaRadius: 900, rewardMultiplier: 1.3, enabled: true },
    { id: 'hell', name: '炼狱星夜', enemyHpMultiplier: 2.0, enemyDamageMultiplier: 1.8, enemySpeedMultiplier: 1.3, spawnRateMultiplier: 1.5, targetCountMultiplier: 1.4, bossHpMultiplier: 2.1, bossMinions: 3, bossPhases: 3, arenaRadius: 900, rewardMultiplier: 1.6, enabled: true },
];

const DEFAULT_BLESSINGS: BlessingConfig[] = [
    { id: 'blessing_vitality', branch: 'vitality', title: '生命之芽', description: '永久提升最大生命值', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 10, effect: { stat: 'maxHp', operation: 'add', value: 8 } })), enabled: true },
    { id: 'blessing_power', branch: 'power', title: '星辉之力', description: '永久提升基础技能伤害', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 12, effect: { stat: 'damage', operation: 'add', value: 4 } })), enabled: true },
    { id: 'blessing_agility', branch: 'agility', title: '轻风软糖', description: '永久提升移动速度', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 10, effect: { stat: 'moveSpeed', operation: 'add', value: 12 } })), enabled: true },
    { id: 'blessing_haste', branch: 'haste', title: '萤火疾速', description: '永久提升攻击速度', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 14, effect: { stat: 'attackSpeed', operation: 'multiply', value: 1.06 } })), enabled: true },
    { id: 'blessing_magnet', branch: 'magnet', title: '星屑磁力', description: '永久扩大拾取吸附范围', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 10, effect: { stat: 'pickupRadius', operation: 'add', value: 20 } })), enabled: true },
    { id: 'blessing_shield', branch: 'shield', title: '薄荷护盾', description: '开局获得额外护盾值', maxLevel: 5, levels: [1, 2, 3, 4, 5].map((l) => ({ level: l, cost: l * 15, effect: { stat: 'shield', operation: 'add', value: 10 } })), enabled: true },
];

const DEFAULT_DAILY_TASKS: DailyTaskConfig[] = [
    { id: 'daily_kill_30', title: '森林清剿', description: '累计击败 30 只软糖怪', type: 'kill_count', targetValue: 30, rewardId: 'daily_5', weight: 10, enabled: true },
    { id: 'daily_stage_1', title: '星光启程', description: '完成 1 次阶段目标', type: 'stage_complete', targetValue: 1, rewardId: 'daily_5', weight: 10, enabled: true },
    { id: 'daily_fusion_1', title: '星语融合', description: '完成 1 次技能融合', type: 'fusion_create', targetValue: 1, rewardId: 'daily_5', weight: 10, enabled: true },
];

const DEFAULT_ACHIEVEMENTS: AchievementConfig[] = [
    { id: 'ach_kill_100', title: '百斩萤火', description: '累计击败 100 只软糖怪', category: 'kills', type: 'kill_count', targetValue: 100, rewardId: 'ach_10', hidden: false, enabled: true },
    { id: 'ach_boss_1', title: '首领克星', description: '首次击败森林 Boss', category: 'boss', type: 'boss_kill', targetValue: 1, rewardId: 'ach_10', hidden: false, enabled: true },
];

/**
 * 《萤火软糖森林 V2.2》Cocos Creator 3.8.8 正式主程序组件。
 *
 * 使用方式：
 * 在 Cocos Creator 3.8.8 中任意带 Canvas 的场景根节点挂载 `V22MainApp` 组件并点击预览即可运行：
 * - 自动加载 5 张全新手绘软糖森林背景（assets/resources/art/v22_bg/*.jpg）
 * - 渲染全部 15 个梦幻手绘绘本风界面与俯视角实时战斗
 * - 支持单指拖动移动、升级三选一、成长/任务/图鉴/设置与抖音切后台自动暂停
 */
@ccclass('V22MainApp')
export class V22MainApp extends Component implements IUIRenderer {
    private save!: SaveService;
    private facade!: GameFacade;
    private meta!: MetaUIViewModel;
    private battleView!: V22BattleCanvasView;
    private audio!: V22AudioManager;

    private bgSprite!: Sprite;
    private scrimGraphic!: Graphics;
    private uiContainer!: Node;
    private persistentHud = new V22PersistentHUD();

    private lastBackgroundKey = '';
    private lastUiSignature = '';
    private hudRefreshAccum = 0;

    private uiState: { taskTab: 'daily' | 'achievement'; dexTab: 'skill' | 'fusion' | 'boss' } = {
        taskTab: 'daily',
        dexTab: 'skill',
    };

    private dragging = false;
    private dragOrigin = new Vec2();
    private dragDir = new Vec2();

    protected async start(): Promise<void> {
        profiler.hideStats();
        const visibleSize = view.getVisibleSize();
        const width = Math.max(852, Math.round(visibleSize.width));
        const height = Math.max(393, Math.round(visibleSize.height));

        this.buildSceneLayers(width, height);

        this.save = new SaveService(new PlatformLocalStorageBackend());
        await this.save.load();
        // 生产运行时启用 2 秒节流合并落盘，彻底杜绝击杀怪潮时每帧同步写存储引起的主线程卡顿抽帧
        this.save.setWriteThrottleMs(2000);

        this.audio = new V22AudioManager(this.node);
        this.audio.setSoundEnabled(this.save.getSettingsReadonly().soundEnabled);

        const loaded = await loadAllV22Configs({
            facadeConfig: this.buildDefaultConfig(),
            difficulties: DEFAULT_DIFFICULTIES,
            blessings: DEFAULT_BLESSINGS,
            dailyTasks: DEFAULT_DAILY_TASKS,
            achievements: DEFAULT_ACHIEVEMENTS,
            bestiaryEntries: [],
        });

        this.facade = new GameFacade(loaded.facadeConfig, this.save);
        this.facade.renderBridge.updateViewport(width, height);
        this.facade.renderBridge.updateAccessibility(this.save.getData().settings);
        this.facade.renderBridge.attachRenderer(this);

        const blessingCtrl = new BlessingController(this.save, this.facade.runtime.stats, loaded.blessings);
        this.facade.attachBlessingController(blessingCtrl);

        const dailyCtrl = new DailyTaskController(this.save, this.facade.runtime.bus, this.facade.runtime.rng, loaded.dailyTasks);
        const achCtrl = new AchievementController(this.save, this.facade.runtime.bus, loaded.achievements);
        dailyCtrl.init(new Date().toISOString().slice(0, 10));
        achCtrl.init();

        this.meta = new MetaUIViewModel(
            this.save,
            loaded.difficulties,
            loaded.blessings,
            loaded.dailyTasks,
            loaded.achievements,
            blessingCtrl,
            dailyCtrl,
            achCtrl,
            false
        );

        this.bindAudioEvents();
        this.bindTouchMove();
        this.bindDouyinLifecycle();
        this.forceRefreshUI();
    }

    protected update(dt: number): void {
        if (!this.facade) return;
        const clampedDt = Math.min(0.1, Math.max(0, dt));

        if (this.dragging && (Math.abs(this.dragDir.x) > 0.05 || Math.abs(this.dragDir.y) > 0.05)) {
            this.facade.setMoveInput(this.dragDir.x, this.dragDir.y, clampedDt);
        }

        this.facade.update(clampedDt * 1000);
        // 零深拷贝读取只读设置，杜绝每帧 JSON.parse(JSON.stringify) 造成的 GC 抽帧
        this.battleView.render(this.facade, clampedDt, this.save.getSettingsReadonly().reduceFlash);

        // 战斗中采用零重建持久化 HUD 原地增量更新（10Hz），绝不销毁重建节点树！
        if (this.persistentHud.rootNode.active) {
            this.hudRefreshAccum += clampedDt;
            if (this.hudRefreshAccum >= 0.1) {
                this.hudRefreshAccum = 0;
                this.persistentHud.sync(this.facade.getHudSnapshot());
            }
        }
    }

    protected onDestroy(): void {
        this.save?.flush().catch(() => undefined);
        this.facade?.destroy();
    }

    /**
     * IUIRenderer 回调：同步最新背景与梦幻绘本风界面。
     * 战斗画面 UI-RUN 使用持久化 HUD 零重建更新，彻底消除周期性抽帧。
     */
    onFrame(frame: UIRenderFrame): void {
        const bg = frame.activeBackground;
        const bp = frame.activeScreenLayout;

        if (bg.resourceKey !== this.lastBackgroundKey) {
            this.lastBackgroundKey = bg.resourceKey;
            StorybookUIKit.applyBackgroundTexture(
                this.bgSprite,
                this.scrimGraphic,
                bg.resourceKey,
                bg.fallbackColor,
                bg.scrimColor,
                bg.scrimOpacity,
                bp.viewportWidth,
                bp.viewportHeight
            );
        }

        // UI-RUN 走持久化零重建 HUD 通道
        if (bp.screenId === 'UI-RUN') {
            if (this.lastUiSignature !== 'UI-RUN') {
                this.lastUiSignature = 'UI-RUN';
                this.uiContainer.removeAllChildren();
                this.persistentHud.mount(this.node, bp, () => {
                    this.facade.pauseGame(false);
                    this.save.flush().catch(() => undefined);
                    this.forceRefreshUI();
                });
            }
            this.persistentHud.sync(frame.hud);
            return;
        }

        // 切换到非战斗页或任意弹窗时隐藏 HUD，按签名变化渲染对应界面
        this.persistentHud.hide();
        const sig = `${bp.screenId}|${frame.navigation.activeModal?.eventId ?? ''}|${this.facade.pauseModal.getState().confirmingEndRun}|${this.facade.resultModal.getState()?.rewardClaimed ?? false}|${this.uiState.taskTab}|${this.uiState.dexTab}`;
        if (sig === this.lastUiSignature) return;
        this.lastUiSignature = sig;

        V22ScreenViews.renderScreen(
            this.uiContainer,
            bp,
            this.facade,
            this.meta,
            frame.hud,
            this.uiState,
            this.createActions()
        );
    }

    private forceRefreshUI(): void {
        this.lastUiSignature = '';
        this.facade.renderBridge.pushFrame(
            this.facade.navigation.getState(),
            this.facade.getHudSnapshot()
        );
    }

    private buildSceneLayers(width: number, height: number): void {
        const bgNode = new Node('V22Background');
        bgNode.addComponent(UITransform).setContentSize(width, height);
        this.bgSprite = bgNode.addComponent(Sprite);
        this.node.addChild(bgNode);

        const scrimNode = new Node('V22Scrim');
        scrimNode.addComponent(UITransform).setContentSize(width, height);
        this.scrimGraphic = scrimNode.addComponent(Graphics);
        this.node.addChild(scrimNode);

        this.battleView = new V22BattleCanvasView(width, height);
        this.node.addChild(this.battleView.rootNode);

        this.uiContainer = new Node('V22UIRoot');
        this.uiContainer.addComponent(UITransform).setContentSize(width, height);
        this.node.addChild(this.uiContainer);
    }

    private bindAudioEvents(): void {
        const bus = this.facade.runtime.bus;
        bus.on('enemy_killed', (event) => {
            this.audio.play('kill', 0.55);
            const p = event.payload as { position?: { x: number; y: number } } | undefined;
            if (p?.position) {
                this.battleView.pushKillBurst(p.position.x, p.position.y);
            }
        });
        bus.on('player_damaged', () => this.audio.play('hurt', 0.7));
        bus.on('player_leveled_up', () => this.audio.play('upgrade', 0.8));
        bus.on('skill_behavior_hit', () => this.audio.playRandomHit());
        bus.on('skill_vfx', (event) => {
            const p = event.payload as
                | {
                      skillId: string;
                      isFusion?: boolean;
                      behaviorType: string;
                      originX: number;
                      originY: number;
                      targetX: number;
                      targetY: number;
                      radius: number;
                      level?: number;
                  }
                | undefined;
            if (p) this.battleView.pushSkillVfx(p);
        });
    }

    private bindTouchMove(): void {
        this.node.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            if (!this.facade?.navigation.isBattleInputAllowed()) return;
            this.dragging = true;
            e.getUILocation(this.dragOrigin);
            this.dragDir.set(0, 0);
        });
        this.node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            if (!this.dragging) return;
            const cur = e.getUILocation();
            this.dragDir.set(cur.x - this.dragOrigin.x, cur.y - this.dragOrigin.y);
        });
        const stopDrag = () => {
            this.dragging = false;
            this.dragDir.set(0, 0);
        };
        this.node.on(Node.EventType.TOUCH_END, stopDrag);
        this.node.on(Node.EventType.TOUCH_CANCEL, stopDrag);
    }

    private bindDouyinLifecycle(): void {
        const g = globalThis as { tt?: { onHide?: (cb: () => void) => void; onShow?: (cb: () => void) => void } };
        g.tt?.onHide?.(() => {
            this.facade?.onAppHide();
            this.save?.flush().catch(() => undefined);
            this.forceRefreshUI();
        });
        g.tt?.onShow?.(() => {
            this.facade?.onAppShow();
            this.forceRefreshUI();
        });
    }

    private createActions(): V22ScreenActions {
        return {
            onStartFromHome: () => {
                this.facade.navigation.navigateTo('UI-DIFF');
                this.forceRefreshUI();
            },
            onOpenPage: (page) => {
                this.facade.navigation.navigateTo(page);
                this.forceRefreshUI();
            },
            onBack: () => {
                this.facade.navigation.goBack();
                this.forceRefreshUI();
            },
            onGoHome: () => {
                this.facade.navigation.goHome();
                this.forceRefreshUI();
            },
            onSelectDifficulty: (diffId) => {
                this.meta.selectDifficulty(diffId);
                this.forceRefreshUI();
            },
            onConfirmDifficulty: () => {
                const diff = this.meta.getSelectedDifficultyId() as 'simple' | 'hard' | 'hell';
                this.facade.startRun(diff);
                this.forceRefreshUI();
            },
            onPause: () => {
                this.facade.pauseGame(false);
                this.forceRefreshUI();
            },
            onResume: () => {
                this.facade.resumeGame();
                this.forceRefreshUI();
            },
            onRequestEndRun: () => {
                this.facade.pauseModal.requestEndRun();
                this.forceRefreshUI();
            },
            onConfirmEndRun: () => {
                this.facade.endRunManually();
                this.forceRefreshUI();
            },
            onCancelEndRun: () => {
                this.facade.pauseModal.cancelEndRun();
                this.forceRefreshUI();
            },
            onSelectLevelUpCard: (cardId) => {
                const current = this.facade.modals.getCurrent();
                const cards = (current?.payload as { cards?: Array<{ id: string }> } | undefined)?.cards ?? [];
                const target = cards.find((c) => c.id === cardId);
                if (target) {
                    const ok = this.facade.selectLevelUpCard(target as never);
                    if (ok) {
                        this.audio.play('select', 0.75);
                        this.dragging = false;
                        this.dragDir.set(0, 0);
                        this.forceRefreshUI();
                    }
                }
            },
            onBuyShopItem: (itemId) => {
                if (this.facade.buyShopItem(itemId)) {
                    this.audio.play('select', 0.75);
                }
                this.forceRefreshUI();
            },
            onCloseShop: () => {
                this.facade.closeShop();
                this.forceRefreshUI();
            },
            onDismissAnnouncement: () => {
                this.facade.dismissActiveAnnouncement();
                this.forceRefreshUI();
            },
            onClaimResultReward: () => {
                const res = this.facade.resultModal.getState();
                if (!res) return;
                this.facade.resultModal
                    .claimReward(async () => {
                        await this.save.addCrystals(res.runCrystalsEarned);
                        return res.runCrystalsEarned;
                    })
                    .then(() => this.forceRefreshUI());
            },
            onRetryRun: () => {
                const diff = this.meta.getSelectedDifficultyId() as 'simple' | 'hard' | 'hell';
                this.facade.startRun(diff);
                this.forceRefreshUI();
            },
            onBuyBlessing: (id) => {
                this.meta.buyBlessing(id).then(() => this.forceRefreshUI());
            },
            onClaimDailyTask: (id) => {
                this.meta.claimDailyTask(id).then(() => this.forceRefreshUI());
            },
            onClaimAchievement: (id) => {
                this.meta.claimAchievement(id).then(() => this.forceRefreshUI());
            },
            onToggleSetting: (key) => {
                const cur = this.meta.getSettings();
                this.meta.updateSettings({ [key]: !cur[key] }).then((updated) => {
                    this.audio.setSoundEnabled(updated.soundEnabled);
                    this.facade.renderBridge.updateAccessibility(updated);
                    this.forceRefreshUI();
                });
            },
            onCycleQuality: () => {
                const order: Array<'low' | 'medium' | 'high'> = ['low', 'medium', 'high'];
                const cur = this.meta.getSettings().qualityLevel;
                const next = order[(order.indexOf(cur) + 1) % order.length];
                this.meta.updateSettings({ qualityLevel: next }).then((updated) => {
                    this.facade.renderBridge.updateAccessibility(updated);
                    this.forceRefreshUI();
                });
            },
            onSwitchTaskTab: (tab) => {
                this.uiState.taskTab = tab;
                this.forceRefreshUI();
            },
            onSwitchDexTab: (tab) => {
                this.uiState.dexTab = tab;
                this.forceRefreshUI();
            },
        };
    }

    private buildDefaultConfig(): GameFacadeConfig {
        return {
            seed: Date.now(),
            playerConfig: {
                playerId: 'default',
                baseHp: 100,
                baseMoveSpeed: 220,
                hitInvulnerabilitySeconds: 0.8,
                baseAttackRadius: 360,
                baseAttackCooldown: 0.45,
                basePickupRadius: 340,
            },
            difficulty: DEFAULT_DIFFICULTIES[0],
            enemyConfig: {
                maxEnemies: 80,
                maxXpItems: 100,
                recycleDistance: 1300,
                openingWaveCount: 6,
                openingSpawnMin: 420,
                openingSpawnMax: 540,
            },
            enemyEntries: {
                chaser: { id: 'chaser', role: 'chaser', hp: 35, moveSpeed: 55, contactDamage: 10, radius: 15, xpReward: 4, stardustReward: 2, enabled: true },
                brute: { id: 'brute', role: 'tank', hp: 110, moveSpeed: 38, contactDamage: 16, radius: 22, xpReward: 12, stardustReward: 6, enabled: true },
            },
            spawnThemes: [
                { id: 'opening', startSeconds: 0, endSeconds: null, enemyWeights: { chaser: 10 }, spawnRate: 1.2, eliteChance: 0.08, targetCountMultiplier: 1, enabled: true },
            ],
            skillConfig: {
                baseSkills: {
                    starlight: {
                        id: 'starlight',
                        name: '星辉弹',
                        shortName: '星辉',
                        role: 'single',
                        iconPath: 'art/skills/skill-starlight.png',
                        tags: ['projectile'],
                        performance: { maxInstances: 40, usePooling: true },
                        levels: [1, 2, 3, 4, 5, 6].map((lv) => ({
                            level: lv,
                            name: `星辉弹 Lv${lv}`,
                            description: `发射自动追踪星辉弹（伤害 ${18 + lv * 6}）`,
                            behaviors: [{ type: 'projectile', interval: Math.max(0.22, 0.48 - lv * 0.04), damage: 18 + lv * 6, range: 360, speed: 440, targetMode: 'nearest' }],
                        })),
                    },
                    frost: {
                        id: 'frost',
                        name: '糖霜脉冲',
                        shortName: '糖霜',
                        role: 'control',
                        iconPath: 'art/skills/skill-frost.png',
                        tags: ['pulse'],
                        performance: { maxInstances: 20, usePooling: true },
                        levels: [1, 2, 3, 4, 5, 6].map((lv) => ({
                            level: lv,
                            name: `糖霜脉冲 Lv${lv}`,
                            description: `释放环形糖霜波纹（伤害 ${22 + lv * 8}）`,
                            behaviors: [{ type: 'pulse', interval: Math.max(0.7, 1.5 - lv * 0.12), damage: 22 + lv * 8, range: 170 + lv * 14, radius: 170 + lv * 14, targetMode: 'allInRange' }],
                        })),
                    },
                },
                fusions: {},
                pool: {
                    newSkillProtection: 3,
                    fusionPity: 3,
                    fusionCardWeight: 0.45,
                    excludeMaxLevel: true,
                    fallbackSupplyId: 'supply_voucher',
                },
            },
            xpCurve: {
                formula: { type: 'v22', base: 8, linear: 4, coefficient: 0.5, power: 2, minimum: 8 },
                explicitLevels: [
                    { level: 1, xpRequired: 8 },
                    { level: 2, xpRequired: 12 },
                    { level: 3, xpRequired: 18 },
                ],
            },
        };
    }
}
