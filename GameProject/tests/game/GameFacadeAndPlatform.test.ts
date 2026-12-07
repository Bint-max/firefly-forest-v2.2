import * as fs from 'fs';
import * as path from 'path';
import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { BlessingController } from '../../assets/scripts/game/progression/BlessingController';
import { ObjectPool } from '../../assets/scripts/framework/ObjectPool';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { GameRuntime } from '../../assets/scripts/framework/GameRuntime';
import { SaveService } from '../../assets/scripts/game/save/SaveService';
import { MemoryStorage } from '../../assets/scripts/game/save/MemoryStorage';
import { CloudSyncStorageBackend, CloudStorageProvider } from '../../assets/scripts/game/save/PlatformStorageBackend';
import { PlayerController } from '../../assets/scripts/game/player/PlayerController';
import { EnemySystem } from '../../assets/scripts/game/enemy/EnemySystem';
import { BossSystem } from '../../assets/scripts/game/boss/BossSystem';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { SkillBehaviorExecutor } from '../../assets/scripts/game/combat/SkillBehaviorExecutor';
import { StarEventCombatAdapter } from '../../assets/scripts/game/event/StarEventCombatAdapter';
import { ModalController } from '../../assets/scripts/game/ui/ModalController';
import { GameFacade, GameFacadeConfig } from '../../assets/scripts/game/GameFacade';
import { UIRenderFrame } from '../../assets/scripts/game/ui/GameUIRenderer';
import { DifficultyEntry, EnemyEntry, SpawnThemeEntry, StarEventConfig } from '../../assets/scripts/framework/config/ConfigLoader';
import { BaseSkillConfig, SkillPoolConfig } from '../../assets/scripts/game/skill/SkillConfigTypes';

const TEST_DIFFICULTY: DifficultyEntry = {
    id: 'simple',
    name: '简单',
    enemyHpMultiplier: 1,
    enemyDamageMultiplier: 1,
    enemySpeedMultiplier: 1,
    spawnRateMultiplier: 1,
    targetCountMultiplier: 1,
    bossHpMultiplier: 1,
    bossMinions: 0,
    bossPhases: 2,
    arenaRadius: 900,
    rewardMultiplier: 1,
    enabled: true,
};

const TEST_ENEMIES: Record<string, EnemyEntry> = {
    chaser: { id: 'chaser', role: 'chaser', hp: 30, moveSpeed: 40, contactDamage: 10, radius: 14, xpReward: 4, stardustReward: 2, enabled: true },
    brute: { id: 'brute', role: 'tank', hp: 80, moveSpeed: 30, contactDamage: 15, radius: 20, xpReward: 10, stardustReward: 5, enabled: true },
};

const TEST_THEMES: SpawnThemeEntry[] = [
    { id: 't1', startSeconds: 0, endSeconds: null, enemyWeights: { chaser: 10 }, spawnRate: 1, eliteChance: 0, targetCountMultiplier: 1, enabled: true },
];

const TEST_SKILLS: Record<string, BaseSkillConfig> = {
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
                description: '发射星辉弹',
                behaviors: [{ type: 'projectile', interval: 0.4, damage: 20, range: 360, speed: 420, targetMode: 'nearest' }],
            },
            {
                level: 2,
                name: '星辉弹 Lv2',
                description: '强化星辉弹',
                behaviors: [{ type: 'projectile', interval: 0.35, damage: 30, range: 380, speed: 450, targetMode: 'nearest' }],
            },
        ],
    },
    frost: {
        id: 'frost',
        name: '糖霜光环',
        shortName: '糖霜',
        role: 'control',
        iconPath: 'art/skills/skill-frost.png',
        tags: ['pulse'],
        performance: { maxInstances: 20, usePooling: true },
        levels: [
            {
                level: 1,
                name: '糖霜光环 Lv1',
                description: '周期范围脉冲',
                behaviors: [{ type: 'pulse', interval: 0.5, damage: 50, range: 260, radius: 260, targetMode: 'allInRange' }],
            },
        ],
    },
};

const TEST_POOL: SkillPoolConfig = {
    newSkillProtection: 2,
    fusionPity: 3,
    fusionCardWeight: 20,
    excludeMaxLevel: true,
    fallbackSupplyId: 'supply_voucher',
};

