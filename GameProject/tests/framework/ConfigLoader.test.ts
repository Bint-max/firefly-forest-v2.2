import { test, assertEquals, assertTrue } from './run-tests';
import { ConfigLoader } from '../../assets/scripts/framework/config/ConfigLoader';

test('ConfigLoader 加载最小配置', () => {
    const loader = new ConfigLoader();
    const ok = loader.loadFromObject({
        global: {
            schemaVersion: 1,
            gameplayVersion: '2.2.0',
            configRevision: 1,
            maxRunDurationSeconds: 3600,
            playerRadius: 18,
            baseAttackRadius: 360,
            basePickupRadius: 340,
            maxEnemies: 80,
            maxProjectiles: 80,
            maxXpItems: 100,
            bossIntervalSeconds: 240,
            bossWarningSeconds: 5,
            shopIntervalSeconds: 150,
            astralEventStartSeconds: 360,
        },
        player: {
            playerId: 'default',
            baseHp: 100,
            baseMoveSpeed: 220,
            hitInvulnerabilitySeconds: 0.8,
            baseAttackRadius: 360,
            baseAttackCooldown: 0.45,
            basePickupRadius: 340,
        },
        xpCurve: {
            formula: { type: 'polynomial', coefficient: 8, power: 1.35, offset: 0 },
            explicitLevels: [{ level: 2, xpRequired: 8 }],
        },
    });
    assertTrue(ok);
    const bundle = loader.getBundle();
    assertEquals(bundle?.global.maxEnemies, 80);
    assertEquals(bundle?.player.baseHp, 100);
});

test('ConfigLoader 首次升级 8 XP', () => {
    const loader = new ConfigLoader();
    loader.loadFromObject({
        xpCurve: {
            formula: { type: 'polynomial', coefficient: 8, power: 1.35, offset: 0 },
            explicitLevels: [{ level: 2, xpRequired: 8 }],
        },
    });
    assertEquals(loader.getXpToNextLevel(1), 8);
});

test('ConfigLoader 难度兜底', () => {
    const loader = new ConfigLoader();
    loader.loadFromObject({});
    const diff = loader.getDifficulty('hell');
    assertEquals(diff.id, 'hell');
    assertEquals(diff.enemyHpMultiplier, 1);
});

test('ConfigLoader 校验负经验', () => {
    const loader = new ConfigLoader();
    const ok = loader.loadFromObject({
        xpCurve: {
            formula: { type: 'polynomial', coefficient: 8, power: 1.35, offset: 0 },
            explicitLevels: [{ level: 2, xpRequired: -5 }],
        },
    });
    assertTrue(!ok);
    assertTrue(loader.getErrors().length > 0);
});

test('ConfigLoader 加载阶段与星象配置', () => {
    const loader = new ConfigLoader();
    const ok = loader.loadFromObject({
        global: { schemaVersion: 1, gameplayVersion: '2.2.0', configRevision: 1, maxRunDurationSeconds: 3600, playerRadius: 18, baseAttackRadius: 360, basePickupRadius: 340, maxEnemies: 80, maxProjectiles: 80, maxXpItems: 100, bossIntervalSeconds: 240, bossWarningSeconds: 5, shopIntervalSeconds: 150, astralEventStartSeconds: 360 },
        player: { playerId: 'default', baseHp: 100, baseMoveSpeed: 220, hitInvulnerabilitySeconds: 0.8, baseAttackRadius: 360, baseAttackCooldown: 0.45, basePickupRadius: 340 },
        xpCurve: { formula: { type: 'polynomial' as const, coefficient: 8, power: 1.35, offset: 0 }, explicitLevels: [{ level: 2, xpRequired: 8 }] },
        enemies: {},
        spawnThemes: [],
        difficulties: {
            simple: { id: 'simple', name: '简单', enemyHpMultiplier: 1, enemyDamageMultiplier: 1, enemySpeedMultiplier: 1, spawnRateMultiplier: 1, targetCountMultiplier: 1, bossHpMultiplier: 1, bossMinions: 4, bossPhases: 1, arenaRadius: 300, rewardMultiplier: 1, enabled: true },
            hard: { id: 'hard', name: '困难', enemyHpMultiplier: 1.2, enemyDamageMultiplier: 1.2, enemySpeedMultiplier: 1.1, spawnRateMultiplier: 1.1, targetCountMultiplier: 1.1, bossHpMultiplier: 1.2, bossMinions: 5, bossPhases: 2, arenaRadius: 300, rewardMultiplier: 1.1, enabled: true },
            hell: { id: 'hell', name: '炼狱', enemyHpMultiplier: 1.5, enemyDamageMultiplier: 1.5, enemySpeedMultiplier: 1.2, spawnRateMultiplier: 1.2, targetCountMultiplier: 1.2, bossHpMultiplier: 1.5, bossMinions: 6, bossPhases: 3, arenaRadius: 300, rewardMultiplier: 1.3, enabled: true },
        },
        stageGoals: [{ id: 'g1', title: 'T', description: 'D', type: 'kill_quota', minSurvivalSeconds: 0, difficultyMask: ['simple'], targetValue: 5, rewardId: 'r1', weight: 1, enabled: true }],
        stageRewards: { r1: { id: 'r1', title: 'R', rewards: [{ currencyId: 'dust', amount: 10 }] } },
        starEvents: {
            chargeRules: { normalKill: 0.1, eliteKill: 1, bossKill: 5, playerLevelUp: 1, fusionCreated: 1, survivalChargePerSecond: 0.01, survivalChargeStartSeconds: 360, maxCharge: 100, triggerThreshold: 100, cooldownSeconds: 90, overchargeCap: 20 },
            events: [{ id: 'e1', title: 'E', description: 'D', minStartSeconds: 360, durationSeconds: 30, weight: 1, enabled: true }],
        },
    });
    assertTrue(ok);
    assertEquals(loader.getStageGoals().length, 1);
    assertEquals(loader.getStageReward('r1')?.rewards[0].amount, 10);
    assertEquals(loader.getStarEvents().chargeRules.triggerThreshold, 100);
});
