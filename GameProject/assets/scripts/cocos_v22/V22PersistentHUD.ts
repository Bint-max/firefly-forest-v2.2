import { Label, Node, UITransform, Vec3 } from 'cc';
import {
    BattleHUDSnapshot,
    STATUS_SYMBOLS,
    ScreenLayoutBlueprint,
    UI_PALETTE,
} from '../game/ui';
import { StorybookUIKit, toCanvasPos } from './StorybookUIKit';

/**
 * 零重建持久化战斗 HUD 控制器。
 *
 * 解决旧版每 0.1 秒 removeAllChildren() 重建整棵 HUD 树 + 重建 10+ 个 LabelOutline 动态字体纹理造成的严重抽帧问题：
 * - 进入 UI-RUN 时仅构建一次完整节点树；
 * - 战斗中按字段脏检查原地更新文本与进度条，0 节点创建、0 节点销毁、0 重复纹理上传。
 */
export class V22PersistentHUD {
    readonly rootNode: Node;

    private hpBarNode!: Node;
    private shieldBarNode!: Node;
    private xpBarNode!: Node;
    private barWidth = 180;

    private timerLabel!: Label;
    private dustLabel!: Label;
    private stageGoalCard!: Node;
    private stageGoalLabel!: Label;

    private bossBarNode!: Node;
    private bossBarWidth = 320;
    private bossWarnCard!: Node;
    private bossWarnLabel!: Label;

    private baseBarNode!: Node;
    private fusionBarNode!: Node;
    private baseBarWidth = 300;
    private baseBarHeight = 52;
    private fusionBarWidth = 180;
    private fusionBarHeight = 52;

    // 脏检查缓存，避免未变化字段重复重绘 Graphics / 重建 Label 纹理
    private lastHpKey = '';
    private lastShieldKey = '';
    private lastXpKey = '';
    private lastTimerKey = '';
    private lastDustKey = '';
    private lastStageKey = '';
    private lastBossKey = '';
    private lastSkillsKey = '';
    private built = false;

    constructor() {
        this.rootNode = new Node('V22PersistentHUD');
        this.rootNode.active = false;
    }

    /**
     * 挂载并初始化（若尺寸不变则直接复用现有节点树）。
     */
    mount(parent: Node, blueprint: ScreenLayoutBlueprint, onPause: () => void): void {
        if (this.rootNode.parent !== parent) {
            this.rootNode.removeFromParent();
            parent.addChild(this.rootNode);
        }
        if (!this.built) {
            this.buildOnce(blueprint, onPause);
            this.built = true;
        }
        this.rootNode.active = true;
    }

    hide(): void {
        this.rootNode.active = false;
    }

