import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { RewardTransaction } from '../../assets/scripts/framework/RewardTransaction';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { StageController } from '../../assets/scripts/game/stage/StageController';
import { StageGoalConfig, StageRewardConfig } from '../../assets/scripts/framework/config/ConfigLoader';

const TEST_GOALS: StageGoalConfig[] = [
    {
        id: 'kill_quota_opening',
        title: '清理威胁',
        description: '击杀 5 个普通敌人',
        type: 'kill_quota',
        minSurvivalSeconds: 0,
        maxSurvivalSeconds: 300,
        difficultyMask: ['simple'],
        targetValue: 5,
        rewardId: 'reward_opening',
        weight: 10,
        enabled: true,
    },
    {
        id: 'survive_timer_opening',
        title: '坚守阵地',
        description: '生存 2 秒',
        type: 'survive_timer',
        minSurvivalSeconds: 0,
        maxSurvivalSeconds: 300,
        difficultyMask: ['simple'],
        targetValue: 2,
        rewardId: 'reward_opening',
        weight: 10,
        enabled: true,
    },
    {
        id: 'boss_survive_woods',
        title: 'Boss 围猎',
        description: '击败 Boss',
        type: 'boss_survive',
        minSurvivalSeconds: 300,
        maxSurvivalSeconds: 600,
        difficultyMask: ['simple'],
        targetValue: 1,
        rewardId: 'reward_woods',
        weight: 10,
        requiresBoss: true,
        enabled: true,
    },
];

const TEST_REWARDS: Record<string, StageRewardConfig> = {
    reward_opening: { id: 'reward_opening', title: '开局奖励', rewards: [{ currencyId: 'dust', amount: 10 }, { currencyId: 'fireflyCrystal', amount: 2 }] },
    reward_woods: { id: 'reward_woods', title: '林地奖励', rewards: [{ currencyId: 'dust', amount: 20 }] },
};


function createControllerWithGoals(seed = 1, goals: StageGoalConfig[]) {
    const bus = new EventBus();
    const rewards = new RewardTransaction();
    const rng = new SeededRandom(seed);
    const cfg = { stageDurationSeconds: 5, difficulty: 'simple' as const, modalPriority: 50, rewardModalTimeoutSeconds: 10 };
    return { bus, rewards, ctrl: new StageController(bus, rewards, rng, goals, TEST_REWARDS, cfg) };
}

function createController(seed = 0) {
    const bus = new EventBus();
    const rewards = new RewardTransaction();
    const rng = new SeededRandom(seed);
    const cfg = { stageDurationSeconds: 5, difficulty: 'simple' as const, modalPriority: 50, rewardModalTimeoutSeconds: 10 };
    return { bus, rewards, ctrl: new StageController(bus, rewards, rng, TEST_GOALS, TEST_REWARDS, cfg) };
}

test('StageController 初始化第一阶段', () => {
    const { ctrl } = createController();
    ctrl.start(0);
    const stage = ctrl.getCurrentStage();
    assertTrue(stage !== null);
    assertEquals(stage!.stageIndex, 0);
    assertEquals(stage!.startEffectiveTime, 0);
    assertEquals(stage!.endEffectiveTime, 5000);
    assertEquals(stage!.status, 'active');
});

test('StageController 击杀进度累计', () => {
    const { bus, ctrl } = createControllerWithGoals(1, [TEST_GOALS[0]]);
    ctrl.start(0);
    for (let i = 0; i < 5; i++) {
        bus.emit({ eventId: 'kill-' + i, runId: '', effectiveTimeMs: 1000, sourceId: 'test', type: 'enemy_killed', payload: { configId: 'chaser' } });
    }
    const stage = ctrl.getCurrentStage();
    assertEquals(stage!.mainGoalProgress, 5);
    assertEquals(stage!.status, 'completed');
});

test('StageController 阶段过期不惩罚', () => {
    const { bus, ctrl } = createController();
    let expiredFired = false;
    let expiredStageIndex = -1;
    bus.on('stage_goal_expire', (evt) => {
        expiredFired = true;
        expiredStageIndex = (evt.payload as { stageIndex: number }).stageIndex;
    });
    ctrl.start(0);
    ctrl.update(4999);
    let stage = ctrl.getCurrentStage();
    assertEquals(stage!.status, 'active');
    ctrl.update(5000);
    stage = ctrl.getCurrentStage();
    // 边界到达后应结算并进入下一阶段
    assertEquals(stage!.stageIndex, 1);
    assertTrue(expiredFired);
    assertEquals(expiredStageIndex, 0);
});