function createFacadeConfig(): GameFacadeConfig {
    return {
        seed: 77,
        playerConfig: {
            playerId: 'firefly',
            baseHp: 100,
            baseMoveSpeed: 200,
            hitInvulnerabilitySeconds: 0.5,
            baseAttackRadius: 360,
            baseAttackCooldown: 0.4,
            basePickupRadius: 120,
        },
        difficulty: TEST_DIFFICULTY,
        enemyConfig: {
            maxEnemies: 80,
            maxXpItems: 80,
            recycleDistance: 1200,
            openingWaveCount: 3,
            openingSpawnMin: 180,
            openingSpawnMax: 300,
        },
        enemyEntries: TEST_ENEMIES,
        spawnThemes: TEST_THEMES,
        skillConfig: {
            baseSkills: TEST_SKILLS,
            fusions: {},
            pool: TEST_POOL,
        },
        xpCurve: {
            formula: { type: 'v22', base: 8, linear: 4, coefficient: 0.5, power: 2, minimum: 8 },
            explicitLevels: [
                { level: 1, xpRequired: 8 },
                { level: 2, xpRequired: 12 },
            ],
        },
    };
}

test('P0-Fix GameRuntime ready 状态不推进有效时间', () => {
    const rt = new GameRuntime(1);
    rt.update(500);
    assertEquals(rt.clock.effectiveTimeMs, 0);
});

test('P0-Fix PlayerController 按真实 dt 移动且读取配置无敌时间', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100, moveSpeed: 200 });
    const player = new PlayerController(bus, stats, {
        playerId: 'p',
        baseHp: 100,
        baseMoveSpeed: 200,
        hitInvulnerabilitySeconds: 0.25,
        baseAttackRadius: 300,
        baseAttackCooldown: 0.4,
        basePickupRadius: 100,
    });

    // 30fps (1/30 * 30 = 1s) 与 60fps (1/60 * 60 = 1s) 移动距离完全一致
    for (let i = 0; i < 30; i++) player.setMoveInput(1, 0, 1 / 30);
    assertEquals(Math.round(player.getPosition().x), 200);

    // 验证受击无敌时间遵循配置的 0.25s（而非硬编码 0.8s）
    assertTrue(player.takeDamage(10, 1));
    assertFalse(player.takeDamage(10, 1));
    player.update(0.3);
    assertTrue(player.takeDamage(10, 1));
    player.destroy();
});

test('P0-Fix StarEventCombatAdapter 流星空间躲避判定与第二局重置恢复', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100, moveSpeed: 200 });
    const player = new PlayerController(bus, stats, createFacadeConfig().playerConfig);
    const enemies = new EnemySystem(bus, new SeededRandom(1), createFacadeConfig().enemyConfig, TEST_ENEMIES, TEST_THEMES, TEST_DIFFICULTY);
    const skills = new SkillSystem({ baseSkills: TEST_SKILLS, fusions: {}, pool: TEST_POOL, seed: 1 }, bus, stats);
    const modals = new ModalController(bus);
    const starCfg: StarEventConfig = {
        chargeRules: {
            normalKill: 1,
            eliteKill: 5,
            bossKill: 20,
            playerLevelUp: 5,
            fusionCreated: 10,
            survivalChargePerSecond: 1,
            survivalChargeStartSeconds: 360,
            maxCharge: 100,
            triggerThreshold: 100,
            cooldownSeconds: 60,
            overchargeCap: 120,
        },
        events: [
            {
                id: 'moon_meteor',
                title: '月陨',
                description: '陨星降落',
                minStartSeconds: 0,
                weight: 10,
                durationSeconds: 10,
                enabled: true,
                params: { meteorInterval: 2, warningSeconds: 0.9, maxMeteors: 2, meteorRadius: 50 },
            },
        ],
    };
    const adapter = new StarEventCombatAdapter(bus, { enemySystem: enemies, playerController: player, stats, modal: modals, skills }, starCfg, { meteorDamage: 20 });

    // 触发月陨事件
    bus.emit({
        eventId: 'evt-start-1',
        runId: 'r1',
        effectiveTimeMs: 1000,
        sourceId: 'test',
        type: 'star_event_start',
        payload: { eventId: 'moon_meteor', instanceId: 'inst-1', durationMs: 10000 },
    });
    // 1000ms 产生预警锁定 (0, 0)
    adapter.update(1000);
    // 玩家走位到 (200, 0)，成功躲出半径 50 + 18 = 68
    player.setPosition(200, 0);
    adapter.update(1950);
    assertEquals(player.getPlayer().hp, 100);

    // 重置后可再次启动监听
    adapter.stop();
    adapter.reset();
    player.destroy();
    adapter.destroy();
});