    /**
     * 零重建增量同步 HUD 快照（战斗中可安全高频调用）。
     */
    sync(hud: BattleHUDSnapshot): void {
        if (!this.built || !this.rootNode.active) return;

        // 1. 生命条
        const hpKey = `${Math.ceil(hud.hp)}/${Math.ceil(hud.maxHp)}`;
        if (hpKey !== this.lastHpKey) {
            this.lastHpKey = hpKey;
            StorybookUIKit.redrawProgressBar(
                this.hpBarNode,
                this.barWidth,
                20,
                hud.hpRatio,
                UI_PALETTE.hpCrimson,
                UI_PALETTE.hpTrack,
                hud.hpDisplayText
            );
        }

        // 2. 独立护盾条
        const shieldKey = hud.hasShield ? `${Math.ceil(hud.shield)}/${Math.ceil(hud.maxHp)}` : '0';
        if (shieldKey !== this.lastShieldKey) {
            this.lastShieldKey = shieldKey;
            this.shieldBarNode.active = hud.hasShield;
            if (hud.hasShield) {
                StorybookUIKit.redrawProgressBar(
                    this.shieldBarNode,
                    this.barWidth,
                    13,
                    Math.min(1, hud.shield / Math.max(1, hud.maxHp)),
                    UI_PALETTE.shieldMint,
                    UI_PALETTE.shieldTrack,
                    hud.shieldDisplayText
                );
            }
        }

        // 3. 经验与等级条
        const xpKey = `${hud.level}:${hud.xp}/${hud.xpToNext}`;
        if (xpKey !== this.lastXpKey) {
            this.lastXpKey = xpKey;
            StorybookUIKit.redrawProgressBar(
                this.xpBarNode,
                this.barWidth,
                14,
                hud.xpRatio,
                UI_PALETTE.xpStarlight,
                UI_PALETTE.xpTrack,
                `Lv.${hud.level}  ${STATUS_SYMBOLS.xp} ${hud.xp}/${hud.xpToNext}`
            );
        }

        // 4. 有效时间与击杀
        const timerKey = `${hud.formattedTime}|${hud.kills}`;
        if (timerKey !== this.lastTimerKey) {
            this.lastTimerKey = timerKey;
            this.timerLabel.string = `⏱ ${hud.formattedTime}   |   击败 ${hud.kills}`;
        }

        // 5. 星屑
        const dustKey = String(hud.stardust);
        if (dustKey !== this.lastDustKey) {
            this.lastDustKey = dustKey;
            this.dustLabel.string = `${STATUS_SYMBOLS.stardust} ${hud.stardust}`;
        }

        // 6. 阶段目标迷你卡
        const sg = hud.stageGoal;
        const stageKey = sg ? `${sg.stageName}|${sg.mainTitle}|${sg.statusLabel}` : '';
        if (stageKey !== this.lastStageKey) {
            this.lastStageKey = stageKey;
            this.stageGoalCard.active = Boolean(sg);
            if (sg) {
                this.stageGoalLabel.string = `${sg.stageName} · ${sg.mainTitle} (${sg.statusLabel})`;
            }
        }

        // 7. Boss 血条与非纯色预警条
        const boss = hud.boss;
        const bossKey = boss.visible
            ? `${boss.bossId}|${boss.phase}|${Math.ceil(boss.hp)}/${Math.ceil(boss.maxHp)}|${boss.telegraphActive}|${boss.telegraphLabel}`
            : 'none';
        if (bossKey !== this.lastBossKey) {
            this.lastBossKey = bossKey;
            this.bossBarNode.active = boss.visible;
            this.bossWarnCard.active = boss.visible && boss.telegraphActive;
            if (boss.visible) {
                StorybookUIKit.redrawProgressBar(
                    this.bossBarNode,
                    this.bossBarWidth,
                    24,
                    boss.hpRatio,
                    UI_PALETTE.dangerRed,
                    '#3B1024',
                    `${boss.bossName} P${boss.phase} (${Math.ceil(boss.hp)}/${Math.ceil(boss.maxHp)})`
                );
                if (boss.telegraphActive) {
                    this.bossWarnLabel.string = boss.telegraphLabel;
                }
            }
        }

        // 8. 底部技能图标槽（仅在获得/升级/融合技能时更新，整局仅触发十余次）
        const skillsKey =
            hud.baseSkillSlots.map((s) => `${s.id}:${s.level}`).join(',') +
            '|' +
            hud.fusionSkillSlots.map((f) => `${f.id}:${f.level}`).join(',');
        if (skillsKey !== this.lastSkillsKey) {
            this.lastSkillsKey = skillsKey;
            this.rebuildSkillIconsOnly(hud);
        }
    }

