import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { PlayerController } from '../../assets/scripts/game/player/PlayerController';
import { EnemySystem } from '../../assets/scripts/game/enemy/EnemySystem';
import { DamageSystem } from '../../assets/scripts/game/combat/DamageSystem';
import { BossSystem } from '../../assets/scripts/game/boss/BossSystem';
import { EnemyEntity, ProjectileEntity } from '../../assets/scripts/game/combat/CombatEntity';

const TEST_PLAYER_CONFIG = {
    playerId: 'default',
    baseHp: 100,
    baseMoveSpeed: 220,
    hitInvulnerabilitySeconds: 0.8,
    baseAttackRadius: 360,
    baseAttackCooldown: 0.45,
    basePickupRadius: 340,
};

const TEST_ENEMY_CONFIGS = {
    chaser: {
        id: 'chaser',
        role: 'melee_chaser',
        hp: 28,
        moveSpeed: 72,
        contactDamage: 6,
        radius: 16,
        xpReward: 1,
        stardustReward: 1,
        enabled: true,
    },
    brute: {
        id: 'brute',
        role: 'melee_tank',
        hp: 160,
        moveSpeed: 48,
        contactDamage: 12,
        radius: 26,
        xpReward: 5,
        stardustReward: 5,
        enabled: true,
    },
};

const TEST_THEMES = [
    {
        id: 'opening',
        startSeconds: 0,
        endSeconds: 600,
        enemyWeights: { chaser: 1, brute: 0 },
        spawnRate: 1,
        eliteChance: 0,
        targetCountMultiplier: 1,
        enabled: true,
    },
];

const TEST_DIFFICULTY = {
    id: 'simple' as const,
    name: '简单',
    enemyHpMultiplier: 1,
    enemyDamageMultiplier: 1,
    enemySpeedMultiplier: 1,
    spawnRateMultiplier: 1,
    targetCountMultiplier: 1,
    bossHpMultiplier: 1,
    bossMinions: 4,
    bossPhases: 1,
    arenaRadius: 300,
    rewardMultiplier: 1,
    enabled: true,
};

const TEST_ENEMY_SYSTEM_CONFIG = {
    maxEnemies: 80,
    recycleDistance: 1300,
    openingWaveCount: 6,
    openingSpawnMin: 420,
    openingSpawnMax: 540,
};

test('PlayerController 初始化与受击', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();
    assertEquals(player.getPlayer().hp, 100);

    const hit = player.takeDamage(20, 999);
    assertTrue(hit);
    assertEquals(player.getPlayer().hp, 80);
    assertTrue(player.getPlayer().invulnerability > 0);

    // 无敌期间再次受击无效
    const hit2 = player.takeDamage(20, 999);
    assertEquals(hit2, false);
});

test('PlayerController 护盾优先吸收', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();
    player.addShield(15);
    player.takeDamage(20, 999);
    assertEquals(player.getPlayer().shield, 0);
    assertEquals(player.getPlayer().hp, 95);
});

// ── P0-04 新增测试 ──────────────────────────────────────────────

test('P0-04 PlayerController 正常治疗与超过最大 HP 治疗', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();

    // 受到 40 伤害
    player.takeDamage(40, 999);
    assertEquals(player.getPlayer().hp, 60);

    // 正常治疗 25
    bus.emit({
        eventId: 'heal-1',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 25 },
    });
    assertEquals(player.getPlayer().hp, 85);

    // 过量治疗 50（不应超过 100）
    bus.emit({
        eventId: 'heal-2',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 50 },
    });
    assertEquals(player.getPlayer().hp, 100);
});

test('P0-04 PlayerController 零值与负数治疗无效', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();
    player.takeDamage(30, 999);
    assertEquals(player.getPlayer().hp, 70);

    // 零值
    bus.emit({
        eventId: 'heal-zero',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 0 },
    });
    assertEquals(player.getPlayer().hp, 70);

    // 负数
    bus.emit({
        eventId: 'heal-neg',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: -20 },
    });
    assertEquals(player.getPlayer().hp, 70);

    // 非法非数字
    bus.emit({
        eventId: 'heal-nan',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: NaN },
    });
    assertEquals(player.getPlayer().hp, 70);
});

