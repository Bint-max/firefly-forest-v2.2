import { CurrencyId, RewardRequest, RewardResult } from './types';

/**
 * 奖励事务服务。
 * - 多币种奖励原子提交：全部成功或全部失败。
 * - 同一 idempotencyKey 只能成功提交一次，重复返回 duplicate。
 * - 消费后余额不得为负。
 * - 失败事务不修改余额。
 */
export class RewardTransaction {
    private balances: Record<CurrencyId, number> = {
        dust: 0,
        voucher: 0,
        fireflyCrystal: 0,
        xp: 0,
        shield: 0,
    };
    private committedKeys = new Set<string>();
    private ledger: Array<{
        transactionId: string;
        idempotencyKey: string;
        sourceType: string;
        sourceId: string;
        currencyId: CurrencyId;
        delta: number;
        balanceBefore: number;
        balanceAfter: number;
        timestamp: number;
    }> = [];

    /**
     * 设置初始余额。可用于从存档恢复。
     */
    setBalances(balances: Partial<Record<CurrencyId, number>>): void {
        for (const [key, value] of Object.entries(balances)) {
            const currency = key as CurrencyId;
            this.balances[currency] = Math.max(0, value ?? 0);
        }
    }

    /**
     * 获取当前余额副本。
     */
    getBalances(): Record<CurrencyId, number> {
        return { ...this.balances };
    }

    /**
     * 获取指定货币余额。
     */
    getBalance(currencyId: CurrencyId): number {
        return this.balances[currencyId] ?? 0;
    }

    /**
     * 提交奖励/消费事务。
     */
    submit(request: RewardRequest): RewardResult {
        if (this.committedKeys.has(request.idempotencyKey)) {
            return { success: true, duplicate: true, balances: { ...this.balances } };
        }

        // 预校验
        const snapshots: Array<{ currencyId: CurrencyId; before: number; after: number }> = [];
        for (const reward of request.rewards) {
            const before = this.balances[reward.currencyId] ?? 0;
            const after = before + reward.amount;
            if (after < 0) {
                return {
                    success: false,
                    error: `insufficient ${reward.currencyId}: ${before} + ${reward.amount}`,
                };
            }
            snapshots.push({ currencyId: reward.currencyId, before, after });
        }

        // 原子提交
        const now = Date.now();
        for (const snap of snapshots) {
            this.balances[snap.currencyId] = snap.after;
            this.ledger.push({
                transactionId: request.transactionId,
                idempotencyKey: request.idempotencyKey,
                sourceType: request.sourceType,
                sourceId: request.sourceId,
                currencyId: snap.currencyId,
                delta: snap.after - snap.before,
                balanceBefore: snap.before,
                balanceAfter: snap.after,
                timestamp: now,
            });
        }
        this.committedKeys.add(request.idempotencyKey);

        return { success: true, balances: { ...this.balances } };
    }

    /**
     * 消费指定货币。amount 为正数表示消费数量。
     */
    spend(currencyId: CurrencyId, amount: number, sourceType: string, sourceId: string, transactionId: string, idempotencyKey: string): RewardResult {
        return this.submit({
            transactionId,
            idempotencyKey,
            sourceType,
            sourceId,
            rewards: [{ currencyId, amount: -amount }],
        });
    }

    /**
     * 获取账本副本。
     */
    getLedger(): typeof this.ledger {
        return this.ledger.map((entry) => ({ ...entry }));
    }
}