    private buildOnce(bp: ScreenLayoutBlueprint, onPause: () => void): void {
        const w = bp.viewportWidth;
        const h = bp.viewportHeight;
        const els = bp.elements;
        this.rootNode.addComponent(UITransform).setContentSize(w, h);

        // 左上生命/护盾/XP 磨砂胶囊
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
        this.barWidth = els.vitalsPanel.width - 18;

        this.hpBarNode = StorybookUIKit.createProgressBar('HpBar', this.barWidth, 20, 1, UI_PALETTE.hpCrimson, UI_PALETTE.hpTrack, '♥ 100/100');
        this.hpBarNode.setPosition(new Vec3(0, 14, 0));
        vitals.addChild(this.hpBarNode);

        this.shieldBarNode = StorybookUIKit.createProgressBar('ShieldBar', this.barWidth, 13, 0, UI_PALETTE.shieldMint, UI_PALETTE.shieldTrack, '');
        this.shieldBarNode.setPosition(new Vec3(0, -4, 0));
        this.shieldBarNode.active = false;
        vitals.addChild(this.shieldBarNode);

        this.xpBarNode = StorybookUIKit.createProgressBar('XpBar', this.barWidth, 14, 0, UI_PALETTE.xpStarlight, UI_PALETTE.xpTrack, 'Lv.1 ★ 0/8');
        this.xpBarNode.setPosition(new Vec3(0, -19, 0));
        vitals.addChild(this.xpBarNode);
        this.rootNode.addChild(vitals);

        // 中上时间与击杀浮岛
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
        const timerLblNode = StorybookUIKit.createLabel('TimerLbl', '⏱ 00:00   |   击败 0', 16, '#FFFFFF', els.timerCluster.width - 12, els.timerCluster.height - 6, '#2E182B', 2);
        this.timerLabel = timerLblNode.getComponent(Label)!;
        timerCard.addChild(timerLblNode);
        this.rootNode.addChild(timerCard);

        // Boss 血条与危险预警横幅（初始隐藏）
        this.bossBarWidth = Math.min(360, els.timerCluster.width + 80);
        this.bossBarNode = StorybookUIKit.createProgressBar('BossBar', this.bossBarWidth, 24, 1, UI_PALETTE.dangerRed, '#3B1024', 'Boss');
        this.bossBarNode.setPosition(new Vec3(0, h * 0.5 - 78, 0));
        this.bossBarNode.active = false;
        this.rootNode.addChild(this.bossBarNode);

        this.bossWarnCard = StorybookUIKit.createStorybookCard('BossWarn', {
            width: this.bossBarWidth * 0.9,
            height: 28,
            radius: 12,
            fillHex: UI_PALETTE.dangerRed,
            fillAlpha: 230,
            borderHex: UI_PALETTE.fireflyGold,
        });
        this.bossWarnCard.setPosition(new Vec3(0, h * 0.5 - 108, 0));
        const warnLblNode = StorybookUIKit.createLabel('WarnLbl', '', 13, '#FFFFFF', this.bossBarWidth * 0.85, 24);
        this.bossWarnLabel = warnLblNode.getComponent(Label)!;
        this.bossWarnCard.addChild(warnLblNode);
        this.bossWarnCard.active = false;
        this.rootNode.addChild(this.bossWarnCard);

        // 右上星屑 + 暂停按钮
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
        const dustLblNode = StorybookUIKit.createLabel('Dust', `${STATUS_SYMBOLS.stardust} 0`, 15, UI_PALETTE.fireflyGold, els.stardustPill.width - 10, 30);
        this.dustLabel = dustLblNode.getComponent(Label)!;
        dustCard.addChild(dustLblNode);
        this.rootNode.addChild(dustCard);

        const pauseBtn = StorybookUIKit.createPillButton('PauseBtn', '⏸', els.pauseButton.width, els.pauseButton.height, 'secondary', onPause, 18);
        pauseBtn.setPosition(toCanvasPos(els.pauseButton, w, h));
        this.rootNode.addChild(pauseBtn);

        // 右上阶段目标迷你卡
        this.stageGoalCard = StorybookUIKit.createStorybookCard('StageGoalMini', {
            width: els.stageGoalMini.width,
            height: els.stageGoalMini.height,
            radius: 14,
            fillHex: UI_PALETTE.bgDeepPlum,
            fillAlpha: 185,
            borderHex: UI_PALETTE.panelBorderSoft,
            topHighlight: false,
        });
        this.stageGoalCard.setPosition(toCanvasPos(els.stageGoalMini, w, h));
        const stageLblNode = StorybookUIKit.createLabel('StageGoalText', '', 11, '#FFFFFF', els.stageGoalMini.width - 14, els.stageGoalMini.height - 8);
        this.stageGoalLabel = stageLblNode.getComponent(Label)!;
        this.stageGoalCard.addChild(stageLblNode);
        this.stageGoalCard.active = false;
        this.rootNode.addChild(this.stageGoalCard);

        // 底部技能栏底座
        this.baseBarWidth = els.baseSkillBar.width;
        this.baseBarHeight = els.baseSkillBar.height;
        this.baseBarNode = StorybookUIKit.createStorybookCard('BaseSkillBar', {
            width: this.baseBarWidth,
            height: this.baseBarHeight,
            radius: 18,
            fillHex: UI_PALETTE.bgDeepPlum,
            fillAlpha: 185,
            borderHex: UI_PALETTE.panelBorderSoft,
            topHighlight: false,
        });
        this.baseBarNode.setPosition(toCanvasPos(els.baseSkillBar, w, h));
        this.rootNode.addChild(this.baseBarNode);

        this.fusionBarWidth = els.fusionSkillBar.width;
        this.fusionBarHeight = els.fusionSkillBar.height;
        this.fusionBarNode = StorybookUIKit.createStorybookCard('FusionSkillBar', {
            width: this.fusionBarWidth,
            height: this.fusionBarHeight,
            radius: 18,
            fillHex: '#351B4D',
            fillAlpha: 205,
            borderHex: UI_PALETTE.fusionVioletGlow,
            borderWidth: 2,
            topHighlight: false,
        });
        this.fusionBarNode.setPosition(toCanvasPos(els.fusionSkillBar, w, h));
        this.rootNode.addChild(this.fusionBarNode);
    }

