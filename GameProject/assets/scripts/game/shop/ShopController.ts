import { EventBus } from "../../framework/EventBus";
import { RewardTransaction } from "../../framework/RewardTransaction";
import { SeededRandom } from "../../framework/SeededRandom";
import { CombatStatService } from "../../framework/CombatStatService";
import { DomainEvent, ModalRequest } from "../../framework/types";
import { ShopConfig, ShopItemConfig } from "../../framework/config/ConfigLoader";

export interface ShopPurchaseResult {
    success: boolean;
    itemId?: string;
    error?: string;
}

export interface ShopRuntimeState {
    items: ShopItemConfig[];
    cycle: number;
    openedAt: number;
    purchasedThisCycle: Set<string>;
}

/**
 * 商店控制器。
 * - 按配置周期（默认 150 秒，首次 150 秒）调度商店。
 * - 与 ModalQueue 配合：商店触发时若存在冲突模态则入队。
 * - 商品抽取遵循合法池规则：至少 1 项星屑商品，最多 2 项补给券商品，不重复。
 * - 购买时校验余额、满血/上限等条件，原子扣费并发放效果。
 * - 临时 Buff 通过 CombatStatService 来源贡献实现，下一商店前自动清理旧来源。
 */
export class ShopController {
    private state: ShopRuntimeState | null = null;
    private nextShopAtMs: number;
    private cycle = 0;
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly bus: EventBus,
        private readonly rewards: RewardTransaction,
        private readonly rng: SeededRandom,
        private readonly stats: CombatStatService,
        private readonly config: ShopConfig,
        private readonly modalPriority = 70
    ) {
        this.nextShopAtMs = config.firstShopSeconds * 1000;
    }

    private tempSourceIds: string[] = [];

    /**
     * 重置控制器。
     */
    reset(): void {
        this.state = null;
        this.nextShopAtMs = this.config.firstShopSeconds * 1000;
        this.cycle = 0;
        this.clearTempStats();
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 开始监听。
     */
    start(): void {
        this.reset();
        const handler = (event: DomainEvent) => this.handleEvent(event);
        this.unsubscribe = this.bus.on("*", handler);
    }

    /**
     * 每帧更新。
     */
    update(effectiveTimeMs: number): void {
        if (effectiveTimeMs >= this.nextShopAtMs && !this.state) {
            this.triggerShop(effectiveTimeMs);
        }
    }

    /**
     * 手动触发商店（用于测试或队列消费）。
     */
    triggerShop(effectiveTimeMs: number): ShopRuntimeState {
        this.cycle++;
        this.clearTempStats();
        const items = this.drawItems();
        this.state = {
            items,
            cycle: this.cycle,
            openedAt: effectiveTimeMs,
            purchasedThisCycle: new Set(),
        };
        this.nextShopAtMs = effectiveTimeMs + this.config.shopIntervalSeconds * 1000;

        const modal: ModalRequest = {
            eventId: "shop-" + this.cycle,
            modalType: "shop",
            priority: this.modalPriority,
            createdAtEffectiveMs: effectiveTimeMs,
            expireAtEffectiveMs: effectiveTimeMs + 60 * 1000,
            payload: { items, cycle: this.cycle },
        };
        this.bus.emit({
            eventId: "modal-enqueue-shop-" + this.cycle,
            runId: "",
            effectiveTimeMs,
            sourceId: "ShopController",
            type: "modal_enqueue",
            payload: modal,
        });

        this.bus.emit({
            eventId: "shop-open-" + this.cycle,
            runId: "",
            effectiveTimeMs,
            sourceId: "ShopController",
            type: "shop_opened",
            payload: { cycle: this.cycle, items: items.map((i) => i.id) },
        });

        return this.state;
    }

    /**
     * 关闭当前商店。
     */
    close(): void {
        if (!this.state) return;
        this.bus.emit({
            eventId: "shop-close-" + this.state.cycle,
            runId: "",
            effectiveTimeMs: this.state.openedAt,
            sourceId: "ShopController",
            type: "shop_closed",
            payload: { cycle: this.state.cycle },
        });
        this.state = null;
    }

    /**
     * 购买商品。
     * @param playerHp 当前生命（用于满血判断）
     * @param playerMaxHp 最大生命
     */
    buy(itemId: string, playerHp: number, playerMaxHp: number): ShopPurchaseResult {
        if (!this.state) return { success: false, error: "shop not open" };
        if (this.state.purchasedThisCycle.has(itemId)) return { success: false, error: "already purchased this cycle" };

        const item = this.state.items.find((i) => i.id === itemId);
        if (!item) return { success: false, error: "item not in shop" };

        // 校验余额
        const balance = this.rewards.getBalance(item.currency);
        if (balance < item.price) return { success: false, error: "insufficient " + item.currency };

        // 特殊条件校验
        if (item.type === "heal" && playerHp >= playerMaxHp) {
            return { success: false, error: "already full hp" };
        }

        // 扣费
        const spendResult = this.rewards.spend(
            item.currency,
            item.price,
            "shop",
            itemId,
            "shop-buy-" + this.state.cycle + "-" + itemId,
            "shop-buy-" + this.state.cycle + "-" + itemId
        );
        if (!spendResult.success) return { success: false, error: spendResult.error };

        // 发放效果
        this.applyItemEffect(item);
        this.state.purchasedThisCycle.add(itemId);

        this.bus.emit({
            eventId: "shop-purchase-" + this.state.cycle + "-" + itemId,
            runId: "",
            effectiveTimeMs: this.state.openedAt,
            sourceId: "ShopController",
            type: "shop_purchased",
            payload: { itemId, cycle: this.state.cycle },
        });

        return { success: true, itemId };
    }

    /**
     * 获取当前商店状态副本。
     */
    getState(): ShopRuntimeState | null {
        if (!this.state) return null;
        return {
            items: this.state.items.slice(),
            cycle: this.state.cycle,
            openedAt: this.state.openedAt,
            purchasedThisCycle: new Set(this.state.purchasedThisCycle),
        };
    }

    /**
     * 获取下一次商店时间。
     */
    getNextShopAtMs(): number {
        return this.nextShopAtMs;
    }

    private drawItems(): ShopItemConfig[] {
        const pool = this.config.items.filter((i) => i.enabled);
        const dustItems = pool.filter((i) => i.currency === "dust");
        const voucherItems = pool.filter((i) => i.currency === "voucher");
        const selected: ShopItemConfig[] = [];

        // 至少 1 项星屑商品
        if (dustItems.length > 0) {
            selected.push(this.rng.pickWeighted(dustItems, dustItems.map((i) => 1)));
        }

        // 抽取剩余商品，最多 2 项补给券
        const remaining = pool.filter((i) => !selected.includes(i));
        const voucherCount = 0;
        while (selected.length < 4 && remaining.length > 0) {
            const weights = remaining.map((i) => 1);
            const pick = this.rng.pickWeighted(remaining, weights);
            if (pick.currency === "voucher" && selected.filter((i) => i.currency === "voucher").length >= 2) {
                remaining.splice(remaining.indexOf(pick), 1);
                continue;
            }
            selected.push(pick);
            remaining.splice(remaining.indexOf(pick), 1);
        }

        // 洗牌
        return this.rng.shuffle(selected);
    }

    private applyItemEffect(item: ShopItemConfig): void {
        if (item.type === "heal") {
            this.bus.emit({
                eventId: "shop-heal-" + item.id,
                runId: "",
                effectiveTimeMs: 0,
                sourceId: "ShopController",
                type: "player_heal",
                payload: { amount: item.value as number },
            });
        } else if (item.type === "xp") {
            const cycle = this.state?.cycle ?? this.cycle;
            this.bus.emit({
                eventId: `xp-request-shop-${cycle}-${item.id}`,
                runId: '',
                effectiveTimeMs: this.state?.openedAt ?? 0,
                sourceId: 'ShopController',
                type: 'xp_requested',
                payload: {
                    amount: item.value as number,
                    sourceType: 'shop',
                    sourceId: item.id,
                    idempotencyKey: `shop-xp-${cycle}-${item.id}`,
                    cycle,
                },
            });
        } else if (item.type === "shield") {
            this.stats.addContribution({
                sourceId: "shop_shield_" + item.id,
                stat: "shield",
                operation: "add",
                value: item.value as number,
            });
        } else if (item.type === "temp_stat") {
            const effect = item.value as { stat: string; operation: "add" | "multiply"; value: number };
            const sourceId = "shop_temp_" + item.id;
            this.tempSourceIds.push(sourceId);
            this.stats.addContribution({
                sourceId,
                stat: effect.stat as any,
                operation: effect.operation,
                value: effect.value,
            });
        }
    }

    private clearTempStats(): void {
        for (const id of this.tempSourceIds) {
            this.stats.removeSource(id);
        }
        this.tempSourceIds = [];
    }

    private handleEvent(event: DomainEvent): void {
        if (event.type === "modal_closed") {
            const payload = event.payload as { modalType?: string } | undefined;
            if (payload?.modalType === "shop") {
                this.close();
            }
        }
    }
}
