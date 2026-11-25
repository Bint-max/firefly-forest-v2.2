import { SkillId, FusionId } from '../../framework/types';
import { FusionRecipe } from './SkillConfigTypes';

export interface FusionState {
    baseSkills: Map<string, number>;
    fusionSkills: Map<string, number>;
    retiredSkills: Set<string>;
    createdFusions: Set<string>;
}

export interface FusionResult {
    success: boolean;
    error?: string;
    fusionId?: FusionId;
    consumedSkills?: [SkillId, SkillId];
}

/**
 * 融合事务。
 * - 校验双源技能均达到 Lv6。
 * - 校验融合栏未满、配方未重复。
 * - 原子消耗源技能、释放基础栏位、创建融合 Lv1。
 * - 失败时完整回滚。
 */
export class FusionTransaction {
    constructor(private readonly fusions: Readonly<Record<string, FusionRecipe>>) {}

    /**
     * 尝试执行融合。
     */
    execute(fusionId: FusionId, state: FusionState): FusionResult {
        const recipe = this.fusions[fusionId];
        if (!recipe) {
            return { success: false, error: `unknown fusion ${fusionId}` };
        }

        const [a, b] = recipe.pair;
        const validation = this.validate(fusionId, a, b, state);
        if (!validation.success) return validation;

        // 创建快照用于回滚
        const snapshot = this.snapshot(state);

        try {
            // 原子操作
            const levelA = state.baseSkills.get(a)!;
            const levelB = state.baseSkills.get(b)!;
            state.baseSkills.delete(a);
            state.baseSkills.delete(b);
            state.retiredSkills.add(a);
            state.retiredSkills.add(b);
            state.fusionSkills.set(fusionId, 1);
            state.createdFusions.add(fusionId);

            return {
                success: true,
                fusionId,
                consumedSkills: [a, b],
            };
        } catch (err) {
            this.restore(snapshot, state);
            return { success: false, error: `fusion transaction failed: ${String(err)}` };
        }
    }

    /**
     * 判断某个融合是否可创建。
     */
    canCreate(fusionId: FusionId, state: FusionState): boolean {
        const recipe = this.fusions[fusionId];
        if (!recipe) return false;
        const [a, b] = recipe.pair;
        const r = this.validate(fusionId, a, b, state);
        return r.success;
    }

    private validate(fusionId: FusionId, a: SkillId, b: SkillId, state: FusionState): FusionResult {
        if (state.createdFusions.has(fusionId)) {
            return { success: false, error: 'fusion already created this run' };
        }
        if (state.fusionSkills.size >= 6) {
            return { success: false, error: 'fusion bar full' };
        }
        const levelA = state.baseSkills.get(a) ?? 0;
        const levelB = state.baseSkills.get(b) ?? 0;
        if (levelA < 6 || levelB < 6) {
            return { success: false, error: 'both source skills must be Lv6' };
        }
        if (state.retiredSkills.has(a) || state.retiredSkills.has(b)) {
            return { success: false, error: 'source skill already retired' };
        }
        return { success: true };
    }

    private snapshot(state: FusionState): FusionState {
        return {
            baseSkills: new Map(state.baseSkills),
            fusionSkills: new Map(state.fusionSkills),
            retiredSkills: new Set(state.retiredSkills),
            createdFusions: new Set(state.createdFusions),
        };
    }

    private restore(snapshot: FusionState, state: FusionState): void {
        state.baseSkills = snapshot.baseSkills;
        state.fusionSkills = snapshot.fusionSkills;
        state.retiredSkills = snapshot.retiredSkills;
        state.createdFusions = snapshot.createdFusions;
    }
}


