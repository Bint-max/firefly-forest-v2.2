import { test, assertEquals, assertFalse, assertTrue } from '../framework/run-tests';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { ModalController } from '../../assets/scripts/game/ui/ModalController';
import { SkillSystem } from '../../assets/scripts/game/skill/SkillSystem';
import { SkillCard } from '../../assets/scripts/game/skill/SkillCardPool';
import { XpSystem } from '../../assets/scripts/game/progression/XpSystem';
import { XpCurveConfig } from '../../assets/scripts/framework/config/ConfigLoader';
import { BaseSkillConfig, SkillPoolConfig } from '../../assets/scripts/game/skill/SkillConfigTypes';

const CURVE: XpCurveConfig = {
    formula: { type: 'v22', base: 6, linear: 3.5, coefficient: 0.22, power: 1.45, minimum: 8 },
    explicitLevels: [{ level: 2, xpRequired: 8 }],
};

const BASE_SKILLS = {
    starlight: {
        id: 'starlight', name: '星辉弹', shortName: '弹', role: 'single', iconPath: '', tags: [],
        performance: { maxInstances: 10, usePooling: true },
        levels: [1, 2, 3].map((level) => ({ level, name: '星辉弹', description: '', behaviors: [] })),
    },
    orbit: {
        id: 'orbit', name: '星环', shortName: '环', role: 'group', iconPath: '', tags: [],
        performance: { maxInstances: 10, usePooling: true },
        levels: [1, 2, 3].map((level) => ({ level, name: '星环', description: '', behaviors: [] })),
    },
} as unknown as Record<string, BaseSkillConfig>;

const POOL: SkillPoolConfig = {
    newSkillProtection: 3,
    fusionPity: 3,
    fusionCardWeight: 0,
    excludeMaxLevel: true,
    fallbackSupplyId: 'supply',
};

function createXpSystem() {
    const bus = new EventBus();
    const modal = new ModalController(bus);
    const skills = new SkillSystem({ baseSkills: BASE_SKILLS, fusions: {}, pool: POOL, seed: 4 }, bus, new CombatStatService());
    const xp = new XpSystem(bus, modal, skills, { curve: CURVE, maxLevel: 20 });
    xp.start();
    return { bus, modal, skills, xp };
}

function emitXp(bus: EventBus, type: 'xp_gem_collected' | 'xp_requested', eventId: string, payload: unknown): void {
    bus.emit({ eventId, runId: 'test-run', effectiveTimeMs: 0, sourceId: 'test', type, payload });
}

test('XpSystem V2.2 曲线保留 Lv1、Lv2、Lv3 门槛', () => {
    const { xp } = createXpSystem();
    assertEquals(xp.getSnapshot().level, 1);
    assertEquals(xp.getSnapshot().xpToNextLevel, 8);
    xp.addXp(7);
    assertEquals(xp.getSnapshot().level, 1);
    assertEquals(xp.getSnapshot().xpToNextLevel, 1);
    xp.addXp(1);
    assertEquals(xp.getSnapshot().level, 2);
    assertEquals(xp.getSnapshot().xpToNextLevel, 10);
    xp.addXp(10);
    assertEquals(xp.getSnapshot().level, 3);
});

test('XpSystem V2.2 曲线覆盖 Lv10 和 Lv20 累计门槛', () => {
    const { xp } = createXpSystem();
    xp.addXp(201);
    assertEquals(xp.getSnapshot().level, 9);
    assertEquals(xp.getSnapshot().xpToNextLevel, 1);
    xp.addXp(1);
    assertEquals(xp.getSnapshot().level, 10);

    xp.reset();
    xp.addXp(836);
    assertEquals(xp.getSnapshot().level, 19);
    assertEquals(xp.getSnapshot().xpToNextLevel, 1);
    xp.addXp(1);
    assertEquals(xp.getSnapshot().level, 20);
    assertEquals(xp.getSnapshot().xpToNextLevel, 0);
});

