import { STATUS_SYMBOLS } from './UITheme';

export interface HUDSkillSlot {
    id: string;
    name: string;
    level: number;
    maxLevel: number;
    isFusion: boolean;
    iconPath?: string;
}

export interface HUDStageGoalView {
    stageIndex: number;
    stageName: string;
    mainTitle: string;
    progress: number;
    target: number;
    ratio: number;
    status: 'active' | 'completed' | 'expired' | 'cancelled';
    statusLabel: string;
    optionalTitle?: string;
    optionalProgress?: number;
    optionalTarget?: number;
    optionalCollapsed: boolean;
}

export interface HUDBossBannerView {
    visible: boolean;
    bossId: string;
    bossName: string;
    hp: number;
    maxHp: number;
    hpRatio: number;
    phase: number;
    telegraphActive: boolean;
    /** 非纯色双重编码预警文案，例如 "⚠ 危险预警：陨星冲击" */
    telegraphLabel: string;
    telegraphShape: 'circle' | 'line' | 'ring' | 'none';
}

export interface BattleHUDSnapshot {
    // 玩家生存状态
    hp: number;
    maxHp: number;
    hpRatio: number;
    lowHpAlert: boolean;
    shield: number;
    hasShield: boolean;
    hpDisplayText: string;
    shieldDisplayText: string;

    // 等级与经验
    level: number;
    xp: number;
    xpToNext: number;
    xpRatio: number;

    // 有效时间与战绩
    effectiveTimeMs: number;
    formattedTime: string;
    kills: number;
    stardust: number;
    threatLevel: number;

    // 阶段目标（收敛小组件）
    stageGoal: HUDStageGoalView | null;

    // Boss 叠层（UI-BOSS）
    boss: HUDBossBannerView;

    // 技能栏分区（基础 6 槽与融合独立栏位）
    baseSkillSlots: HUDSkillSlot[];
    fusionSkillSlots: HUDSkillSlot[];
    maxBaseSlots: number;

    // 节流提示气泡（例如合并后的 XP / 阶段完成短提示）
    activeToast: { text: string; tone: 'info' | 'success' | 'warning' } | null;
}

/**
 * 格式化有效生存时间为 MM:SS（仅使用 RunClock 有效时间，绝不使用墙钟）。
 */
