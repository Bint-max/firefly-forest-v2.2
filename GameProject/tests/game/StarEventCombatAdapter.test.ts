import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { EnemySystem } from '../../assets/scripts/game/enemy/EnemySystem';
import { PlayerController } from '../../assets/scripts/game/player/PlayerController';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { ModalController } from '../../assets/scripts/game/ui/ModalController';
import { StarEventCombatAdapter } from '../../assets/scripts/game/event/StarEventCombatAdapter';

const PLAYER_CONFIG = {
    playerId: 'default',
    baseHp: 100,
    baseMoveSpeed: 220,
    hitInvulnerabilitySeconds: 0.8,
    baseAttackRadius: 360,
    baseAttackCooldown: 0.45,
    basePickupRadius: 340,
};

const ENEMIES = {
    chaser: { id: 'chaser', role: 'melee_chaser', hp: 28, moveSpeed: 72, contactDamage: 6, radius: 16, xpReward: 1, stardustReward: 1, enabled: true },
    runner: { id: 'runner', role: 'melee_rusher', hp: 18, moveSpeed: 118, contactDamage: 5, radius: 14, xpReward: 1, stardustReward: 1, enabled: true },
    brute: { id: 'brute', role: 'melee_tank', hp: 160, moveSpeed: 48, contactDamage: 12, radius: 26, xpReward: 5, stardustReward: 5, enabled: true },
};

const THEMES = [{
    id: 'opening', startSeconds: 0, endSeconds: 600, enemyWeights: { chaser: 1 }, spawnRate: 1,
    eliteChance: 0, targetCountMultiplier: 1, enabled: true,
}];

const DIFFICULTY = {
    id: 'simple' as const, name: '简单', enemyHpMultiplier: 1, enemyDamageMultiplier: 1, enemySpeedMultiplier: 1,
    spawnRateMultiplier: 1, targetCountMultiplier: 1, bossHpMultiplier: 1, bossMinions: 4, bossPhases: 1,
    arenaRadius: 300, rewardMultiplier: 1, enabled: true,
};

const EVENTS = {
    chargeRules: {
        normalKill: 1, eliteKill: 1, bossKill: 1, playerLevelUp: 1, fusionCreated: 1,
        survivalChargePerSecond: 1, survivalChargeStartSeconds: 0, maxCharge: 100, triggerThreshold: 100,
        cooldownSeconds: 1, overchargeCap: 20,
    },
    events: [
        { id: 'firefly_bounty', title: '', description: '', minStartSeconds: 0, durationSeconds: 10, weight: 1, enabled: true, params: { xpMultiplier: 1.5, extraXpInterval: 2 } },
        { id: 'twin_hunt', title: '', description: '', minStartSeconds: 0, durationSeconds: 10, weight: 1, enabled: true, params: { eliteCount: 2 } },
        { id: 'frost_storm', title: '', description: '', minStartSeconds: 0, durationSeconds: 10, weight: 1, enabled: true, params: { moveSpeedMultiplier: 0.9 } },
        { id: 'moon_meteor', title: '', description: '', minStartSeconds: 0, durationSeconds: 10, weight: 1, enabled: true, params: { meteorInterval: 2, warningSeconds: 0.9, maxMeteors: 3 } },
        { id: 'star_tide_assault', title: '', description: '', minStartSeconds: 0, durationSeconds: 10, weight: 1, enabled: true, params: { spawnRateMultiplier: 1.25, rusherCount: 4 } },
    ],
};

function createAdapter() {
    const bus = new EventBus();
    const stats = new CombatStatService({ maxHp: 100, moveSpeed: 220 });
    const playerController = new PlayerController(bus, stats, PLAYER_CONFIG);
    playerController.reset();
    const enemySystem = new EnemySystem(
        bus,
        new SeededRandom(2),
        { maxEnemies: 80, recycleDistance: 1300, openingWaveCount: 0, openingSpawnMin: 420, openingSpawnMax: 540, maxXpItems: 100 },
        ENEMIES,
        THEMES,
        DIFFICULTY,
    );
    const skills = new SkillSystem({
        seed: 3,
        baseSkills: {
            starlight: {
                id: 'starlight', name: '星辉弹', shortName: '星辉', role: 'single', iconPath: '', tags: [],
                performance: { maxInstances: 10, usePooling: true },
                levels: [
                    { level: 1, name: 'Lv1', description: '', behaviors: [] },
                    { level: 2, name: 'Lv2', description: '', behaviors: [] },
                ],
            },
        },
        fusions: {},
        pool: { newSkillProtection: 1, fusionPity: 3, fusionCardWeight: 0, excludeMaxLevel: true, fallbackSupplyId: 'supply' },
    }, bus, stats);
    skills.initialize();
    const modal = new ModalController(bus);
    const adapter = new StarEventCombatAdapter(bus, { enemySystem, playerController, stats, modal, skills }, EVENTS);
    return { bus, stats, playerController, enemySystem, skills, modal, adapter };
}

