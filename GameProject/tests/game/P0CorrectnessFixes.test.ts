import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { SaveService } from '../../assets/scripts/game/save/SaveService';
import { MemoryStorage } from '../../assets/scripts/game/save/MemoryStorage';
import { DailyTaskController } from '../../assets/scripts/game/progression/DailyTaskController';
import { AchievementController } from '../../assets/scripts/game/progression/AchievementController';
import { BlessingController } from '../../assets/scripts/game/progression/BlessingController';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { AchievementConfig, BlessingConfig, DailyTaskConfig } from '../../assets/scripts/framework/config/ConfigLoader';
import { BaseSkillConfig, FusionRecipe, SkillPoolConfig } from '../../assets/scripts/game/skill/SkillConfigTypes';

const DAILY_FIXTURES: DailyTaskConfig[] = [
    { id: 'daily_kill', title: '清剿', description: '击杀3只软糖怪', type: 'kill_count', targetValue: 3, rewardId: 'r1', weight: 10, enabled: true },
    { id: 'daily_stage', title: '阶段', description: '完成1个阶段', type: 'stage_complete', targetValue: 1, rewardId: 'r2', weight: 10, enabled: true },
    { id: 'daily_boss', title: 'Boss', description: '击败1个Boss', type: 'boss_kill', targetValue: 1, rewardId: 'r3', weight: 10, enabled: true },
];

const ACHIEVEMENT_FIXTURES: AchievementConfig[] = [
    { id: 'ach_kill_5', title: '五连斩', description: '累计击杀5只', category: 'kills', type: 'kill_count', targetValue: 5, rewardId: 'a1', hidden: false, enabled: true },
];

const BLESSING_FIXTURES: BlessingConfig[] = [
    {
        id: 'blessing_vitality',
        branch: 'vitality',
        title: '生命之芽',
        description: '提升最大生命值',
        maxLevel: 3,
        levels: [
            { level: 1, cost: 10, effect: { stat: 'maxHp', operation: 'add', value: 5 } },
            { level: 2, cost: 15, effect: { stat: 'maxHp', operation: 'add', value: 5 } },
            { level: 3, cost: 20, effect: { stat: 'maxHp', operation: 'add', value: 5 } },
        ],
        enabled: true,
    },
];

const BASE_SKILLS: Record<string, BaseSkillConfig> = {
    starlight: {
        id: 'starlight',
        name: '星辉弹',
        shortName: '星辉',
        role: 'single',
        iconPath: 'art/skills/skill-starlight.png',
        tags: ['projectile'],
        performance: { maxInstances: 40, usePooling: true },
        levels: [
            {
                level: 1,
                name: '星辉弹 Lv1',
                description: 'Lv1',
                behaviors: [],
                statContributions: [{ stat: 'damage', operation: 'add', value: 10 }],
            },
            {
                level: 2,
                name: '星辉弹 Lv2',
                description: 'Lv2',
                behaviors: [],
                statContributions: [{ stat: 'damage', operation: 'add', value: 25 }],
            },
        ],
    },
};

const FUSION_RECIPES: Record<string, FusionRecipe> = {};
const POOL_CONFIG: SkillPoolConfig = {
    newSkillProtection: 2,
    fusionPity: 3,
    fusionCardWeight: 20,
    excludeMaxLevel: true,
    fallbackSupplyId: 'supply_voucher',
};

test('P0-Fix DailyTaskController 同任务连续与并发领取只发一次结晶且保持 claimed=true', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    const bus = new EventBus();
    const ctrl = new DailyTaskController(save, bus, new SeededRandom(1), DAILY_FIXTURES);
    ctrl.init('2026-12-05');
    ctrl.addProgress('kill_count', 3, 'daily_kill');

    const [r1, r2] = await Promise.all([ctrl.claim('daily_kill'), ctrl.claim('daily_kill')]);
    const r3 = await ctrl.claim('daily_kill');

    assertEquals((r1.crystalsAwarded ?? 0) + (r2.crystalsAwarded ?? 0) + (r3.crystalsAwarded ?? 0), 5);
    assertEquals(save.getData().progression.fireflyCrystals, 5);
    const task = ctrl.getTasks().find((t) => t.taskId === 'daily_kill');
    assertTrue(task?.claimed);
});

test('P0-Fix DailyTaskController 同日新实例重启恢复任务、进度与领取状态', async () => {
    const storage = new MemoryStorage();
    const save1 = new SaveService(storage);
    await save1.load();
    const bus1 = new EventBus();
    const ctrl1 = new DailyTaskController(save1, bus1, new SeededRandom(1), DAILY_FIXTURES);
    ctrl1.init('2026-12-05');
    ctrl1.addProgress('kill_count', 2, 'daily_kill');
    // 等待异步 persist 落盘
    await new Promise((r) => setTimeout(r, 10));

    // 模拟同日重启新建 SaveService 与 DailyTaskController
    const save2 = new SaveService(storage);
    await save2.load();
    const bus2 = new EventBus();
    const ctrl2 = new DailyTaskController(save2, bus2, new SeededRandom(99), DAILY_FIXTURES);
    ctrl2.init('2026-12-05');

    const restored = ctrl2.getTasks().find((t) => t.taskId === 'daily_kill');
    assertEquals(restored?.progress, 2);
    assertFalse(restored?.claimed);
});