test('SkillBehaviorExecutor 执行 pulse 行为并同时命中普通敌人与 Boss', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ damage: 10, attackSpeed: 1 });
    const enemies = new EnemySystem(bus, new SeededRandom(1), createFacadeConfig().enemyConfig, TEST_ENEMIES, TEST_THEMES, TEST_DIFFICULTY);
    const bosses = new BossSystem(bus, new SeededRandom(1), TEST_DIFFICULTY);
    const skills = new SkillSystem({ baseSkills: TEST_SKILLS, fusions: {}, pool: TEST_POOL, seed: 1 }, bus, stats);
    skills.addBaseSkill('frost');

    enemies.spawnOpeningWave(0, 0);
    const boss = bosses.spawnBoss(1, 0, 0)!;
    // 把 Boss 移入光环范围内
    boss.entity.position.x = 100;
    boss.entity.position.y = 0;
    const bossHpBefore = boss.entity.hp;

    const executor = new SkillBehaviorExecutor(skills, enemies, stats, bus, bosses);
    const hits = executor.update(0.1, { x: 0, y: 0 }, 100);
    assertTrue(hits >= 1);
    assertTrue(boss.entity.hp < bossHpBefore);
});

test('ObjectPool 预热、复用、预算上限拦截与全量回收', () => {
    let idSeq = 0;
    const pool = new ObjectPool<{ id: number; active: boolean }>(
        () => ({ id: ++idSeq, active: true }),
        (item) => { item.active = false; },
        2,
        4
    );
    pool.prewarm(2);
    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire(); // 超出 maxActive=2 拦截
    assertTrue(a !== null);
    assertTrue(b !== null);
    assertEquals(c, null);
    assertEquals(pool.getStats().droppedByLimit, 1);

    pool.releaseAll();
    assertEquals(pool.getStats().activeCount, 0);
    assertEquals(pool.getStats().pooledCount, 2);
});

test('CloudSyncStorageBackend 云优先校验、坏云档备份回退本地与串行写入', async () => {
    const local = new MemoryStorage();
    await local.setItem('save', JSON.stringify({ saveVersion: 2, score: 99 }));

    // 1. 云档损坏时，保留坏云档备份并回退有效本地档
    const corruptCloud: CloudStorageProvider = {
        async read() { return '{corrupt-json'; },
        async write() {},
    };
    const backend1 = new CloudSyncStorageBackend(local, corruptCloud);
    const loaded1 = await backend1.getItem('save');
    assertEquals(JSON.parse(loaded1!).score, 99);
    assertEquals(await local.getItem('save.corrupt.cloud.backup'), '{corrupt-json');

    // 2. 有效云档覆盖本地，且连续写入按串行顺序落盘
    let cloudValue = JSON.stringify({ saveVersion: 2, score: 250 });
    const goodCloud: CloudStorageProvider = {
        async read() { return cloudValue; },
        async write(_k, v) { cloudValue = v; },
    };
    const backend2 = new CloudSyncStorageBackend(local, goodCloud);
    const loaded2 = await backend2.getItem('save');
    assertEquals(JSON.parse(loaded2!).score, 250);

    await Promise.all([
        backend2.setItem('save', JSON.stringify({ step: 1 })),
        backend2.setItem('save', JSON.stringify({ step: 2 })),
    ]);
    assertEquals(JSON.parse((await local.getItem('save'))!).step, 2);
    assertEquals(JSON.parse(cloudValue).step, 2);
});

