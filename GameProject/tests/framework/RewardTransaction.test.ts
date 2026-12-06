import { test, assertEquals, assertTrue } from './run-tests';
import { RewardTransaction } from '../../assets/scripts/framework/RewardTransaction';

test('RewardTransaction 发放奖励', () => {
    const rt = new RewardTransaction();
    const result = rt.submit({
        transactionId: 't1',
        idempotencyKey: 'k1',
        sourceType: 'kill',
        sourceId: 'enemy-1',
        rewards: [{ currencyId: 'dust', amount: 10 }],
    });
    assertTrue(result.success);
    assertEquals(rt.getBalance('dust'), 10);
});

test('RewardTransaction 幂等', () => {
    const rt = new RewardTransaction();
    rt.submit({
        transactionId: 't1',
        idempotencyKey: 'k1',
        sourceType: 'kill',
        sourceId: 'enemy-1',
        rewards: [{ currencyId: 'dust', amount: 10 }],
    });
    const result = rt.submit({
        transactionId: 't2',
        idempotencyKey: 'k1',
        sourceType: 'kill',
        sourceId: 'enemy-1',
        rewards: [{ currencyId: 'dust', amount: 10 }],
    });
    assertTrue(result.duplicate);
    assertEquals(rt.getBalance('dust'), 10);
});

test('RewardTransaction 消费失败不扣款', () => {
    const rt = new RewardTransaction();
    rt.setBalances({ dust: 5 });
    const result = rt.submit({
        transactionId: 't1',
        idempotencyKey: 'k1',
        sourceType: 'shop',
        sourceId: 'item-1',
        rewards: [{ currencyId: 'dust', amount: -10 }],
    });
    assertEquals(result.success, false);
    assertEquals(rt.getBalance('dust'), 5);
});

test('RewardTransaction 原子性', () => {
    const rt = new RewardTransaction();
    rt.setBalances({ dust: 5, voucher: 5 });
    const result = rt.submit({
        transactionId: 't1',
        idempotencyKey: 'k1',
        sourceType: 'shop',
        sourceId: 'item-1',
        rewards: [
            { currencyId: 'dust', amount: -5 },
            { currencyId: 'voucher', amount: -10 },
        ],
    });
    assertEquals(result.success, false);
    assertEquals(rt.getBalance('dust'), 5);
    assertEquals(rt.getBalance('voucher'), 5);
});

test('RewardTransaction 账本记录', () => {
    const rt = new RewardTransaction();
    rt.submit({
        transactionId: 't1',
        idempotencyKey: 'k1',
        sourceType: 'kill',
        sourceId: 'enemy-1',
        rewards: [{ currencyId: 'dust', amount: 10 }],
    });
    const ledger = rt.getLedger();
    assertEquals(ledger.length, 1);
    assertEquals(ledger[0].currencyId, 'dust');
    assertEquals(ledger[0].delta, 10);
});



