import { SkillId, FusionId } from '../../framework/types';
import { BaseSkillConfig, FusionRecipe, SkillPoolConfig } from './SkillConfigTypes';
import { SeededRandom } from '../../framework/SeededRandom';

export type CardType = 'new-skill' | 'upgrade-skill' | 'new-fusion' | 'upgrade-fusion' | 'supply';

export interface SkillCard {
    id: string;
    type: CardType;
    skillId?: SkillId;
    fusionId?: FusionId;
    name: string;
    description: string;
    iconPath: string;
    /** 获得后等级（新技能=1，升级=当前+1） */
    levelAfter: number;
}

export interface SkillPoolState {
    /** 已选基础技能及其等级 */
    baseSkills: Map<string, number>;
    /** 已选融合技能及其等级 */
    fusionSkills: Map<string, number>;
    /** 本局已退役（被融合消耗）的基础技能 */
    retiredSkills: Set<string>;
    /** 本局已创建的融合 */
    createdFusions: Set<string>;
}

/**
 * 技能卡池。
 * - 负责生成升级三选一候选。
 * - 处理新技能保护、融合保底、候选不足兜底。
 * - 不直接修改玩家技能状态，只生成候选。
 */
export class SkillCardPool {
    static readonly MAX_BASE_SLOTS = 6;
    static readonly MAX_FUSION_SLOTS = 6;
    private static readonly NEW_SKILL_GROUP_WEIGHT = 35;
    private static readonly UPGRADE_SKILL_GROUP_WEIGHT = 45;

    private newSkillCounter = 0;
    private fusionPityCounter = 0;
    private supplyCounter = 0;

    constructor(
        private readonly baseSkills: Readonly<Record<string, BaseSkillConfig>>,
        private readonly fusions: Readonly<Record<string, FusionRecipe>>,
        private readonly poolConfig: SkillPoolConfig,
        private readonly rng: SeededRandom
    ) {}

    /**
     * 重置整局保底与保护计数器。
     */
    resetCounters(): void {
        this.newSkillCounter = 0;
        this.fusionPityCounter = 0;
        this.supplyCounter = 0;
    }

    /**
     * 生成三张升级卡（严格对齐 SKILL_REQUIREMENTS_V2_2 §2.1 & §6.1~6.4）：
     * - 基础技能栏上限 6 项：满 6 项后绝不再刷新任何 new-skill，仅刷新已有技能升级 / 融合 / 兜底补给。
     * - 融合消耗释放基础槽位后（< 6），未退役的基础技能可再次作为 new-skill 刷新。
     * - 融合技能栏上限 6 项：满 6 项后绝不再刷新 new-fusion，仅允许 upgrade-fusion。
     */
    drawThree(state: SkillPoolState, allowSupplyFallback = true): SkillCard[] {
        const candidates: SkillCard[] = [];
        const usedIds = new Set<string>();
        const hasFreeBaseSlot = state.baseSkills.size < SkillCardPool.MAX_BASE_SLOTS;

        // 1. 尝试加入融合卡（新融合或升级融合，每轮最多 1 张）
        const { newFusions, upgradeFusions } = this.buildFusionCardGroups(state);
        const hasFusionCandidate = newFusions.length > 0 || upgradeFusions.length > 0;
        let fusionShown = false;
        if (hasFusionCandidate) {
            if (this.shouldOfferFusion()) {
                const picked = this.pickFusionCard(newFusions, upgradeFusions);
                if (picked) {
                    candidates.push(picked);
                    usedIds.add(picked.id);
                    fusionShown = true;
                }
            }
            this.fusionPityCounter = fusionShown ? 0 : this.fusionPityCounter + 1;
        }

        // 2. 构建合法基础技能候选分组（满 6 基础槽时 newSkillCards 必为空）
        const { newSkillCards, upgradeSkillCards } = this.buildBaseCardGroups(state, hasFreeBaseSlot);
        const hadEligibleNewSkill = hasFreeBaseSlot && newSkillCards.length > 0;

        this.rng.shuffle(newSkillCards);
        this.rng.shuffle(upgradeSkillCards);

        // 2a. 新技能出现保护（仅基础栏未满且存在合法新技能候选时生效）
        const protectionThreshold = Math.max(1, this.poolConfig.newSkillProtection);
        if (hadEligibleNewSkill && this.newSkillCounter >= protectionThreshold && candidates.length < 3) {
            const guaranteed = newSkillCards.pop()!;
            if (!usedIds.has(guaranteed.id)) {
                candidates.push(guaranteed);
                usedIds.add(guaranteed.id);
            }
        }

        // 2b. 分组权重填充剩余槽位（新基础技能 35 / 已有基础技能升级 45）
        while (candidates.length < 3 && (newSkillCards.length > 0 || upgradeSkillCards.length > 0)) {
            let nextCard: SkillCard | undefined;
            if (newSkillCards.length > 0 && upgradeSkillCards.length > 0) {
                const totalW = SkillCardPool.NEW_SKILL_GROUP_WEIGHT + SkillCardPool.UPGRADE_SKILL_GROUP_WEIGHT;
                const pickNew = this.rng.next() * totalW < SkillCardPool.NEW_SKILL_GROUP_WEIGHT;
                nextCard = pickNew ? newSkillCards.pop() : upgradeSkillCards.pop();
            } else if (upgradeSkillCards.length > 0) {
                nextCard = upgradeSkillCards.pop();
            } else {
                nextCard = newSkillCards.pop();
            }
            if (!nextCard || usedIds.has(nextCard.id)) continue;
            candidates.push(nextCard);
            usedIds.add(nextCard.id);
        }

        // 3. 候选不足时用补给卡兜底
        while (allowSupplyFallback && candidates.length < 3) {
            const supply = this.createSupplyCard();
            if (!usedIds.has(supply.id)) {
                candidates.push(supply);
                usedIds.add(supply.id);
            }
        }

        // 4. 再次随机排序，避免融合卡或新技能卡固定位置
        this.rng.shuffle(candidates);
        this.updateNewSkillProtectionCounter(candidates, hadEligibleNewSkill);
        return candidates.slice(0, 3);
    }