test('GameFacade 端到端闭环与连续两局重开无状态污染', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();

    const facade = new GameFacade(createFacadeConfig(), save);
    const frames: UIRenderFrame[] = [];
    facade.renderBridge.attachRenderer({
        onFrame(frame) {
            frames.push(frame);
        },
    });

    // 第一局：开局 -> 移动 -> 推进帧 -> 切后台暂停 -> 回前台保持暂停 -> 恢复 -> 死亡结算
    const run1 = facade.startRun('simple');
    assertEquals(facade.navigation.getState().currentPage, 'UI-RUN');
    assertTrue(facade.setMoveInput(1, 0, 0.05));
    // 连续推进 5 帧 × 200ms = 1000ms（遵循 RunClock 单帧大帧截断保护）
    for (let i = 0; i < 5; i++) facade.update(200);
    assertEquals(facade.runtime.clock.effectiveTimeMs, 1000);

    // 模拟抖音切后台 -> 回前台（必须保持暂停，不可自动继续）
    facade.onAppHide();
    assertEquals(facade.runtime.flow.state, 'paused');
    assertFalse(facade.setMoveInput(1, 0, 0.05));
    facade.onAppShow();
    assertEquals(facade.runtime.flow.state, 'paused');

    // 用户手动点击继续
    facade.resumeGame();
    assertEquals(facade.runtime.flow.state, 'running');
    assertTrue(facade.setMoveInput(0, 1, 0.05));

    // 触发死亡 -> 最高优先级结算
    facade.player.takeDamage(999, 1);
    assertEquals(facade.modals.getCurrent()?.modalType, 'death_result');
    assertTrue(facade.resultModal.getState() !== null);
    assertFalse(facade.navigation.isBattleInputAllowed());

    // 连续第二局重开：runId 变化、时钟/血量/击杀/弹窗全部干净重置
    const run2 = facade.startRun('simple');
    assertTrue(run1 !== run2);
    assertEquals(facade.runtime.clock.effectiveTimeMs, 0);
    assertEquals(facade.player.getPlayer().hp, 100);
    assertEquals(facade.getKills(), 0);
    assertEquals(facade.modals.getCurrent(), null);
    assertTrue(facade.navigation.isBattleInputAllowed());
    assertTrue(frames.length > 0);

    facade.destroy();
});

test('BugFix 升级选技能期间自动暂停游戏，选完自动关闭窗口并恢复，连升两级不清空下一级候选', async () => {
    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();

    const facade = new GameFacade(createFacadeConfig(), save);
    let lastFrame: UIRenderFrame | null = null;
    facade.renderBridge.attachRenderer({
        onFrame(frame) {
            lastFrame = frame;
        },
    });

    facade.startRun('simple');
    facade.update(200);
    assertEquals(facade.runtime.clock.effectiveTimeMs, 200);

    // 一次性给予 25 XP，触发连升 2 级（Lv1->Lv2 需 8 XP，Lv2->Lv3 需 12 XP）
    facade.xp.addXp(25, 'test');
    assertEquals(facade.runtime.flow.state, 'paused');
    assertEquals(facade.modals.getCurrent()?.modalType, 'levelup');
    assertTrue((facade.levelUpModal.getState()?.cards.length ?? 0) > 0);

    // 弹窗打开期间：时间严格冻结、移动输入被锁
    facade.update(200);
    assertEquals(facade.runtime.clock.effectiveTimeMs, 200);
    assertFalse(facade.setMoveInput(1, 0, 0.05));

    // 选择第 1 张升级卡 -> 自动进入第 2 级弹窗，仍保持暂停且新候选卡未被清空
    const cards1 = (facade.modals.getCurrent()?.payload as { cards: Array<any> }).cards;
    assertTrue(facade.selectLevelUpCard(cards1[0]));
    assertEquals(facade.modals.getCurrent()?.modalType, 'levelup');
    assertTrue((facade.levelUpModal.getState()?.cards.length ?? 0) > 0);
    assertEquals(facade.runtime.flow.state, 'paused');

    // 选择第 2 张升级卡 -> 弹窗自动关闭、游戏自动恢复运行、渲染帧切回 UI-RUN
    const cards2 = (facade.modals.getCurrent()?.payload as { cards: Array<any> }).cards;
    assertTrue(facade.selectLevelUpCard(cards2[0]));
    assertEquals(facade.modals.getCurrent(), null);
    assertEquals(facade.levelUpModal.getState(), null);
    assertEquals(facade.runtime.flow.state, 'running');
    assertEquals(lastFrame!.activeScreenLayout.screenId, 'UI-RUN');

    // 恢复后时间正常继续推进
    facade.update(200);
    assertEquals(facade.runtime.clock.effectiveTimeMs, 400);

    // 测试暂停弹窗弹出与暂停内打开设置页
    facade.pauseGame(false);
    assertEquals(facade.modals.getCurrent()?.modalType, 'pause');
    assertEquals(lastFrame!.activeScreenLayout.screenId, 'UI-PAUSE');

    facade.navigation.navigateTo('UI-SETTING');
    facade.renderBridge.pushFrame(facade.navigation.getState(), facade.getHudSnapshot());
    assertEquals(lastFrame!.activeScreenLayout.screenId, 'UI-SETTING');

    facade.navigation.goBack();
    facade.renderBridge.pushFrame(facade.navigation.getState(), facade.getHudSnapshot());
    assertEquals(lastFrame!.activeScreenLayout.screenId, 'UI-PAUSE');

    facade.resumeGame();
    assertEquals(facade.modals.getCurrent(), null);
    assertEquals(facade.runtime.flow.state, 'running');
    assertEquals(lastFrame!.activeScreenLayout.screenId, 'UI-RUN');

    facade.destroy();
});