function emit(bus: EventBus, type: string, payload: Record<string, unknown>, effectiveTimeMs: number): void {
    bus.emit({ eventId: `${type}-${effectiveTimeMs}`, runId: '', effectiveTimeMs, sourceId: 'test', type, payload });
}

test('P0-08 星象适配层接入萤火、双子和糖霜效果', () => {
    const { bus, stats, enemySystem, adapter } = createAdapter();
    emit(bus, 'event_warning', { eventId: 'firefly_bounty', instanceId: 'star-fire', eventStartMs: 1000, eventEndMs: 11000 }, 0);
    emit(bus, 'event_start', { eventId: 'firefly_bounty', instanceId: 'star-fire', eventStartMs: 1000, eventEndMs: 11000 }, 1000);
    const before = enemySystem.getXpGems().length;
    adapter.update(3000);
    assertTrue(enemySystem.getXpGems().length > before);
    emit(bus, 'event_end', { eventId: 'firefly_bounty', instanceId: 'star-fire', cancelled: false }, 11000);

    emit(bus, 'event_start', { eventId: 'twin_hunt', instanceId: 'star-twin', eventStartMs: 12000, eventEndMs: 22000 }, 12000);
    assertEquals(enemySystem.getActiveCount(), 2);
    emit(bus, 'event_start', { eventId: 'frost_storm', instanceId: 'star-frost', eventStartMs: 12000, eventEndMs: 22000 }, 12000);
    assertEquals(stats.getFinalStat('moveSpeed'), 198);
    emit(bus, 'event_end', { eventId: 'frost_storm', instanceId: 'star-frost', cancelled: false }, 22000);
    assertEquals(stats.getFinalStat('moveSpeed'), 220);
    adapter.stop();
});

test('P0-08 月陨流星保留 0.9 秒预警并限制同屏数量', () => {
    const { bus, playerController, adapter } = createAdapter();
    const events: Array<{ type: string; meteorUid?: number }> = [];
    bus.on('*', (event) => {
        if (event.type === 'meteor_warning' || event.type === 'meteor_impact') {
            const payload = event.payload as { meteorUid?: number } | undefined;
            events.push({ type: event.type, meteorUid: payload?.meteorUid });
        }
    });
    emit(bus, 'event_start', { eventId: 'moon_meteor', instanceId: 'star-moon', eventStartMs: 0, eventEndMs: 10000 }, 0);
    adapter.update(2000);
    assertEquals(events.filter((event) => event.type === 'meteor_warning').length, 1);
    adapter.update(2899);
    assertEquals(events.filter((event) => event.type === 'meteor_impact').length, 0);
    adapter.update(2900);
    assertEquals(events.filter((event) => event.type === 'meteor_impact').length, 1);
    adapter.update(4000);
    adapter.update(6000);
    adapter.update(8000);
    const activeMeteors = new Set<number>();
    let maxActiveMeteors = 0;
    for (const event of events) {
        if (event.meteorUid === undefined) continue;
        if (event.type === 'meteor_warning') activeMeteors.add(event.meteorUid);
        if (event.type === 'meteor_impact') activeMeteors.delete(event.meteorUid);
        maxActiveMeteors = Math.max(maxActiveMeteors, activeMeteors.size);
    }
    assertTrue(maxActiveMeteors <= 3);
    assertTrue(playerController.getPlayer().hp < 100);
});

test('P0-08 星潮结束生成互异宝箱候选并幂等提交', () => {
    const { bus, modal, skills, adapter } = createAdapter();
    emit(bus, 'event_start', { eventId: 'star_tide_assault', instanceId: 'star-tide', eventStartMs: 0, eventEndMs: 10000 }, 0);
    emit(bus, 'event_end', { eventId: 'star_tide_assault', instanceId: 'star-tide', cancelled: false }, 10000);
    emit(bus, 'event_completed', { eventId: 'star_tide_assault', instanceId: 'star-tide' }, 10000);
    const current = modal.getCurrent();
    assertTrue(current !== null);
    const cards = (current!.payload as { cards: ReturnType<SkillSystem['drawCards']> }).cards;
    assertEquals(new Set(cards.map((card) => card.id)).size, cards.length);
    const selected = cards[0];
    assertTrue(adapter.submitChestCard({ ...selected }, current!.eventId));
    assertFalse(adapter.submitChestCard({ ...selected }, current!.eventId));
    assertEquals(modal.getCurrent(), null);
    assertTrue(skills.getSupplyVoucherCount() >= 0);
});