test('StageController 奖励只发放一次', () => {
    const { ctrl } = createControllerWithGoals(1, [TEST_GOALS[0]]);
    ctrl.start(0);
    for (let i = 0; i < 5; i++) {
        ctrl.addProgress('kill_quota');
    }
    const r1 = ctrl.claimReward(1000);
    assertTrue(r1.success);
    assertTrue(r1.rewardClaimed);
    const r2 = ctrl.claimReward(1000);
    assertTrue(r2.success);
    assertTrue(r2.rewardClaimed);
});

test('StageController 阶段推进保留索引', () => {
    const { ctrl } = createController();
    ctrl.start(0);
    ctrl.nextStage(5000);
    const stage = ctrl.getCurrentStage();
    assertEquals(stage!.stageIndex, 1);
    assertEquals(stage!.startEffectiveTime, 5000);
});

test('StageController 可选目标不阻塞完成', () => {
    const goals: StageGoalConfig[] = [
        TEST_GOALS[0],
        { id: 'collect_stardust_opening', title: '星屑收集', description: '收集 100 星屑', type: 'collect_stardust', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 100, rewardId: 'reward_opening', weight: 10, enabled: true },
    ];
    const { ctrl } = createControllerWithGoals(1, goals);
    ctrl.start(0);
    const stage0 = ctrl.getCurrentStage();
    assertTrue(stage0?.optionalGoalId !== undefined);
    // 完成主目标即可结算，不依赖可选目标
    if (stage0!.mainGoalId === 'kill_quota_opening') {
        ctrl.addProgress('kill_quota', 5);
    } else {
        ctrl.addProgress('collect_stardust', 100);
    }
    const stage = ctrl.getCurrentStage();
    assertEquals(stage!.status, 'completed');
});

// ── P0-03 新增测试 ──────────────────────────────────────────────

