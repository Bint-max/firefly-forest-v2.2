import { test, assertEquals, assertTrue } from '../framework/run-tests';
import { SaveService, SAVE_VERSION } from '../../assets/scripts/game/save/SaveService';
import { MemoryStorage } from '../../assets/scripts/game/save/MemoryStorage';

test('SaveService 首次加载使用默认值', async () => {
    const storage = new MemoryStorage();
    const svc = new SaveService(storage);
    const data = await svc.load();
    assertEquals(data.saveVersion, SAVE_VERSION);
    assertEquals(data.progression.fireflyCrystals, 0);
    assertEquals(data.settings.soundEnabled, true);
});

test('SaveService 保存并读取', async () => {
    const storage = new MemoryStorage();
    const svc = new SaveService(storage);
    await svc.load();
    await svc.addCrystals(100);
    const data = svc.getData();
    assertEquals(data.progression.fireflyCrystals, 100);

    const svc2 = new SaveService(storage);
    const data2 = await svc2.load();
    assertEquals(data2.progression.fireflyCrystals, 100);
});

test('SaveService 消费余额不足', async () => {
    const storage = new MemoryStorage();
    const svc = new SaveService(storage);
    await svc.load();
    const ok = await svc.spendCrystals(50);
    assertEquals(ok, false);
    assertEquals(svc.getData().progression.fireflyCrystals, 0);
});

test('SaveService 解锁技能', async () => {
    const storage = new MemoryStorage();
    const svc = new SaveService(storage);
    await svc.load();
    await svc.unlock('skill', 'orbit');
    await svc.unlock('skill', 'orbit'); // 重复
    assertEquals(svc.getData().progression.unlockedSkills.length, 2);
});

test('SaveService 旧键迁移', async () => {
    const storage = new MemoryStorage();
    storage.setItem('m0.sound.v1', 'false');
    storage.setItem('m0.reduce-flash.v1', 'true');
    storage.setItem('m0.best-record.v1', JSON.stringify({ time: 120, kills: 50, level: 5 }));

    const svc = new SaveService(storage);
    const data = await svc.load();
    assertEquals(data.settings.soundEnabled, false);
    assertEquals(data.settings.reduceFlash, true);
    assertEquals(data.records.bestTime, 120);
    assertEquals(data.records.bestKills, 50);
    assertEquals(data.records.bestLevel, 5);
});

test('SaveService 损坏档恢复', async () => {
    const storage = new MemoryStorage();
    storage.setItem('firefly.v22.save', 'not-json');
    const svc = new SaveService(storage);
    const data = await svc.load();
    assertEquals(data.saveVersion, SAVE_VERSION);
    assertTrue(svc.isLoaded());
});
