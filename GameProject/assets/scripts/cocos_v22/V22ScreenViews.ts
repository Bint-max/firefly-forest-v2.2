import { Node, UITransform, Vec3 } from 'cc';
import { GameFacade } from '../game/GameFacade';
import {
    BattleHUDSnapshot,
    MetaUIViewModel,
    STATUS_SYMBOLS,
    ScreenLayoutBlueprint,
    UI_PALETTE,
} from '../game/ui';
import { StorybookUIKit, toCanvasPos } from './StorybookUIKit';

export interface V22ScreenActions {
    onStartFromHome: () => void;
    onOpenPage: (page: 'UI-GROWTH' | 'UI-TASK' | 'UI-DEX' | 'UI-SETTING') => void;
    onBack: () => void;
    onGoHome: () => void;
    onSelectDifficulty: (diffId: string) => void;
    onConfirmDifficulty: () => void;
    onPause: () => void;
    onResume: () => void;
    onRequestEndRun: () => void;
    onConfirmEndRun: () => void;
    onCancelEndRun: () => void;
    onSelectLevelUpCard: (cardId: string) => void;
    onBuyShopItem: (itemId: string) => void;
    onCloseShop: () => void;
    onDismissAnnouncement: () => void;
    onClaimResultReward: () => void;
    onRetryRun: () => void;
    onBuyBlessing: (id: string) => void;
    onClaimDailyTask: (id: string) => void;
    onClaimAchievement: (id: string) => void;
    onToggleSetting: (key: 'soundEnabled' | 'musicEnabled' | 'reduceFlash' | 'reduceCameraMotion') => void;
    onCycleQuality: () => void;
    onSwitchTaskTab: (tab: 'daily' | 'achievement') => void;
    onSwitchDexTab: (tab: 'skill' | 'fusion' | 'boss') => void;
}

/**
 * 全部 15 个界面的“梦幻手绘绘本风”Cocos 渲染器。
 * 严格使用 UILayoutBlueprints 计算出的安全区精确坐标进行布局。
 */