test('P0-Fix AchievementController 并发领取同一成就只发一次结晶', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    const bus = new EventBus();
    const ctrl = new AchievementController(save, bus, ACHIEVEMENT_FIXTURES);
    ctrl.init();
    await ctrl.addProgress('kill_count', 5);

    const [r1, r2] = await Promise.all([ctrl.claim('ach_kill_5'), ctrl.claim('ach_kill_5')]);
    assertEquals((r1.crystalsAwarded ?? 0) + (r2.crystalsAwarded ?? 0), 10);
    assertEquals(save.getData().progression.fireflyCrystals, 10);
});

test('P0-Fix BlessingController 并发购买同一祝福不双扣且余额等级一致', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    await save.addCrystals(12);
    const stats = new CombatStatService({ maxHp: 100 });
    const ctrl = new BlessingController(save, stats, BLESSING_FIXTURES);

    const [r1, r2] = await Promise.all([ctrl.buy('blessing_vitality'), ctrl.buy('blessing_vitality')]);
    const okCount = [r1, r2].filter((r) => r.success).length;
    assertEquals(okCount, 1);
    assertEquals(ctrl.getLevel('blessing_vitality'), 1);
    assertEquals(save.getData().progression.fireflyCrystals, 2);
    assertEquals(stats.getFinalStat('maxHp'), 105);
});

test('P0-Fix SaveService 迁移 V2.1.3 字符串 0/1 设置与分难度旧成绩', async () => {
    const storage = new MemoryStorage();
    await storage.setItem('m0.sound.v1', '0');
    await storage.setItem('m0.reduce-flash.v1', '1');
    await storage.setItem('m0.reduce-camera-motion.v1', '1');
    await storage.setItem('m0.best-record.v1.hard', JSON.stringify({ time: 720, kills: 450, level: 18 }));

    const save = new SaveService(storage);
    const data = await save.load();

    assertFalse(data.settings.soundEnabled);
    assertFalse(data.settings.musicEnabled);
    assertTrue(data.settings.reduceFlash);
    assertTrue(data.settings.reduceCameraMotion);
    assertEquals(data.records.bestTime, 720);
    assertEquals(data.records.bestKills, 450);
    assertEquals(data.records.bestLevel, 18);
});

test('P0-Fix SkillSystem 升级与重置精确清理 skill:* 来源，不残留旧等级叠加', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ damage: 0 });
    const skills = new SkillSystem(
        { baseSkills: BASE_SKILLS, fusions: FUSION_RECIPES, pool: POOL_CONFIG, seed: 1 },
        bus,
        stats
    );

    skills.initialize(); // Lv1: +10
    assertEquals(stats.getFinalStat('damage'), 10);

    skills.addBaseSkill('starlight'); // Lv2: +25（必须替换旧 Lv1，而非叠加为 35）
    assertEquals(stats.getFinalStat('damage'), 25);

    skills.reset();
    assertEquals(stats.getFinalStat('damage'), 0);
    assertEquals(skills.getBaseSkills().length, 0);
});

test('BalanceAlign BlessingController multiply 类祝福 Lv5 按线性加算为 +5% 而非 505%', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    await save.addCrystals(500);
    const stats = new CombatStatService({ moveSpeed: 220 });
    const swiftBlessing: BlessingConfig[] = [
        {
            id: 'blessing_swift',
            branch: 'swift',
            title: '轻风步伐',
            description: '移速 +1%/级',
            maxLevel: 5,
            levels: [1, 2, 3, 4, 5].map((level) => ({
                level,
                cost: 10,
                effect: { stat: 'moveSpeed', operation: 'multiply', value: 1.01 },
            })),
            enabled: true,
        },
    ];
    const ctrl = new BlessingController(save, stats, swiftBlessing);
    for (let i = 0; i < 5; i++) {
        assertTrue((await ctrl.buy('blessing_swift')).success);
    }
    const finalSpeed = stats.getFinalStat('moveSpeed');
    // 220 * 1.05 = 231（绝不能是 220 * 5.05 = 1111）
    assertEquals(Math.round(finalSpeed), 231);
});

test('BalanceAlign SkillSystem 长冷却技能不污染全局 attackSpeed 为负数', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ attackSpeed: 1 });
    const pulseSkill: Record<string, BaseSkillConfig> = {
        ...BASE_SKILLS,
        pulse: {
            id: 'pulse',
            name: '脉冲花',
            shortName: '花',
            role: 'group',
            iconPath: '',
            tags: ['pulse'],
            performance: { maxInstances: 5, usePooling: true },
            levels: [
                {
                    level: 1,
                    name: '脉冲花',
                    description: '4.0s 脉冲',
                    behaviors: [{ type: 'pulse', interval: 4.0, damage: 28, range: 140, radius: 140, targetMode: 'allInRange' }],
                },
            ],
        },
    };
    const skills = new SkillSystem({ baseSkills: pulseSkill, fusions: {}, pool: POOL_CONFIG, seed: 1 }, bus, stats);
    skills.initialize();
    skills.addBaseSkill('pulse');
    assertEquals(stats.getFinalStat('attackSpeed'), 1);
});