    /**
     * 记录一次选择结果（按 §6.3/§6.4 规则，展示保底计数已在 drawThree 中维护，选择时仅在选到对应类型时清零）。
     */
    recordSelection(card: SkillCard, _state: SkillPoolState): void {
        if (card.type === 'new-skill') {
            this.newSkillCounter = 0;
        } else if (card.type === 'new-fusion' || card.type === 'upgrade-fusion') {
            this.fusionPityCounter = 0;
        }
    }

    private shouldOfferFusion(): boolean {
        // fusionPity = 3 表示连续 2 次未出后第 3 次（counter >= 2）必出融合卡
        const pityThreshold = Math.max(1, this.poolConfig.fusionPity - 1);
        if (this.fusionPityCounter >= pityThreshold) return true;
        const weight = this.poolConfig.fusionCardWeight > 1
            ? this.poolConfig.fusionCardWeight / 100
            : this.poolConfig.fusionCardWeight;
        return this.rng.next() < weight;
    }

    private pickFusionCard(newFusions: SkillCard[], upgradeFusions: SkillCard[]): SkillCard | null {
        if (newFusions.length > 0 && upgradeFusions.length > 0) {
            return this.rng.next() < 0.6 ? this.rng.pick(newFusions) : this.rng.pick(upgradeFusions);
        }
        if (newFusions.length > 0) return this.rng.pick(newFusions);
        if (upgradeFusions.length > 0) return this.rng.pick(upgradeFusions);
        return null;
    }

    private buildBaseCardGroups(
        state: SkillPoolState,
        hasFreeBaseSlot: boolean
    ): { newSkillCards: SkillCard[]; upgradeSkillCards: SkillCard[] } {
        const newSkillCards: SkillCard[] = [];
        const upgradeSkillCards: SkillCard[] = [];
        const allIds = Object.keys(this.baseSkills) as SkillId[];

        for (const id of allIds) {
            const cfg = this.baseSkills[id];
            const currentLevel = state.baseSkills.get(id) ?? 0;

            // 未拥有且未退役：仅当基础技能栏未满（< 6）时才允许生成新技能卡
            if (currentLevel === 0 && !state.retiredSkills.has(id)) {
                if (hasFreeBaseSlot) {
                    newSkillCards.push(this.createNewSkillCard(cfg));
                }
                continue;
            }

            // 已拥有且未满级：升级卡
            if (currentLevel > 0 && currentLevel < cfg.levels.length) {
                upgradeSkillCards.push(this.createUpgradeCard(cfg, currentLevel));
            }
        }

        return { newSkillCards, upgradeSkillCards };
    }