test('P0-04 PlayerController 死亡状态不可被治疗', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();

    // 致命伤害
    player.takeDamage(100, 999);
    assertEquals(player.getPlayer().hp, 0);
    assertEquals(player.getPlayer().active, false);

    // 治疗事件
    bus.emit({
        eventId: 'heal-dead',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 50 },
    });
    assertEquals(player.getPlayer().hp, 0, '死亡状态 HP 必须保持 0');
    assertEquals(player.getPlayer().active, false);
});

test('P0-04 PlayerController 重复监听防护与销毁注销', () => {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100 });
    const player = new PlayerController(bus, stats, TEST_PLAYER_CONFIG);
    player.reset();
    player.takeDamage(50, 999);
    assertEquals(player.getPlayer().hp, 50);

    // 重复调用 bindEvents 不应多次注册
    player.bindEvents();
    player.bindEvents();

    bus.emit({
        eventId: 'heal-dup-check',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 10 },
    });
    // 如果重复注册，可能会触发两次变成 70，这里验证只增加了 10 达到 60
    assertEquals(player.getPlayer().hp, 60);

    // 销毁后注销
    player.destroy();

    bus.emit({
        eventId: 'heal-after-destroy',
        runId: '',
        effectiveTimeMs: 0,
        sourceId: 'ShopController',
        type: 'player_heal',
        payload: { amount: 10 },
    });
    assertEquals(player.getPlayer().hp, 60, '销毁后不再响应治疗事件');
});

test('EnemySystem 开局生成敌人', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new EnemySystem(bus, rng, TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);
    sys.spawnOpeningWave(0, 0);
    assertEquals(sys.getActiveCount(), 6);
});

test('EnemySystem 击杀掉落', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new EnemySystem(bus, rng, TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);
    sys.spawnOpeningWave(0, 0);
    const enemies = sys.getEnemies();
    assertTrue(enemies.length > 0);
    const uid = enemies[0].uid;
    const idx = sys.findEnemyIndex(uid);
    sys.damageEnemyAt(idx, 999);
    assertEquals(sys.findEnemyIndex(uid), -1);
    assertTrue(sys.getXpGems().length > 0 || sys.getStardust().length > 0);
});

test('DamageSystem 弹道命中去重', () => {
    const bus = new EventBus();
    const ds = new DamageSystem(bus);
    const enemy: EnemyEntity = {
        uid: 1,
        position: { x: 0, y: 0 },
        radius: 16,
        active: true,
        role: 'melee_chaser',
        hp: 100,
        maxHp: 100,
        speed: 50,
        damage: 5,
        elite: false,
        minion: false,
        slowTimer: 0,
        freezeTimer: 0,
        stunTimer: 0,
        configId: 'chaser',
        facingX: 0,
        facingY: -1,
    };
    const projectile: ProjectileEntity = {
        uid: 2,
        position: { x: 10, y: 0 },
        radius: 7,
        active: true,
        velocity: { x: 0, y: 0 },
        life: 1,
        maxLife: 1,
        damage: 20,
        pierce: 3,
        hitTargets: new Set(),
        tags: [],
    };
    const hits = ds.checkProjectileHits(projectile, [enemy]);
    assertEquals(hits.length, 1);

    const dmg1 = ds.applyDamage(enemy, 20, projectile.uid);
    const dmg2 = ds.applyDamage(enemy, 20, projectile.uid);
    assertTrue(dmg1 > 0);
    assertEquals(dmg2, 0);
});

