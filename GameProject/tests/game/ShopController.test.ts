import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import { RewardTransaction } from '../../assets/scripts/framework/RewardTransaction';
import { SeededRandom } from '../../assets/scripts/framework/SeededRandom';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';
import { ShopController } from '../../assets/scripts/game/shop/ShopController';
import { ShopConfig } from '../../assets/scripts/framework/config/ConfigLoader';

const TEST_SHOP_CONFIG: ShopConfig = {
    shopIntervalSeconds: 150,
    firstShopSeconds: 150,
    maxVouchers: 3,
    items: [
        { id: 'shop_heal_soup', title: '温热果汤', description: '', currency: 'dust', price: 25, type: 'heal', value: 30, maxStacks: 1, enabled: true },
        { id: 'shop_xp_jar', title: '经验罐', description: '', currency: 'dust', price: 30, type: 'xp', value: 20, maxStacks: 1, enabled: true },
        { id: 'shop_wind_boots', title: '风铃靴', description: '', currency: 'dust', price: 25, type: 'temp_stat', value: { stat: 'moveSpeed', operation: 'multiply', value: 1.1 }, maxStacks: 1, enabled: true },
        { id: 'shop_bark_charm', title: '树皮护符', description: '', currency: 'voucher', price: 1, type: 'shield', value: 20, maxStacks: 1, enabled: true },
        { id: 'shop_moon_whetstone', title: '月火磨刀石', description: '', currency: 'voucher', price: 1, type: 'temp_stat', value: { stat: 'damage', operation: 'multiply', value: 1.1 }, maxStacks: 1, enabled: true },
    ],
};

function createController(seed = 1) {
    const bus = new EventBus();
    const rewards = new RewardTransaction();
    rewards.setBalances({ dust: 100, voucher: 2 });
    const rng = new SeededRandom(seed);
    const stats = new CombatStatService({ moveSpeed: 220, damage: 10, shield: 0 });
    const ctrl = new ShopController(bus, rewards, rng, stats, TEST_SHOP_CONFIG);
    return { bus, rewards, rng, stats, ctrl };
}

test('ShopController 定时触发', () => {
    const { ctrl } = createController();
    ctrl.start();
    assertEquals(ctrl.getState(), null);
    ctrl.update(149999);
    assertEquals(ctrl.getState(), null);
    ctrl.update(150000);
    assertTrue(ctrl.getState() !== null);
});

test('ShopController 手动触发并抽取商品', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    const state = ctrl.getState();
    assertTrue(state !== null);
    assertEquals(state!.items.length >= 3, true);
    assertEquals(state!.items.length <= 4, true);
});

test('ShopController 购买星屑商品', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    const dustItem = ctrl.getState()!.items.find((i) => i.currency === 'dust');
    assertTrue(dustItem !== undefined);
    const result = ctrl.buy(dustItem!.id, 50, 100);
    assertTrue(result.success);
});

test('ShopController 余额不足拒绝', () => {
    const { ctrl, rewards } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    rewards.setBalances({ dust: 0, voucher: 0 });
    const item = ctrl.getState()!.items[0];
    const result = ctrl.buy(item.id, 50, 100);
    assertEquals(result.success, false);
});

test('ShopController 满血不可购买治疗', () => {
    const { ctrl } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    const item = ctrl.getState()!.items.find((i) => i.type === 'heal');
    if (item) {
        const result = ctrl.buy(item.id, 100, 100);
        assertEquals(result.success, false);
    }
});

test('ShopController 临时 Buff 生效', () => {
    const { ctrl, stats } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    const item = ctrl.getState()!.items.find((i) => i.id === 'shop_wind_boots');
    if (item) {
        ctrl.buy(item.id, 100, 100);
        assertEquals(stats.getFinalStat('moveSpeed'), 242);
    }
});

test('ShopController 周期刷新清理旧 Buff', () => {
    const { ctrl, stats } = createController();
    ctrl.start();
    ctrl.triggerShop(0);
    const item = ctrl.getState()!.items.find((i) => i.id === 'shop_wind_boots');
    if (item) {
        ctrl.buy(item.id, 100, 100);
        assertEquals(stats.getFinalStat('moveSpeed'), 242);
        ctrl.triggerShop(150000);
        assertEquals(stats.getFinalStat('moveSpeed'), 220);
    }
});