export class V22ScreenViews {
    static renderScreen(
        container: Node,
        blueprint: ScreenLayoutBlueprint,
        facade: GameFacade,
        meta: MetaUIViewModel,
        hud: BattleHUDSnapshot,
        uiState: { taskTab: 'daily' | 'achievement'; dexTab: 'skill' | 'fusion' | 'boss' },
        actions: V22ScreenActions
    ): void {
        container.removeAllChildren();
        const w = blueprint.viewportWidth;
        const h = blueprint.viewportHeight;
        const els = blueprint.elements;

        switch (blueprint.screenId) {
            case 'UI-HOME': {
                const home = meta.getHomeSummary();
                // 左侧 Logo 绘本牌匾
                const logoCard = StorybookUIKit.createStorybookCard('LogoCard', {
                    width: els.logoBanner.width,
                    height: els.logoBanner.height,
                    radius: 24,
                    fillHex: UI_PALETTE.panelCream,
                    fillAlpha: 225,
                    borderHex: UI_PALETTE.fireflyGold,
                    borderWidth: 3,
                });
                logoCard.setPosition(toCanvasPos(els.logoBanner, w, h));
                const title = StorybookUIKit.createLabel(
                    'Title',
                    '✦ 萤火软糖森林 ✦',
                    28,
                    UI_PALETTE.primaryPink,
                    els.logoBanner.width - 24,
                    44,
                    '#FFFFFF',
                    3
                );
                title.setPosition(new Vec3(0, 14, 0));
                const sub = StorybookUIKit.createLabel(
                    'Subtitle',
                    'V2.2 梦幻绘本版 · 单指割草生存',
                    14,
                    UI_PALETTE.textOnLightMuted,
                    els.logoBanner.width - 24,
                    24
                );
                sub.setPosition(new Vec3(0, -22, 0));
                logoCard.addChild(title);
                logoCard.addChild(sub);
                container.addChild(logoCard);

                // 主“开始生存”大胶囊按钮
                const startBtn = StorybookUIKit.createPillButton(
                    'StartBtn',
                    '✦ 开始生存冒险',
                    els.startButton.width,
                    els.startButton.height,
                    'primary',
                    actions.onStartFromHome,
                    22
                );
                startBtn.setPosition(toCanvasPos(els.startButton, w, h));
                container.addChild(startBtn);

                // 下方 4 枚功能丸子按钮
                const subButtons: Array<{ rect: typeof els.growthBtn; label: string; page: 'UI-GROWTH' | 'UI-TASK' | 'UI-DEX' | 'UI-SETTING' }> = [
                    { rect: els.growthBtn, label: '🌱 成长', page: 'UI-GROWTH' },
                    { rect: els.taskBtn, label: home.hasClaimableTasks ? `★ 任务(${home.claimableCount})` : '★ 任务', page: 'UI-TASK' },
                    { rect: els.dexBtn, label: '📖 图鉴', page: 'UI-DEX' },
                    { rect: els.settingBtn, label: '⚙ 设置', page: 'UI-SETTING' },
                ];
                for (const sb of subButtons) {
                    const btn = StorybookUIKit.createPillButton(
                        sb.page,
                        sb.label,
                        sb.rect.width,
                        sb.rect.height,
                        sb.page === 'UI-TASK' && home.hasClaimableTasks ? 'gold' : 'secondary',
                        () => actions.onOpenPage(sb.page),
                        14
                    );
                    btn.setPosition(toCanvasPos(sb.rect, w, h));
                    container.addChild(btn);
                }

                // 右上角轻量悬浮资源条
                const resCard = StorybookUIKit.createStorybookCard('TopResourceBar', {
                    width: els.topResourceBar.width,
                    height: els.topResourceBar.height,
                    radius: 22,
                    fillHex: UI_PALETTE.panelCream,
                    fillAlpha: 225,
                    borderHex: UI_PALETTE.panelBorderSoft,
                });
                resCard.setPosition(toCanvasPos(els.topResourceBar, w, h));
                const resLbl = StorybookUIKit.createLabel(
                    'ResText',
                    `${STATUS_SYMBOLS.crystal} 结晶 ${home.fireflyCrystals}   |   最佳 ${home.bestTimeSeconds}s · ${home.bestKills}击杀`,
                    14,
                    UI_PALETTE.textOnLight,
                    els.topResourceBar.width - 20,
                    els.topResourceBar.height - 8
                );
                resCard.addChild(resLbl);
                container.addChild(resCard);
                break;
            }

            case 'UI-DIFF': {
                this.addHeader(container, els.headerBar, els.backButton, '选择森林难度', w, h, actions.onBack);
                const cards = meta.getDifficultyCards();
                const slots = [els.cardSimple, els.cardHard, els.cardHell];
                cards.slice(0, 3).forEach((d, idx) => {
                    const rect = slots[idx];
                    if (!rect) return;
                    const card = StorybookUIKit.createStorybookCard(`Diff_${d.id}`, {
                        width: rect.width,
                        height: rect.height,
                        radius: 22,
                        fillHex: d.selected ? '#FFF2F8' : UI_PALETTE.panelCream,
                        fillAlpha: 242,
                        borderHex: d.selected ? UI_PALETTE.primaryPink : UI_PALETTE.panelBorderSoft,
                        borderWidth: d.selected ? 4 : 2,
                    });
                    card.setPosition(toCanvasPos(rect, w, h));
                    const title = StorybookUIKit.createLabel('Name', d.selected ? `✦ ${d.name} (已选)` : d.name, 20, UI_PALETTE.primaryPink, rect.width - 20, 30);
                    title.setPosition(new Vec3(0, rect.height * 0.25, 0));
                    const desc = StorybookUIKit.createLabel('Desc', d.summary, 13, UI_PALETTE.textOnLight, rect.width - 24, 52);
                    desc.setPosition(new Vec3(0, -6, 0));
                    const mult = StorybookUIKit.createLabel(
                        'Mult',
                        `敌血×${d.enemyHpMultiplier}  伤害×${d.enemyDamageMultiplier}  刷怪×${d.spawnRateMultiplier}`,
                        12,
                        UI_PALETTE.textOnLightMuted,
                        rect.width - 20,
                        24
                    );
                    mult.setPosition(new Vec3(0, -rect.height * 0.3, 0));
                    card.addChild(title);
                    card.addChild(desc);
                    card.addChild(mult);
                    card.on(Node.EventType.TOUCH_END, () => actions.onSelectDifficulty(d.id));
                    container.addChild(card);
                });

                const confirmBtn = StorybookUIKit.createPillButton(
                    'ConfirmDiff',
                    '✦ 启程进入软糖森林',
                    els.confirmButton.width,
                    els.confirmButton.height,
                    'primary',
                    actions.onConfirmDifficulty,
                    18
                );
                confirmBtn.setPosition(toCanvasPos(els.confirmButton, w, h));
                container.addChild(confirmBtn);
                break;
            }

            case 'UI-RUN': {
                // 左上生命/护盾/XP 胶囊
                const vitals = StorybookUIKit.createStorybookCard('VitalsPanel', {
                    width: els.vitalsPanel.width,
                    height: els.vitalsPanel.height,
                    radius: 18,
                    fillHex: UI_PALETTE.bgDeepPlum,
                    fillAlpha: 185,
                    borderHex: UI_PALETTE.panelBorderSoft,
                    borderWidth: 2,
                    topHighlight: false,
                });
                vitals.setPosition(toCanvasPos(els.vitalsPanel, w, h));
                const barW = els.vitalsPanel.width - 18;
                const hpBar = StorybookUIKit.createProgressBar('HpBar', barW, 20, hud.hpRatio, UI_PALETTE.hpCrimson, UI_PALETTE.hpTrack, hud.hpDisplayText);
                hpBar.setPosition(new Vec3(0, 14, 0));
                vitals.addChild(hpBar);

                if (hud.hasShield) {
                    const shieldBar = StorybookUIKit.createProgressBar('ShieldBar', barW, 13, Math.min(1, hud.shield / Math.max(1, hud.maxHp)), UI_PALETTE.shieldMint, UI_PALETTE.shieldTrack, hud.shieldDisplayText);
                    shieldBar.setPosition(new Vec3(0, -4, 0));
                    vitals.addChild(shieldBar);
                }

                const xpBar = StorybookUIKit.createProgressBar('XpBar', barW, 14, hud.xpRatio, UI_PALETTE.xpStarlight, UI_PALETTE.xpTrack, `Lv.${hud.level}  ${STATUS_SYMBOLS.xp} ${hud.xp}/${hud.xpToNext}`);
                xpBar.setPosition(new Vec3(0, -19, 0));
                vitals.addChild(xpBar);
                container.addChild(vitals);

                // 中上有效时间与击杀浮岛
                const timerCard = StorybookUIKit.createStorybookCard('TimerCluster', {
                    width: els.timerCluster.width,
                    height: els.timerCluster.height,
                    radius: 18,
                    fillHex: UI_PALETTE.bgDeepPlum,
                    fillAlpha: 185,
                    borderHex: UI_PALETTE.fireflyGold,
                    borderWidth: 2,
                    topHighlight: false,
                });
                timerCard.setPosition(toCanvasPos(els.timerCluster, w, h));
                const timerLbl = StorybookUIKit.createLabel(
                    'TimerLbl',
                    `⏱ ${hud.formattedTime}   |   击败 ${hud.kills}`,
                    16,
                    '#FFFFFF',
                    els.timerCluster.width - 12,
                    els.timerCluster.height - 6,
                    '#2E182B',
                    2
                );
                timerCard.addChild(timerLbl);
                container.addChild(timerCard);

                // Boss 出现时的血条与非纯色预警横幅
                if (hud.boss.visible) {
                    const bossW = Math.min(360, els.timerCluster.width + 80);
                    const bossBar = StorybookUIKit.createProgressBar(
                        'BossBar',
                        bossW,
                        24,
                        hud.boss.hpRatio,
                        UI_PALETTE.dangerRed,
                        '#3B1024',
                        `${hud.boss.bossName} P${hud.boss.phase} (${Math.ceil(hud.boss.hp)}/${Math.ceil(hud.boss.maxHp)})`
                    );
                    bossBar.setPosition(new Vec3(0, h * 0.5 - 78, 0));
                    container.addChild(bossBar);

                    if (hud.boss.telegraphActive) {
                        const warn = StorybookUIKit.createStorybookCard('BossWarn', {
                            width: bossW * 0.9,
                            height: 28,
                            radius: 12,
                            fillHex: UI_PALETTE.dangerRed,
                            fillAlpha: 230,
                            borderHex: UI_PALETTE.fireflyGold,
                        });
                        warn.setPosition(new Vec3(0, h * 0.5 - 108, 0));
                        warn.addChild(StorybookUIKit.createLabel('WarnLbl', hud.boss.telegraphLabel, 13, '#FFFFFF', bossW * 0.85, 24));
                        container.addChild(warn);
                    }
                }

                // 右上星屑 + 圆形暂停按钮
                const dustCard = StorybookUIKit.createStorybookCard('StardustPill', {
                    width: els.stardustPill.width,
                    height: els.stardustPill.height,
                    radius: 20,
                    fillHex: UI_PALETTE.bgDeepPlum,
                    fillAlpha: 185,
                    borderHex: UI_PALETTE.fireflyGold,
                    topHighlight: false,
                });
                dustCard.setPosition(toCanvasPos(els.stardustPill, w, h));
                dustCard.addChild(StorybookUIKit.createLabel('Dust', `${STATUS_SYMBOLS.stardust} ${hud.stardust}`, 15, UI_PALETTE.fireflyGold, els.stardustPill.width - 10, 30));
                container.addChild(dustCard);

                const pauseBtn = StorybookUIKit.createPillButton('PauseBtn', '⏸', els.pauseButton.width, els.pauseButton.height, 'secondary', actions.onPause, 18);
                pauseBtn.setPosition(toCanvasPos(els.pauseButton, w, h));
                container.addChild(pauseBtn);

                // 右上阶段目标迷你卡
                if (hud.stageGoal && els.stageGoalMini) {
                    const sg = hud.stageGoal;
                    const stageCard = StorybookUIKit.createStorybookCard('StageGoalMini', {
                        width: els.stageGoalMini.width,
                        height: els.stageGoalMini.height,
                        radius: 14,
                        fillHex: UI_PALETTE.bgDeepPlum,
                        fillAlpha: 185,
                        borderHex: sg.status === 'completed' ? UI_PALETTE.successLeaf : UI_PALETTE.panelBorderSoft,
                        topHighlight: false,
                    });
                    stageCard.setPosition(toCanvasPos(els.stageGoalMini, w, h));
                    stageCard.addChild(
                        StorybookUIKit.createLabel(
                            'StageGoalText',
                            `${sg.stageName} · ${sg.mainTitle} (${sg.statusLabel})`,
                            11,
                            '#FFFFFF',
                            els.stageGoalMini.width - 14,
                            els.stageGoalMini.height - 8
                        )
                    );
                    container.addChild(stageCard);
                }

                // 底部基础 6 格圆角技能图标槽（替代旧版纯文字条，满级亮萤火金框 MAX）
                const baseBar = StorybookUIKit.createStorybookCard('BaseSkillBar', {
                    width: els.baseSkillBar.width,
                    height: els.baseSkillBar.height,
                    radius: 18,
                    fillHex: UI_PALETTE.bgDeepPlum,
                    fillAlpha: 185,
                    borderHex: UI_PALETTE.panelBorderSoft,
                    topHighlight: false,
                });
                baseBar.setPosition(toCanvasPos(els.baseSkillBar, w, h));
                const baseSlotSize = Math.min(44, els.baseSkillBar.height - 10, Math.floor((els.baseSkillBar.width - 28) / 6));
                const baseGap = Math.max(4, Math.floor((els.baseSkillBar.width - 16 - baseSlotSize * 6) / 5));
                const baseStartX = -els.baseSkillBar.width * 0.5 + 8 + baseSlotSize * 0.5;
                for (let i = 0; i < 6; i++) {
                    const slotData = hud.baseSkillSlots[i];
                    const isMax = Boolean(slotData && slotData.level >= slotData.maxLevel);
                    const slotNode = StorybookUIKit.createStorybookCard(`BaseSlot_${i}`, {
                        width: baseSlotSize,
                        height: baseSlotSize,
                        radius: 11,
                        fillHex: slotData ? (isMax ? '#4D2B3F' : '#3C203B') : '#261425',
                        fillAlpha: slotData ? 235 : 140,
                        borderHex: isMax ? UI_PALETTE.fireflyGold : slotData ? UI_PALETTE.primaryPinkGlow : '#6E4A66',
                        borderWidth: isMax ? 2.5 : 1.5,
                        shadowAlpha: 0,
                        topHighlight: false,
                    });
                    slotNode.setPosition(new Vec3(baseStartX + i * (baseSlotSize + baseGap), 0, 0));
                    if (slotData) {
                        const icon = StorybookUIKit.createIconSprite('Icon', slotData.iconPath, baseSlotSize - 10);
                        icon.setPosition(new Vec3(0, 3, 0));
                        slotNode.addChild(icon);
                        const lvTag = StorybookUIKit.createLabel(
                            'Lv',
                            isMax ? 'MAX' : `Lv${slotData.level}`,
                            10,
                            isMax ? UI_PALETTE.fireflyGold : '#FFFFFF',
                            baseSlotSize,
                            14,
                            '#2E182B',
                            2
                        );
                        lvTag.setPosition(new Vec3(0, -baseSlotSize * 0.34, 0));
                        slotNode.addChild(lvTag);
                    }
                    baseBar.addChild(slotNode);
                }
                container.addChild(baseBar);

                // 右侧独立星环紫金融合技能槽（最多展示 4 格，星环金紫边框一眼区分）
                const fusionBar = StorybookUIKit.createStorybookCard('FusionSkillBar', {
                    width: els.fusionSkillBar.width,
                    height: els.fusionSkillBar.height,
                    radius: 18,
                    fillHex: '#351B4D',
                    fillAlpha: 205,
                    borderHex: UI_PALETTE.fusionVioletGlow,
                    borderWidth: 2,
                    topHighlight: false,
                });
                fusionBar.setPosition(toCanvasPos(els.fusionSkillBar, w, h));
                const fusionSlotsCount = Math.max(3, Math.min(4, hud.fusionSkillSlots.length || 3));
                const fusionSlotSize = Math.min(44, els.fusionSkillBar.height - 10, Math.floor((els.fusionSkillBar.width - 20) / fusionSlotsCount));
                const fusionGap = Math.max(4, Math.floor((els.fusionSkillBar.width - 14 - fusionSlotSize * fusionSlotsCount) / Math.max(1, fusionSlotsCount - 1)));
                const fusionStartX = -els.fusionSkillBar.width * 0.5 + 7 + fusionSlotSize * 0.5;
                for (let i = 0; i < fusionSlotsCount; i++) {
                    const fData = hud.fusionSkillSlots[i];
                    const fSlot = StorybookUIKit.createStorybookCard(`FusionSlot_${i}`, {
                        width: fusionSlotSize,
                        height: fusionSlotSize,
                        radius: 12,
                        fillHex: fData ? '#4B2473' : '#261438',
                        fillAlpha: fData ? 245 : 140,
                        borderHex: fData ? UI_PALETTE.fireflyGold : '#7852A8',
                        borderWidth: fData ? 2.5 : 1.5,
                        shadowAlpha: 0,
                        topHighlight: false,
                    });
                    fSlot.setPosition(new Vec3(fusionStartX + i * (fusionSlotSize + fusionGap), 0, 0));
                    if (fData) {
                        const icon = StorybookUIKit.createIconSprite('Icon', fData.iconPath, fusionSlotSize - 10);
                        icon.setPosition(new Vec3(0, 3, 0));
                        fSlot.addChild(icon);
                        const lvTag = StorybookUIKit.createLabel(
                            'Lv',
                            `✧${fData.level}`,
                            10,
                            UI_PALETTE.fireflyGold,
                            fusionSlotSize,
                            14,
                            '#24103B',
                            2
                        );
                        lvTag.setPosition(new Vec3(0, -fusionSlotSize * 0.34, 0));
                        fSlot.addChild(lvTag);
                    } else {
                        fSlot.addChild(StorybookUIKit.createLabel('Empty', STATUS_SYMBOLS.fusion, 14, '#8A6AB5', fusionSlotSize, 20));
                    }
                    fusionBar.addChild(fSlot);
                }
                container.addChild(fusionBar);
                break;
            }

            case 'UI-LEVEL': {
                const lvl = facade.levelUpModal.getState();
                this.addModalShell(container, els.modalFrame, els.titleBar, '✦ 萤火星光觉醒 · 选择一项强化 ✦', w, h);
                const slots = [els.card1, els.card2, els.card3];
                (lvl?.cards ?? []).slice(0, 3).forEach((card, idx) => {
                    const rect = slots[idx];
                    if (!rect) return;
                    const isFusion = card.cardType.includes('fusion');
                    const isNew = card.cardType === 'new-skill';
                    const ribbonFill = isFusion ? UI_PALETTE.fusionViolet : isNew ? UI_PALETTE.shieldMint : UI_PALETTE.primaryPink;
                    const borderHex = isFusion ? UI_PALETTE.fireflyGold : isNew ? UI_PALETTE.shieldMint : UI_PALETTE.primaryPink;

                    const cardNode = StorybookUIKit.createStorybookCard(`LvlCard_${idx}`, {
                        width: rect.width,
                        height: rect.height,
                        radius: 22,
                        fillHex: isFusion ? '#F7EEFF' : isNew ? '#F0FFF9' : UI_PALETTE.panelCream,
                        borderHex,
                        borderWidth: isFusion ? 3.5 : 2.5,
                    });
                    cardNode.setPosition(toCanvasPos(rect, w, h));

                    // 顶部彩色类型缎带
                    const ribbon = StorybookUIKit.createStorybookCard('Ribbon', {
                        width: Math.min(130, rect.width - 24),
                        height: 24,
                        radius: 12,
                        fillHex: ribbonFill,
                        borderHex: '#FFFFFF',
                        borderWidth: 1.5,
                        shadowAlpha: 25,
                        topHighlight: false,
                    });
                    ribbon.setPosition(new Vec3(0, rect.height * 0.4, 0));
                    ribbon.addChild(StorybookUIKit.createLabel('RibbonTxt', card.badgeText, 11, '#FFFFFF', 120, 20, '#2E182B', 1));
                    cardNode.addChild(ribbon);

                    // 圆形光晕托底 + 大号 52px 技能图标
                    const iconPlate = StorybookUIKit.createStorybookCard('IconPlate', {
                        width: 60,
                        height: 60,
                        radius: 30,
                        fillHex: isFusion ? '#3D1E63' : '#FFE3F0',
                        borderHex: isFusion ? UI_PALETTE.fireflyGold : UI_PALETTE.panelBorderStrong,
                        borderWidth: 2,
                        shadowAlpha: 20,
                        topHighlight: false,
                    });
                    iconPlate.setPosition(new Vec3(0, rect.height * 0.14, 0));
                    const icon = StorybookUIKit.createIconSprite('Icon', card.iconPath, 46);
                    iconPlate.addChild(icon);
                    cardNode.addChild(iconPlate);

                    const name = StorybookUIKit.createLabel('Name', `${card.title}  ${card.levelText}`, 15, UI_PALETTE.textOnLight, rect.width - 16, 26);
                    name.setPosition(new Vec3(0, -rect.height * 0.1, 0));
                    const summary = StorybookUIKit.createLabel('Summary', card.summary, 12, UI_PALETTE.textOnLightMuted, rect.width - 20, 44);
                    summary.setPosition(new Vec3(0, -rect.height * 0.27, 0));
                    cardNode.addChild(name);
                    cardNode.addChild(summary);

                    // 机制标签药丸 / 融合关联提示
                    const tagsText = card.mechanismTags.length > 0 ? card.mechanismTags.map((t) => `[${t}]`).join(' ') : (isFusion ? '✧ 释放2基础槽 · 进独立融合槽' : '点击选择此强化');
                    const tagLbl = StorybookUIKit.createLabel(
                        'Tags',
                        tagsText,
                        11,
                        isFusion ? UI_PALETTE.fusionViolet : UI_PALETTE.primaryPink,
                        rect.width - 18,
                        20
                    );
                    tagLbl.setPosition(new Vec3(0, -rect.height * 0.42, 0));
                    cardNode.addChild(tagLbl);

                    cardNode.on(Node.EventType.TOUCH_END, () => actions.onSelectLevelUpCard(card.cardId));
                    container.addChild(cardNode);
                });
                break;
            }

            case 'UI-FUSION': {
                const fus = facade.fusionModal.getState();
                this.addModalShell(container, els.modalFrame, els.titleBar, '✧ 技能融合觉醒 ✧', w, h);
                const srcA = StorybookUIKit.createStorybookCard('SrcA', { width: els.sourceSkillA.width, height: els.sourceSkillA.height, radius: 16 });
                srcA.setPosition(toCanvasPos(els.sourceSkillA, w, h));
                srcA.addChild(StorybookUIKit.createLabel('SrcALbl', `${fus?.sourceSkills[0]?.name ?? '源技能A'}\nLv.6 (消耗)`, 13, UI_PALETTE.textOnLight, els.sourceSkillA.width - 14, 54));
                container.addChild(srcA);

                const resCard = StorybookUIKit.createStorybookCard('FusionRes', {
                    width: els.fusionResultCard.width,
                    height: els.fusionResultCard.height,
                    radius: 20,
                    fillHex: '#FFF9EB',
                    borderHex: UI_PALETTE.fireflyGold,
                    borderWidth: 3,
                });
                resCard.setPosition(toCanvasPos(els.fusionResultCard, w, h));
                resCard.addChild(
                    StorybookUIKit.createLabel(
                        'FusionResLbl',
                        `✧ ${fus?.fusionName ?? '融合技能'}\n${fus?.coreMechanism ?? ''}\n${fus?.slotNotice ?? ''}`,
                        13,
                        UI_PALETTE.textOnLight,
                        els.fusionResultCard.width - 20,
                        els.fusionResultCard.height - 16
                    )
                );
                container.addChild(resCard);

                const srcB = StorybookUIKit.createStorybookCard('SrcB', { width: els.sourceSkillB.width, height: els.sourceSkillB.height, radius: 16 });
                srcB.setPosition(toCanvasPos(els.sourceSkillB, w, h));
                srcB.addChild(StorybookUIKit.createLabel('SrcBLbl', `${fus?.sourceSkills[1]?.name ?? '源技能B'}\nLv.6 (消耗)`, 13, UI_PALETTE.textOnLight, els.sourceSkillB.width - 14, 54));
                container.addChild(srcB);

                const okBtn = StorybookUIKit.createPillButton('FusionOk', '确认融合觉醒', els.confirmButton.width, els.confirmButton.height, 'gold', actions.onDismissAnnouncement, 16);
                okBtn.setPosition(toCanvasPos(els.confirmButton, w, h));
                container.addChild(okBtn);
                break;
            }

            case 'UI-SHOP': {
                const shop = facade.shopModal.getState();
                this.addModalShell(container, els.modalFrame, els.headerBar, `🍯 森林周期蜜糖小铺   ${STATUS_SYMBOLS.stardust} ${shop?.stardust ?? hud.stardust}`, w, h);
                const closeBtn = StorybookUIKit.createPillButton('CloseShop', '✕', els.closeButton.width, els.closeButton.height, 'secondary', actions.onCloseShop, 16);
                closeBtn.setPosition(toCanvasPos(els.closeButton, w, h));
                container.addChild(closeBtn);

                const itemSlots = [els.item1, els.item2, els.item3];
                (shop?.items ?? []).slice(0, 3).forEach((item, idx) => {
                    const rect = itemSlots[idx];
                    if (!rect) return;
                    const card = StorybookUIKit.createStorybookCard(`ShopItem_${item.itemId}`, { width: rect.width, height: rect.height, radius: 18 });
                    card.setPosition(toCanvasPos(rect, w, h));
                    const title = StorybookUIKit.createLabel('Name', item.name, 16, UI_PALETTE.primaryPink, rect.width - 16, 28);
                    title.setPosition(new Vec3(0, rect.height * 0.28, 0));
                    const desc = StorybookUIKit.createLabel('Desc', item.description, 12, UI_PALETTE.textOnLightMuted, rect.width - 18, 48);
                    desc.setPosition(new Vec3(0, 0, 0));
                    const buyBtn = StorybookUIKit.createPillButton(
                        `BuyShop_${item.itemId}`,
                        item.buttonLabel,
                        Math.min(148, rect.width - 20),
                        40,
                        item.disabled ? 'disabled' : 'gold',
                        () => actions.onBuyShopItem(item.itemId),
                        13
                    );
                    buyBtn.setPosition(new Vec3(0, -rect.height * 0.3, 0));
                    card.addChild(title);
                    card.addChild(desc);
                    card.addChild(buyBtn);
                    container.addChild(card);
                });
                break;
            }

            case 'UI-STAGE':
            case 'UI-EVENT': {
                const activeModal = facade.modals.getCurrent();
                const title = blueprint.screenId === 'UI-STAGE' ? '✦ 阶段目标播报 ✦' : '✦ 星象事件触发 ✦';
                const payload = (activeModal?.payload ?? {}) as Record<string, unknown>;
                const body = String(payload.title ?? payload.description ?? payload.eventId ?? '森林中出现了新的星光异象');
                const banner = StorybookUIKit.createStorybookCard('AnnounceCard', {
                    width: els.bannerCard.width,
                    height: els.bannerCard.height,
                    radius: 20,
                    borderHex: UI_PALETTE.fireflyGold,
                    borderWidth: 3,
                });
                banner.setPosition(toCanvasPos(els.bannerCard, w, h));
                const tLbl = StorybookUIKit.createLabel('AnnTitle', title, 16, UI_PALETTE.primaryPink, els.bannerCard.width - 24, 26);
                tLbl.setPosition(new Vec3(0, els.bannerCard.height * 0.24, 0));
                const bLbl = StorybookUIKit.createLabel('AnnBody', body, 13, UI_PALETTE.textOnLight, els.bannerCard.width - 130, 52);
                bLbl.setPosition(new Vec3(-48, -12, 0));
                banner.addChild(tLbl);
                banner.addChild(bLbl);
                container.addChild(banner);

                const ackBtn = StorybookUIKit.createPillButton('AckBtn', '知道了', els.acknowledgeBtn.width, els.acknowledgeBtn.height, 'primary', actions.onDismissAnnouncement, 14);
                ackBtn.setPosition(toCanvasPos(els.acknowledgeBtn, w, h));
                container.addChild(ackBtn);
                break;
            }

            case 'UI-PAUSE': {
                const pState = facade.pauseModal.getState();
                this.addModalShell(container, els.modalFrame, els.titleBar, pState.fromBackground ? '已从后台返回 · 游戏已暂停' : '✦ 森林小憩 · 暂停 ✦', w, h);
                const resumeBtn = StorybookUIKit.createPillButton('ResumeBtn', '▶ 继续生存', els.resumeButton.width, els.resumeButton.height, 'primary', actions.onResume, 18);
                resumeBtn.setPosition(toCanvasPos(els.resumeButton, w, h));
                container.addChild(resumeBtn);

                const setBtn = StorybookUIKit.createPillButton('PauseSetBtn', '⚙ 音画与护眼设置', els.settingButton.width, els.settingButton.height, 'secondary', () => actions.onOpenPage('UI-SETTING'), 16);
                setBtn.setPosition(toCanvasPos(els.settingButton, w, h));
                container.addChild(setBtn);

                if (!pState.confirmingEndRun) {
                    const endBtn = StorybookUIKit.createPillButton('EndRunBtn', '主动结束本局', els.endRunButton.width, els.endRunButton.height, 'danger', actions.onRequestEndRun, 16);
                    endBtn.setPosition(toCanvasPos(els.endRunButton, w, h));
                    container.addChild(endBtn);
                } else {
                    const halfW = (els.endRunButton.width - 10) * 0.5;
                    const confirmEnd = StorybookUIKit.createPillButton('ConfirmEnd', '确认结束', halfW, els.endRunButton.height, 'danger', actions.onConfirmEndRun, 15);
                    confirmEnd.setPosition(toCanvasPos({ ...els.endRunButton, width: halfW }, w, h));
                    const cancelEnd = StorybookUIKit.createPillButton('CancelEnd', '取消', halfW, els.endRunButton.height, 'secondary', actions.onCancelEndRun, 15);
                    cancelEnd.setPosition(toCanvasPos({ ...els.endRunButton, x: els.endRunButton.x + halfW + 10, width: halfW }, w, h));
                    container.addChild(confirmEnd);
                    container.addChild(cancelEnd);
                }
                break;
            }

            case 'UI-RESULT': {
                const res = facade.resultModal.getState();
                this.addModalShell(container, els.modalFrame, els.titleBar, res?.endReasonLabel ?? '生存结算', w, h);
                const leftCol = StorybookUIKit.createStorybookCard('StatsCol', { width: els.statsColumn.width, height: els.statsColumn.height, radius: 16, fillHex: UI_PALETTE.panelBlush });
                leftCol.setPosition(toCanvasPos(els.statsColumn, w, h));
                leftCol.addChild(
                    StorybookUIKit.createLabel(
                        'StatsText',
                        `生存时长：${res?.formattedTime ?? '00:00'}\n击败敌人：${res?.kills ?? 0}\n最终等级：Lv.${res?.level ?? 1}\n难度：${res?.difficultyName ?? '简单'}`,
                        15,
                        UI_PALETTE.textOnLight,
                        els.statsColumn.width - 24,
                        els.statsColumn.height - 20
                    )
                );
                container.addChild(leftCol);

                const rightCol = StorybookUIKit.createStorybookCard('RewardsCol', { width: els.rewardsColumn.width, height: els.rewardsColumn.height, radius: 16, fillHex: UI_PALETTE.panelCream });
                rightCol.setPosition(toCanvasPos(els.rewardsColumn, w, h));
                rightCol.addChild(
                    StorybookUIKit.createLabel(
                        'RewardsText',
                        `本局萤火结晶：+${res?.runCrystalsEarned ?? 0}\n永久结晶余额：${res?.permanentCrystalsTotal ?? 0}\n${res?.leaderboardNotice ?? ''}`,
                        14,
                        UI_PALETTE.textOnLight,
                        els.rewardsColumn.width - 24,
                        els.rewardsColumn.height - 20
                    )
                );
                container.addChild(rightCol);

                const claimBtn = StorybookUIKit.createPillButton(
                    'ClaimBtn',
                    res?.rewardClaimed ? '✓ 奖励已领取' : `领取 ${STATUS_SYMBOLS.crystal}+${res?.runCrystalsEarned ?? 0}`,
                    els.claimButton.width,
                    els.claimButton.height,
                    res?.rewardClaimed ? 'disabled' : 'gold',
                    actions.onClaimResultReward,
                    15
                );
                claimBtn.setPosition(toCanvasPos(els.claimButton, w, h));
                container.addChild(claimBtn);

                const retryBtn = StorybookUIKit.createPillButton('RetryBtn', '再来一局', els.retryButton.width, els.retryButton.height, 'primary', actions.onRetryRun, 16);
                retryBtn.setPosition(toCanvasPos(els.retryButton, w, h));
                container.addChild(retryBtn);

                const homeBtn = StorybookUIKit.createPillButton('HomeBtn', '返回首页', els.homeButton.width, els.homeButton.height, 'secondary', actions.onGoHome, 16);
                homeBtn.setPosition(toCanvasPos(els.homeButton, w, h));
                container.addChild(homeBtn);
                break;
            }

            case 'UI-GROWTH': {
                const home = meta.getHomeSummary();
                this.addHeader(container, els.headerBar, els.backButton, `森林祝福成长   ${STATUS_SYMBOLS.crystal} ${home.fireflyCrystals}`, w, h, actions.onBack);
                const branches = meta.getBlessingBranches();
                branches.slice(0, 6).forEach((b, idx) => {
                    const rect = els[`blessing_${idx + 1}`];
                    if (!rect) return;
                    const card = StorybookUIKit.createStorybookCard(`Blessing_${b.id}`, { width: rect.width, height: rect.height, radius: 18 });
                    card.setPosition(toCanvasPos(rect, w, h));
                    const title = StorybookUIKit.createLabel('Title', `${b.name}  Lv.${b.currentLevel}/${b.maxLevel}`, 15, UI_PALETTE.primaryPink, rect.width - 16, 26);
                    title.setPosition(new Vec3(0, rect.height * 0.24, 0));
                    const desc = StorybookUIKit.createLabel('Desc', b.description, 12, UI_PALETTE.textOnLightMuted, rect.width - 16, 30);
                    desc.setPosition(new Vec3(0, 0, 0));
                    const buyBtn = StorybookUIKit.createPillButton(
                        `Buy_${b.id}`,
                        b.buttonLabel,
                        Math.min(132, rect.width - 20),
                        36,
                        b.isMaxLevel ? 'disabled' : b.canBuy ? 'gold' : 'disabled',
                        () => actions.onBuyBlessing(b.id),
                        13
                    );
                    buyBtn.setPosition(new Vec3(0, -rect.height * 0.28, 0));
                    card.addChild(title);
                    card.addChild(desc);
                    card.addChild(buyBtn);
                    container.addChild(card);
                });
                break;
            }

            case 'UI-TASK': {
                this.addHeader(container, els.headerBar, els.backButton, '每日任务与成就', w, h, actions.onBack);
                const dailyBtn = StorybookUIKit.createPillButton('TabDaily', '每日任务', els.tabDaily.width, els.tabDaily.height, uiState.taskTab === 'daily' ? 'primary' : 'secondary', () => actions.onSwitchTaskTab('daily'), 14);
                dailyBtn.setPosition(toCanvasPos(els.tabDaily, w, h));
                const achBtn = StorybookUIKit.createPillButton('TabAch', '永久成就', els.tabAchievement.width, els.tabAchievement.height, uiState.taskTab === 'achievement' ? 'primary' : 'secondary', () => actions.onSwitchTaskTab('achievement'), 14);
                achBtn.setPosition(toCanvasPos(els.tabAchievement, w, h));
                container.addChild(dailyBtn);
                container.addChild(achBtn);

                const listPanel = StorybookUIKit.createStorybookCard('TaskList', { width: els.taskListPanel.width, height: els.taskListPanel.height, radius: 18 });
                listPanel.setPosition(toCanvasPos(els.taskListPanel, w, h));
                container.addChild(listPanel);

                const entries = uiState.taskTab === 'daily' ? meta.getDailyTaskEntries() : meta.getAchievementEntries();
                entries.slice(0, 4).forEach((t, i) => {
                    const rowH = Math.min(54, (els.taskListPanel.height - 24) / Math.max(1, Math.min(4, entries.length)));
                    const rowY = els.taskListPanel.height * 0.5 - 16 - rowH * (i + 0.5);
                    const rowLbl = StorybookUIKit.createLabel(`Row_${t.id}`, `${t.title}  (${t.progress}/${t.target})`, 14, UI_PALETTE.textOnLight, els.taskListPanel.width - 170, rowH - 6);
                    rowLbl.setPosition(new Vec3(-65, rowY, 0));
                    const claimBtn = StorybookUIKit.createPillButton(
                        `Claim_${t.id}`,
                        t.buttonLabel,
                        120,
                        Math.max(36, rowH - 8),
                        t.claimEnabled ? 'gold' : 'disabled',
                        () => (uiState.taskTab === 'daily' ? actions.onClaimDailyTask(t.id) : actions.onClaimAchievement(t.id)),
                        13
                    );
                    claimBtn.setPosition(new Vec3(els.taskListPanel.width * 0.5 - 76, rowY, 0));
                    listPanel.addChild(rowLbl);
                    listPanel.addChild(claimBtn);
                });
                break;
            }

            case 'UI-DEX': {
                this.addHeader(container, els.headerBar, els.backButton, '森林星语图鉴', w, h, actions.onBack);
                const grid = StorybookUIKit.createStorybookCard('DexGrid', { width: els.gridPanel.width, height: els.gridPanel.height, radius: 18 });
                grid.setPosition(toCanvasPos(els.gridPanel, w, h));
                const inspector = StorybookUIKit.createStorybookCard('DexInspector', { width: els.detailInspector.width, height: els.detailInspector.height, radius: 18, fillHex: UI_PALETTE.panelBlush });
                inspector.setPosition(toCanvasPos(els.detailInspector, w, h));
                const home = meta.getHomeSummary();
                grid.addChild(StorybookUIKit.createLabel('DexSummary', `已解锁基础技能：${home.unlockedSkillsCount}\n已解锁融合技能：${home.unlockedFusionsCount}\n已击败 Boss：${home.unlockedBossesCount}`, 15, UI_PALETTE.textOnLight, els.gridPanel.width - 24, 120));
                inspector.addChild(StorybookUIKit.createLabel('DexHint', '在战斗中解锁技能、达成融合或击败 Boss 即可永久点亮图鉴条目。', 14, UI_PALETTE.textOnLightMuted, els.detailInspector.width - 24, 120));
                container.addChild(grid);
                container.addChild(inspector);
                break;
            }

            case 'UI-SETTING': {
                const settings = meta.getSettings();
                this.addModalShell(container, els.modalFrame, els.headerBar, '⚙ 音画与护眼设置', w, h);
                const closeBtn = StorybookUIKit.createPillButton('CloseSet', '✕', els.closeButton.width, els.closeButton.height, 'secondary', actions.onBack, 16);
                closeBtn.setPosition(toCanvasPos(els.closeButton, w, h));
                container.addChild(closeBtn);

                const audioCol = StorybookUIKit.createStorybookCard('AudioCol', { width: els.audioColumn.width, height: els.audioColumn.height, radius: 16 });
                audioCol.setPosition(toCanvasPos(els.audioColumn, w, h));
                const sfxBtn = StorybookUIKit.createPillButton('SfxToggle', `音效：${settings.soundEnabled ? '开启' : '关闭'}`, els.audioColumn.width - 30, 46, settings.soundEnabled ? 'primary' : 'secondary', () => actions.onToggleSetting('soundEnabled'), 15);
                sfxBtn.setPosition(new Vec3(0, 28, 0));
                const bgmBtn = StorybookUIKit.createPillButton('BgmToggle', `音乐：${settings.musicEnabled ? '开启' : '关闭'}`, els.audioColumn.width - 30, 46, settings.musicEnabled ? 'primary' : 'secondary', () => actions.onToggleSetting('musicEnabled'), 15);
                bgmBtn.setPosition(new Vec3(0, -28, 0));
                audioCol.addChild(sfxBtn);
                audioCol.addChild(bgmBtn);
                container.addChild(audioCol);

                const visCol = StorybookUIKit.createStorybookCard('VisCol', { width: els.visualColumn.width, height: els.visualColumn.height, radius: 16 });
                visCol.setPosition(toCanvasPos(els.visualColumn, w, h));
                const flashBtn = StorybookUIKit.createPillButton('FlashToggle', `护眼减闪烁：${settings.reduceFlash ? '开启' : '关闭'}`, els.visualColumn.width - 30, 44, settings.reduceFlash ? 'gold' : 'secondary', () => actions.onToggleSetting('reduceFlash'), 14);
                flashBtn.setPosition(new Vec3(0, 42, 0));
                const camBtn = StorybookUIKit.createPillButton('CamToggle', `减弱镜头晃动：${settings.reduceCameraMotion ? '开启' : '关闭'}`, els.visualColumn.width - 30, 44, settings.reduceCameraMotion ? 'gold' : 'secondary', () => actions.onToggleSetting('reduceCameraMotion'), 14);
                camBtn.setPosition(new Vec3(0, -6, 0));
                const qualBtn = StorybookUIKit.createPillButton('QualCycle', `画质档位：${settings.qualityLevel.toUpperCase()}`, els.visualColumn.width - 30, 44, 'secondary', actions.onCycleQuality, 14);
                qualBtn.setPosition(new Vec3(0, -54, 0));
                visCol.addChild(flashBtn);
                visCol.addChild(camBtn);
                visCol.addChild(qualBtn);
                container.addChild(visCol);
                break;
            }

            default:
                break;
        }
    }

