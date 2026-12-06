import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { SaveService } from '../../assets/scripts/game/save/SaveService';
import { MemoryStorage } from '../../assets/scripts/game/save/MemoryStorage';
import { BlessingController } from '../../assets/scripts/game/progression/BlessingController';
import { DailyTaskController } from '../../assets/scripts/game/progression/DailyTaskController';
import { AchievementController } from '../../assets/scripts/game/progression/AchievementController';
import {
    computeResponsiveLayout,
    resolveMotionTokens,
    ModalController,
    UINavigationController,
    BattleHUDModel,
    formatEffectiveTime,
    LevelUpModalViewModel,
    FusionModalViewModel,
    ShopModalViewModel,
    PauseModalViewModel,
    ResultModalViewModel,
    MetaUIViewModel,
} from '../../assets/scripts/game/ui';
import { SkillCard } from '../../assets/scripts/game/skill/SkillCardPool';
import { AchievementConfig, BlessingConfig, DailyTaskConfig, DifficultyEntry } from '../../assets/scripts/framework/config/ConfigLoader';

test('UITheme 852x393 横屏异形屏安全区布局无重叠且热区 >= 44', () => {
    const layout = computeResponsiveLayout(852, 393, { left: 44, right: 44, top: 0, bottom: 21 });
    assertTrue(layout.isCompactLandscape);
    assertTrue(layout.minTouchTarget >= 44);
    assertEquals(layout.safeRect.x, 44);
    assertEquals(layout.safeRect.width, 764);
    // 顶部三区互不重叠
    assertTrue(layout.hudTopLeft.x + layout.hudTopLeft.width < layout.hudTopCenter.x);
    assertTrue(layout.hudTopCenter.x + layout.hudTopCenter.width <= layout.hudTopRight.x);
    // 单指触控区严格位于顶部 HUD 与底部技能条之间
    assertTrue(layout.touchMoveZone.y >= layout.hudTopLeft.y + layout.hudTopLeft.height);
    assertTrue(layout.touchMoveZone.y + layout.touchMoveZone.height <= layout.hudBottomSkills.y);
});

test('UITheme 减闪烁与低画质模式正确降级动效与粒子', () => {
    const low = resolveMotionTokens({ reduceFlash: true, reduceCameraMotion: true, qualityLevel: 'low' });
    assertFalse(low.enableBlurBackdrop);
    assertFalse(low.enableParticles);
    assertFalse(low.enableScreenShake);
    assertTrue(low.modalEnterMs <= 100);
});

test('UINavigationController 入口可达、返回闭合、开始生存防抖与弹窗输入锁', () => {
    const bus = new EventBus();
    const modals = new ModalController(bus);
    const nav = new UINavigationController(bus, modals);

    assertEquals(nav.getState().currentPage, 'UI-HOME');
    assertTrue(nav.getState().battleInputLocked);

    nav.navigateTo('UI-DIFF');
    assertEquals(nav.getState().currentPage, 'UI-DIFF');
    assertEquals(nav.goBack(), 'UI-HOME');

    // 开始生存防连点防抖
    assertTrue(nav.beginStartRun());
    assertFalse(nav.beginStartRun());

    // 进入战斗后输入解锁
    nav.enterBattle();
    assertEquals(nav.getState().currentPage, 'UI-RUN');
    assertTrue(nav.isBattleInputAllowed());

    // 弹窗打开期间立即锁定战斗移动输入，关闭后恢复
    modals.requestModal(
        { eventId: 'lvl-1', modalType: 'level_up', priority: 50, createdAtEffectiveMs: 1000 },
        1000
    );
    assertFalse(nav.isBattleInputAllowed());
    modals.closeModal('lvl-1', 1000);
    assertTrue(nav.isBattleInputAllowed());

    nav.destroy();
});

test('UINavigationController 死亡最高优先级清理所有低优先级弹窗并展示结算', () => {
    const bus = new EventBus();
    const modals = new ModalController(bus);
    const nav = new UINavigationController(bus, modals);
    nav.enterBattle();

    modals.requestModal(
        { eventId: 'shop-1', modalType: 'shop', priority: 40, createdAtEffectiveMs: 5000 },
        5000
    );
    assertEquals(modals.getCurrent()?.eventId, 'shop-1');

    nav.handleDeathAndShowResult('death-1', { reason: 'death' }, 5200);
    assertEquals(modals.getCurrent()?.eventId, 'death-1');
    assertEquals(modals.getCurrent()?.modalType, 'death_result');
    assertFalse(nav.isBattleInputAllowed());

    nav.destroy();
});

