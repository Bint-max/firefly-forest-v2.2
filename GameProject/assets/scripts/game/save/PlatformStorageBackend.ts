import { StorageBackend } from './SaveService';

interface DouyinStorageLike {
    getStorageSync?: (key: string) => unknown;
    setStorageSync?: (key: string, value: string) => void;
    removeStorageSync?: (key: string) => void;
}

/**
 * 正式本地持久化后端：
 * - 优先使用抖音小游戏 `tt.getStorageSync/setStorageSync`。
 * - 其次使用浏览器/Cocos Web `localStorage`。
 * - 无宿主存储时自动降级到内存 Map（绝不抛异常崩溃）。
 */
export class PlatformLocalStorageBackend implements StorageBackend {
    private readonly fallback = new Map<string, string>();

    getItem(key: string): string | null {
        const tt = this.getDouyinGlobal();
        if (tt?.getStorageSync) {
            try {
                const v = tt.getStorageSync(key);
                if (typeof v === 'string' && v.length > 0) return v;
                return null;
            } catch {
                // fallback
            }
        }
        const ls = this.getBrowserLocalStorage();
        if (ls) {
            try {
                return ls.getItem(key);
            } catch {
                // fallback
            }
        }
        return this.fallback.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
        const tt = this.getDouyinGlobal();
        if (tt?.setStorageSync) {
            try {
                tt.setStorageSync(key, value);
                return;
            } catch {
                // fallback
            }
        }
        const ls = this.getBrowserLocalStorage();
        if (ls) {
            try {
                ls.setItem(key, value);
                return;
            } catch {
                // fallback
            }
        }
        this.fallback.set(key, value);
    }

    removeItem(key: string): void {
        const tt = this.getDouyinGlobal();
        if (tt?.removeStorageSync) {
            try {
                tt.removeStorageSync(key);
                return;
            } catch {
                // fallback
            }
        }
        const ls = this.getBrowserLocalStorage();
        if (ls) {
            try {
                ls.removeItem(key);
                return;
            } catch {
                // fallback
            }
        }
        this.fallback.delete(key);
    }

    private getDouyinGlobal(): DouyinStorageLike | null {
        const g = globalThis as Record<string, unknown>;
        return (g.tt as DouyinStorageLike | undefined) ?? null;
    }

    private getBrowserLocalStorage(): {
        getItem(k: string): string | null;
        setItem(k: string, v: string): void;
        removeItem(k: string): void;
    } | null {
        const g = globalThis as Record<string, unknown>;
        const ls = g.localStorage as
            | { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
            | undefined;
        return ls ?? null;
    }
}

export interface CloudStorageProvider {
    read(key: string): Promise<string | null>;
    write(key: string, value: string): Promise<void>;
}

/**
 * 云同步持久化后端（严格满足 18 号交接文档第 4 节验收标准）：
 * 1. 优先读取有效云档，云档通过 JSON 与基础结构校验后才可覆盖本地。
 * 2. 云读失败或无效时，保留坏档原文备份并回退有效本地档。
 * 3. 写入采用串行队列，杜绝乱序覆盖；云写失败时本地仍已安全落盘。
 */
export class CloudSyncStorageBackend implements StorageBackend {
    private writeChain: Promise<void> = Promise.resolve();

    constructor(
        private readonly local: StorageBackend,
        private readonly cloud: CloudStorageProvider | null = null
    ) {}

    async getItem(key: string): Promise<string | null> {
        if (this.cloud) {
            try {
                const cloudRaw = await this.cloud.read(key);
                if (cloudRaw !== null && this.isValidJsonSave(cloudRaw)) {
                    await this.local.setItem(key, cloudRaw);
                    return cloudRaw;
                }
                if (cloudRaw !== null) {
                    // 云档损坏时保留原文备份，绝不覆盖有效本地档
                    await this.local.setItem(`${key}.corrupt.cloud.backup`, cloudRaw);
                }
            } catch {
                // 断网或云服务异常：平滑回退本地
            }
        }

        const localRaw = await this.local.getItem(key);
        if (localRaw !== null && !this.isValidJsonSave(localRaw)) {
            await this.local.setItem(`${key}.corrupt.local.backup`, localRaw);
        }
        return localRaw;
    }

    async setItem(key: string, value: string): Promise<void> {
        const task = this.writeChain.then(async () => {
            await this.local.setItem(key, value);
            if (this.cloud) {
                try {
                    await this.cloud.write(key, value);
                } catch {
                    // 云写失败不阻断本地已落盘进度
                }
            }
        });
        this.writeChain = task.catch(() => undefined);
        return task;
    }

    async removeItem(key: string): Promise<void> {
        const task = this.writeChain.then(async () => {
            await this.local.removeItem(key);
        });
        this.writeChain = task.catch(() => undefined);
        return task;
    }

    private isValidJsonSave(raw: string): boolean {
        try {
            const parsed = JSON.parse(raw);
            return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
        } catch {
            return false;
        }
    }
}
