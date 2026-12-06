import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { SkillCardPool, SkillPoolState } from '../../assets/scripts/game/skill/SkillCardPool';
import { FusionTransaction } from '../../assets/scripts/game/skill/FusionTransaction';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { BaseSkillConfig, FusionRecipe, SkillPoolConfig } from '../../assets/scripts/game/skill/SkillConfigTypes';

const TEST_BASE_SKILLS = {
    starlight: {
        id: 'starlight',
        name: '星辉弹',
        shortName: '弹',
        role: 'single',
        iconPath: '',
        tags: [],
        performance: { maxInstances: 10, usePooling: true },
        levels: [
            { level: 1, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 28, range: 360, targetMode: 'nearest' }] },
            { level: 2, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 34, range: 380, targetMode: 'nearest' }] },
            { level: 3, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 40, range: 400, targetMode: 'nearest' }] },
            { level: 4, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 46, range: 420, targetMode: 'nearest' }] },
            { level: 5, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 52, range: 440, targetMode: 'nearest' }] },
            { level: 6, name: '星辉弹', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 60, range: 460, targetMode: 'nearest' }] },
        ],
    },
    orbit: {
        id: 'orbit',
        name: '星环',
        shortName: '环',
        role: 'group',
        iconPath: '',
        tags: [],
        performance: { maxInstances: 10, usePooling: true },
        levels: [
            { level: 1, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 15, range: 90, targetMode: 'allInRange' }] },
            { level: 2, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 20, range: 95, targetMode: 'allInRange' }] },
            { level: 3, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 25, range: 100, targetMode: 'allInRange' }] },
            { level: 4, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 30, range: 105, targetMode: 'allInRange' }] },
            { level: 5, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 35, range: 110, targetMode: 'allInRange' }] },
            { level: 6, name: '星环', description: '', behaviors: [{ type: 'orbit', interval: 1.5, damage: 42, range: 120, targetMode: 'allInRange' }] },
        ],
    },
} as unknown as Record<string, BaseSkillConfig>;

const TEST_FUSIONS = {
    'starlight-orbit': {
        id: 'starlight-orbit',
        name: '星轨裂光',
        pair: ['starlight', 'orbit'],
        description: '',
        iconPath: '',
        tags: [],
        performance: { maxInstances: 10, usePooling: true },
        levels: [
            { level: 1, name: '星轨裂光', description: '', behaviors: [{ type: 'projectile', interval: 0.5, damage: 55, range: 420, targetMode: 'nearest' }] },
            { level: 2, name: '星轨裂光', description: '', behaviors: [{ type: 'projectile', interval: 0.45, damage: 70, range: 440, targetMode: 'nearest' }] },
            { level: 3, name: '星轨裂光', description: '', behaviors: [{ type: 'projectile', interval: 0.4, damage: 90, range: 460, targetMode: 'nearest' }] },
        ],
    },
} as unknown as Record<string, FusionRecipe>;

const TEST_POOL: SkillPoolConfig = {
    newSkillProtection: 3,
    fusionPity: 3,
    fusionCardWeight: 1.0,
    excludeMaxLevel: true,
    fallbackSupplyId: 'supply',
};

function makeState(base: Record<string, number> = {}, fusion: Record<string, number> = {}): SkillPoolState {
    return {
        baseSkills: new Map(Object.entries(base) as [string, number][]),
        fusionSkills: new Map(Object.entries(fusion) as [string, number][]),
        retiredSkills: new Set(),
        createdFusions: new Set(),
    };
}

test('SkillCardPool 开局生成新技能候选', () => {
    const pool = new SkillCardPool(TEST_BASE_SKILLS, TEST_FUSIONS, TEST_POOL, new SeededRandom(1));
    const cards = pool.drawThree(makeState({ starlight: 1 }));
    assertEquals(cards.length, 3);
    assertTrue(cards.some((c) => c.type === 'new-skill'));
});

test('SkillCardPool 满级后不再出现', () => {
    const pool = new SkillCardPool(TEST_BASE_SKILLS, TEST_FUSIONS, TEST_POOL, new SeededRandom(1));
    const state = makeState({ starlight: 6 });
    for (let i = 0; i < 20; i++) {
        const cards = pool.drawThree(state);
        assertTrue(!cards.some((c) => c.skillId === 'starlight' && c.type === 'upgrade-skill'));
    }
});

