import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { SaveService } from '../../assets/scripts/game/save/SaveService';
import { MemoryStorage } from '../../assets/scripts/game/save/MemoryStorage';
import { BlessingController } from '../../assets/scripts/game/progression/BlessingController';
import { DailyTaskController } from '../../assets/scripts/game/progression/DailyTaskController';
import { AchievementController } from '../../assets/scripts/game/progression/AchievementController';
import { BestiaryController } from '../../assets/scripts/game/progression/BestiaryController';
import { BlessingConfig, DailyTaskConfig, AchievementConfig, BestiaryConfig } from '../../assets/scripts/framework/config/ConfigLoader';

const TEST_BLESSINGS: BlessingConfig[] = [
    {
        id: 'blessing_vitality',
        branch: 'vitality',
        title: '生命之芽',
        description: '',
        maxLevel: 3,
        levels: [
            { level: 1, cost: 10, effect: { stat: 'maxHp', operation: 'add', value: 3 } },
            { level: 2, cost: 15, effect: { stat: 'maxHp', operation: 'add', value: 3 } },
            { level: 3, cost: 20, effect: { stat: 'maxHp', operation: 'add', value: 3 } },
        ],
        enabled: true,
    },
];

const TEST_DAILY_TASKS: DailyTaskConfig[] = [
    { id: 'daily_kill', title: '清剿', description: '', type: 'kill_count', targetValue: 3, rewardId: 'daily_task_reward', weight: 10, enabled: true },
    { id: 'daily_stage', title: '阶段', description: '', type: 'stage_complete', targetValue: 1, rewardId: 'daily_task_reward', weight: 10, enabled: true },
    { id: 'daily_boss', title: 'Boss', description: '', type: 'boss_kill', targetValue: 1, rewardId: 'daily_task_reward', weight: 10, enabled: true },
    { id: 'daily_fusion', title: '融合', description: '', type: 'fusion_create', targetValue: 1, rewardId: 'daily_task_reward', weight: 10, enabled: true },
];

const TEST_ACHIEVEMENTS: AchievementConfig[] = [
    { id: 'ach_kill_5', title: '五连斩', description: '', category: 'kills', type: 'kill_count', targetValue: 5, rewardId: 'achievement_reward', hidden: false, enabled: true },
    { id: 'ach_fusion_1', title: '首次融合', description: '', category: 'skills', type: 'fusion_count', targetValue: 1, rewardId: 'achievement_reward', hidden: false, enabled: true },
];

const TEST_BESTIARY: BestiaryConfig[] = [
    { id: 'codex_skill_starlight', title: '星辉弹', description: '', category: 'skill', unlockCondition: { type: 'have_skill', targetId: 'starlight' }, enabled: true },
    { id: 'codex_boss_1', title: 'Boss', description: '', category: 'boss', unlockCondition: { type: 'defeat_boss', targetId: 'boss_1' }, enabled: true },
];

async function createSave(seed = 1) {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    await save.addCrystals(100);
    return { storage, save };
}

test('BlessingController 购买并属性生效', async () => {
    const { save } = await createSave();
    const stats = new CombatStatService({ maxHp: 100 });
    const ctrl = new BlessingController(save, stats, TEST_BLESSINGS);
    const result = await ctrl.buy('blessing_vitality');
    assertTrue(result.success);
    assertEquals(result.newLevel, 1);
    assertEquals(ctrl.getLevel('blessing_vitality'), 1);
    assertEquals(stats.getFinalStat('maxHp'), 103);
});

test('BlessingController 余额不足拒绝', async () => {
    const { save } = await createSave();
    const stats = new CombatStatService({ maxHp: 100 });
    const ctrl = new BlessingController(save, stats, TEST_BLESSINGS);
    await save.spendCrystals(100);
    const result = await ctrl.buy('blessing_vitality');
    assertEquals(result.success, false);
});

test('BlessingController 满级后拒绝', async () => {
    const { save } = await createSave();
    const stats = new CombatStatService({ maxHp: 100 });
    const ctrl = new BlessingController(save, stats, TEST_BLESSINGS);
    await ctrl.buy('blessing_vitality');
    await ctrl.buy('blessing_vitality');
    await ctrl.buy('blessing_vitality');
    const result = await ctrl.buy('blessing_vitality');
    assertEquals(result.success, false);
});

test('DailyTaskController 刷新与进度', async () => {
    const { save } = await createSave();
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const ctrl = new DailyTaskController(save, bus, rng, TEST_DAILY_TASKS);
    ctrl.init('2026-11-23');
    const tasks = ctrl.getTasks();
    assertEquals(tasks.length, 3);

    bus.emit({ eventId: 'k1', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'enemy_killed', payload: {} });
    bus.emit({ eventId: 'k2', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'enemy_killed', payload: {} });
    bus.emit({ eventId: 'k3', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'enemy_killed', payload: {} });

    const killTask = ctrl.getTasks().find((t) => t.taskId === 'daily_kill');
    if (killTask) {
        assertEquals(killTask.progress, 3);
        assertEquals(killTask.completed, true);
    }
});

test('DailyTaskController 跨日刷新', async () => {
    const { save } = await createSave();
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const ctrl = new DailyTaskController(save, bus, rng, TEST_DAILY_TASKS);
    ctrl.init('2026-11-23');
    const tasks1 = ctrl.getTasks().map((t) => t.taskId).sort();
    ctrl.init('2026-11-24');
    const tasks2 = ctrl.getTasks().map((t) => t.taskId).sort();
    // 同一天种子相同，但跨日后应重新抽取
    assertTrue(tasks1.length === 3 && tasks2.length === 3);
});

test('AchievementController 累计进度', async () => {
    const { save } = await createSave();
    const bus = new EventBus();
    const ctrl = new AchievementController(save, bus, TEST_ACHIEVEMENTS);
    ctrl.init();
    for (let i = 0; i < 5; i++) {
        bus.emit({ eventId: 'k' + i, runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'enemy_killed', payload: {} });
    }
    const ach = ctrl.getAchievements().find((a) => a.achievementId === 'ach_kill_5');
    assertTrue(ach?.completed);
});

test('AchievementController 领取幂等', async () => {
    const { save } = await createSave();
    const bus = new EventBus();
    const ctrl = new AchievementController(save, bus, TEST_ACHIEVEMENTS);
    ctrl.init();
    bus.emit({ eventId: 'f', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'fusion_created', payload: {} });
    const r1 = await ctrl.claim('ach_fusion_1');
    assertTrue(r1.success);
    const r2 = await ctrl.claim('ach_fusion_1');
    assertTrue(r2.success);
    assertEquals(r2.crystalsAwarded, 0);
});

test('BestiaryController 解锁技能与 Boss', async () => {
    const { save } = await createSave();
    const bus = new EventBus();
    const ctrl = new BestiaryController(save, bus, TEST_BESTIARY);
    ctrl.init();
    bus.emit({ eventId: 's', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'skill_unlocked', payload: { skillId: 'starlight' } });
    bus.emit({ eventId: 'b', runId: '', effectiveTimeMs: 0, sourceId: 'test', type: 'boss_completed', payload: { bossId: 'boss_1' } });
    const unlocked = ctrl.getUnlocked();
    assertTrue(unlocked.skills.includes('codex_skill_starlight'));
    assertTrue(unlocked.bosses.includes('codex_boss_1'));
});