test('XpSystem 单次经验溢出保留并逐次完成升级选择', () => {
    const { xp, modal } = createXpSystem();
    assertEquals(xp.addXp(40), 3);
    assertEquals(xp.getSnapshot().level, 4);
    assertEquals(xp.getSnapshot().totalXp, 40);
    assertEquals(xp.getSnapshot().pendingLevelUps, 3);
    let current = modal.getCurrent()!;
    assertTrue(xp.submitLevelUp((current.payload as { cards: SkillCard[] }).cards[0]));
    assertEquals(xp.getSnapshot().pendingLevelUps, 2);
    current = modal.getCurrent()!;
    assertTrue(xp.submitLevelUp((current.payload as { cards: SkillCard[] }).cards[0]));
    current = modal.getCurrent()!;
    assertTrue(xp.submitLevelUp((current.payload as { cards: SkillCard[] }).cards[0]));
    assertEquals(xp.getSnapshot().pendingLevelUps, 0);
    assertEquals(modal.getCurrent(), null);
});

test('XpSystem 宝石 UID 重复拾取只结算一次', () => {
    const { bus, xp } = createXpSystem();
    emitXp(bus, 'xp_gem_collected', 'gem-event-1', { uid: 42, amount: 5 });
    emitXp(bus, 'xp_gem_collected', 'gem-event-2', { uid: 42, amount: 5 });
    assertEquals(xp.getSnapshot().totalXp, 5);
});

test('XpSystem 商店经验幂等键跨事件重放只结算一次', () => {
    const { bus, xp } = createXpSystem();
    emitXp(bus, 'xp_requested', 'shop-event-1', { amount: 20, idempotencyKey: 'shop-xp-2-jar' });
    emitXp(bus, 'xp_requested', 'shop-event-2', { amount: 20, idempotencyKey: 'shop-xp-2-jar' });
    assertEquals(xp.getSnapshot().totalXp, 20);
    assertEquals(xp.getSnapshot().level, 3);
});

test('XpSystem 拒绝未展示、过期模态和不属于当前展示的候选卡', () => {
    const { xp, modal } = createXpSystem();
    const offered = xp.addXp(8);
    assertEquals(offered, 1);
    const current = modal.getCurrent()!;
    const cards = (current.payload as { cards: SkillCard[] }).cards;
    assertFalse(xp.submitLevelUp({ ...cards[0], id: 'forged-card' }));
    assertFalse(xp.submitLevelUp({
        ...cards[0],
        skillId: cards[0].skillId === 'orbit' ? 'starlight' : 'orbit',
    }));
    assertFalse(xp.submitLevelUp({ ...cards[0], description: '被篡改的描述' }));
    assertFalse(xp.submitLevelUp(cards[0], 'expired-levelup'));
    modal.clearBelowPriority(81);
    assertFalse(xp.submitLevelUp(cards[0]));
    assertEquals(xp.getSnapshot().pendingLevelUps, 1);
});

test('XpSystem 死亡清除当前和排队升级并丢弃待处理选择', () => {
    const { xp, modal } = createXpSystem();
    xp.addXp(40);
    assertEquals(xp.getSnapshot().pendingLevelUps, 3);
    assertTrue(modal.getCurrent() !== null);
    xp.handleDeath();
    assertEquals(modal.getCurrent(), null);
    assertEquals(modal.getQueue().getQueue().length, 0);
    assertEquals(xp.getSnapshot().pendingLevelUps, 0);
});

test('SkillSystem 补给券达到上限后仍能生成技能候选', () => {
    const { skills } = createXpSystem();
    for (let index = 0; index < 3; index++) {
        const supplyCard = skills.drawCards().find((card) => card.type === 'supply');
        assertTrue(supplyCard !== undefined);
        assertTrue(skills.submitCard(supplyCard!));
    }
    assertEquals(skills.getSupplyVoucherCount(), 3);
    const cards = skills.drawCards();
    assertTrue(cards.length > 0);
    assertTrue(cards.every((card) => card.type !== 'supply'));
});
