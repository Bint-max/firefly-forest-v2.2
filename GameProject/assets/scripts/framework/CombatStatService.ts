import { StatContribution, StatKey, StatOperation } from './types';

/**
 * 战斗属性服务。
 * - 所有属性通过来源贡献登记。
 * - 支持 add / multiply / override 三种操作。
 * - 可追踪、可移除、可重算。
 * - 临时贡献可设置有效时间过期。
 */
export class CombatStatService {
    private contributions: StatContribution[] = [];
    private cache = new Map<StatKey, number>();
    private dirty = true;

    /** 基础值表 */
    constructor(private readonly baseValues: Partial<Record<StatKey, number>> = {}) {}

    /**
     * 登记一项属性贡献。
     */
    addContribution(item: StatContribution): void {
        this.contributions.push({ ...item });
        this.dirty = true;
    }

    /**
     * 移除某个来源的所有贡献。
     */
    removeSource(sourceId: string): void {
        const before = this.contributions.length;
        this.contributions = this.contributions.filter((c) => c.sourceId !== sourceId);
        if (this.contributions.length !== before) this.dirty = true;
    }

    /**
     * 按前缀移除多个来源的贡献（例如 'skill:'、'fusion:'）。
     */
    removeSourceByPrefix(prefix: string): void {
        const before = this.contributions.length;
        this.contributions = this.contributions.filter((c) => !c.sourceId.startsWith(prefix));
        if (this.contributions.length !== before) this.dirty = true;
    }

    /**
     * 移除过期的临时贡献。
     */
    removeExpired(nowEffectiveMs: number): void {
        const before = this.contributions.length;
        this.contributions = this.contributions.filter(
            (c) => c.expiresAtEffectiveMs === undefined || c.expiresAtEffectiveMs > nowEffectiveMs
        );
        if (this.contributions.length !== before) this.dirty = true;
    }

    /**
     * 强制重算缓存。
     */
    rebuild(): void {
        this.dirty = true;
    }

    /**
     * 获取指定属性的最终值。
     */
    getFinalStat(stat: StatKey): number {
        this.ensureClean();
        const cached = this.cache.get(stat);
        if (cached !== undefined) return cached;

        const base = this.baseValues[stat] ?? 0;
        const adds: number[] = [];
        const multiplies: number[] = [];
        let override: number | null = null;

        for (const c of this.contributions) {
            if (c.stat !== stat) continue;
            switch (c.operation) {
                case 'add':
                    adds.push(c.value);
                    break;
                case 'multiply':
                    multiplies.push(c.value);
                    break;
                case 'override':
                    override = c.value;
                    break;
            }
        }

        let result = base;
        for (const v of adds) result += v;
        for (const v of multiplies) result *= v;
        if (override !== null) result = override;

        this.cache.set(stat, result);
        return result;
    }

    /**
     * 获取某个来源对某属性的贡献（调试用）。
     */
    getContributionsBySource(sourceId: string): StatContribution[] {
        return this.contributions.filter((c) => c.sourceId === sourceId);
    }

    /**
     * 获取某属性的全部贡献（调试用）。
     */
    getAllContributions(stat: StatKey): StatContribution[] {
        return this.contributions.filter((c) => c.stat === stat);
    }

    private ensureClean(): void {
        if (!this.dirty) return;
        this.cache.clear();
        this.dirty = false;
    }
}
