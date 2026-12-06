import * as fs from 'fs';
import * as path from 'path';
import { test, assertEquals, assertTrue, assertFalse } from '../framework/run-tests';
import { EventBus } from '../../assets/scripts/framework/EventBus';
import {
    ALL_UI_SCREEN_IDS,
    buildAllScreenLayouts,
    resolveScreenBackground,
    getAllV22BackgroundFiles,
    ModalController,
    UINavigationController,
    BattleHUDModel,
    UIRenderBridge,
} from '../../assets/scripts/game/ui';

test('UILayoutBlueprints 全部 15 个页面在 852x393 异形屏与 1280x720 均不越界且热区 >= 44', () => {
    const viewports = [
        { w: 852, h: 393, insets: { left: 44, right: 44, top: 0, bottom: 21 } },
        { w: 1280, h: 720, insets: { left: 0, right: 0, top: 0, bottom: 0 } },
    ];

    assertEquals(ALL_UI_SCREEN_IDS.length, 15);

    for (const vp of viewports) {
        const all = buildAllScreenLayouts(vp.w, vp.h, vp.insets);
        for (const screenId of ALL_UI_SCREEN_IDS) {
            const bp = all[screenId];
            assertTrue(bp !== undefined, `missing blueprint for ${screenId}`);
            const elList = Object.values(bp.elements);
            assertTrue(elList.length > 0, `empty elements for ${screenId}`);

            for (const el of elList) {
                assertTrue(el.x >= bp.safeRect.x - 1, `${screenId}.${el.id} x out of safeRect`);
                assertTrue(el.y >= bp.safeRect.y - 1, `${screenId}.${el.id} y out of safeRect`);
                assertTrue(
                    el.x + el.width <= bp.safeRect.x + bp.safeRect.width + 2,
                    `${screenId}.${el.id} right overflow (${el.x + el.width} > ${bp.safeRect.x + bp.safeRect.width})`
                );
                assertTrue(
                    el.y + el.height <= bp.safeRect.y + bp.safeRect.height + 2,
                    `${screenId}.${el.id} bottom overflow (${el.y + el.height} > ${bp.safeRect.y + bp.safeRect.height})`
                );
                if (el.role === 'button') {
                    assertTrue(el.height >= 44, `${screenId}.${el.id} button height < 44`);
                }
            }
        }
    }
});

test('UIBackgroundManager 全部 15 页面映射到新版 v22_bg 背景且磁盘资源存在', () => {
    const projectRoot = path.resolve(__dirname, '..', '..', '..');
    const files = getAllV22BackgroundFiles();
    assertEquals(files.length, 5);
    for (const rel of files) {
        const abs = path.join(projectRoot, rel);
        assertTrue(fs.existsSync(abs), `missing background file: ${abs}`);
        const stat = fs.statSync(abs);
        assertTrue(stat.size > 1024, `background file too small: ${abs}`);
    }

    for (const screenId of ALL_UI_SCREEN_IDS) {
        const bg = resolveScreenBackground(screenId);
        assertTrue(bg.resourceKey.startsWith('art/v22_bg/'), `${screenId} not using v22_bg`);
        const low = resolveScreenBackground(screenId, {
            reduceFlash: true,
            reduceCameraMotion: true,
            qualityLevel: 'low',
        });
        assertEquals(low.ambientEffect, 'none');
        assertFalse(low.parallaxEnabled);
    }
});

test('UIRenderBridge 随导航与模态自动切换新版页面布局和背景', () => {
    const bus = new EventBus();
    const modals = new ModalController(bus);
    const nav = new UINavigationController(bus, modals);
    const hud = new BattleHUDModel();
    const bridge = new UIRenderBridge(852, 393, { left: 44, right: 44, top: 0, bottom: 21 });

    // 首页使用非对称左菜单右景布局 + 首页背景
    const homeFrame = bridge.pushFrame(nav.getState(), hud.getSnapshot());
    assertEquals(homeFrame.activeScreenLayout.screenId, 'UI-HOME');
    assertEquals(homeFrame.activeScreenLayout.layoutStyle, 'asymmetric-left-menu-right-scenery');
    assertEquals(homeFrame.activeBackground.resourceKey, 'art/v22_bg/bg-v22-home');

    // 进入战斗切换为四周极简 HUD + 战场背景
    nav.enterBattle();
    const runFrame = bridge.pushFrame(nav.getState(), hud.getSnapshot());
    assertEquals(runFrame.activeScreenLayout.screenId, 'UI-RUN');
    assertEquals(runFrame.activeBackground.resourceKey, 'art/v22_bg/bg-v22-battle');

    // 弹出升级三选一自动切换为星光三卡布局 + 星云背景
    modals.requestModal(
        { eventId: 'lvl-99', modalType: 'levelup', priority: 80, createdAtEffectiveMs: 1000 },
        1000
    );
    const lvlFrame = bridge.pushFrame(nav.getState(), hud.getSnapshot());
    assertEquals(lvlFrame.activeScreenLayout.screenId, 'UI-LEVEL');
    assertEquals(lvlFrame.activeBackground.resourceKey, 'art/v22_bg/bg-v22-modal-starlight');

    nav.destroy();
});
