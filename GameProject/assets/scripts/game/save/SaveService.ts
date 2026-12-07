/**
 * 萤火软糖森林 V2.2 - 存档服务
 * 负责版本化读写、校验、迁移和备份。
 * 不依赖 Cocos 节点，可在 headless 环境测试。
 */

export const SAVE_VERSION = 2;

export interface SaveSettings {
    soundEnabled: boolean;
    musicEnabled: boolean;
    reduceFlash: boolean;
    reduceCameraMotion: boolean;
    qualityLevel: 'low' | 'medium' | 'high';
}

export interface SaveProgression {
    fireflyCrystals: number;
    blessings: Record<string, number>;
    unlockedSkills: string[];
    unlockedFusions: string[];
    unlockedBosses: string[];
}

export interface SaveTasks {
    daily: Record<string, unknown>;
    achievements: Record<string, unknown>;
}

export interface SaveRecords {
    bestTime: number;
    bestKills: number;
    bestLevel: number;
    totalRuns: number;
}

export interface SaveData {
    saveVersion: number;
    updatedAt: number;
    settings: SaveSettings;
    progression: SaveProgression;
    tasks: SaveTasks;
    records: SaveRecords;
}

export interface SaveMigrationContext {
    /** 是否备份旧数据 */
    backupOldData: boolean;
    /** 备份数据存储位置 */
    backupKey?: string;
}

export type StorageBackend = {
    getItem(key: string): string | null | Promise<string | null>;
    setItem(key: string, value: string): void | Promise<void>;
    removeItem(key: string): void | Promise<void>;
};

const DEFAULT_SAVE_DATA: SaveData = {
    saveVersion: SAVE_VERSION,
    updatedAt: 0,
    settings: {
        soundEnabled: true,
        musicEnabled: true,
        reduceFlash: false,
        reduceCameraMotion: false,
        qualityLevel: 'medium',
    },
    progression: {
        fireflyCrystals: 0,
        blessings: {},
        unlockedSkills: ['starlight'],
        unlockedFusions: [],
        unlockedBosses: [],
    },
    tasks: {
        daily: {},
        achievements: {},
    },
    records: {
        bestTime: 0,
        bestKills: 0,
        bestLevel: 1,
        totalRuns: 0,
    },
};

/** V2.1.3 旧键映射表 */
const LEGACY_KEYS: Record<string, string> = {
    'm0.best-record.v1': 'bestRecord',
    'm0.local-leaderboard.v1': 'leaderboard',
    'm0.tutorial.v1': 'tutorial',
    'm0.sound.v1': 'sound',
    'm0.difficulty.v1': 'difficulty',
    'm0.reduce-flash.v1': 'reduceFlash',
    'm0.reduce-camera-motion.v1': 'reduceCameraMotion',
};

/**
 * 存档服务。
 */
export class SaveService {
    private data: SaveData = JSON.parse(JSON.stringify(DEFAULT_SAVE_DATA));
    private loaded = false;
    private writeThrottleMs = 0;
    private lastSaveAtMs = 0;
    private pendingTimer: ReturnType<typeof setTimeout> | null = null;
    private dirty = false;

    constructor(
        private readonly storage: StorageBackend,
        private readonly saveKey = 'firefly.v22.save',
        private readonly context: SaveMigrationContext = { backupOldData: true }
    ) {}

    /**
     * 设置自动保存节流间隔（毫秒）。
     * 生产环境建议设为 2000ms，避免击杀怪潮时频繁触发同步磁盘 I/O（tt.setStorageSync）引起抽帧；
     * 测试环境默认 0ms 立即写入。
     */
    setWriteThrottleMs(ms: number): void {
        this.writeThrottleMs = Math.max(0, ms);
    }

    /**
     * 获取只读设置快照（无深拷贝开销，供渲染主循环高频读取，避免每帧 JSON.stringify/parse 引起 GC 抽帧）。
     */
    getSettingsReadonly(): Readonly<SaveSettings> {
        return this.data.settings;
    }

