import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { DifficultyEntry, EnemyEntry, SpawnThemeEntry } from '../../assets/scripts/framework/config/ConfigLoader';
import { DamageSystem } from '../../assets/scripts/game/combat/DamageSystem';
import { ProjectileSystem } from '../../assets/scripts/game/combat/ProjectileSystem';
import { EnemySystem } from '../../assets/scripts/game/enemy/EnemySystem';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { AttackBehavior, BaseSkillConfig, FusionRecipe, SkillPoolConfig } from '../../assets/scripts/game/skill/SkillConfigTypes';

const TEST_POOL: SkillPoolConfig = {
    newSkillProtection: 3,
    fusionPity: 3,
    fusionCardWeight: 1,
    excludeMaxLevel: true,
    fallbackSupplyId: 'supply',
};

const TEST_ENEMIES = {
    chaser: {
        id: 'chaser', role: 'melee_chaser', hp: 1000, moveSpeed: 0, contactDamage: 0,
        radius: 16, xpReward: 2, stardustReward: 3, enabled: true,
    },
} as unknown as Record<string, EnemyEntry>;

const TEST_THEMES = [{
    id: 'opening', startSeconds: 0, endSeconds: 600, enemyWeights: { chaser: 1 },
    spawnRate: 1, eliteChance: 0, targetCountMultiplier: 1, enabled: true,
}] as unknown as SpawnThemeEntry[];

const TEST_DIFFICULTY = {
    id: 'simple', name: '简单', enemyHpMultiplier: 1, enemyDamageMultiplier: 1,
    enemySpeedMultiplier: 1, spawnRateMultiplier: 1, targetCountMultiplier: 1,
    bossHpMultiplier: 1, bossMinions: 0, bossPhases: 1, arenaRadius: 300,
    rewardMultiplier: 1, enabled: true,
} as unknown as DifficultyEntry;

function makeBehavior(overrides: Partial<AttackBehavior> = {}): AttackBehavior {
    return {
        type: 'projectile', interval: 10, damage: 10, range: 500,
        speed: 0, targetMode: 'nearest', ...overrides,
    };
}

function makeSkillConfig(behavior: AttackBehavior): Record<string, BaseSkillConfig> {
    const levels = Array.from({ length: 6 }, (_, index) => ({
        level: index + 1, name: 'test', description: '', behaviors: [behavior],
    }));
    return {
        starlight: {
            id: 'starlight', name: '星辉弹', shortName: '弹', role: 'single', iconPath: '',
            tags: [], performance: { maxInstances: 10, usePooling: true }, levels,
        },
        orbit: {
            id: 'orbit', name: '星环', shortName: '环', role: 'group', iconPath: '',
            tags: [], performance: { maxInstances: 10, usePooling: true }, levels,
        },
    } as unknown as Record<string, BaseSkillConfig>;
}

function makeFusionConfig(behavior: AttackBehavior): Record<string, FusionRecipe> {
    return {
        'starlight-orbit': {
            id: 'starlight-orbit', name: '星轨裂光', pair: ['starlight', 'orbit'],
            description: '', iconPath: '', tags: [], performance: { maxInstances: 10, usePooling: true },
            levels: [{ level: 1, name: '星轨裂光', description: '', behaviors: [behavior] }],
        },
    } as unknown as Record<string, FusionRecipe>;
}

function setup(baseBehavior: AttackBehavior, fusionBehavior = baseBehavior, seed = 1) {
    const bus = new EventBus();
    const rng = new SeededRandom(seed);
    const enemies = new EnemySystem(bus, rng, {
        maxEnemies: 20, recycleDistance: 2000, openingWaveCount: 10,
        openingSpawnMin: 0, openingSpawnMax: 0,
    }, TEST_ENEMIES, TEST_THEMES, TEST_DIFFICULTY);
    enemies.spawnOpeningWave(0, 0);
    const skillSystem = new SkillSystem({
        baseSkills: makeSkillConfig(baseBehavior),
        fusions: makeFusionConfig(fusionBehavior),
        pool: TEST_POOL,
        seed,
    }, bus, new CombatStatService());
    skillSystem.initialize();
    const damage = new DamageSystem(bus);
    return { enemies, skillSystem, damage, projectiles: new ProjectileSystem(skillSystem, enemies, damage, new SeededRandom(seed)) };
}

function placeEnemies(system: EnemySystem, positions: Array<{ x: number; y: number }>): void {
    const enemies = system.getEnemies() as unknown as Array<{ position: { x: number; y: number }; hp: number; maxHp: number }>;
    enemies.splice(positions.length);
    positions.forEach((position, index) => {
        enemies[index].position = { ...position };
        enemies[index].hp = 1000;
        enemies[index].maxHp = 1000;
    });
}

