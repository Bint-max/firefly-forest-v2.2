import { EventBus } from "../../framework/EventBus";
import { SeededRandom } from "../../framework/SeededRandom";
import { DomainEvent } from "../../framework/types";
import { DailyTaskConfig } from "../../framework/config/ConfigLoader";
import { SaveService } from "../save/SaveService";

export interface DailyTaskRuntimeState {
    taskId: string;
    progress: number;
    claimed: boolean;
    completed: boolean;
}

export interface DailyTaskResult {
    success: boolean;
    crystalsAwarded?: number;
    error?: string;
}

/**
 * 每日任务控制器。
 * - 根据日期刷新 3 条任务。
 * - 事件驱动进度（击杀、阶段完成、融合、Boss 等）。
 * - 领取奖励幂等，写入存档。
 * - 服务端未接入时使用本地日期，并在逻辑中标记为临时方案。
 */
export class DailyTaskController {
    private taskMap = new Map<string, DailyTaskConfig>();
    private runtime: Map<string, DailyTaskRuntimeState> = new Map();
    private claimingTaskIds = new Set<string>();
    private unsubscribe: (() => void) | null = null;
    private currentDate = "";

    constructor(
        private readonly save: SaveService,
        private readonly bus: EventBus,
        private readonly rng: SeededRandom,
        tasks: DailyTaskConfig[]
    ) {
        for (const t of tasks) {
            if (t.enabled) this.taskMap.set(t.id, t);
        }
    }

    /**
     * 初始化并刷新任务。
     * @param dateString 日期字符串（服务端日期优先；本地日期为临时方案）
     */
    init(dateString: string): void {
        this.currentDate = dateString;
        this.bindEvents();
        this.refreshIfNeeded(dateString);
    }