    /**
     * 立即将待保存的脏数据刷入存储（用于暂停、切后台、结算、领奖/购买等关键节点）。
     */
    async flush(): Promise<void> {
        if (this.pendingTimer !== null) {
            clearTimeout(this.pendingTimer);
            this.pendingTimer = null;
        }
        if (!this.dirty) return;
        await this.saveNow();
    }

    /**
     * 异步加载存档。
     */
    async load(): Promise<SaveData> {
        try {
            const raw = await this.storage.getItem(this.saveKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                this.data = this.migrate(parsed);
            } else {
                this.data = await this.migrateFromLegacy();
            }
        } catch (err) {
            console.error('[SaveService] load failed, using defaults:', err);
            this.data = JSON.parse(JSON.stringify(DEFAULT_SAVE_DATA));
        }
        this.loaded = true;
        return this.data;
    }

    /**
     * 异步保存存档（支持节流合并写入，防止高频事件引发主线程存储阻塞）。
     */
    async save(immediate = false): Promise<void> {
        this.data.updatedAt = Date.now();
        this.data.saveVersion = SAVE_VERSION;
        this.dirty = true;

        if (immediate || this.writeThrottleMs <= 0) {
            if (this.pendingTimer !== null) {
                clearTimeout(this.pendingTimer);
                this.pendingTimer = null;
            }
            await this.saveNow();
            return;
        }

        const elapsed = Date.now() - this.lastSaveAtMs;
        if (elapsed >= this.writeThrottleMs) {
            if (this.pendingTimer !== null) {
                clearTimeout(this.pendingTimer);
                this.pendingTimer = null;
            }
            await this.saveNow();
            return;
        }

        if (this.pendingTimer === null) {
            this.pendingTimer = setTimeout(() => {
                this.pendingTimer = null;
                if (this.dirty) {
                    this.saveNow().catch((err) => console.error('[SaveService] throttled save failed:', err));
                }
            }, this.writeThrottleMs - elapsed);
        }
    }

    private async saveNow(): Promise<void> {
        this.dirty = false;
        this.lastSaveAtMs = Date.now();
        try {
            await this.storage.setItem(this.saveKey, JSON.stringify(this.data));
        } catch (err) {
            this.dirty = true;
            console.error('[SaveService] save failed:', err);
            throw err;
        }
    }

    /**
     * 获取存档数据副本。
     */
    getData(): SaveData {
        return JSON.parse(JSON.stringify(this.data));
    }

    /**
     * 更新存档数据并保存。
     */
    async update(partial: DeepPartial<SaveData>): Promise<void> {
        this.data = deepMerge(this.data, partial);
        await this.save();
    }

    /**
     * 增加萤火结晶。
     */
    async addCrystals(amount: number): Promise<void> {
        this.data.progression.fireflyCrystals = Math.max(0, this.data.progression.fireflyCrystals + amount);
        await this.save();
    }

    /**
     * 消费萤火结晶。
     */
    async spendCrystals(amount: number): Promise<boolean> {
        if (this.data.progression.fireflyCrystals < amount) return false;
        this.data.progression.fireflyCrystals -= amount;
        await this.save();
        return true;
    }

    /**
     * 解锁技能/融合/Boss。
     */
    async unlock(type: 'skill' | 'fusion' | 'boss', id: string): Promise<void> {
        const list =
            type === 'skill'
                ? this.data.progression.unlockedSkills
                : type === 'fusion'
                ? this.data.progression.unlockedFusions
                : this.data.progression.unlockedBosses;
        if (!list.includes(id)) {
            list.push(id);
            await this.save();
        }
    }

    /**
     * 更新本局记录。
     */
    async updateRecords(run: { time: number; kills: number; level: number }): Promise<void> {
        this.data.records.totalRuns += 1;
        this.data.records.bestTime = Math.max(this.data.records.bestTime, run.time);
        this.data.records.bestKills = Math.max(this.data.records.bestKills, run.kills);
        this.data.records.bestLevel = Math.max(this.data.records.bestLevel, run.level);
        await this.save();
    }

    /**
     * 是否已加载。
     */
    isLoaded(): boolean {
        return this.loaded;
    }

