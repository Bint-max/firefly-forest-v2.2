import { SkillCard } from '../skill/SkillCardPool';
import { STATUS_SYMBOLS } from './UITheme';

/**
 * UI-LEVEL：升级三选一卡片展示结构
 */
export interface LevelUpCardView {
    cardId: string;
    cardType: SkillCard['type'];
    badgeText: string;
    title: string;
    levelText: string;
    summary: string;
    mechanismTags: string[];
    iconPath?: string;
    selectable: boolean;
}

export interface LevelUpModalState {
    eventId: string;
    cards: LevelUpCardView[];
    locked: boolean;
    selectedCardId: string | null;
    errorText: string | null;
}

/**
 * UI-LEVEL 升级三选一视图模型。
 * - 三张卡只允许单选，点击后立即锁定忽略重复点击。
 * - 提交时进行候选快照二次校验。
 */
export class LevelUpModalViewModel {
    private state: LevelUpModalState | null = null;
    private rawCards = new Map<string, SkillCard>();

    open(eventId: string, cards: SkillCard[], tagResolver?: (card: SkillCard) => string[]): LevelUpModalState {
        this.rawCards.clear();
        const viewCards: LevelUpCardView[] = cards.map((card) => {
            this.rawCards.set(card.id, card);
            const badgeText =
                card.type === 'new-fusion'
                    ? `${STATUS_SYMBOLS.fusion} 融合觉醒`
                    : card.type === 'upgrade-fusion'
                    ? `${STATUS_SYMBOLS.fusion} 融合进阶`
                    : card.type === 'new-skill'
                    ? `${STATUS_SYMBOLS.newBadge} 新技能`
                    : card.type === 'supply'
                    ? `${STATUS_SYMBOLS.stardust} 补给`
                    : '技能升级';
            const levelText =
                card.type === 'supply'
                    ? '立即生效'
                    : card.type === 'upgrade-skill' || card.type === 'upgrade-fusion'
                    ? `Lv.${Math.max(1, card.levelAfter - 1)} → Lv.${card.levelAfter}`
                    : `Lv.${card.levelAfter}`;
            return {
                cardId: card.id,
                cardType: card.type,
                badgeText,
                title: card.name,
                levelText,
                summary: card.description,
                mechanismTags: tagResolver ? tagResolver(card) : [],
                iconPath: card.iconPath,
                selectable: true,
            };
        });

        this.state = {
            eventId,
            cards: viewCards,
            locked: false,
            selectedCardId: null,
            errorText: null,
        };
        return this.getState()!;
    }

    /**
     * 提交单选卡片（防连点 + 候选快照校验）。
     */
    selectCard(
        cardId: string,
        submitter: (card: SkillCard) => boolean
    ): { accepted: boolean; error?: string } {
        if (!this.state) return { accepted: false, error: 'modal not open' };
        if (this.state.locked) return { accepted: false, error: 'selection locked' };
        const raw = this.rawCards.get(cardId);
        if (!raw) return { accepted: false, error: 'invalid candidate card' };

        this.state.locked = true;
        this.state.selectedCardId = cardId;

        const ok = submitter(raw);
        if (!ok) {
            // 提交失败时恢复选择并提示，不允许卡死
            this.state.locked = false;
            this.state.selectedCardId = null;
            this.state.errorText = '候选状态已变更，请重新选择';
            return { accepted: false, error: 'submit rejected' };
        }
        this.state.errorText = null;
        return { accepted: true };
    }

    close(): void {
        this.state = null;
        this.rawCards.clear();
    }

    getState(): LevelUpModalState | null {
        return this.state ? { ...this.state, cards: this.state.cards.map((c) => ({ ...c })) } : null;
    }
}

/**
 * UI-FUSION：融合确认/庆祝弹窗视图模型
 */
export interface FusionModalState {
    eventId: string;
    fusionId: string;
    fusionName: string;
    sourceSkills: Array<{ id: string; name: string }>;
    coreMechanism: string;
    slotNotice: string;
    animating: boolean;
    confirmed: boolean;
    errorText: string | null;
}

export class FusionModalViewModel {
    private state: FusionModalState | null = null;