test('ProjectileSystem 基础技能与融合技能使用独立冷却', () => {
    const base = makeBehavior({ interval: 10 });
    const fusion = makeBehavior({ interval: 0.5, speed: 100 });
    const ctx = setup(base, fusion);
    placeEnemies(ctx.enemies, [{ x: 300, y: 0 }]);
    for (let i = 0; i < 6; i++) {
        ctx.skillSystem.addBaseSkill('starlight');
        ctx.skillSystem.addBaseSkill('orbit');
    }
    assertTrue(ctx.skillSystem.fuse('starlight-orbit').success);

    ctx.projectiles.update(0.2, { x: 0, y: 0 });
    assertEquals(ctx.projectiles.getProjectiles().length, 0);
    ctx.projectiles.update(0.3, { x: 0, y: 0 });
    assertEquals(ctx.projectiles.getProjectiles().length, 1);
    assertEquals(ctx.projectiles.getProjectiles()[0].fusionId, 'starlight-orbit');
});

test('ProjectileSystem nearest 和 random 目标选择只选合法敌人', () => {
    const nearest = setup(makeBehavior({ interval: 0.1, speed: 10, targetMode: 'nearest' }));
    placeEnemies(nearest.enemies, [{ x: 100, y: 0 }, { x: 0, y: 200 }]);
    nearest.projectiles.update(0.1, { x: 0, y: 0 });
    assertTrue(nearest.projectiles.getProjectiles()[0].velocity.x > 0);
    assertEquals(nearest.projectiles.getProjectiles()[0].velocity.y, 0);

    const random = setup(makeBehavior({ interval: 0.1, speed: 10, targetMode: 'random' }), undefined, 5);
    placeEnemies(random.enemies, [{ x: 100, y: 0 }, { x: 0, y: 200 }]);
    random.projectiles.update(0.1, { x: 0, y: 0 });
    const shot = random.projectiles.getProjectiles()[0];
    assertTrue((shot.velocity.x > 0 && shot.velocity.y === 0) || (shot.velocity.y > 0 && shot.velocity.x === 0));
});

test('ProjectileSystem 无活动或超射程目标时不生成弹道', () => {
    const ctx = setup(makeBehavior({ interval: 0.1, range: 50 }));
    placeEnemies(ctx.enemies, [{ x: 100, y: 0 }]);
    (ctx.enemies.getEnemies()[0] as unknown as { active: boolean }).active = false;
    ctx.projectiles.update(0.1, { x: 0, y: 0 });
    assertEquals(ctx.projectiles.getProjectiles().length, 0);
});

test('ProjectileSystem 推进弹道并处理寿命及缺失或零速度', () => {
    const moving = setup(makeBehavior({ interval: 10, speed: 20, range: 4, pierce: 2 }));
    placeEnemies(moving.enemies, [{ x: 3, y: 0 }]);
    moving.projectiles.update(9.9, { x: 0, y: 0 });
    moving.projectiles.update(0.1, { x: 0, y: 0 });
    const shot = moving.projectiles.getProjectiles()[0];
    assertEquals(shot.position.x, 2);
    assertEquals(shot.life, 0.1);
    moving.projectiles.update(0.1, { x: 0, y: 0 });
    assertEquals(moving.projectiles.getProjectiles().length, 0);

    for (const speed of [undefined, 0]) {
        const stationary = setup(makeBehavior({ interval: 10, speed }));
        placeEnemies(stationary.enemies, [{ x: 300, y: 0 }]);
        stationary.projectiles.update(9.9, { x: 0, y: 0 });
        stationary.projectiles.update(0.1, { x: 0, y: 0 });
        assertEquals(stationary.projectiles.getProjectiles()[0].velocity.x, 0);
        stationary.projectiles.update(0.2, { x: 0, y: 0 });
        assertEquals(stationary.projectiles.getProjectiles().length, 0);
    }
});

test('ProjectileSystem 穿透命中多个敌人且同一目标只结算一次', () => {
    const ctx = setup(makeBehavior({ interval: 10, speed: 100, damage: 10, pierce: 2 }));
    placeEnemies(ctx.enemies, [{ x: 100, y: 0 }, { x: 200, y: 0 }]);
    const entities = ctx.enemies.getEnemies() as ReadonlyArray<{ hp: number }>;
    ctx.projectiles.update(9.9, { x: 0, y: 0 });
    ctx.projectiles.update(0.1, { x: 0, y: 0 });
    ctx.projectiles.update(0.9, { x: 0, y: 0 });
    assertEquals(entities[0].hp, 990);
    assertEquals(entities[1].hp, 1000);
    ctx.projectiles.update(1, { x: 0, y: 0 });
    assertEquals(entities[0].hp, 990);
    assertEquals(entities[1].hp, 990);
});

test('ProjectileSystem double 和 triple 标签生成对应数量', () => {
    for (const [tag, count] of [['double', 2], ['triple', 3]] as const) {
        const ctx = setup(makeBehavior({ interval: 0.1, tags: [tag] }));
        placeEnemies(ctx.enemies, [{ x: 300, y: 0 }]);
        ctx.projectiles.update(0.1, { x: 0, y: 0 });
        assertEquals(ctx.projectiles.getProjectiles().length, count);
    }
});