test('FusionTransaction 双 Lv6 可融合', () => {
    const tx = new FusionTransaction(TEST_FUSIONS);
    const state = {
        baseSkills: new Map([['starlight', 6], ['orbit', 6]] as [string, number][]),
        fusionSkills: new Map(),
        retiredSkills: new Set<string>(),
        createdFusions: new Set<string>(),
    };
    const result = tx.execute('starlight-orbit', state);
    assertTrue(result.success);
    assertEquals(state.fusionSkills.get('starlight-orbit'), 1);
    assertEquals(state.baseSkills.has('starlight'), false);
    assertTrue(state.retiredSkills.has('starlight'));
});

test('FusionTransaction 等级不足拒绝', () => {
    const tx = new FusionTransaction(TEST_FUSIONS);
    const state = {
        baseSkills: new Map([['starlight', 5], ['orbit', 6]] as [string, number][]),
        fusionSkills: new Map(),
        retiredSkills: new Set<string>(),
        createdFusions: new Set<string>(),
    };
    const result = tx.execute('starlight-orbit', state);
    assertEquals(result.success, false);
    assertTrue(state.baseSkills.has('starlight'));
});

test('SkillSystem 初始化星辉弹', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    sys.initialize();
    assertEquals(sys.getBaseLevel('starlight'), 1);
});

test('SkillSystem 升级并属性生效', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ attackSpeed: 1 });
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    sys.initialize();
    sys.addBaseSkill('orbit');
    const speed = stats.getFinalStat('attackSpeed');
    assertTrue(speed !== 0);
});

// ── P0-01 新增测试 ──────────────────────────────────────────────

test('P0-01 新技能首次获得发出 skill_unlocked', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));
    sys.addBaseSkill('starlight'); // 首次获得
    assertTrue(events.includes('skill_unlocked'), '应发出 skill_unlocked');
    assertTrue(events.includes('skill_picked'), '应发出 skill_picked');
});

test('P0-01 技能升级发出 skill_upgraded 不发 skill_unlocked', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    sys.addBaseSkill('starlight'); // Lv1（首次）
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));
    sys.addBaseSkill('starlight'); // Lv2（升级）
    assertTrue(events.includes('skill_upgraded'), '应发出 skill_upgraded');
    assertTrue(!events.includes('skill_unlocked'), '升级不应发出 skill_unlocked');
});

test('P0-01 融合成功发出 fusion_created 携带 fusionId', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    // 升到 Lv6
    for (let i = 0; i < 6; i++) sys.addBaseSkill('starlight');
    for (let i = 0; i < 6; i++) sys.addBaseSkill('orbit');
    const events: { type: string; payload: unknown }[] = [];
    bus.on('*', (e) => events.push({ type: e.type, payload: e.payload }));
    const result = sys.fuse('starlight-orbit');
    assertTrue(result.success, '融合应成功');
    const fev = events.find((e) => e.type === 'fusion_created');
    assertTrue(fev !== undefined, '应发出 fusion_created');
    assertEquals((fev!.payload as { fusionId: string }).fusionId, 'starlight-orbit');
});

test('P0-01 融合失败不发出 fusion_created', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    // starlight Lv5，orbit Lv6 — 不满足双 Lv6
    for (let i = 0; i < 5; i++) sys.addBaseSkill('starlight');
    for (let i = 0; i < 6; i++) sys.addBaseSkill('orbit');
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));
    const result = sys.fuse('starlight-orbit');
    assertEquals(result.success, false);
    assertTrue(!events.includes('fusion_created'), '失败不应发出 fusion_created');
});

test('P0-01 重复添加已满级技能不发事件', () => {
    const bus = new EventBus();
    const stats = new CombatStatService();
    const sys = new SkillSystem(
        { baseSkills: TEST_BASE_SKILLS, fusions: TEST_FUSIONS, pool: TEST_POOL, seed: 1 },
        bus,
        stats
    );
    for (let i = 0; i < 6; i++) sys.addBaseSkill('starlight');
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));
    const result = sys.addBaseSkill('starlight'); // 已满级，应返回 false
    assertEquals(result, false);
    assertEquals(events.length, 0, '满级重复操作不应发出任何事件');
});