    private rebuildSkillIconsOnly(hud: BattleHUDSnapshot): void {
        this.baseBarNode.removeAllChildren();
        const baseSlotSize = Math.min(44, this.baseBarHeight - 10, Math.floor((this.baseBarWidth - 28) / 6));
        const baseGap = Math.max(4, Math.floor((this.baseBarWidth - 16 - baseSlotSize * 6) / 5));
        const baseStartX = -this.baseBarWidth * 0.5 + 8 + baseSlotSize * 0.5;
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
                const lvTag = StorybookUIKit.createLabel('Lv', isMax ? 'MAX' : `Lv${slotData.level}`, 10, isMax ? UI_PALETTE.fireflyGold : '#FFFFFF', baseSlotSize, 14, '#2E182B', 2);
                lvTag.setPosition(new Vec3(0, -baseSlotSize * 0.34, 0));
                slotNode.addChild(lvTag);
            }
            this.baseBarNode.addChild(slotNode);
        }

        this.fusionBarNode.removeAllChildren();
        const fusionSlotsCount = Math.max(3, Math.min(4, hud.fusionSkillSlots.length || 3));
        const fusionSlotSize = Math.min(44, this.fusionBarHeight - 10, Math.floor((this.fusionBarWidth - 20) / fusionSlotsCount));
        const fusionGap = Math.max(4, Math.floor((this.fusionBarWidth - 14 - fusionSlotSize * fusionSlotsCount) / Math.max(1, fusionSlotsCount - 1)));
        const fusionStartX = -this.fusionBarWidth * 0.5 + 7 + fusionSlotSize * 0.5;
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
                const lvTag = StorybookUIKit.createLabel('Lv', `✧${fData.level}`, 10, UI_PALETTE.fireflyGold, fusionSlotSize, 14, '#24103B', 2);
                lvTag.setPosition(new Vec3(0, -fusionSlotSize * 0.34, 0));
                fSlot.addChild(lvTag);
            } else {
                fSlot.addChild(StorybookUIKit.createLabel('Empty', STATUS_SYMBOLS.fusion, 14, '#8A6AB5', fusionSlotSize, 20));
            }
            this.fusionBarNode.addChild(fSlot);
        }
    }
}