test('BossSystem 生成与阶段', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new BossSystem(bus, rng, TEST_DIFFICULTY);
    const player = {
        uid: 1,
        position: { x: 0, y: 0 },
        radius: 18,
        active: true,
        hp: 100,
        maxHp: 100,
        shield: 0,
        invulnerability: 0,
    };
    const boss = sys.spawnBoss(1, 0, 0);
    assertTrue(boss !== null);
    assertEquals(sys.getBosses().length, 1);

    // 击杀并领取奖励
    boss!.entity.hp = 0;
    const result = sys.completeBoss(boss!.uid);
    assertTrue(result.success);
    assertTrue(result.reward!.xp > 0);

    // 重复领取失败
    const result2 = sys.completeBoss(boss!.uid);
    assertEquals(result2.success, false);
});

// ── P0-02 新增测试 ──────────────────────────────────────────────

test('P0-02 BossSystem completeBoss 发出 boss_completed 且携带 bossId', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new BossSystem(bus, rng, TEST_DIFFICULTY);
    const events: { type: string; payload: unknown }[] = [];
    bus.on('*', (e) => events.push({ type: e.type, payload: e.payload }));

    const boss = sys.spawnBoss(1, 0, 0);
    assertTrue(boss !== null);
    const bossId = boss!.configId;

    const result = sys.completeBoss(boss!.uid);
    assertTrue(result.success);

    const completedEvents = events.filter((e) => e.type === 'boss_completed');
    assertEquals(completedEvents.length, 1, 'boss_completed 应只发出一次');
    const payload = completedEvents[0].payload as { bossId: string; bossUid: number };
    assertEquals(payload.bossId, bossId, 'payload 必须包含正确的 bossId');
    assertEquals(payload.bossUid, boss!.uid);
});

test('P0-02 BossSystem 重复完成或无效 UID 不发出 boss_completed', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new BossSystem(bus, rng, TEST_DIFFICULTY);
    const boss = sys.spawnBoss(1, 0, 0);
    assertTrue(boss !== null);

    // 第一次完成
    sys.completeBoss(boss!.uid);

    // 收集后续事件
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));

    // 第二次重复完成
    const resDuplicate = sys.completeBoss(boss!.uid);
    assertEquals(resDuplicate.success, false);

    // 无效 UID 完成
    const resInvalid = sys.completeBoss(99999);
    assertEquals(resInvalid.success, false);

    assertEquals(events.filter((t) => t === 'boss_completed').length, 0, '失败或重复不得发出 boss_completed');
});

// ── P0-03 新增测试 ──────────────────────────────────────────────

test('P0-03 EnemySystem 击杀敌人生成星屑时不发出 stardust_collected', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new EnemySystem(bus, rng, TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);
    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));

    sys.spawnOpeningWave(0, 0);
    const enemies = sys.getEnemies();
    assertTrue(enemies.length > 0);
    const uid = enemies[0].uid;
    const idx = sys.findEnemyIndex(uid);
    sys.damageEnemyAt(idx, 999); // 击杀敌人

    assertTrue(sys.getStardust().length > 0, '击杀应生成星屑');
    assertTrue(!events.includes('stardust_collected'), '生成星屑时不得发出 stardust_collected 事件');
});

test('P0-03 EnemySystem 玩家拾取星屑发出 stardust_collected 且去重', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new EnemySystem(bus, rng, TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);

    sys.spawnOpeningWave(0, 0);
    const enemies = sys.getEnemies();
    const uid = enemies[0].uid;
    sys.damageEnemyAt(sys.findEnemyIndex(uid), 999);

    const stardustList = sys.getStardust();
    assertTrue(stardustList.length > 0);
    const targetDust = stardustList[0];
    const dustUid = targetDust.uid;
    const dustValue = targetDust.value;

    const events: { type: string; payload: unknown }[] = [];
    bus.on('*', (e) => events.push({ type: e.type, payload: e.payload }));

    // 成功拾取
    const success = sys.collectStardust(dustUid);
    assertTrue(success, '拾取应成功');

    const collectEvents = events.filter((e) => e.type === 'stardust_collected');
    assertEquals(collectEvents.length, 1, '应发出一次 stardust_collected');
    const payload = collectEvents[0].payload as { amount: number; uid: number };
    assertEquals(payload.amount, dustValue, 'payload 必须携带正确 amount');
    assertEquals(payload.uid, dustUid);

    // 重复拾取已被消耗的星屑
    const resDuplicate = sys.collectStardust(dustUid);
    assertEquals(resDuplicate, false, '重复拾取必须返回 false');
    assertEquals(events.filter((e) => e.type === 'stardust_collected').length, 1, '不得重复发出事件');
});