test('ProjectileSystem bounce 与 chain 命中后转向未命中目标', () => {
    for (const tag of ['bounce', 'chain']) {
        const ctx = setup(makeBehavior({ interval: 10, speed: 100, damage: 10, tags: [tag] }));
        placeEnemies(ctx.enemies, [{ x: 100, y: 0 }, { x: 200, y: 0 }]);
        ctx.projectiles.update(9.9, { x: 0, y: 0 });
        ctx.projectiles.update(0.1, { x: 0, y: 0 });
        ctx.projectiles.update(0.9, { x: 0, y: 0 });
        const projectile = ctx.projectiles.getProjectiles()[0];
        assertTrue(projectile !== undefined, `${tag} 弹道应保留以继续连锁`);
        assertTrue(projectile.hitTargets.size >= 1);
        assertTrue(projectile.velocity.x > 0);
    }
});

test('ProjectileSystem pulse_on_hit 仅按显式 radius 造成范围伤害', () => {
    const ctx = setup(makeBehavior({ interval: 0.1, speed: 1000, damage: 10, range: 500, radius: 40, tags: ['pulse_on_hit'] }));
    placeEnemies(ctx.enemies, [{ x: 100, y: 0 }, { x: 130, y: 0 }]);
    const entities = ctx.enemies.getEnemies() as ReadonlyArray<{ hp: number }>;
    ctx.projectiles.update(0.1, { x: 0, y: 0 });
    assertEquals(entities[0].hp, 990);
    assertEquals(entities[1].hp, 990);

    const noRadius = setup(makeBehavior({ interval: 0.1, speed: 1000, damage: 10, range: 500, tags: ['pulse_on_hit'] }));
    placeEnemies(noRadius.enemies, [{ x: 100, y: 0 }, { x: 130, y: 0 }]);
    const noRadiusEntities = noRadius.enemies.getEnemies() as ReadonlyArray<{ hp: number }>;
    noRadius.projectiles.update(0.1, { x: 0, y: 0 });
    assertEquals(noRadiusEntities[1].hp, 1000);
});

test('ProjectileSystem 击杀目标后通过 EnemySystem 生成 XP 宝石与星屑', () => {
    const ctx = setup(makeBehavior({ interval: 0.1, speed: 1000, damage: 1000, range: 500 }));
    placeEnemies(ctx.enemies, [{ x: 100, y: 0 }]);
    ctx.projectiles.update(0.1, { x: 0, y: 0 });
    assertEquals(ctx.enemies.getEnemies().length, 0);
    assertEquals(ctx.enemies.getXpGems().length, 1);
    assertEquals(ctx.enemies.getXpGems()[0].value, 2);
    assertEquals(ctx.enemies.getStardust().length, 1);
    assertEquals(ctx.enemies.getStardust()[0].value, 3);
});

test('ProjectileSystem 跳过非 projectile 行为', () => {
    const ctx = setup(makeBehavior({ type: 'orbit', interval: 0.1 }));
    placeEnemies(ctx.enemies, [{ x: 100, y: 0 }]);
    ctx.projectiles.update(1, { x: 0, y: 0 });
    assertEquals(ctx.projectiles.getProjectiles().length, 0);
});

test('ProjectileSystem 命中/连锁/命中脉冲发出差异化 skill_vfx 事件', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const enemies = new EnemySystem(bus, rng, {
        maxEnemies: 20, recycleDistance: 2000, openingWaveCount: 5,
        openingSpawnMin: 0, openingSpawnMax: 0,
    }, TEST_ENEMIES, TEST_THEMES, TEST_DIFFICULTY);
    enemies.spawnOpeningWave(0, 0);
    placeEnemies(enemies, [{ x: 100, y: 0 }, { x: 140, y: 0 }, { x: 240, y: 0 }]);

    const skillSystem = new SkillSystem({
        baseSkills: makeSkillConfig(makeBehavior({
            interval: 0.1, speed: 1000, damage: 10, range: 500, radius: 50,
            pierce: 3, tags: ['chain', 'pulse_on_hit'],
        })),
        fusions: makeFusionConfig(makeBehavior()),
        pool: TEST_POOL,
        seed: 1,
    }, bus, new CombatStatService());
    skillSystem.initialize();
    const damage = new DamageSystem(bus);
    const projectiles = new ProjectileSystem(skillSystem, enemies, damage, rng, bus);

    const vfxTypes: string[] = [];
    bus.on('skill_vfx', (e) => {
        const p = e.payload as { behaviorType?: string; skillId?: string } | undefined;
        if (p?.behaviorType) vfxTypes.push(`${p.skillId}:${p.behaviorType}`);
    });

    projectiles.update(0.1, { x: 0, y: 0 });
    assertTrue(vfxTypes.includes('starlight:projectile_hit'), '命中应发出 projectile_hit 特效事件');
    assertTrue(vfxTypes.includes('starlight:pulse_on_hit'), '带 pulse_on_hit 标签应发出范围星爆特效事件');
    assertTrue(vfxTypes.includes('starlight:chain'), '带 chain 标签应发出连锁闪电特效事件');
});
