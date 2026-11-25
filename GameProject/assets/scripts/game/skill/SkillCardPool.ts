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
    private newSkillCounter = 0;
    private fusionPityCounter = 0;

    constructor(
        private readonly baseSkills: Readonly<Record<string, BaseSkillConfig>>,
        private readonly fusions: Readonly<Record<string, FusionRecipe>>,
        private readonly poolConfig: SkillPoolConfig,
        private readonly rng: SeededRandom
    ) {}

    /**
     * 生成三张升级卡。
     */
    drawThree(state: SkillPoolState, allowSupplyFallback = true): SkillCard[] {
        const candidates: SkillCard[] = [];
        const usedIds = new Set<string>();

        // 1. 尝试加入融合卡（新融合或升级融合）
        const fusionCards = this.buildFusionCards(state);
        if (fusionCards.length > 0 && this.shouldOfferFusion()) {
            const picked = this.rng.pick(fusionCards);
            candidates.push(picked);
            usedIds.add(picked.id);
        }

        // 2. 填充基础技能卡（新技能/升级）
        const baseCards = this.buildBaseCards(state);
        this.rng.shuffle(baseCards);
        for (const card of baseCards) {
            if (candidates.length >= 3) break;
            if (usedIds.has(card.id)) continue;
            candidates.push(card);
            usedIds.add(card.id);
        }

        // 3. 候选不足时用补给卡兜底
        while (allowSupplyFallback && candidates.length < 3) {
            const supply = this.createSupplyCard();
            if (!usedIds.has(supply.id)) {
                candidates.push(supply);
                usedIds.add(supply.id);
            }
        }

        // 4. 再次随机排序，避免融合卡固定位置
        this.rng.shuffle(candidates);
        this.updateCounters(candidates);
        return candidates.slice(0, 3);
    }

    /**
     * 记录一次选择结果（用于保护/保底计数）。
     */
    recordSelection(card: SkillCard, state: SkillPoolState): void {
        if (card.type === 'new-skill') {
            this.newSkillCounter = 0;
        } else if (card.type === 'new-fusion' || card.type === 'upgrade-fusion') {
            this.fusionPityCounter = 0;
        } else {
            this.newSkillCounter += 1;
            this.fusionPityCounter += 1;
        }
    }

    private shouldOfferFusion(): boolean {
        if (this.fusionPityCounter >= this.poolConfig.fusionPity) return true;
        return this.rng.next() < this.poolConfig.fusionCardWeight;
    }

    private buildBaseCards(state: SkillPoolState): SkillCard[] {
        const cards: SkillCard[] = [];
        const allIds = Object.keys(this.baseSkills) as SkillId[];

        for (const id of allIds) {
            const cfg = this.baseSkills[id];
            const currentLevel = state.baseSkills.get(id) ?? 0;

            // 未拥有：新技能卡
            if (currentLevel === 0 && !state.retiredSkills.has(id)) {
                // 新技能保护：连续未出新技能时提升权重，但这里先简单生成
                cards.push(this.createNewSkillCard(cfg));
                continue;
            }

            // 已拥有且未满级：升级卡
            if (currentLevel > 0 && currentLevel < cfg.levels.length) {
                cards.push(this.createUpgradeCard(cfg, currentLevel));
            }
        }

        return cards;
    }

    private buildFusionCards(state: SkillPoolState): SkillCard[] {
        const cards: SkillCard[] = [];
        for (const recipe of Object.values(this.fusions)) {
            const currentLevel = state.fusionSkills.get(recipe.id) ?? 0;

            // 未创建且满足条件：双源技能均 Lv6
            if (currentLevel === 0 && !state.createdFusions.has(recipe.id)) {
                const [a, b] = recipe.pair;
                const levelA = state.baseSkills.get(a) ?? 0;
                const levelB = state.baseSkills.get(b) ?? 0;
                const maxLevel = this.baseSkills[a]?.levels.length ?? 6;
                if (levelA >= maxLevel && levelB >= maxLevel) {
                    cards.push(this.createNewFusionCard(recipe));
                }
                continue;
            }

            // 已创建且未满级：升级卡
            if (currentLevel > 0 && currentLevel < recipe.levels.length) {
                cards.push(this.createUpgradeFusionCard(recipe, currentLevel));
            }
        }
        return cards;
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

    private supplyCounter = 0;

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

    private updateCounters(candidates: SkillCard[]): void {
        // 如果本次候选中有新技能，重置保护计数
        if (candidates.some((c) => c.type === 'new-skill')) {
            this.newSkillCounter = 0;
        } else {
            this.newSkillCounter += 1;
        }
    }
}



