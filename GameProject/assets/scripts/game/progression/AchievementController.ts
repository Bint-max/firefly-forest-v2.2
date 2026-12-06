import { EventBus } from "../../framework/EventBus";
import { DomainEvent } from "../../framework/types";
import { AchievementConfig } from "../../framework/config/ConfigLoader";
import { SaveService } from "../save/SaveService";

export interface AchievementRuntimeState {
    achievementId: string;
    progress: number;
    claimed: boolean;
    completed: boolean;
}

export interface AchievementResult {
    success: boolean;
    crystalsAwarded?: number;
    error?: string;
}

/**
 * 成就控制器。
 * - 跨局累计进度。
 * - 事件驱动：生存时长、击杀、技能解锁、融合、Boss 击败、阶段完成、难度生存。
 * - 奖励只领取一次。
 */
export class AchievementController {
    private achievementMap = new Map<string, AchievementConfig>();
    private claimingIds = new Set<string>();
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly save: SaveService,
        private readonly bus: EventBus,
        achievements: AchievementConfig[]
    ) {
        for (const a of achievements) {
            if (a.enabled) this.achievementMap.set(a.id, a);
        }
    }

    /**
     * 初始化并开始监听事件。
     */
    init(): void {
        this.bindEvents();
    }

    /**
     * 重置运行时监听。
     */
    reset(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 获取所有成就状态。
     */
    getAchievements(): AchievementRuntimeState[] {
        const saved = this.save.getData().tasks.achievements as Record<string, { progress: number; claimed: boolean }> | undefined;
        const result: AchievementRuntimeState[] = [];
        for (const [id, cfg] of this.achievementMap.entries()) {
            const progress = saved?.[id]?.progress ?? 0;
            const claimed = saved?.[id]?.claimed ?? false;
            result.push({ achievementId: id, progress, claimed, completed: progress >= cfg.targetValue });
        }
        return result;
    }

    /**
     * 手动添加成就进度。
     */
    async addProgress(type: AchievementConfig["type"], amount = 1, detail?: { difficulty?: string; skillId?: string }): Promise<void> {
        const saved = this.save.getData().tasks.achievements as Record<string, { progress: number; claimed: boolean }>;
        let changed = false;
        for (const [id, cfg] of this.achievementMap.entries()) {
            if (cfg.type !== type) continue;
            if (type === "difficulty_survive" && detail?.difficulty && !id.includes(detail.difficulty)) continue;
            const current = saved[id]?.progress ?? 0;
            const next = Math.min(cfg.targetValue, current + amount);
            if (next !== current) {
                saved[id] = { progress: next, claimed: saved[id]?.claimed ?? false };
                changed = true;
            }
        }
        if (changed) {
            await this.save.update({ tasks: { achievements: saved } });
        }
    }

    /**
     * 领取成就奖励（并发安全、原子更新结晶与领取状态）。
     */
    async claim(achievementId: string): Promise<AchievementResult> {
        const cfg = this.achievementMap.get(achievementId);
        if (!cfg) return { success: false, error: "achievement not found" };
        if (this.claimingIds.has(achievementId)) {
            return { success: true, crystalsAwarded: 0 };
        }

        const data = this.save.getData();
        const saved = data.tasks.achievements as Record<string, { progress: number; claimed: boolean }>;
        const state = saved[achievementId];
        if (!state || state.progress < cfg.targetValue) return { success: false, error: "achievement not completed" };
        if (state.claimed) return { success: true, crystalsAwarded: 0 };

        this.claimingIds.add(achievementId);
        try {
            saved[achievementId] = { progress: state.progress, claimed: true };
            const nextCrystals = Math.max(0, data.progression.fireflyCrystals + 10);
            await this.save.update({
                progression: { fireflyCrystals: nextCrystals },
                tasks: { achievements: saved },
            });
            return { success: true, crystalsAwarded: 10 };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : "claim persist failed" };
        } finally {
            this.claimingIds.delete(achievementId);
        }
    }

    /**
     * 标记某个 Boss/技能/融合已解锁（由 BestiaryController 或外部调用）。
     */
    async unlockCount(type: "skill_unlock" | "fusion_count" | "boss_kill", count = 1): Promise<void> {
        await this.addProgress(type, count);
    }

    private bindEvents(): void {
        const handler = (event: DomainEvent) => this.handleEvent(event);
        this.unsubscribe = this.bus.on("*", handler);
    }

    private handleEvent(event: DomainEvent): void {
        switch (event.type) {
            case "enemy_killed":
                this.addProgress("kill_count", 1);
                break;
            case "skill_unlocked": {
                const payload = event.payload as { skillId?: string } | undefined;
                this.addProgress("skill_unlock", 1, payload);
                break;
            }
            case "fusion_created":
                this.addProgress("fusion_count", 1);
                break;
            case "boss_completed":
                this.addProgress("boss_kill", 1);
                break;
            case "stage_goal_complete":
                this.addProgress("stage_count", 1);
                break;
            case "player_survived_time": {
                const payload = event.payload as { seconds?: number; difficulty?: string } | undefined;
                if (payload?.seconds) {
                    this.addProgress("survive_time", payload.seconds);
                    if (payload.difficulty) {
                        this.addProgress("difficulty_survive", payload.seconds, { difficulty: payload.difficulty });
                    }
                }
                break;
            }
        }
    }
}
