import { UIModalPageId, UIPageId } from './UINavigationController';
import { RectBox, SafeAreaInsets, computeResponsiveLayout } from './UITheme';

export type AllUIScreenId = UIPageId | UIModalPageId | 'UI-BOSS';

export interface LayoutElementRect extends RectBox {
    id: string;
    role: 'panel' | 'button' | 'card' | 'hud' | 'touch_zone' | 'header' | 'slot';
    minTouchTarget?: number;
}

export interface ScreenLayoutBlueprint {
    screenId: AllUIScreenId;
    layoutStyle: string;
    viewportWidth: number;
    viewportHeight: number;
    safeRect: RectBox;
    elements: Record<string, LayoutElementRect>;
}

function makeEl(
    id: string,
    role: LayoutElementRect['role'],
    x: number,
    y: number,
    width: number,
    height: number,
    minTouchTarget?: number
): LayoutElementRect {
    return {
        id,
        role,
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
        minTouchTarget,
    };
}

/**
 * 《萤火软糖森林 V2.2》全新改版全 15 页面布局引擎（星夜软糖绘本 · 悬浮卡片式）。
 * - 所有坐标严格收敛在 safeRect 内，支持 852×393 横屏异形屏与 1280×720 标准屏无缝自适应。
 * - 所有交互按钮与卡片热区均保证 >= 44×44。
 */
