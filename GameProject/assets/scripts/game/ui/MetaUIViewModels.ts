import { AchievementConfig, BlessingConfig, DailyTaskConfig, DifficultyEntry } from '../../framework/config/ConfigLoader';
import { AchievementController } from '../progression/AchievementController';
import { BlessingController } from '../progression/BlessingController';
import { DailyTaskController } from '../progression/DailyTaskController';
import { SaveData, SaveService, SaveSettings } from '../save/SaveService';
import { STATUS_SYMBOLS } from './UITheme';

/**
 * UI-HOME：首页摘要视图
 */
export interface HomeSummaryView {
    fireflyCrystals: number;
    bestTimeSeconds: number;
    bestKills: number;
    totalRuns: number;
    hasClaimableTasks: boolean;
    claimableCount: number;
    unlockedSkillsCount: number;
    unlockedFusionsCount: number;
    unlockedBossesCount: number;
    leaderboardEnabled: boolean;
}

/**
 * UI-DIFF：难度卡片视图（直接消费 difficulty_config，不维护第二套倍率）
 */
export interface DifficultyCardView {
    id: string;
    name: string;
    summary: string;
    selected: boolean;
    enemyHpMultiplier: number;
    enemyDamageMultiplier: number;
    spawnRateMultiplier: number;
}

/**
 * UI-GROWTH：森林祝福分支卡片视图
 */
export interface BlessingBranchView {
    id: string;
    name: string;
    description: string;
    currentLevel: number;
    maxLevel: number;
    isMaxLevel: boolean;
    nextCost: number | null;
    canBuy: boolean;
    buttonLabel: string;
}

/**
 * UI-TASK：每日任务 / 成就条视图
 */
export interface TaskEntryView {
    id: string;
    title: string;
    progress: number;
    target: number;
    ratio: number;
    rewardCrystals: number;
    status: 'in_progress' | 'claimable' | 'claimed';
    buttonLabel: string;
    claimEnabled: boolean;
}

/**
 * UI-DEX：图鉴条目视图（绝不因打开页面而解锁）
 */
export interface BestiaryEntryView {
    id: string;
    category: 'skill' | 'fusion' | 'boss';
    unlocked: boolean;
    displayName: string;
    description: string;
    unlockHint: string;
}

/**
 * 局外 UI 统一视图模型（覆盖 UI-HOME / UI-DIFF / UI-GROWTH / UI-TASK / UI-DEX / UI-SETTING）。
 */
export class MetaUIViewModel {
    private selectedDifficultyId: string;

    constructor(
        private readonly save: SaveService,
        private readonly difficulties: DifficultyEntry[],
        private readonly blessings: BlessingConfig[],
        private readonly dailyTasks: DailyTaskConfig[],
        private readonly achievements: AchievementConfig[],
        private readonly blessingController: BlessingController,
        private readonly dailyTaskController: DailyTaskController,
        private readonly achievementController: AchievementController,
        private readonly leaderboardEnabled = false
    ) {
        this.selectedDifficultyId = difficulties[0]?.id ?? 'easy';
    }

    /**
     * UI-HOME 首页数据快照
     */
    getHomeSummary(): HomeSummaryView {
        const data: SaveData = this.save.getData();
        const dailyClaimable = this.dailyTaskController
            .getTasks()
            .filter((t) => t.completed && !t.claimed).length;
        const achClaimable = this.achievementController
            .getAchievements()
            .filter((a) => a.completed && !a.claimed).length;
        const claimableCount = dailyClaimable + achClaimable;

        return {
            fireflyCrystals: data.progression.fireflyCrystals,
            bestTimeSeconds: data.records.bestTime,
            bestKills: data.records.bestKills,
            totalRuns: data.records.totalRuns,
            hasClaimableTasks: claimableCount > 0,
            claimableCount,
            unlockedSkillsCount: data.progression.unlockedSkills.length,
            unlockedFusionsCount: data.progression.unlockedFusions.length,
            unlockedBossesCount: data.progression.unlockedBosses.length,
            leaderboardEnabled: this.leaderboardEnabled,
        };
    }

    /**
     * UI-DIFF 难度选择列表
     */
    getDifficultyCards(): DifficultyCardView[] {
        return this.difficulties.map((d) => ({
            id: d.id,
            name: d.name,
            summary: this.buildDifficultySummary(d),
            selected: d.id === this.selectedDifficultyId,
            enemyHpMultiplier: d.enemyHpMultiplier,
            enemyDamageMultiplier: d.enemyDamageMultiplier,
            spawnRateMultiplier: d.spawnRateMultiplier,
        }));
    }

    selectDifficulty(difficultyId: string): boolean {
        if (!this.difficulties.some((d) => d.id === difficultyId)) return false;
        this.selectedDifficultyId = difficultyId;
        return true;
    }

    getSelectedDifficultyId(): string {
        return this.selectedDifficultyId;
    }