test('P0-03 EnemySystem updateDrops 接触玩家自动拾取星屑', () => {
    const bus = new EventBus();
    const rng = new SeededRandom(1);
    const sys = new EnemySystem(bus, rng, TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);

    sys.spawnOpeningWave(0, 0);
    const enemies = sys.getEnemies();
    const enemyUid = enemies[0].uid;
    const enemyPos = { ...enemies[0].position };
    sys.damageEnemyAt(sys.findEnemyIndex(enemyUid), 999);

    const events: string[] = [];
    bus.on('*', (e) => events.push(e.type));

    // 玩家在星屑同位置接触
    const player = {
        uid: 1,
        position: { x: enemyPos.x, y: enemyPos.y },
        radius: 18,
        active: true,
        hp: 100,
        maxHp: 100,
        shield: 0,
        invulnerability: 0,
    };

    sys.update(0.016, 0, player, 1);
    assertTrue(events.includes('stardust_collected'), '接触玩家后应自动发出 stardust_collected');
});

test('P0-07 EnemySystem 按事件来源清理敌人并保持活动计数一致', () => {
    const bus = new EventBus();
    const sys = new EnemySystem(bus, new SeededRandom(1), TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);
    sys.spawnEventEnemies('chaser', 2, 0, 0, false, 'star-1');
    sys.spawnEventEnemies('chaser', 1, 0, 0, false, 'star-2');
    assertEquals(sys.getActiveCount(), 3);
    assertEquals(sys.removeEventEnemies('star-1'), 2);
    assertEquals(sys.getActiveCount(), 1);
    assertEquals(sys.removeEventEnemies('star-1'), 0);
    assertEquals(sys.getEnemies()[0].sourceId, 'star-2');
});

test('P0-07 EnemySystem 刷怪倍率最终限制为 4.2', () => {
    const bus = new EventBus();
    const fastTheme = [{ ...TEST_THEMES[0], spawnRate: 4.2 }];
    const sys = new EnemySystem(bus, new SeededRandom(1), TEST_ENEMY_SYSTEM_CONFIG, TEST_ENEMY_CONFIGS, fastTheme, TEST_DIFFICULTY);
    sys.setSpawnRateMultiplier('star-tide', 1.25);
    const player = {
        uid: 1,
        position: { x: 0, y: 0 },
        radius: 18,
        active: true,
        hp: 100,
        maxHp: 100,
        shield: 0,
        invulnerability: 0,
    };
    sys.update(0.2, 0, player, 1);
    assertEquals(sys.getActiveCount(), 0, '4.2/s 的生成速率在 0.2 秒内不应生成敌人');
});

test('P0-07 EnemySystem XP 上限合并到距离玩家最近的宝石', () => {
    const bus = new EventBus();
    const config = { ...TEST_ENEMY_SYSTEM_CONFIG, maxXpItems: 2 };
    const sys = new EnemySystem(bus, new SeededRandom(1), config, TEST_ENEMY_CONFIGS, TEST_THEMES, TEST_DIFFICULTY);
    sys.spawnXpNearPlayer(0, 0, 1);
    sys.spawnXpNearPlayer(0, 0, 2);
    const gems = sys.getXpGems() as unknown as Array<{ position: { x: number; y: number }; value: number }>;
    gems[0].position = { x: 10, y: 0 };
    gems[1].position = { x: 1000, y: 0 };
    sys.spawnXpNearPlayer(0, 0, 5);
    assertEquals(gems[0].value, 6);
    assertEquals(gems[1].value, 2);
});