export function getScreenLayoutBlueprint(
    screenId: AllUIScreenId,
    viewportWidth = 852,
    viewportHeight = 393,
    insets: Partial<SafeAreaInsets> = {}
): ScreenLayoutBlueprint {
    const base = computeResponsiveLayout(viewportWidth, viewportHeight, insets);
    const s = base.safeRect;
    const pad = base.isCompactLandscape ? 10 : 16;
    const headerH = base.isCompactLandscape ? 46 : 56;
    const btnH = Math.max(44, base.isCompactLandscape ? 44 : 52);
    const elements: Record<string, LayoutElementRect> = {};
    let layoutStyle = 'floating-storybook';

    switch (screenId) {
        case 'UI-HOME': {
            layoutStyle = 'asymmetric-left-menu-right-scenery';
            const leftW = Math.round(s.width * 0.42);
            const rightTopW = Math.round(s.width * 0.46);
            elements.logoBanner = makeEl('logoBanner', 'header', s.x + pad, s.y + pad, leftW, s.height * 0.34);
            elements.startButton = makeEl(
                'startButton',
                'button',
                s.x + pad,
                s.y + pad + s.height * 0.38,
                leftW,
                Math.max(52, s.height * 0.19),
                44
            );
            const subY = elements.startButton.y + elements.startButton.height + pad;
            const subGap = 8;
            const subW = (leftW - subGap * 3) / 4;
            const subH = Math.max(44, Math.min(58, s.y + s.height - pad - subY));
            elements.growthBtn = makeEl('growthBtn', 'button', s.x + pad, subY, subW, subH, 44);
            elements.taskBtn = makeEl('taskBtn', 'button', s.x + pad + (subW + subGap), subY, subW, subH, 44);
            elements.dexBtn = makeEl('dexBtn', 'button', s.x + pad + (subW + subGap) * 2, subY, subW, subH, 44);
            elements.settingBtn = makeEl('settingBtn', 'button', s.x + pad + (subW + subGap) * 3, subY, subW, subH, 44);
            elements.topResourceBar = makeEl(
                'topResourceBar',
                'hud',
                s.x + s.width - pad - rightTopW,
                s.y + pad,
                rightTopW,
                headerH
            );
            break;
        }

        case 'UI-DIFF': {
            layoutStyle = 'three-column-floating-cards';
            elements.headerBar = makeEl('headerBar', 'header', s.x + pad, s.y + pad, s.width - pad * 2, headerH);
            elements.backButton = makeEl('backButton', 'button', s.x + pad, s.y + pad, 96, Math.max(44, headerH), 44);
            const cardTop = s.y + pad + headerH + pad;
            const footerTop = s.y + s.height - pad - btnH;
            const cardH = Math.max(120, footerTop - cardTop - pad);
            const gap = pad;
            const cardW = (s.width - pad * 2 - gap * 2) / 3;
            elements.cardSimple = makeEl('cardSimple', 'card', s.x + pad, cardTop, cardW, cardH, 44);
            elements.cardHard = makeEl('cardHard', 'card', s.x + pad + cardW + gap, cardTop, cardW, cardH, 44);
            elements.cardHell = makeEl('cardHell', 'card', s.x + pad + (cardW + gap) * 2, cardTop, cardW, cardH, 44);
            const confirmW = Math.min(280, s.width * 0.4);
            elements.confirmButton = makeEl(
                'confirmButton',
                'button',
                s.x + (s.width - confirmW) / 2,
                footerTop,
                confirmW,
                btnH,
                44
            );
            break;
        }

        case 'UI-RUN': {
            layoutStyle = 'perimeter-minimal-hud';
            elements.vitalsPanel = makeEl('vitalsPanel', 'hud', base.hudTopLeft.x, base.hudTopLeft.y, base.hudTopLeft.width, base.hudTopLeft.height);
            elements.timerCluster = makeEl('timerCluster', 'hud', base.hudTopCenter.x, base.hudTopCenter.y, base.hudTopCenter.width, Math.min(48, base.hudTopCenter.height));
            elements.pauseButton = makeEl('pauseButton', 'button', s.x + s.width - pad - 48, s.y + pad, 48, 48, 44);
            elements.stardustPill = makeEl('stardustPill', 'hud', elements.pauseButton.x - 108, s.y + pad + 2, 100, 44);
            elements.stageGoalMini = makeEl(
                'stageGoalMini',
                'hud',
                base.hudTopRight.x,
                elements.pauseButton.y + elements.pauseButton.height + 6,
                base.hudTopRight.width,
                46
            );
            elements.touchMoveZone = makeEl(
                'touchMoveZone',
                'touch_zone',
                base.touchMoveZone.x,
                base.touchMoveZone.y,
                base.touchMoveZone.width,
                base.touchMoveZone.height
            );
            const baseSkillsW = Math.round(base.hudBottomSkills.width * 0.62);
            const fusionSkillsW = base.hudBottomSkills.width - baseSkillsW - 12;
            elements.baseSkillBar = makeEl('baseSkillBar', 'slot', base.hudBottomSkills.x, base.hudBottomSkills.y, baseSkillsW, base.hudBottomSkills.height);
            elements.fusionSkillBar = makeEl(
                'fusionSkillBar',
                'slot',
                base.hudBottomSkills.x + baseSkillsW + 12,
                base.hudBottomSkills.y,
                fusionSkillsW,
                base.hudBottomSkills.height
            );
            break;
        }

        case 'UI-BOSS': {
            layoutStyle = 'top-center-warning-ribbon';
            const barW = Math.min(460, s.width * 0.56);
            elements.bossHpBar = makeEl('bossHpBar', 'hud', s.x + (s.width - barW) / 2, s.y + pad + 44, barW, 38);
            elements.bossTelegraphBanner = makeEl(
                'bossTelegraphBanner',
                'hud',
                s.x + (s.width - barW * 0.85) / 2,
                elements.bossHpBar.y + elements.bossHpBar.height + 6,
                barW * 0.85,
                32
            );
            break;
        }

        case 'UI-LEVEL': {
            layoutStyle = 'starlight-three-card-showcase';
            const m = base.modalContainer;
            elements.modalFrame = makeEl('modalFrame', 'panel', m.x, m.y, m.width, m.height);
            elements.titleBar = makeEl('titleBar', 'header', m.x + pad, m.y + pad, m.width - pad * 2, 42);
            const cardY = elements.titleBar.y + elements.titleBar.height + pad;
            const cardH = Math.max(150, m.y + m.height - pad - cardY);
            const cardW = (m.width - pad * 4) / 3;
            elements.card1 = makeEl('card1', 'card', m.x + pad, cardY, cardW, cardH, 44);
            elements.card2 = makeEl('card2', 'card', m.x + pad * 2 + cardW, cardY, cardW, cardH, 44);
            elements.card3 = makeEl('card3', 'card', m.x + pad * 3 + cardW * 2, cardY, cardW, cardH, 44);
            break;
        }

        case 'UI-FUSION': {
            layoutStyle = 'converging-star-awakening';
            const m = base.modalContainer;
            elements.modalFrame = makeEl('modalFrame', 'panel', m.x, m.y, m.width, m.height);
            elements.titleBar = makeEl('titleBar', 'header', m.x + pad, m.y + pad, m.width - pad * 2, 42);
            const midY = elements.titleBar.y + elements.titleBar.height + pad;
            const midH = Math.max(120, m.height - 42 - btnH - pad * 5);
            const sideW = Math.round((m.width - pad * 4) * 0.26);
            const centerW = m.width - pad * 4 - sideW * 2;
            elements.sourceSkillA = makeEl('sourceSkillA', 'card', m.x + pad, midY + 12, sideW, midH - 24);
            elements.fusionResultCard = makeEl('fusionResultCard', 'card', m.x + pad * 2 + sideW, midY, centerW, midH);
            elements.sourceSkillB = makeEl('sourceSkillB', 'card', m.x + pad * 3 + sideW + centerW, midY + 12, sideW, midH - 24);
            const btnW = Math.min(240, m.width * 0.4);
            elements.confirmButton = makeEl('confirmButton', 'button', m.x + (m.width - btnW) / 2, m.y + m.height - pad - btnH, btnW, btnH, 44);
            break;
        }

        case 'UI-STAGE':
        case 'UI-EVENT': {
            layoutStyle = 'top-floating-announcement';
            const cardW = Math.min(480, s.width * 0.62);
            const cardH = base.isCompactLandscape ? 116 : 140;
            elements.bannerCard = makeEl('bannerCard', 'panel', s.x + (s.width - cardW) / 2, s.y + pad + 48, cardW, cardH);
            elements.acknowledgeBtn = makeEl('acknowledgeBtn', 'button', elements.bannerCard.x + cardW - 116, elements.bannerCard.y + cardH - 50, 104, 44, 44);
            break;
        }

        case 'UI-SHOP': {
            layoutStyle = 'honey-lantern-shelf';
            const m = base.modalContainer;
            elements.modalFrame = makeEl('modalFrame', 'panel', m.x, m.y, m.width, m.height);
            elements.headerBar = makeEl('headerBar', 'header', m.x + pad, m.y + pad, m.width - pad * 2 - 54, 44);
            elements.closeButton = makeEl('closeButton', 'button', m.x + m.width - pad - 46, m.y + pad, 46, 44, 44);
            const shelfY = elements.headerBar.y + elements.headerBar.height + pad;
            const shelfH = Math.max(140, m.y + m.height - pad - shelfY);
            const itemW = (m.width - pad * 4) / 3;
            elements.item1 = makeEl('item1', 'card', m.x + pad, shelfY, itemW, shelfH, 44);
            elements.item2 = makeEl('item2', 'card', m.x + pad * 2 + itemW, shelfY, itemW, shelfH, 44);
            elements.item3 = makeEl('item3', 'card', m.x + pad * 3 + itemW * 2, shelfY, itemW, shelfH, 44);
            break;
        }

        case 'UI-PAUSE': {
            layoutStyle = 'moonlit-centered-vertical';
            const w = Math.min(360, s.width - pad * 2);
            const h = Math.min(290, s.height - pad * 2);
            const x = s.x + (s.width - w) / 2;
            const y = s.y + (s.height - h) / 2;
            elements.modalFrame = makeEl('modalFrame', 'panel', x, y, w, h);
            elements.titleBar = makeEl('titleBar', 'header', x + pad, y + pad, w - pad * 2, 40);
            elements.resumeButton = makeEl('resumeButton', 'button', x + pad * 2, y + 62, w - pad * 4, 48, 44);
            elements.settingButton = makeEl('settingButton', 'button', x + pad * 2, y + 122, w - pad * 4, 46, 44);
            elements.endRunButton = makeEl('endRunButton', 'button', x + pad * 2, y + 180, w - pad * 4, 46, 44);
            break;
        }

        case 'UI-RESULT': {
            layoutStyle = 'dual-column-storybook-ledger';
            const m = base.modalContainer;
            elements.modalFrame = makeEl('modalFrame', 'panel', m.x, m.y, m.width, m.height);
            elements.titleBar = makeEl('titleBar', 'header', m.x + pad, m.y + pad, m.width - pad * 2, 42);
            const bodyY = elements.titleBar.y + elements.titleBar.height + pad;
            const bodyH = Math.max(130, m.height - 42 - btnH - pad * 4);
            const colW = (m.width - pad * 3) / 2;
            elements.statsColumn = makeEl('statsColumn', 'panel', m.x + pad, bodyY, colW, bodyH);
            elements.rewardsColumn = makeEl('rewardsColumn', 'panel', m.x + pad * 2 + colW, bodyY, colW, bodyH);
            const footerY = m.y + m.height - pad - btnH;
            const footerBtnW = (m.width - pad * 4) / 3;
            elements.claimButton = makeEl('claimButton', 'button', m.x + pad, footerY, footerBtnW, btnH, 44);
            elements.retryButton = makeEl('retryButton', 'button', m.x + pad * 2 + footerBtnW, footerY, footerBtnW, btnH, 44);
            elements.homeButton = makeEl('homeButton', 'button', m.x + pad * 3 + footerBtnW * 2, footerY, footerBtnW, btnH, 44);
            break;
        }

        case 'UI-GROWTH': {
            layoutStyle = 'two-by-three-blessing-grid';
            elements.headerBar = makeEl('headerBar', 'header', s.x + pad, s.y + pad, s.width - pad * 2, headerH);
            elements.backButton = makeEl('backButton', 'button', s.x + pad, s.y + pad, 96, Math.max(44, headerH), 44);
            const gridY = s.y + pad + headerH + pad;
            const gridH = Math.max(140, s.y + s.height - pad - gridY);
            const cellW = (s.width - pad * 4) / 3;
            const cellH = (gridH - pad) / 2;
            for (let i = 0; i < 6; i++) {
                const col = i % 3;
                const row = Math.floor(i / 3);
                elements[`blessing_${i + 1}`] = makeEl(
                    `blessing_${i + 1}`,
                    'card',
                    s.x + pad + col * (cellW + pad),
                    gridY + row * (cellH + pad),
                    cellW,
                    cellH,
                    44
                );
            }
            break;
        }

        case 'UI-TASK': {
            layoutStyle = 'tabbed-task-list';
            elements.headerBar = makeEl('headerBar', 'header', s.x + pad, s.y + pad, s.width - pad * 2, headerH);
            elements.backButton = makeEl('backButton', 'button', s.x + pad, s.y + pad, 96, Math.max(44, headerH), 44);
            elements.tabDaily = makeEl('tabDaily', 'button', s.x + pad + 112, s.y + pad, 130, 44, 44);
            elements.tabAchievement = makeEl('tabAchievement', 'button', s.x + pad + 252, s.y + pad, 130, 44, 44);
            const listY = s.y + pad + headerH + pad;
            elements.taskListPanel = makeEl('taskListPanel', 'panel', s.x + pad, listY, s.width - pad * 2, Math.max(120, s.y + s.height - pad - listY));
            break;
        }

        case 'UI-DEX': {
            layoutStyle = 'gallery-split-inspector';
            elements.headerBar = makeEl('headerBar', 'header', s.x + pad, s.y + pad, s.width - pad * 2, headerH);
            elements.backButton = makeEl('backButton', 'button', s.x + pad, s.y + pad, 96, Math.max(44, headerH), 44);
            elements.tabSkills = makeEl('tabSkills', 'button', s.x + pad + 108, s.y + pad, 100, 44, 44);
            elements.tabFusions = makeEl('tabFusions', 'button', s.x + pad + 216, s.y + pad, 100, 44, 44);
            elements.tabBosses = makeEl('tabBosses', 'button', s.x + pad + 324, s.y + pad, 100, 44, 44);
            const bodyY = s.y + pad + headerH + pad;
            const bodyH = Math.max(120, s.y + s.height - pad - bodyY);
            const gridW = Math.round((s.width - pad * 3) * 0.58);
            const detailW = s.width - pad * 3 - gridW;
            elements.gridPanel = makeEl('gridPanel', 'panel', s.x + pad, bodyY, gridW, bodyH);
            elements.detailInspector = makeEl('detailInspector', 'panel', s.x + pad * 2 + gridW, bodyY, detailW, bodyH);
            break;
        }

        case 'UI-SETTING': {
            layoutStyle = 'dual-column-preferences';
            const m = base.modalContainer;
            elements.modalFrame = makeEl('modalFrame', 'panel', m.x, m.y, m.width, m.height);
            elements.headerBar = makeEl('headerBar', 'header', m.x + pad, m.y + pad, m.width - pad * 2 - 54, 44);
            elements.closeButton = makeEl('closeButton', 'button', m.x + m.width - pad - 46, m.y + pad, 46, 44, 44);
            const colY = elements.headerBar.y + elements.headerBar.height + pad;
            const colH = Math.max(120, m.y + m.height - pad - colY);
            const colW = (m.width - pad * 3) / 2;
            elements.audioColumn = makeEl('audioColumn', 'panel', m.x + pad, colY, colW, colH);
            elements.visualColumn = makeEl('visualColumn', 'panel', m.x + pad * 2 + colW, colY, colW, colH);
            break;
        }
    }

    return {
        screenId,
        layoutStyle,
        viewportWidth: base.viewportWidth,
        viewportHeight: base.viewportHeight,
        safeRect: s,
        elements,
    };
}

export const ALL_UI_SCREEN_IDS: ReadonlyArray<AllUIScreenId> = [
    'UI-HOME',
    'UI-DIFF',
    'UI-RUN',
    'UI-BOSS',
    'UI-LEVEL',
    'UI-FUSION',
    'UI-STAGE',
    'UI-EVENT',
    'UI-SHOP',
    'UI-PAUSE',
    'UI-RESULT',
    'UI-GROWTH',
    'UI-TASK',
    'UI-DEX',
    'UI-SETTING',
];

export function buildAllScreenLayouts(
    viewportWidth = 852,
    viewportHeight = 393,
    insets: Partial<SafeAreaInsets> = {}
): Record<AllUIScreenId, ScreenLayoutBlueprint> {
    const out = {} as Record<AllUIScreenId, ScreenLayoutBlueprint>;
    for (const id of ALL_UI_SCREEN_IDS) {
        out[id] = getScreenLayoutBlueprint(id, viewportWidth, viewportHeight, insets);
    }
    return out;
}
