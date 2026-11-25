import { StorageBackend } from './SaveService';

/**
 * 内存存储后端，用于 headless 测试。
 */
export class MemoryStorage implements StorageBackend {
    private store = new Map<string, string>();

    getItem(key: string): string | null {
        return this.store.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
        this.store.set(key, value);
    }

    removeItem(key: string): void {
        this.store.delete(key);
    }

    clear(): void {
        this.store.clear();
    }

    dump(): Record<string, string> {
        const result: Record<string, string> = {};
        for (const [k, v] of this.store) result[k] = v;
        return result;
    }
}