    open(input: {
        eventId: string;
        fusionId: string;
        fusionName: string;
        sourceSkills: Array<{ id: string; name: string }>;
        coreMechanism: string;
    }): FusionModalState {
        this.state = {
            ...input,
            slotNotice: '消耗 2 个满级源技能，释放 2 个基础技能槽，融合技能进入独立栏位',
            animating: false,
            confirmed: false,
            errorText: null,
        };
        return { ...this.state };
    }

    confirm(executor: (fusionId: string) => { success: boolean; error?: string }): boolean {
        if (!this.state || this.state.animating || this.state.confirmed) return false;
        this.state.animating = true;
        const result = executor(this.state.fusionId);
        if (!result.success) {
            this.state.animating = false;
            this.state.confirmed = false;
            this.state.errorText = result.error ?? '融合条件不满足，未消耗源技能';
            return false;
        }
        this.state.confirmed = true;
        this.state.errorText = null;
        return true;
    }

    close(): void {
        this.state = null;
    }

    getState(): FusionModalState | null {
        return this.state ? { ...this.state, sourceSkills: this.state.sourceSkills.slice() } : null;
    }
}

/**
 * UI-SHOP：周期商店商品状态与视图模型
 */
export type ShopItemButtonState =
    | 'available'
    | 'insufficient_stardust'
    | 'sold_out'
    | 'full_hp_disabled'
    | 'limit_reached';

export interface ShopItemView {
    itemId: string;
    name: string;
    description: string;
    price: number;
    purchased: boolean;
    buttonState: ShopItemButtonState;
    buttonLabel: string;
    disabled: boolean;
}

export interface ShopModalState {
    eventId: string;
    stardust: number;
    items: ShopItemView[];
    purchasingItemId: string | null;
    feedbackText: string | null;
}

export class ShopModalViewModel {
    private state: ShopModalState | null = null;

    open(
        eventId: string,
        stardust: number,
        items: Array<{
            itemId: string;
            name: string;
            description: string;
            price: number;
            purchased: boolean;
            isHeal?: boolean;
            limitReached?: boolean;
        }>,
        playerFullHp: boolean
    ): ShopModalState {
        this.state = {
            eventId,
            stardust,
            items: items.map((item) => this.buildItemView(item, stardust, playerFullHp)),
            purchasingItemId: null,
            feedbackText: null,
        };
        return this.getState()!;
    }

    buy(
        itemId: string,
        executor: (itemId: string) => { success: boolean; remainingStardust?: number; error?: string },
        playerFullHp: boolean
    ): boolean {
        if (!this.state || this.state.purchasingItemId) return false;
        const target = this.state.items.find((i) => i.itemId === itemId);
        if (!target || target.disabled) return false;

        this.state.purchasingItemId = itemId;
        const res = executor(itemId);
        this.state.purchasingItemId = null;

        if (!res.success) {
            this.state.feedbackText = res.error ?? '购买失败，未扣除星屑';
            return false;
        }

        if (typeof res.remainingStardust === 'number') {
            this.state.stardust = res.remainingStardust;
        } else {
            this.state.stardust = Math.max(0, this.state.stardust - target.price);
        }
        target.purchased = true;
        this.state.items = this.state.items.map((item) =>
            this.buildItemView(
                {
                    itemId: item.itemId,
                    name: item.name,
                    description: item.description,
                    price: item.price,
                    purchased: item.purchased,
                    isHeal: item.buttonState === 'full_hp_disabled',
                    limitReached: item.buttonState === 'limit_reached',
                },
                this.state!.stardust,
                playerFullHp
            )
        );
        this.state.feedbackText = `已购买：${target.name}`;
        return true;
    }

    close(): void {
        this.state = null;
    }

    getState(): ShopModalState | null {
        return this.state ? { ...this.state, items: this.state.items.map((i) => ({ ...i })) } : null;
    }