    /**
     * UI-GROWTH 森林祝福 6 分支列表
     */
    getBlessingBranches(): BlessingBranchView[] {
        return this.blessings
            .filter((b) => b.enabled)
            .map((b) => {
                const currentLevel = this.blessingController.getLevel(b.id);
                const isMaxLevel = currentLevel >= b.maxLevel;
                const check = this.blessingController.canBuy(b.id);
                const nextCost = isMaxLevel ? null : (b.levels[currentLevel]?.cost ?? null);
                const buttonLabel = isMaxLevel
                    ? STATUS_SYMBOLS.maxLevel
                    : check.ok
                    ? `${STATUS_SYMBOLS.crystal} ${nextCost}`
                    : '结晶不足';

                return {
                    id: b.id,
                    name: b.title,
                    description: b.description,
                    currentLevel,
                    maxLevel: b.maxLevel,
                    isMaxLevel,
                    nextCost,
                    canBuy: check.ok,
                    buttonLabel,
                };
            });
    }

    async buyBlessing(blessingId: string) {
        return this.blessingController.buy(blessingId);
    }

    /**
     * UI-TASK 每日任务与成就列表
     */
    getDailyTaskEntries(): TaskEntryView[] {
        const cfgMap = new Map(this.dailyTasks.map((t) => [t.id, t]));
        return this.dailyTaskController.getTasks().map((state) => {
            const cfg = cfgMap.get(state.taskId);
            const target = Math.max(1, cfg?.targetValue ?? 1);
            const status: TaskEntryView['status'] = state.claimed
                ? 'claimed'
                : state.completed
                ? 'claimable'
                : 'in_progress';
            return {
                id: state.taskId,
                title: cfg?.title || cfg?.description || state.taskId,
                progress: state.progress,
                target,
                ratio: Math.min(1, state.progress / target),
                rewardCrystals: 5,
                status,
                buttonLabel:
                    status === 'claimed'
                        ? `${STATUS_SYMBOLS.completed} 已领取`
                        : status === 'claimable'
                        ? `领取 ${STATUS_SYMBOLS.crystal}5`
                        : `${state.progress}/${target}`,
                claimEnabled: status === 'claimable',
            };
        });
    }

    getAchievementEntries(): TaskEntryView[] {
        const cfgMap = new Map(this.achievements.map((a) => [a.id, a]));
        return this.achievementController.getAchievements().map((state) => {
            const cfg = cfgMap.get(state.achievementId);
            const target = Math.max(1, cfg?.targetValue ?? 1);
            const status: TaskEntryView['status'] = state.claimed
                ? 'claimed'
                : state.completed
                ? 'claimable'
                : 'in_progress';
            return {
                id: state.achievementId,
                title: cfg?.title ?? state.achievementId,
                progress: state.progress,
                target,
                ratio: Math.min(1, state.progress / target),
                rewardCrystals: 10,
                status,
                buttonLabel:
                    status === 'claimed'
                        ? `${STATUS_SYMBOLS.completed} 已领取`
                        : status === 'claimable'
                        ? `领取 ${STATUS_SYMBOLS.crystal}10`
                        : `${state.progress}/${target}`,
                claimEnabled: status === 'claimable',
            };
        });
    }

    async claimDailyTask(taskId: string) {
        return this.dailyTaskController.claim(taskId);
    }

    async claimAchievement(achievementId: string) {
        return this.achievementController.claim(achievementId);
    }

    /**
     * UI-DEX 图鉴列表（严格按存档已解锁数据展示，未解锁显示剪影与解锁条件）
     */
    getBestiaryEntries(
        catalog: Array<{ id: string; category: 'skill' | 'fusion' | 'boss'; name: string; description: string; unlockHint: string }>
    ): BestiaryEntryView[] {
        const progression = this.save.getData().progression;
        const unlockedSets = {
            skill: new Set(progression.unlockedSkills),
            fusion: new Set(progression.unlockedFusions),
            boss: new Set(progression.unlockedBosses),
        };
        return catalog.map((item) => {
            const unlocked = unlockedSets[item.category].has(item.id);
            return {
                id: item.id,
                category: item.category,
                unlocked,
                displayName: unlocked ? item.name : `${STATUS_SYMBOLS.locked} 未解锁`,
                description: unlocked ? item.description : '完成解锁条件后可查看详情',
                unlockHint: item.unlockHint,
            };
        });
    }

    /**
     * UI-SETTING 设置读取与更新
     */
    getSettings(): SaveSettings {
        return this.save.getData().settings;
    }

    async updateSettings(partial: Partial<SaveSettings>): Promise<SaveSettings> {
        await this.save.update({ settings: partial });
        return this.save.getData().settings;
    }

    private buildDifficultySummary(d: DifficultyEntry): string {
        if (d.id === 'simple') return '轻松节奏 · 适合熟悉技能融合与探索软糖森林';
        if (d.id === 'hard') return '高密弹幕 · 敌群提速与强化 Boss 机制来袭';
        if (d.id === 'hell') return '极限生存 · 高压刷怪与高频 Boss 组合挑战';
        return `敌血×${d.enemyHpMultiplier} / 伤害×${d.enemyDamageMultiplier} / 刷怪×${d.spawnRateMultiplier}`;
    }
}