    private static addHeader(
        container: Node,
        headerRect: { x: number; y: number; width: number; height: number },
        backRect: { x: number; y: number; width: number; height: number },
        title: string,
        w: number,
        h: number,
        onBack: () => void
    ): void {
        const header = StorybookUIKit.createStorybookCard('HeaderBar', { width: headerRect.width, height: headerRect.height, radius: 18, fillAlpha: 228 });
        header.setPosition(toCanvasPos(headerRect, w, h));
        header.addChild(StorybookUIKit.createLabel('HeaderTitle', title, 18, UI_PALETTE.textOnLight, headerRect.width - 140, headerRect.height - 6));
        container.addChild(header);

        const back = StorybookUIKit.createPillButton('BackBtn', '← 返回', backRect.width, backRect.height, 'secondary', onBack, 15);
        back.setPosition(toCanvasPos(backRect, w, h));
        container.addChild(back);
    }

    private static addModalShell(
        container: Node,
        frameRect: { x: number; y: number; width: number; height: number },
        titleRect: { x: number; y: number; width: number; height: number },
        title: string,
        w: number,
        h: number
    ): void {
        const frame = StorybookUIKit.createStorybookCard('ModalFrame', {
            width: frameRect.width,
            height: frameRect.height,
            radius: 26,
            fillHex: UI_PALETTE.panelCream,
            fillAlpha: 245,
            borderHex: UI_PALETTE.panelBorderStrong,
            borderWidth: 3,
        });
        frame.setPosition(toCanvasPos(frameRect, w, h));
        container.addChild(frame);

        const titleLbl = StorybookUIKit.createLabel('ModalTitle', title, 20, UI_PALETTE.primaryPink, titleRect.width - 16, titleRect.height);
        titleLbl.setPosition(toCanvasPos(titleRect, w, h));
        container.addChild(titleLbl);
    }
}