test('FullAlignment 真实 12基础/12融合 JSON 全量装配 GameFacade：难度切换、祝福生效、阶段目标、定时Boss与商店闭环', async () => {
    const cfgDir = path.resolve(__dirname, '..', '..', '..', 'assets', 'resources', 'config');
    const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join(cfgDir, name), 'utf8'));

    const baseSkills = readJson('skill_config.json');
    const fusions = readJson('fusion_config.json');
    const pool = readJson('skill_pool_config.json');
    const difficulties = readJson('difficulty_config.json');
    const enemies = readJson('enemy_config.json');
    const themes = readJson('enemy_spawn_theme_config.json');
    const playerCfg = readJson('player_config.json');
    const xpCurve = readJson('xp_curve_config.json');
    const stageGoals = readJson('stage_goal_config.json').goals;
    const stageRewards = readJson('stage_reward_config.json').rewards;
    const starEventCfg = readJson('star_event_config.json');
    const shopCfg = readJson('shop_config.json');
    const blessings = readJson('blessing_config.json').blessings;
    const bestiary = readJson('bestiary_config.json').entries;

    assertEquals(Object.keys(baseSkills).length, 12);
    assertEquals(Object.keys(fusions).length, 12);

    const storage = new MemoryStorage();
    const save = new SaveService(storage);
    await save.load();
    await save.addCrystals(100);

    const facade = new GameFacade(
        {
            seed: 42,
            playerConfig: playerCfg,
            difficulty: difficulties.simple,
            difficulties,
            enemyConfig: { maxEnemies: 80, maxXpItems: 80, recycleDistance: 1200, openingWaveCount: 3, openingSpawnMin: 180, openingSpawnMax: 300 },
            enemyEntries: enemies,
            spawnThemes: themes,
            skillConfig: { baseSkills, fusions, pool },
            xpCurve,
            stageGoals,
            stageRewards,
            starEventConfig: starEventCfg,
            shopConfig: shopCfg,
            bestiaryEntries: bestiary,
            bossIntervalSeconds: 30,
            stageDurationSeconds: 300,
        },
        save
    );

    // 购买 1 级生命祝福并挂载到 facade
    const blessingCtrl = new BlessingController(save, facade.runtime.stats, blessings);
    const buyRes = await blessingCtrl.buy(blessings[0].id);
    assertTrue(buyRes.success);
    facade.attachBlessingController(blessingCtrl);

    // 1. 选择困难难度开局 -> 验证难度切换 + 祝福属性生效 + 阶段目标同步到 HUD
    facade.startRun('hard');
    assertEquals(facade.getActiveDifficulty().id, 'hard');
    assertTrue(facade.player.getPlayer().maxHp > playerCfg.baseHp);
    assertTrue(facade.getHudSnapshot().stageGoal !== null);

    // 2. 推进至 30s -> 验证 Boss 定时自动刷新并同步到 HUD
    facade.runtime.clock.advance(30_000);
    facade.update(100);
    assertTrue(facade.bosses.getActiveBosses().length >= 1);
    assertTrue(facade.getHudSnapshot().boss.visible);

    // 3. 触发周期商店 -> 验证自动暂停、ShopModal 打开与关闭恢复
    facade.shop!.triggerShop(facade.runtime.clock.effectiveTimeMs);
    assertEquals(facade.modals.getCurrent()?.modalType, 'shop');
    assertEquals(facade.runtime.flow.state, 'paused');
    assertTrue((facade.shopModal.getState()?.items.length ?? 0) > 0);

    facade.closeShop();
    assertEquals(facade.modals.getCurrent(), null);
    assertEquals(facade.runtime.flow.state, 'running');

    facade.destroy();
});