test('BattleHUDModel 生命护盾分离、有效时间格式化、阶段折叠与 Boss 非纯色预警', () => {
    const hud = new BattleHUDModel();
    hud.updateVitals(20, 100, 35);
    hud.updateProgress(4, 15, 30);
    hud.updateRunStats(125_000, 88, 42, 2);
    hud.updateStageGoal({
        stageIndex: 0,
        stageName: '晨露软糖林',
        mainTitle: '清剿 50 只软糖怪',
        progress: 25,
        target: 50,
        status: 'active',
        optionalTitle: '不掉血 30 秒',
        optionalProgress: 10,
        optionalTarget: 30,
    });
    hud.updateBoss({
        visible: true,
        bossId: 'boss_1',
        bossName: '蜜糖巨熊',
        hp: 600,
        maxHp: 1000,
        phase: 2,
        telegraphActive: true,
        telegraphSkillName: '流星重击',
        telegraphShape: 'circle',
    });

    const snap = hud.getSnapshot();
    assertTrue(snap.lowHpAlert);
    assertTrue(snap.hasShield);
    assertTrue(snap.hpDisplayText.includes('20/100'));
    assertTrue(snap.shieldDisplayText.includes('35'));
    assertEquals(snap.formattedTime, '02:05');
    assertEquals(formatEffectiveTime(0), '00:00');
    assertTrue(snap.stageGoal?.optionalCollapsed);
    assertFalse(hud.toggleOptionalGoalFold());
    assertTrue(snap.boss.visible);
    assertTrue(snap.boss.telegraphLabel.includes('⚠'));
    assertEquals(snap.boss.telegraphShape, 'circle');
});

test('LevelUpModalViewModel 单选防连点锁定与失败恢复', () => {
    const vm = new LevelUpModalViewModel();
    const cards: SkillCard[] = [
        { id: 'c1', type: 'new-skill', skillId: 'bubble', name: '泡泡炮', description: '发射软糖泡泡', iconPath: 'art/skills/skill-bubble.png', levelAfter: 1 },
        { id: 'c2', type: 'upgrade-skill', skillId: 'starlight', name: '星辉弹', description: '提升伤害', iconPath: 'art/skills/skill-starlight.png', levelAfter: 2 },
    ];
    vm.open('lvl-evt-1', cards, () => ['穿透', '双发']);
    assertEquals(vm.getState()?.cards[0].mechanismTags.length, 2);

    let callCount = 0;
    const first = vm.selectCard('c1', () => {
        callCount++;
        return true;
    });
    const second = vm.selectCard('c2', () => {
        callCount++;
        return true;
    });

    assertTrue(first.accepted);
    assertFalse(second.accepted);
    assertEquals(callCount, 1);
});

test('FusionModalViewModel / ShopModalViewModel / PauseModalViewModel / ResultModalViewModel 交互保护', async () => {
    // Fusion 失败不展示成功态
    const fusionVm = new FusionModalViewModel();
    fusionVm.open({
        eventId: 'f1',
        fusionId: 'fusion_a',
        fusionName: '极光星瀑',
        sourceSkills: [{ id: 's1', name: '星辉弹' }, { id: 's2', name: '冰霜环' }],
        coreMechanism: '穿透冰霜弹幕',
    });
    assertFalse(fusionVm.confirm(() => ({ success: false, error: '等级不足' })));
    assertFalse(fusionVm.getState()?.confirmed);

    // Shop 满血禁买治疗 & 星屑不足禁用
    const shopVm = new ShopModalViewModel();
    shopVm.open(
        'shop-1',
        20,
        [
            { itemId: 'heal', name: '软糖蜜露', description: '回复30HP', price: 10, purchased: false, isHeal: true },
            { itemId: 'buff', name: '星尘糖果', description: '伤害+20%', price: 50, purchased: false },
            { itemId: 'xp', name: '经验罐', description: '+20 XP', price: 15, purchased: false },
        ],
        true
    );
    const shopState = shopVm.getState()!;
    assertEquals(shopState.items[0].buttonState, 'full_hp_disabled');
    assertTrue(shopState.items[0].disabled);
    assertEquals(shopState.items[1].buttonState, 'insufficient_stardust');
    assertTrue(shopState.items[1].disabled);
    assertFalse(shopState.items[2].disabled);
    assertTrue(shopVm.buy('xp', () => ({ success: true, remainingStardust: 5 }), true));
    assertEquals(shopVm.getState()?.stardust, 5);

    // Pause 主动结束二次确认
    const pauseVm = new PauseModalViewModel();
    pauseVm.open(true);
    assertTrue(pauseVm.getState().fromBackground);
    assertFalse(pauseVm.getState().confirmingEndRun);
    pauseVm.requestEndRun();
    assertTrue(pauseVm.getState().confirmingEndRun);
    pauseVm.cancelEndRun();
    assertFalse(pauseVm.getState().confirmingEndRun);

    // Result 幂等领奖与排行榜降级提示
    const resultVm = new ResultModalViewModel();
    resultVm.open({
        eventId: 'res-1',
        endReason: 'death',
        formattedTime: '12:30',
        kills: 320,
        level: 14,
        difficultyName: '困难',
        threatLevel: 3,
        baseSkills: [{ name: '星辉弹', level: 6 }],
        fusionSkills: [],
        runCrystalsEarned: 18,
        permanentCrystalsTotal: 100,
        leaderboardStatus: 'local_fallback',
    });
    let awardCalls = 0;
    const [a1, a2] = await Promise.all([
        resultVm.claimReward(async () => {
            awardCalls++;
            return 18;
        }),
        resultVm.claimReward(async () => {
            awardCalls++;
            return 18;
        }),
    ]);
    assertEquals(awardCalls, 1);
    assertEquals(a1.awarded + a2.awarded, 18);
    assertEquals(resultVm.getState()?.permanentCrystalsTotal, 118);
    assertTrue(resultVm.getState()!.leaderboardNotice.includes('本机'));
});

