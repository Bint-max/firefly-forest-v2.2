import { SkillId, FusionId, StatOperation } from '../../framework/types';
import { EventBus } from '../../framework/EventBus';
import { CombatStatService } from '../../framework/CombatStatService';
import { SeededRandom } from '../../framework/SeededRandom';
import { BaseSkillConfig, FusionRecipe, SkillLevelEntry, SkillPoolConfig } from './SkillConfigTypes';
import { SkillCardPool, SkillCard } from './SkillCardPool';
import { FusionTransaction, FusionResult } from './FusionTransaction';

export interface SkillSystemConfig {
    baseSkills: Record<string, BaseSkillConfig>;
    fusions: Record<string, FusionRecipe>;
    pool: SkillPoolConfig;
    seed: number;
}

export interface OwnedSkill {
    id: SkillId;
    level: number;
}

export interface OwnedFusion {
    id: FusionId;
    level: number;
}

/**
 * 技能系统。
 * - 管理本局基础技能、融合技能、退役技能。
 * - 生成升级候选。
 * - 执行融合事务。
 * - 同步属性贡献到 CombatStatService。
 */
export class SkillSystem {
    private supplyVoucherCount = 0;
    private static readonly MAX_SUPPLY_VOUCHERS = 3;
    private readonly pool: SkillCardPool;
    private readonly fusionTx: FusionTransaction;
    private readonly state: {
        baseSkills: Map<string, number>;
        fusionSkills: Map<string, number>;
        retiredSkills: Set<string>;
        createdFusions: Set<string>;
    };
    private readonly baseConfig: Readonly<Record<string, BaseSkillConfig>>;
    private readonly fusionConfig: Readonly<Record<string, FusionRecipe>>;

    constructor(
        config: SkillSystemConfig,
        private readonly bus: EventBus,
        private readonly stats: CombatStatService
    ) {
        this.baseConfig = config.baseSkills;
        this.fusionConfig = config.fusions;
        this.pool = new SkillCardPool(config.baseSkills, config.fusions, config.pool, new SeededRandom(config.seed));
        this.fusionTx = new FusionTransaction(config.fusions);
        this.state = {
            baseSkills: new Map(),
            fusionSkills: new Map(),
            retiredSkills: new Set(),
            createdFusions: new Set(),
        };
    }

    /**
     * 初始化开局技能：星辉弹 Lv1。
     */
    initialize(): void {
        this.addBaseSkill('starlight');
    }

    /**
     * 获取当前基础技能列表。
     */
    getBaseSkills(): OwnedSkill[] {
        return Array.from(this.state.baseSkills.entries()).map(([id, level]) => ({ id: id as SkillId, level }));
    }

    /**
     * 获取当前融合技能列表。
     */
    getFusionSkills(): OwnedFusion[] {
        return Array.from(this.state.fusionSkills.entries()).map(([id, level]) => ({ id, level }));
    }

    /**
     * 获取某个基础技能当前等级。
     */
    getBaseLevel(id: SkillId): number {
        return this.state.baseSkills.get(id) ?? 0;
    }

    /**
     * 获取某个融合技能当前等级。
     */
    getFusionLevel(id: FusionId): number {
        return this.state.fusionSkills.get(id) ?? 0;
    }

    /**
     * 获取退役技能集合副本。
     */
    getRetiredSkills(): Set<SkillId> {
        return new Set(Array.from(this.state.retiredSkills) as SkillId[]);
    }

    /**
     * 添加或升级基础技能。
     */
    addBaseSkill(id: SkillId): boolean {
        const cfg = this.baseConfig[id];
        if (!cfg) return false;
        if (this.state.retiredSkills.has(id)) return false;
        if (this.state.baseSkills.size >= 6 && !this.state.baseSkills.has(id)) return false;

        const current = this.state.baseSkills.get(id) ?? 0;
        if (current >= cfg.levels.length) return false;

        this.state.baseSkills.set(id, current + 1);
        this.rebuildStats();

        // 新技能首次获得：同时发出 skill_picked 和 skill_unlocked
        if (current === 0) {
            this.bus.emit({
                eventId: `skill-picked-${id}-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'SkillSystem',
                type: 'skill_picked',
                payload: { skillId: id, levelBefore: 0, levelAfter: 1 },
            });
            this.bus.emit({
                eventId: `skill-unlocked-${id}-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'SkillSystem',
                type: 'skill_unlocked',
                payload: { skillId: id },
            });
        } else {
            // 技能升级
            this.bus.emit({
                eventId: `skill-upgraded-${id}-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'SkillSystem',
                type: 'skill_upgraded',
                payload: { skillId: id, levelBefore: current, levelAfter: current + 1 },
            });
        }
        return true;
    }

    /**
     * 生成三张升级候选卡。
     */
    drawCards(): SkillCard[] {
        return this.pool.drawThree(this.state, this.supplyVoucherCount < SkillSystem.MAX_SUPPLY_VOUCHERS);
    }

    getSupplyVoucherCount(): number {
        return this.supplyVoucherCount;
    }

    resetSupplyVouchers(): void {
        this.supplyVoucherCount = 0;
    }

    /** 提交一张候选卡，提交时重新校验技能与融合状态。 */
    submitCard(card: SkillCard): boolean {
        let success = false;
        if (card.type === 'new-skill' || card.type === 'upgrade-skill') {
            const id = card.skillId;
            if (!id) return false;
            const current = this.state.baseSkills.get(id) ?? 0;
            const cfg = this.baseConfig[id];
            if (!cfg || this.state.retiredSkills.has(id) || current >= cfg.levels.length) return false;
            if (card.type === 'new-skill' && current !== 0) return false;
            if (card.type === 'upgrade-skill' && (current === 0 || current + 1 !== card.levelAfter)) return false;
            success = this.addBaseSkill(id);
        } else if (card.type === 'new-fusion') {
            if (!card.fusionId || this.state.fusionSkills.has(card.fusionId)) return false;
            success = this.fuse(card.fusionId).success;
        } else if (card.type === 'upgrade-fusion') {
            if (!card.fusionId || (this.state.fusionSkills.get(card.fusionId) ?? 0) + 1 !== card.levelAfter) return false;
            success = this.upgradeFusion(card.fusionId);
        } else if (card.type === 'supply') {
            if (this.supplyVoucherCount >= SkillSystem.MAX_SUPPLY_VOUCHERS) return false;
            this.supplyVoucherCount += 1;
            success = true;
            this.bus.emit({
                eventId: `supply-picked-${card.id}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'SkillSystem',
                type: 'supply_picked',
                payload: { cardId: card.id, amount: 1, balance: this.supplyVoucherCount },
            });
        }
        if (success) this.pool.recordSelection(card, this.state);
        return success;
    }

