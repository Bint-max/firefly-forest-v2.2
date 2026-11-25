/**
 * 平台能力适配器接口。
 * 游戏逻辑只依赖此接口，不直接调用 tt.*。
 */

export interface LoginResult {
    success: boolean;
    code?: string;
    anonymous?: boolean;
    error?: string;
}

export interface ProfileResult {
    success: boolean;
    nickName?: string;
    avatarUrl?: string;
    openId?: string;
    error?: string;
}

export interface CloudStorageResult {
    success: boolean;
    data: Record<string, string>;
    error?: string;
}

export interface PlatformResult {
    success: boolean;
    error?: string;
}

export interface AdResult {
    success: boolean;
    watched?: boolean;
    error?: string;
}

export interface SystemInfo {
    platform: string;
    screenWidth: number;
    screenHeight: number;
    pixelRatio: number;
    benchmarkLevel?: number;
}

export interface PlatformAdapter {
    readonly platformName: string;
    login(): Promise<LoginResult>;
    getUserProfile(): Promise<ProfileResult>;
    getCloudStorage(keys: string[]): Promise<CloudStorageResult>;
    setCloudStorage(items: Record<string, string>): Promise<PlatformResult>;
    showRewardedAd?(placementId: string): Promise<AdResult>;
    getSystemInfo(): Promise<SystemInfo>;
    onShow(callback: () => void): void;
    onHide(callback: () => void): void;
    vibrateShort?(): Promise<PlatformResult>;
}