test('MetaUIViewModel 首页红点、难度选择、祝福、任务、图鉴与设置联动', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    await save.addCrystals(20);

    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const difficulties: DifficultyEntry[] = [
        { id: 'simple', name: '简单', enemyHpMultiplier: 1, enemyDamageMultiplier: 1, enemySpeedMultiplier: 1, spawnRateMultiplier: 1, targetCountMultiplier: 1, bossHpMultiplier: 1, bossMinions: 0, bossPhases: 2, arenaRadius: 900, rewardMultiplier: 1, enabled: true },
        { id: 'hard', name: '困难', enemyHpMultiplier: 1.5, enemyDamageMultiplier: 1.4, enemySpeedMultiplier: 1.15, spawnRateMultiplier: 1.25, targetCountMultiplier: 1.2, bossHpMultiplier: 1.5, bossMinions: 2, bossPhases: 3, arenaRadius: 900, rewardMultiplier: 1.3, enabled: true },
    ];
    const blessings: BlessingConfig[] = [
        {
            id: 'b_hp',
            branch: 'vitality',
            title: '生命之芽',
            description: '最大生命+5',
            maxLevel: 1,
            levels: [{ level: 1, cost: 10, effect: { stat: 'maxHp', operation: 'add', value: 5 } }],
            enabled: true,
        },
    ];
    const dailyTasks: DailyTaskConfig[] = [
        { id: 'dt_1', title: '清剿软糖怪', description: '击杀2只', type: 'kill_count', targetValue: 2, rewardId: 'r', weight: 10, enabled: true },
    ];
    const achievements: AchievementConfig[] = [
        { id: 'ac_1', title: '初次胜利', description: '击杀5只', category: 'kills', type: 'kill_count', targetValue: 5, rewardId: 'a', hidden: false, enabled: true },
    ];

    const blessingCtrl = new BlessingController(save, stats, blessings);
    const dailyCtrl = new DailyTaskController(save, bus, new SeededRandom(1), dailyTasks);
    const achCtrl = new AchievementController(save, bus, achievements);
    dailyCtrl.init('2026-12-05');
    dailyCtrl.addProgress('kill_count', 2, 'dt_1');

    const meta = new MetaUIViewModel(save, difficulties, blessings, dailyTasks, achievements, blessingCtrl, dailyCtrl, achCtrl, false);

    // 首页红点检测
    const home = meta.getHomeSummary();
    assertTrue(home.hasClaimableTasks);
    assertEquals(home.claimableCount, 1);
    assertFalse(home.leaderboardEnabled);

    // 难度选择
    assertTrue(meta.selectDifficulty('hard'));
    assertEquals(meta.getSelectedDifficultyId(), 'hard');

    // 购买祝福至满级
    const buyRes = await meta.buyBlessing('b_hp');
    assertTrue(buyRes.success);
    assertTrue(meta.getBlessingBranches()[0].isMaxLevel);

    // 图鉴不因读取而解锁
    const dex = meta.getBestiaryEntries([
        { id: 'starlight', category: 'skill', name: '星辉弹', description: '基础弹幕', unlockHint: '默认解锁' },
        { id: 'boss_1', category: 'boss', name: '蜜糖巨熊', description: '森林首领', unlockHint: '击败蜜糖巨熊' },
    ]);
    assertTrue(dex[0].unlocked);
    assertFalse(dex[1].unlocked);
    assertTrue(dex[1].displayName.includes('未解锁'));

    // 设置持久化
    const updated = await meta.updateSettings({ reduceFlash: true, qualityLevel: 'low' });
    assertTrue(updated.reduceFlash);
    assertEquals(updated.qualityLevel, 'low');
});