    private migrate(raw: unknown): SaveData {
        if (!raw || typeof raw !== 'object') {
            return JSON.parse(JSON.stringify(DEFAULT_SAVE_DATA));
        }
        const input = raw as Partial<SaveData>;
        const version = input.saveVersion ?? 0;

        // 从 V1 / V2.1.3 迁移
        let result: SaveData = JSON.parse(JSON.stringify(DEFAULT_SAVE_DATA));
        result = deepMerge(result, input as DeepPartial<SaveData>);

        if (version < SAVE_VERSION) {
            console.log(`[SaveService] migrating save from v${version} to v${SAVE_VERSION}`);
            result = this.applyMigrations(result, version);
        }

        return result;
    }

    private applyMigrations(data: SaveData, fromVersion: number): SaveData {
        // V1 -> V2: 新增 progression.unlockedBosses、records.totalRuns
        if (fromVersion < 2) {
            if (!data.progression.unlockedBosses) data.progression.unlockedBosses = [];
            if (data.records.totalRuns === undefined) data.records.totalRuns = 0;
        }
        return data;
    }

    private async migrateFromLegacy(): Promise<SaveData> {
        const result = JSON.parse(JSON.stringify(DEFAULT_SAVE_DATA));
        let hasLegacy = false;
        for (const [key, field] of Object.entries(LEGACY_KEYS)) {
            try {
                const value = await this.storage.getItem(key);
                if (value === null || value === undefined) continue;
                hasLegacy = true;
                if (this.context.backupOldData) {
                    await this.storage.setItem(`${key}.backup`, value);
                }
                // 兼容 V2.1.3 字符串 '0'/'1' 与 'true'/'false'
                if (field === 'sound') {
                    const enabled = value !== 'false' && value !== '0';
                    result.settings.soundEnabled = enabled;
                    result.settings.musicEnabled = enabled;
                } else if (field === 'reduceFlash') {
                    result.settings.reduceFlash = value === 'true' || value === '1';
                } else if (field === 'reduceCameraMotion') {
                    result.settings.reduceCameraMotion = value === 'true' || value === '1';
                } else if (field === 'bestRecord') {
                    try {
                        const record = JSON.parse(value);
                        result.records.bestTime = Math.max(result.records.bestTime, Number(record.time) || 0);
                        result.records.bestKills = Math.max(result.records.bestKills, Number(record.kills) || 0);
                        result.records.bestLevel = Math.max(result.records.bestLevel, Number(record.level) || 1);
                    } catch {
                        // ignore
                    }
                }
            } catch (err) {
                console.warn(`[SaveService] legacy key ${key} read failed:`, err);
            }
        }
        // 兼容按难度分键存储的旧版成绩（easy / hard / hell）
        for (const diff of ['easy', 'hard', 'hell']) {
            for (const diffKey of [`m0.best-record.v1.${diff}`, `m0.best-record.v1:${diff}`]) {
                try {
                    const value = await this.storage.getItem(diffKey);
                    if (value === null || value === undefined) continue;
                    hasLegacy = true;
                    if (this.context.backupOldData) {
                        await this.storage.setItem(`${diffKey}.backup`, value);
                    }
                    const record = JSON.parse(value);
                    result.records.bestTime = Math.max(result.records.bestTime, Number(record.time) || 0);
                    result.records.bestKills = Math.max(result.records.bestKills, Number(record.kills) || 0);
                    result.records.bestLevel = Math.max(result.records.bestLevel, Number(record.level) || 1);
                } catch {
                    // ignore
                }
            }
        }
        if (hasLegacy) {
            console.log('[SaveService] migrated from V2.1.3 legacy keys');
        }
        return result;
    }
}

type DeepPartial<T> = {
    [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

function deepMerge<T extends object>(target: T, source: DeepPartial<T>): T {
    const result = JSON.parse(JSON.stringify(target)) as T;
    for (const key of Object.keys(source) as Array<keyof T>) {
        const srcVal = source[key];
        if (srcVal === undefined) continue;
        if (srcVal && typeof srcVal === 'object' && !Array.isArray(srcVal)) {
            result[key] = deepMerge(
                (result[key] as Record<string, unknown>) ?? {},
                srcVal as DeepPartial<Record<string, unknown>>
            ) as T[keyof T];
        } else {
            result[key] = srcVal as T[keyof T];
        }
    }
    return result;
}

