import { CombatStatService } from "../../framework/CombatStatService";
import { BlessingConfig } from "../../framework/config/ConfigLoader";
import { SaveService } from "../save/SaveService";

export interface BlessingPurchaseResult {
    success: boolean;
    newLevel?: number;
    cost?: number;
    error?: string;
}

/**
 * 森林祝福（永久成长）控制器。
 * - 读取祝福配置和存档等级。
 * - 购买时扣费、升级、将属性贡献写入 CombatStatService。
 * - 效果采用加算/乘算，避免重复叠加。
 */
export class BlessingController {
    private blessingMap = new Map<string, BlessingConfig>();
    private buyingIds = new Set<string>();

    constructor(
        private readonly save: SaveService,
        private readonly stats: CombatStatService,
        blessings: BlessingConfig[]
    ) {
        for (const b of blessings) {
            if (b.enabled) this.blessingMap.set(b.id, b);
        }
    }

    /**
     * 将已购买的所有祝福应用到属性服务。
     * 通常在进入战斗前调用一次。
     */
    applyAllToStats(): void {
        const data = this.save.getData();
        for (const [id, level] of Object.entries(data.progression.blessings)) {
            this.applyBlessingToStats(id, level);
        }
    }

    /**
     * 获取某祝福当前等级。
     */
    getLevel(blessingId: string): number {
        return this.save.getData().progression.blessings[blessingId] ?? 0;
    }

    /**
     * 判断是否可以购买下一级。
     */
    canBuy(blessingId: string): { ok: boolean; cost?: number; error?: string } {
        const cfg = this.blessingMap.get(blessingId);
        if (!cfg) return { ok: false, error: "blessing not found" };
        const currentLevel = this.getLevel(blessingId);
        if (currentLevel >= cfg.maxLevel) return { ok: false, error: "max level reached" };
        const next = cfg.levels[currentLevel];
        const crystals = this.save.getData().progression.fireflyCrystals;
        if (crystals < next.cost) return { ok: false, error: "insufficient crystals" };
        return { ok: true, cost: next.cost };
    }

    /**
     * 购买下一级祝福（并发安全、原子扣款与升级）。
     */
    async buy(blessingId: string): Promise<BlessingPurchaseResult> {
        const cfg = this.blessingMap.get(blessingId);
        if (!cfg) return { success: false, error: "blessing not found" };
        if (this.buyingIds.has(blessingId)) {
            return { success: false, error: "purchase in progress" };
        }

        const check = this.canBuy(blessingId);
        if (!check.ok) return { success: false, error: check.error };

        const currentLevel = this.getLevel(blessingId);
        const next = cfg.levels[currentLevel];
        const data = this.save.getData();
        if (data.progression.fireflyCrystals < next.cost) {
            return { success: false, error: "insufficient crystals" };
        }

        this.buyingIds.add(blessingId);
        try {
            const newLevel = currentLevel + 1;
            const nextCrystals = data.progression.fireflyCrystals - next.cost;
            const nextBlessings = { ...data.progression.blessings, [blessingId]: newLevel };
            await this.save.update({
                progression: {
                    fireflyCrystals: nextCrystals,
                    blessings: nextBlessings,
                },
            });

            this.applyBlessingToStats(blessingId, newLevel);
            return { success: true, newLevel, cost: next.cost };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : "purchase persist failed" };
        } finally {
            this.buyingIds.delete(blessingId);
        }
    }

    /**
     * 计算某祝福到指定等级累计提供的属性贡献（对齐 V2.2 §3.3 线性加算规则，避免 multiply 按 value*level 膨胀至 5 倍）。
     */
    getCumulativeContribution(blessingId: string, targetLevel: number): { stat: string; operation: string; value: number } | null {
        const cfg = this.blessingMap.get(blessingId);
        if (!cfg || targetLevel <= 0) return null;
        const effect = cfg.levels[0].effect;
        const value =
            effect.operation === "multiply"
                ? 1 + (effect.value - 1) * targetLevel
                : effect.value * targetLevel;
        return { stat: effect.stat, operation: effect.operation, value };
    }

    private applyBlessingToStats(blessingId: string, level: number): void {
        const cfg = this.blessingMap.get(blessingId);
        if (!cfg || level <= 0) return;
        const effect = cfg.levels[0].effect;
        const value =
            effect.operation === "multiply"
                ? 1 + (effect.value - 1) * level
                : effect.value * level;
        this.stats.removeSource("blessing_" + blessingId);
        this.stats.addContribution({
            sourceId: "blessing_" + blessingId,
            stat: effect.stat,
            operation: effect.operation,
            value,
        });
    }
}
