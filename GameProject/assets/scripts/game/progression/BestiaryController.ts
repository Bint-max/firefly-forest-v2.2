import { EventBus } from "../../framework/EventBus";
import { DomainEvent } from "../../framework/types";
import { BestiaryConfig } from "../../framework/config/ConfigLoader";
import { SaveService } from "../save/SaveService";

export interface BestiaryUnlockResult {
    success: boolean;
    alreadyUnlocked: boolean;
    entryId?: string;
}

/**
 * 图鉴控制器。
 * - 记录技能、融合、Boss、敌人的首次获得/击败。
 * - 事件驱动解锁。
 * - 解锁记录跨局保留。
 */
export class BestiaryController {
    private entryMap = new Map<string, BestiaryConfig>();
    private unsubscribe: (() => void) | null = null;

    constructor(
        private readonly save: SaveService,
        private readonly bus: EventBus,
        entries: BestiaryConfig[]
    ) {
        for (const e of entries) {
            if (e.enabled) this.entryMap.set(e.id, e);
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
     * 判断图鉴条目是否已解锁。
     */
    isUnlocked(entryId: string): boolean {
        const data = this.save.getData();
        if (data.progression.unlockedSkills.includes(entryId)) return true;
        if (data.progression.unlockedFusions.includes(entryId)) return true;
        if (data.progression.unlockedBosses.includes(entryId)) return true;
        return false;
    }

    /**
     * 解锁指定条目。
     */
    async unlock(entryId: string): Promise<BestiaryUnlockResult> {
        const entry = this.entryMap.get(entryId);
        if (!entry) return { success: false, alreadyUnlocked: false };

        const data = this.save.getData();
        let list: string[];
        if (entry.category === "skill") list = data.progression.unlockedSkills;
        else if (entry.category === "fusion") list = data.progression.unlockedFusions;
        else if (entry.category === "boss") list = data.progression.unlockedBosses;
        else list = data.progression.unlockedBosses; // enemy 暂用 boss 列表兜底

        if (list.includes(entryId)) return { success: true, alreadyUnlocked: true, entryId };

        list.push(entryId);
        await this.save.update({ progression: { [entry.category === "enemy" ? "unlockedBosses" : this.listField(entry.category)]: list } });
        return { success: true, alreadyUnlocked: false, entryId };
    }

    /**
     * 获取已解锁条目列表。
     */
    getUnlocked(): { skills: string[]; fusions: string[]; bosses: string[] } {
        const data = this.save.getData();
        return {
            skills: [...data.progression.unlockedSkills],
            fusions: [...data.progression.unlockedFusions],
            bosses: [...data.progression.unlockedBosses],
        };
    }

    private listField(category: BestiaryConfig["category"]): "unlockedSkills" | "unlockedFusions" | "unlockedBosses" {
        if (category === "skill") return "unlockedSkills";
        if (category === "fusion") return "unlockedFusions";
        return "unlockedBosses";
    }

    private bindEvents(): void {
        const handler = (event: DomainEvent) => this.handleEvent(event);
        this.unsubscribe = this.bus.on("*", handler);
    }

    private handleEvent(event: DomainEvent): void {
        switch (event.type) {
            case "skill_unlocked": {
                const payload = event.payload as { skillId?: string } | undefined;
                if (payload?.skillId) this.unlockByCondition("skill", payload.skillId);
                break;
            }
            case "fusion_created": {
                const payload = event.payload as { fusionId?: string } | undefined;
                if (payload?.fusionId) this.unlockByCondition("fusion", payload.fusionId);
                break;
            }
            case "boss_completed": {
                const payload = event.payload as { bossId?: string } | undefined;
                if (payload?.bossId) this.unlockByCondition("boss", payload.bossId);
                break;
            }
        }
    }

    private unlockByCondition(category: BestiaryConfig["category"], targetId: string): void {
        for (const [id, entry] of this.entryMap.entries()) {
            if (entry.category !== category) continue;
            if (entry.unlockCondition.targetId && entry.unlockCondition.targetId !== targetId) continue;
            this.unlock(id).catch((err) => console.error("[BestiaryController] unlock failed:", err));
        }
    }
}