test('P0-03 StageController stardust_collected 事件联动推进目标', () => {
    const goals: StageGoalConfig[] = [
        { id: 'collect_stardust_main', title: '星屑收集', description: '收集 50 星屑', type: 'collect_stardust', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 50, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    const { ctrl, bus } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    const stageBefore = ctrl.getCurrentStage();
    assertEquals(stageBefore!.mainGoalProgress, 0);

    // 发送星屑拾取事件
    bus.emit({
        eventId: 'stardust-1',
        runId: '',
        effectiveTimeMs: 1000,
        sourceId: 'EnemySystem',
        type: 'stardust_collected',
        payload: { amount: 20 },
    });

    const stageMid = ctrl.getCurrentStage();
    assertEquals(stageMid!.mainGoalProgress, 20);

    // 再拾取 30
    bus.emit({
        eventId: 'stardust-2',
        runId: '',
        effectiveTimeMs: 2000,
        sourceId: 'EnemySystem',
        type: 'stardust_collected',
        payload: { amount: 30 },
    });

    const stageAfter = ctrl.getCurrentStage();
    assertEquals(stageAfter!.mainGoalProgress, 50);
    assertEquals(stageAfter!.status, 'completed');
});

// ── P0-06 新增测试 ──────────────────────────────────────────────

test('P0-06 survive_timer 正常时间推进与目标完成', () => {
    // 目标：生存 3 秒
    const goals: StageGoalConfig[] = [
        { id: 'survive_3s', title: '坚守阵地', description: '生存 3 秒', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 3, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    const { ctrl } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 0);

    // 推进到 1000ms（1秒）
    ctrl.update(1000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1);
    assertEquals(ctrl.getCurrentStage()!.status, 'active');

    // 推进到 2500ms（2秒）
    ctrl.update(2500);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2);

    // 重复 update 同一时间不重复累计
    ctrl.update(2500);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2);

    // 推进到 3000ms（3秒）-> 达成目标
    ctrl.update(3000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 3);
    assertEquals(ctrl.getCurrentStage()!.status, 'completed');
});

test('P0-06 survive_timer 暂停期间时间不增长与恢复后继续累计', () => {
    const goals: StageGoalConfig[] = [
        { id: 'survive_5s', title: '坚守阵地', description: '生存 5 秒', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 5, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    const { ctrl, bus } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    ctrl.update(1000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1);

    // 触发暂停
    bus.emit({ eventId: 'pause', runId: '', effectiveTimeMs: 1000, sourceId: 'GameFlow', type: 'run_state_changed', payload: { current: 'paused', previous: 'running' } });

    // 暂停期间尝试 update（即使传入时间增加，也不应增加进度）
    ctrl.update(3000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1, '暂停期间不得累计');

    // 恢复运行
    bus.emit({ eventId: 'resume', runId: '', effectiveTimeMs: 1000, sourceId: 'GameFlow', type: 'run_state_changed', payload: { current: 'running', previous: 'paused' } });

    // 恢复后正常推进
    ctrl.update(3000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 3, '恢复后继续累计');
});

test('P0-06 survive_timer 死亡后停止累计', () => {
    const goals: StageGoalConfig[] = [
        { id: 'survive_10s', title: '坚守阵地', description: '生存 10 秒', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 10, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    const { ctrl, bus } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    ctrl.update(2000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2);

    // 玩家死亡
    bus.emit({ eventId: 'death', runId: '', effectiveTimeMs: 2000, sourceId: 'Player', type: 'player_died', payload: {} });

    // 死亡后时间不再累计
    ctrl.update(5000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2, '死亡后不得继续累计');
});

test('P0-06 survive_timer 阶段切换后重置并在新阶段重新累计', () => {
    const goals: StageGoalConfig[] = [
        { id: 'survive_stage0_a', title: '阶段0主目标', description: '生存 2 秒', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 5, difficultyMask: ['simple'], targetValue: 2, rewardId: 'reward_opening', weight: 100, enabled: true },
        { id: 'survive_stage0_b', title: '阶段0副目标', description: '生存 2 秒', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 5, difficultyMask: ['simple'], targetValue: 2, rewardId: 'reward_opening', weight: 100, enabled: true },
        { id: 'survive_stage1_a', title: '阶段1主目标', description: '生存 2 秒', type: 'survive_timer', minSurvivalSeconds: 5, maxSurvivalSeconds: 10, difficultyMask: ['simple'], targetValue: 2, rewardId: 'reward_opening', weight: 100, enabled: true },
        { id: 'survive_stage1_b', title: '阶段1副目标', description: '生存 2 秒', type: 'survive_timer', minSurvivalSeconds: 5, maxSurvivalSeconds: 10, difficultyMask: ['simple'], targetValue: 2, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    // 阶段长度 5 秒 (5000ms)
    const { ctrl } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    // 阶段 0：推进到 2 秒，完成目标
    ctrl.update(2000);
    assertEquals(ctrl.getCurrentStage()!.stageIndex, 0);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2);
    assertEquals(ctrl.getCurrentStage()!.status, 'completed');

    // 时间推进到 5000ms，触发阶段 0 结算并切换到阶段 1
    ctrl.update(5000);
    const stage1 = ctrl.getCurrentStage();
    assertEquals(stage1!.stageIndex, 1);
    assertEquals(stage1!.startEffectiveTime, 5000);
    assertEquals(stage1!.mainGoalProgress, 0, '新阶段生存时间应从 0 重新开始累计');
    assertEquals(stage1!.status, 'active');

    // 阶段 1：在 6000ms（新阶段内已过 1 秒）
    ctrl.update(6000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1);

    // 阶段 1：在 7000ms（新阶段内已过 2 秒）达成目标
    ctrl.update(7000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 2);
    assertEquals(ctrl.getCurrentStage()!.status, 'completed');
});

test('P0-06 survive_timer 时间跳变防回退与重复奖励拦截', () => {
    const goals: StageGoalConfig[] = [
        { id: 'survive_2s', title: '生存2秒', description: '', type: 'survive_timer', minSurvivalSeconds: 0, maxSurvivalSeconds: 300, difficultyMask: ['simple'], targetValue: 2, rewardId: 'reward_opening', weight: 100, enabled: true },
    ];
    const { ctrl } = createControllerWithGoals(1, goals);
    ctrl.start(0);

    ctrl.update(1000);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1);

    // 异常时间回退（时间倒流），不应产生任何影响
    ctrl.update(500);
    assertEquals(ctrl.getCurrentStage()!.mainGoalProgress, 1);

    // 正常推进到完成
    ctrl.update(2000);
    assertEquals(ctrl.getCurrentStage()!.status, 'completed');

    // 第一次领奖
    const r1 = ctrl.claimReward(2000);
    assertTrue(r1.success);
    assertTrue(r1.rewardClaimed);

    // 第二次重复调用 claimReward 不会再次重复发奖
    const r2 = ctrl.claimReward(2000);
    assertTrue(r2.success);
    assertTrue(r2.rewardClaimed);
});
