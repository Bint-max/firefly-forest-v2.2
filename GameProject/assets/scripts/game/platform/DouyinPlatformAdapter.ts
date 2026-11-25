import {
    AdResult,
    CloudStorageResult,
    LoginResult,
    PlatformAdapter,
    PlatformResult,
    ProfileResult,
    SystemInfo,
} from './PlatformAdapter';

/**
 * 抖音小游戏平台适配器。
 * 所有 tt.* 调用收口于此。
 * 任何平台 API 失败都返回降级结果，不阻塞核心玩法。
 */
export class DouyinPlatformAdapter implements PlatformAdapter {
    readonly platformName = 'douyin';

    private get tt(): Record<string, unknown> | undefined {
        return (globalThis as unknown as Record<string, Record<string, unknown>>).tt;
    }

    async login(): Promise<LoginResult> {
        const tt = this.tt;
        if (!tt || typeof tt.login !== 'function') {
            return { success: false, anonymous: true, error: 'tt.login unavailable' };
        }
        try {
            const res = await (tt.login as () => Promise<{ code?: string; anonymousCode?: string; errMsg?: string }>)();
            if (res.errMsg && res.errMsg !== 'login:ok') {
                return { success: false, anonymous: true, error: res.errMsg };
            }
            return { success: true, code: res.code ?? res.anonymousCode ?? '' };
        } catch (err) {
            return { success: false, anonymous: true, error: String(err) };
        }
    }

    async getUserProfile(): Promise<ProfileResult> {
        const tt = this.tt;
        if (!tt || typeof tt.getUserProfile !== 'function') {
            return { success: false, error: 'tt.getUserProfile unavailable' };
        }
        try {
            const res = await (tt.getUserProfile as () => Promise<{
                userInfo?: { nickName?: string; avatarUrl?: string; openId?: string };
                errMsg?: string;
            }>)();
            if (res.errMsg && res.errMsg !== 'getUserProfile:ok') {
                return { success: false, error: res.errMsg };
            }
            return {
                success: true,
                nickName: res.userInfo?.nickName,
                avatarUrl: res.userInfo?.avatarUrl,
                openId: res.userInfo?.openId,
            };
        } catch (err) {
            return { success: false, error: String(err) };
        }
    }

    async getCloudStorage(keys: string[]): Promise<CloudStorageResult> {
        const tt = this.tt;
        if (!tt || typeof tt.getCloudStorageSync !== 'function') {
            return { success: false, data: {}, error: 'tt.getCloudStorageSync unavailable' };
        }
        try {
            const data: Record<string, string> = {};
            for (const key of keys) {
                const value = (tt.getCloudStorageSync as (k: string) => string | null)(key);
                if (value !== null && value !== undefined) data[key] = value;
            }
            return { success: true, data };
        } catch (err) {
            return { success: false, data: {}, error: String(err) };
        }
    }

    async setCloudStorage(items: Record<string, string>): Promise<PlatformResult> {
        const tt = this.tt;
        if (!tt || typeof tt.setCloudStorageSync !== 'function') {
            return { success: false, error: 'tt.setCloudStorageSync unavailable' };
        }
        try {
            (tt.setCloudStorageSync as (items: Record<string, string>) => void)(items);
            return { success: true };
        } catch (err) {
            return { success: false, error: String(err) };
        }
    }

    async getSystemInfo(): Promise<SystemInfo> {
        const tt = this.tt;
        if (!tt || typeof tt.getSystemInfoSync !== 'function') {
            return { platform: 'unknown', screenWidth: 1280, screenHeight: 720, pixelRatio: 1 };
        }
        try {
            const info = (tt.getSystemInfoSync as () => {
                platform?: string;
                screenWidth?: number;
                screenHeight?: number;
                pixelRatio?: number;
                benchmarkLevel?: number;
            })();
            return {
                platform: info.platform ?? 'unknown',
                screenWidth: info.screenWidth ?? 1280,
                screenHeight: info.screenHeight ?? 720,
                pixelRatio: info.pixelRatio ?? 1,
                benchmarkLevel: info.benchmarkLevel,
            };
        } catch {
            return { platform: 'unknown', screenWidth: 1280, screenHeight: 720, pixelRatio: 1 };
        }
    }

    onShow(callback: () => void): void {
        const tt = this.tt;
        if (tt && typeof tt.onShow === 'function') {
            (tt.onShow as (cb: () => void) => void)(callback);
        }
    }

    onHide(callback: () => void): void {
        const tt = this.tt;
        if (tt && typeof tt.onHide === 'function') {
            (tt.onHide as (cb: () => void) => void)(callback);
        }
    }

    async vibrateShort(): Promise<PlatformResult> {
        const tt = this.tt;
        if (!tt || typeof tt.vibrateShort !== 'function') {
            return { success: false, error: 'tt.vibrateShort unavailable' };
        }
        try {
            (tt.vibrateShort as () => void)();
            return { success: true };
        } catch (err) {
            return { success: false, error: String(err) };
        }
    }
}