export function formatEffectiveTime(effectiveTimeMs: number): string {
    const totalSec = Math.max(0, Math.floor(effectiveTimeMs / 1000));
    const minutes = Math.floor(totalSec / 60);
    const seconds = totalSec % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * V2.2 重新设计的战斗 HUD 视图模型（UI-RUN + UI-BOSS）。
 * - 生命与护盾分离表达，配备符号+数值双重编码。
 * - 阶段目标默认紧凑展示，可选目标可折叠/展开。
 * - 基础技能 6 槽与融合技能独立栏位分区展示。
 * - Boss 血条与危险预警包含形状/符号/文本三重识别。
 */
export class BattleHUDModel {
    private hp = 100;
    private maxHp = 100;
    private shield = 0;
    private level = 1;
    private xp = 0;
    private xpToNext = 8;
    private effectiveTimeMs = 0;
    private kills = 0;
    private stardust = 0;
    private threatLevel = 1;
    private stageGoal: HUDStageGoalView | null = null;
    private optionalCollapsed = true;
    private boss: HUDBossBannerView = {
        visible: false,
        bossId: '',
        bossName: '',
        hp: 0,
        maxHp: 1,
        hpRatio: 0,
        phase: 1,
        telegraphActive: false,
        telegraphLabel: '',
        telegraphShape: 'none',
    };
    private baseSkillSlots: HUDSkillSlot[] = [];
    private fusionSkillSlots: HUDSkillSlot[] = [];
    private activeToast: { text: string; tone: 'info' | 'success' | 'warning'; expiresAtMs: number } | null = null;

    reset(): void {
        this.hp = 100;
        this.maxHp = 100;
        this.shield = 0;
        this.level = 1;
        this.xp = 0;
        this.xpToNext = 8;
        this.effectiveTimeMs = 0;
        this.kills = 0;
        this.stardust = 0;
        this.threatLevel = 1;
        this.stageGoal = null;
        this.optionalCollapsed = true;
        this.boss = {
            visible: false,
            bossId: '',
            bossName: '',
            hp: 0,
            maxHp: 1,
            hpRatio: 0,
            phase: 1,
            telegraphActive: false,
            telegraphLabel: '',
            telegraphShape: 'none',
        };
        this.baseSkillSlots = [];
        this.fusionSkillSlots = [];
        this.activeToast = null;
    }

    updateVitals(hp: number, maxHp: number, shield: number): void {
        this.maxHp = Math.max(1, maxHp);
        this.hp = Math.max(0, Math.min(this.maxHp, hp));
        this.shield = Math.max(0, shield);
    }

    updateProgress(level: number, xp: number, xpToNext: number): void {
        this.level = Math.max(1, level);
        this.xp = Math.max(0, xp);
        this.xpToNext = Math.max(1, xpToNext);
    }

    updateRunStats(effectiveTimeMs: number, kills: number, stardust: number, threatLevel = 1): void {
        this.effectiveTimeMs = Math.max(0, effectiveTimeMs);
        this.kills = Math.max(0, kills);
        this.stardust = Math.max(0, stardust);
        this.threatLevel = Math.max(1, threatLevel);
        if (this.activeToast && this.effectiveTimeMs >= this.activeToast.expiresAtMs) {
            this.activeToast = null;
        }
    }

    updateStageGoal(goal: Omit<HUDStageGoalView, 'ratio' | 'statusLabel' | 'optionalCollapsed'> | null): void {
        if (!goal) {
            this.stageGoal = null;
            return;
        }
        const target = Math.max(1, goal.target);
        const progress = Math.max(0, Math.min(target, goal.progress));
        const statusLabel =
            goal.status === 'completed'
                ? `${STATUS_SYMBOLS.completed} 目标达成`
                : goal.status === 'expired'
                ? '阶段结束/未完成'
                : goal.status === 'cancelled'
                ? '目标已取消'
                : `${progress}/${target}`;

        this.stageGoal = {
            ...goal,
            progress,
            target,
            ratio: progress / target,
            statusLabel,
            optionalCollapsed: this.optionalCollapsed,
        };
    }

    toggleOptionalGoalFold(): boolean {
        this.optionalCollapsed = !this.optionalCollapsed;
        if (this.stageGoal) {
            this.stageGoal = { ...this.stageGoal, optionalCollapsed: this.optionalCollapsed };
        }
        return this.optionalCollapsed;
    }

    updateBoss(input: {
        visible: boolean;
        bossId?: string;
        bossName?: string;
        hp?: number;
        maxHp?: number;
        phase?: number;
        telegraphActive?: boolean;
        telegraphSkillName?: string;
        telegraphShape?: 'circle' | 'line' | 'ring' | 'none';
    }): void {
        if (!input.visible) {
            this.boss = {
                visible: false,
                bossId: '',
                bossName: '',
                hp: 0,
                maxHp: 1,
                hpRatio: 0,
                phase: 1,
                telegraphActive: false,
                telegraphLabel: '',
                telegraphShape: 'none',
            };
            return;
        }
        const maxHp = Math.max(1, input.maxHp ?? this.boss.maxHp);
        const hp = Math.max(0, Math.min(maxHp, input.hp ?? this.boss.hp));
        const telegraphActive = Boolean(input.telegraphActive);
        const telegraphLabel = telegraphActive
            ? `${STATUS_SYMBOLS.danger} 危险预警：${input.telegraphSkillName ?? '强力攻击'}`
            : '';

        this.boss = {
            visible: true,
            bossId: input.bossId ?? this.boss.bossId,
            bossName: input.bossName ?? this.boss.bossName,
            hp,
            maxHp,
            hpRatio: hp / maxHp,
            phase: input.phase ?? this.boss.phase,
            telegraphActive,
            telegraphLabel,
            telegraphShape: telegraphActive ? (input.telegraphShape ?? 'circle') : 'none',
        };
    }

    updateSkillSlots(baseSkills: HUDSkillSlot[], fusionSkills: HUDSkillSlot[]): void {
        this.baseSkillSlots = baseSkills.slice(0, 6).map((s) => ({ ...s, isFusion: false }));
        this.fusionSkillSlots = fusionSkills.map((s) => ({ ...s, isFusion: true }));
    }

    showToast(text: string, tone: 'info' | 'success' | 'warning', durationMs = 2500): void {
        this.activeToast = {
            text,
            tone,
            expiresAtMs: this.effectiveTimeMs + Math.max(500, durationMs),
        };
    }

    getSnapshot(): BattleHUDSnapshot {
        const hpRatio = this.hp / this.maxHp;
        return {
            hp: this.hp,
            maxHp: this.maxHp,
            hpRatio,
            lowHpAlert: hpRatio <= 0.25 && this.hp > 0,
            shield: this.shield,
            hasShield: this.shield > 0,
            hpDisplayText: `${STATUS_SYMBOLS.hp} ${Math.ceil(this.hp)}/${Math.ceil(this.maxHp)}`,
            shieldDisplayText: this.shield > 0 ? `${STATUS_SYMBOLS.shield} ${Math.ceil(this.shield)}` : '',
            level: this.level,
            xp: this.xp,
            xpToNext: this.xpToNext,
            xpRatio: Math.min(1, this.xp / this.xpToNext),
            effectiveTimeMs: this.effectiveTimeMs,
            formattedTime: formatEffectiveTime(this.effectiveTimeMs),
            kills: this.kills,
            stardust: this.stardust,
            threatLevel: this.threatLevel,
            stageGoal: this.stageGoal ? { ...this.stageGoal } : null,
            boss: { ...this.boss },
            baseSkillSlots: this.baseSkillSlots.map((s) => ({ ...s })),
            fusionSkillSlots: this.fusionSkillSlots.map((s) => ({ ...s })),
            maxBaseSlots: 6,
            activeToast: this.activeToast
                ? { text: this.activeToast.text, tone: this.activeToast.tone }
                : null,
        };
    }
}