    /**
     * 重置运行时状态。
     */
    reset(): void {
        this.runtime.clear();
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 获取当前任务列表（含进度）。
     */
    getTasks(): DailyTaskRuntimeState[] {
        const saved = this.getDailySave();
        const result: DailyTaskRuntimeState[] = [];
        for (const taskId of this.runtime.keys()) {
            const runtime = this.runtime.get(taskId)!;
            const savedProgress = saved?.tasks[taskId]?.progress ?? 0;
            const savedClaimed = saved?.tasks[taskId]?.claimed ?? false;
            const cfg = this.taskMap.get(taskId)!;
            const progress = Math.max(runtime.progress, savedProgress);
            const completed = progress >= cfg.targetValue;
            result.push({ taskId, progress, claimed: savedClaimed, completed });
        }
        return result;
    }

    /**
     * 手动添加任务进度。
     */
    addProgress(type: DailyTaskConfig["type"], amount = 1, taskId?: string): void {
        for (const [id, cfg] of this.taskMap.entries()) {
            if (taskId && id !== taskId) continue;
            if (cfg.type !== type) continue;
            const rt = this.runtime.get(id);
            if (!rt) continue;
            rt.progress = Math.min(cfg.targetValue, rt.progress + amount);
            if (rt.progress >= cfg.targetValue) {
                rt.completed = true;
            }
        }
        this.persistProgress();
    }

    /**
     * 领取任务奖励（并发安全、写入统一的 daily.tasks 路径）。
     */
    async claim(taskId: string): Promise<DailyTaskResult> {
        const cfg = this.taskMap.get(taskId);
        if (!cfg) return { success: false, error: "task not found" };
        if (this.claimingTaskIds.has(taskId)) {
            return { success: true, crystalsAwarded: 0 };
        }

        const tasks = this.getTasks();
        const task = tasks.find((t) => t.taskId === taskId);
        if (!task || !task.completed) return { success: false, error: "task not completed" };
        if (task.claimed) return { success: true, crystalsAwarded: 0 };

        this.claimingTaskIds.add(taskId);
        const rt = this.runtime.get(taskId);
        const prevClaimed = rt?.claimed ?? false;

        try {
            if (rt) {
                rt.claimed = true;
            }
            const savedDaily = this.getDailySave();
            const mergedTasks: Record<string, { progress: number; claimed: boolean }> = { ...savedDaily.tasks };
            for (const [id, state] of this.runtime.entries()) {
                mergedTasks[id] = {
                    progress: Math.max(state.progress, mergedTasks[id]?.progress ?? 0),
                    claimed: id === taskId ? true : (state.claimed || mergedTasks[id]?.claimed || false),
                };
            }
            mergedTasks[taskId] = { progress: task.progress, claimed: true };

            const data = this.save.getData();
            const nextCrystals = Math.max(0, data.progression.fireflyCrystals + 5);
            await this.save.update({
                progression: { fireflyCrystals: nextCrystals },
                tasks: {
                    daily: {
                        date: this.currentDate || savedDaily.date,
                        tasks: mergedTasks,
                    },
                },
            });

            return { success: true, crystalsAwarded: 5 };
        } catch (err) {
            if (rt) {
                rt.claimed = prevClaimed;
            }
            return { success: false, error: err instanceof Error ? err.message : "claim persist failed" };
        } finally {
            this.claimingTaskIds.delete(taskId);
        }
    }

    /**
     * 强制刷新任务（例如日期变化时）。
     */
    refresh(dateString: string): void {
        this.currentDate = dateString;
        this.runtime.clear();
        const candidates = Array.from(this.taskMap.values());
        const selected: DailyTaskConfig[] = [];
        const pool = candidates.slice();
        while (selected.length < 3 && pool.length > 0) {
            const weights = pool.map((t) => t.weight);
            const pick = this.rng.pickWeighted(pool, weights);
            const idx = pool.indexOf(pick);
            selected.push(pick);
            pool.splice(idx, 1);
        }
        for (const t of selected) {
            this.runtime.set(t.id, { taskId: t.id, progress: 0, claimed: false, completed: false });
        }
        this.persistProgress();
    }

    private refreshIfNeeded(dateString: string): void {
        const saved = this.getDailySave();
        const savedDate = saved.date;
        const savedEntries = Object.entries(saved.tasks).filter(([id]) => this.taskMap.has(id));
        if (savedDate !== dateString || savedEntries.length === 0) {
            this.refresh(dateString);
        } else {
            // 恢复今日已保存的任务与进度
            this.runtime.clear();
            for (const [id, state] of savedEntries) {
                const cfg = this.taskMap.get(id)!;
                this.runtime.set(id, {
                    taskId: id,
                    progress: state.progress,
                    claimed: state.claimed,
                    completed: state.progress >= cfg.targetValue,
                });
            }
        }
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
            case "stage_goal_complete":
                this.addProgress("stage_complete", 1);
                break;
            case "fusion_created":
                this.addProgress("fusion_create", 1);
                break;
            case "boss_completed":
                this.addProgress("boss_kill", 1);
                break;
            case "stardust_collected": {
                const payload = event.payload as { amount?: number } | undefined;
                this.addProgress("collect_stardust", payload?.amount ?? 1);
                break;
            }
            case "player_survived_time": {
                const payload = event.payload as { seconds?: number } | undefined;
                this.addProgress("survive_time", payload?.seconds ?? 0);
                break;
            }
        }
    }

    private persistProgress(): void {
        const tasks: Record<string, { progress: number; claimed: boolean }> = {};
        for (const [id, rt] of this.runtime.entries()) {
            tasks[id] = { progress: rt.progress, claimed: rt.claimed };
        }
        const daily: Record<string, unknown> = { date: this.currentDate, tasks };
        this.save.update({ tasks: { daily } }).catch((err) => console.error("[DailyTaskController] persist failed:", err));
    }

    private getDailySave(): { date: string; tasks: Record<string, { progress: number; claimed: boolean }> } {
        const raw = this.save.getData().tasks.daily as Record<string, unknown> | undefined;
        const date = typeof raw?.date === "string" ? raw.date : "";
        const tasks: Record<string, { progress: number; claimed: boolean }> = {};
        const taskRaw = raw?.tasks as Record<string, { progress: number; claimed: boolean }> | undefined;
        if (taskRaw) {
            for (const [id, state] of Object.entries(taskRaw)) {
                if (state && typeof state.progress === "number" && typeof state.claimed === "boolean") {
                    tasks[id] = state;
                }
            }
        }
        return { date, tasks };
    }
}
