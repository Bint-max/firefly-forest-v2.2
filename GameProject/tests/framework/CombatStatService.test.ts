import { test, assertEquals } from './run-tests';
import { CombatStatService } from '../../assets/scripts/framework/CombatStatService';

test('CombatStatService 基础值', () => {
    const svc = new CombatStatService({ maxHp: 100 });
    assertEquals(svc.getFinalStat('maxHp'), 100);
});

test('CombatStatService add 叠加', () => {
    const svc = new CombatStatService({ maxHp: 100 });
    svc.addContribution({ sourceId: 'blessing1', stat: 'maxHp', operation: 'add', value: 10 });
    svc.addContribution({ sourceId: 'blessing2', stat: 'maxHp', operation: 'add', value: 5 });
    assertEquals(svc.getFinalStat('maxHp'), 115);
});

test('CombatStatService multiply 叠加', () => {
    const svc = new CombatStatService({ damage: 10 });
    svc.addContribution({ sourceId: 'buff1', stat: 'damage', operation: 'multiply', value: 1.2 });
    svc.addContribution({ sourceId: 'buff2', stat: 'damage', operation: 'multiply', value: 1.5 });
    assertEquals(svc.getFinalStat('damage'), 18);
});

test('CombatStatService override 覆盖', () => {
    const svc = new CombatStatService({ moveSpeed: 220 });
    svc.addContribution({ sourceId: 'slow', stat: 'moveSpeed', operation: 'multiply', value: 0.5 });
    svc.addContribution({ sourceId: 'root', stat: 'moveSpeed', operation: 'override', value: 0 });
    assertEquals(svc.getFinalStat('moveSpeed'), 0);
});

test('CombatStatService 移除来源', () => {
    const svc = new CombatStatService({ maxHp: 100 });
    svc.addContribution({ sourceId: 'temp', stat: 'maxHp', operation: 'add', value: 20 });
    assertEquals(svc.getFinalStat('maxHp'), 120);
    svc.removeSource('temp');
    assertEquals(svc.getFinalStat('maxHp'), 100);
});

test('CombatStatService 过期移除', () => {
    const svc = new CombatStatService({ damage: 10 });
    svc.addContribution({ sourceId: 'temp', stat: 'damage', operation: 'add', value: 5, expiresAtEffectiveMs: 1000 });
    assertEquals(svc.getFinalStat('damage'), 15);
    svc.removeExpired(1001);
    assertEquals(svc.getFinalStat('damage'), 10);
});