    /**
     * 执行融合。
     */
    fuse(fusionId: FusionId): FusionResult {
        const result = this.fusionTx.execute(fusionId, this.state);
        if (result.success) {
            this.rebuildStats();
            this.bus.emit({
                eventId: `fusion-${fusionId}-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'SkillSystem',
                type: 'fusion_created',
                payload: { fusionId, consumedSkills: result.consumedSkills },
            });
        }
        return result;
    }

    /**
     * 升级融合技能。
     */
    upgradeFusion(id: FusionId): boolean {
        const cfg = this.fusionConfig[id];
        if (!cfg) return false;
        const current = this.state.fusionSkills.get(id) ?? 0;
        if (current === 0 || current >= cfg.levels.length) return false;
        this.state.fusionSkills.set(id, current + 1);
        this.rebuildStats();
        this.bus.emit({
            eventId: `fusion-upgraded-${id}-${Date.now()}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'SkillSystem',
            type: 'skill_upgraded',
            payload: { skillId: id, levelBefore: current, levelAfter: current + 1, isFusion: true },
        });
        return true;
    }

    /**
     * 判断是否可以融合某配方。
     */
    canFuse(fusionId: FusionId): boolean {
        return this.fusionTx.canCreate(fusionId, this.state);
    }

    /**
     * 获取某等级效果。
     */
    getBaseLevelEntry(id: SkillId, level: number): SkillLevelEntry | undefined {
        return this.baseConfig[id]?.levels[level - 1];
    }

    getFusionLevelEntry(id: FusionId, level: number): SkillLevelEntry | undefined {
        return this.fusionConfig[id]?.levels[level - 1];
    }

    /**
     * 重置整局技能状态与属性贡献（用于多局重开）。
     */
    reset(): void {
        this.state.baseSkills.clear();
        this.state.fusionSkills.clear();
        this.state.retiredSkills.clear();
        this.state.createdFusions.clear();
        this.supplyVoucherCount = 0;
        this.stats.removeSourceByPrefix('skill:');
        this.stats.removeSourceByPrefix('fusion:');
    }

    /**
     * 重建属性贡献。
     */
    private rebuildStats(): void {
        // 按前缀精确移除所有技能与融合相关贡献，避免旧等级残留叠加
        this.stats.removeSourceByPrefix('skill:');
        this.stats.removeSourceByPrefix('fusion:');

        // 基础技能贡献
        for (const [id, level] of this.state.baseSkills) {
            const entry = this.getBaseLevelEntry(id as SkillId, level);
            if (!entry) continue;
            this.applyContributions(entry, `skill:${id}`);
        }

        // 融合技能贡献
        for (const [id, level] of this.state.fusionSkills) {
            const entry = this.getFusionLevelEntry(id, level);
            if (!entry) continue;
            this.applyContributions(entry, `fusion:${id}`);
        }
    }

    private applyContributions(entry: SkillLevelEntry, sourcePrefix: string): void {
        for (const [idx, behavior] of entry.behaviors.entries()) {
            // 行为本身可作为属性贡献，例如 interval -> attackSpeed
            if (behavior.interval > 0) {
                this.stats.addContribution({
                    sourceId: `${sourcePrefix}:behavior:${idx}`,
                    stat: 'attackSpeed',
                    operation: 'multiply',
                    value: 1 + (0.45 - behavior.interval) * 0.5,
                });
            }
        }

        for (const [idx, contrib] of (entry.statContributions ?? []).entries()) {
            const op: StatOperation = contrib.operation === 'multiply' ? 'multiply' : 'add';
            this.stats.addContribution({
                sourceId: `${sourcePrefix}:stat:${idx}`,
                stat: contrib.stat,
                operation: op,
                value: contrib.value,
            });
        }
    }
}