    private buildItemView(
        item: {
            itemId: string;
            name: string;
            description: string;
            price: number;
            purchased: boolean;
            isHeal?: boolean;
            limitReached?: boolean;
        },
        stardust: number,
        playerFullHp: boolean
    ): ShopItemView {
        let buttonState: ShopItemButtonState = 'available';
        let buttonLabel = `${STATUS_SYMBOLS.stardust} ${item.price}`;

        if (item.purchased) {
            buttonState = 'sold_out';
            buttonLabel = '已购买';
        } else if (item.limitReached) {
            buttonState = 'limit_reached';
            buttonLabel = '已达上限';
        } else if (item.isHeal && playerFullHp) {
            buttonState = 'full_hp_disabled';
            buttonLabel = '满血不可购';
        } else if (stardust < item.price) {
            buttonState = 'insufficient_stardust';
            buttonLabel = '星屑不足';
        }

        return {
            itemId: item.itemId,
            name: item.name,
            description: item.description,
            price: item.price,
            purchased: item.purchased,
            buttonState,
            buttonLabel,
            disabled: buttonState !== 'available',
        };
    }
}

/**
 * UI-PAUSE：暂停弹窗视图模型（含主动结束二次确认）
 */
export interface PauseModalState {
    open: boolean;
    confirmingEndRun: boolean;
    fromBackground: boolean;
}

export class PauseModalViewModel {
    private state: PauseModalState = {
        open: false,
        confirmingEndRun: false,
        fromBackground: false,
    };

    open(fromBackground = false): PauseModalState {
        this.state = {
            open: true,
            confirmingEndRun: false,
            fromBackground,
        };
        return { ...this.state };
    }

    requestEndRun(): PauseModalState {
        if (this.state.open) {
            this.state.confirmingEndRun = true;
        }
        return { ...this.state };
    }

    cancelEndRun(): PauseModalState {
        this.state.confirmingEndRun = false;
        return { ...this.state };
    }

    close(): void {
        this.state = { open: false, confirmingEndRun: false, fromBackground: false };
    }

    getState(): PauseModalState {
        return { ...this.state };
    }
}

/**
 * UI-RESULT：结算弹窗视图模型（含幂等领奖与排行榜降级状态）
 */
export interface ResultModalState {
    eventId: string;
    endReason: 'death' | 'manual';
    endReasonLabel: string;
    formattedTime: string;
    kills: number;
    level: number;
    difficultyName: string;
    threatLevel: number;
    baseSkills: Array<{ name: string; level: number }>;
    fusionSkills: Array<{ name: string; level: number }>;
    runCrystalsEarned: number;
    permanentCrystalsTotal: number;
    rewardClaimed: boolean;
    claimingReward: boolean;
    leaderboardStatus: 'online' | 'local_fallback';
    leaderboardNotice: string;
}

export class ResultModalViewModel {
    private state: ResultModalState | null = null;

    open(input: Omit<ResultModalState, 'endReasonLabel' | 'rewardClaimed' | 'claimingReward' | 'leaderboardNotice'>): ResultModalState {
        this.state = {
            ...input,
            endReasonLabel: input.endReason === 'death' ? '萤火熄灭 · 生存结束' : '主动结束本局',
            rewardClaimed: false,
            claimingReward: false,
            leaderboardNotice:
                input.leaderboardStatus === 'online'
                    ? '云端排行榜已同步'
                    : '云端排行榜暂不可用，当前仅展示本机最佳记录',
        };
        return { ...this.state };
    }

    /**
     * 幂等领取本局结算结晶（重复点击不重复发奖）。
     */
    async claimReward(claimFn: () => Promise<number>): Promise<{ awarded: number; alreadyClaimed: boolean }> {
        if (!this.state) return { awarded: 0, alreadyClaimed: false };
        if (this.state.rewardClaimed || this.state.claimingReward) {
            return { awarded: 0, alreadyClaimed: true };
        }
        this.state.claimingReward = true;
        try {
            const awarded = await claimFn();
            this.state.rewardClaimed = true;
            this.state.permanentCrystalsTotal += Math.max(0, awarded);
            return { awarded, alreadyClaimed: false };
        } finally {
            this.state.claimingReward = false;
        }
    }

    close(): void {
        this.state = null;
    }

    getState(): ResultModalState | null {
        return this.state ? { ...this.state } : null;
    }
}