    private buildFusionCardGroups(state: SkillPoolState): { newFusions: SkillCard[]; upgradeFusions: SkillCard[] } {
        const newFusions: SkillCard[] = [];
        const upgradeFusions: SkillCard[] = [];
        const hasFreeFusionSlot = state.fusionSkills.size < SkillCardPool.MAX_FUSION_SLOTS;

        for (const recipe of Object.values(this.fusions)) {
            const currentLevel = state.fusionSkills.get(recipe.id) ?? 0;

            // 未创建且满足条件：双源技能均 Lv6 且融合栏未满（< 6）
            if (currentLevel === 0 && !state.createdFusions.has(recipe.id)) {
                if (!hasFreeFusionSlot) continue;
                const [a, b] = recipe.pair;
                const levelA = state.baseSkills.get(a) ?? 0;
                const levelB = state.baseSkills.get(b) ?? 0;
                const maxLevelA = this.baseSkills[a]?.levels.length ?? 6;
                const maxLevelB = this.baseSkills[b]?.levels.length ?? 6;
                if (levelA >= maxLevelA && levelB >= maxLevelB) {
                    newFusions.push(this.createNewFusionCard(recipe));
                }
                continue;
            }

            // 已创建且未满级：升级卡
            if (currentLevel > 0 && currentLevel < recipe.levels.length) {
                upgradeFusions.push(this.createUpgradeFusionCard(recipe, currentLevel));
            }
        }
        return { newFusions, upgradeFusions };
    }

    private createNewSkillCard(cfg: BaseSkillConfig): SkillCard {
        return {
            id: `new:${cfg.id}`,
            type: 'new-skill',
            skillId: cfg.id,
            name: cfg.name,
            description: cfg.levels[0].description,
            iconPath: cfg.iconPath,
            levelAfter: 1,
        };
    }

    private createUpgradeCard(cfg: BaseSkillConfig, currentLevel: number): SkillCard {
        const next = currentLevel + 1;
        const levelEntry = cfg.levels[next - 1];
        return {
            id: `upgrade:${cfg.id}:${next}`,
            type: 'upgrade-skill',
            skillId: cfg.id,
            name: `${cfg.name} Lv${next}`,
            description: levelEntry.description,
            iconPath: cfg.iconPath,
            levelAfter: next,
        };
    }

    private createNewFusionCard(recipe: FusionRecipe): SkillCard {
        return {
            id: `fusion-new:${recipe.id}`,
            type: 'new-fusion',
            fusionId: recipe.id,
            name: recipe.name,
            description: `${recipe.description}（消耗两个 Lv6 源技能）`,
            iconPath: recipe.iconPath,
            levelAfter: 1,
        };
    }

    private createUpgradeFusionCard(recipe: FusionRecipe, currentLevel: number): SkillCard {
        const next = currentLevel + 1;
        const levelEntry = recipe.levels[next - 1];
        return {
            id: `fusion-upgrade:${recipe.id}:${next}`,
            type: 'upgrade-fusion',
            fusionId: recipe.id,
            name: `${recipe.name} Lv${next}`,
            description: levelEntry.description,
            iconPath: recipe.iconPath,
            levelAfter: next,
        };
    }

    private createSupplyCard(): SkillCard {
        this.supplyCounter += 1;
        return {
            id: `supply:${this.poolConfig.fallbackSupplyId}:${this.supplyCounter}`,
            type: 'supply',
            name: '补给券',
            description: '获得一张补给券，可在商店使用',
            iconPath: 'art/skills/skill-vitality',
            levelAfter: 1,
        };
    }

    private updateNewSkillProtectionCounter(candidates: SkillCard[], hadEligibleNewSkill: boolean): void {
        if (!hadEligibleNewSkill) {
            return;
        }
        if (candidates.some((c) => c.type === 'new-skill')) {
            this.newSkillCounter = 0;
        } else {
            this.newSkillCounter += 1;
        }
    }
}



