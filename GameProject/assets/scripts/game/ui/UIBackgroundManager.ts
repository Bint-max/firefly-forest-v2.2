import { AllUIScreenId } from './UILayoutBlueprints';
import { UI_PALETTE, VisualAccessibilityOptions } from './UITheme';

export type BackgroundAmbientEffect = 'fireflies' | 'starlight' | 'petals' | 'none';

export interface ScreenBackgroundSpec {
    screenId: AllUIScreenId;
    /** Cocos resources 下的全新 V2.2 背景资源相对路径（不含扩展名用于 resources.load，另有完整文件名） */
    resourceKey: string;
    filePath: string;
    /** 纹理加载中或极低端机回退纯色 */
    fallbackColor: string;
    /** 前景内容可读性遮罩色与透明度 */
    scrimColor: string;
    scrimOpacity: number;
    /** 环境氛围微粒（低画质/减闪烁自动降级为 none） */
    ambientEffect: BackgroundAmbientEffect;
    /** 是否允许轻微视差（减弱镜头晃动时自动禁用） */
    parallaxEnabled: boolean;
}

const V22_BG_FILES = {
    home: { key: 'art/v22_bg/bg-v22-home', file: 'assets/resources/art/v22_bg/bg-v22-home.jpg' },
    battle: { key: 'art/v22_bg/bg-v22-battle', file: 'assets/resources/art/v22_bg/bg-v22-battle.jpg' },
    starlight: { key: 'art/v22_bg/bg-v22-modal-starlight', file: 'assets/resources/art/v22_bg/bg-v22-modal-starlight.jpg' },
    shopGrowth: { key: 'art/v22_bg/bg-v22-shop-growth', file: 'assets/resources/art/v22_bg/bg-v22-shop-growth.jpg' },
    pauseResult: { key: 'art/v22_bg/bg-v22-pause-result', file: 'assets/resources/art/v22_bg/bg-v22-pause-result.jpg' },
} as const;

const BASE_SCREEN_BACKGROUNDS: Record<AllUIScreenId, ScreenBackgroundSpec> = {
    'UI-HOME': {
        screenId: 'UI-HOME',
        resourceKey: V22_BG_FILES.home.key,
        filePath: V22_BG_FILES.home.file,
        fallbackColor: UI_PALETTE.bgDeepPlum,
        scrimColor: '#2E182B',
        scrimOpacity: 0.18,
        ambientEffect: 'fireflies',
        parallaxEnabled: true,
    },
    'UI-DIFF': {
        screenId: 'UI-DIFF',
        resourceKey: V22_BG_FILES.home.key,
        filePath: V22_BG_FILES.home.file,
        fallbackColor: UI_PALETTE.bgDeepPlum,
        scrimColor: '#2E182B',
        scrimOpacity: 0.45,
        ambientEffect: 'fireflies',
        parallaxEnabled: true,
    },
    'UI-RUN': {
        screenId: 'UI-RUN',
        resourceKey: V22_BG_FILES.battle.key,
        filePath: V22_BG_FILES.battle.file,
        fallbackColor: UI_PALETTE.bgForestNight,
        scrimColor: '#000000',
        scrimOpacity: 0,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
    'UI-BOSS': {
        screenId: 'UI-BOSS',
        resourceKey: V22_BG_FILES.battle.key,
        filePath: V22_BG_FILES.battle.file,
        fallbackColor: UI_PALETTE.bgForestNight,
        scrimColor: '#4A0F28',
        scrimOpacity: 0.12,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
    'UI-STAGE': {
        screenId: 'UI-STAGE',
        resourceKey: V22_BG_FILES.battle.key,
        filePath: V22_BG_FILES.battle.file,
        fallbackColor: UI_PALETTE.bgForestNight,
        scrimColor: '#2E182B',
        scrimOpacity: 0.15,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
    'UI-LEVEL': {
        screenId: 'UI-LEVEL',
        resourceKey: V22_BG_FILES.starlight.key,
        filePath: V22_BG_FILES.starlight.file,
        fallbackColor: '#291538',
        scrimColor: '#1E0E2A',
        scrimOpacity: 0.42,
        ambientEffect: 'starlight',
        parallaxEnabled: false,
    },
    'UI-FUSION': {
        screenId: 'UI-FUSION',
        resourceKey: V22_BG_FILES.starlight.key,
        filePath: V22_BG_FILES.starlight.file,
        fallbackColor: '#291538',
        scrimColor: '#24103B',
        scrimOpacity: 0.35,
        ambientEffect: 'starlight',
        parallaxEnabled: false,
    },
    'UI-EVENT': {
        screenId: 'UI-EVENT',
        resourceKey: V22_BG_FILES.starlight.key,
        filePath: V22_BG_FILES.starlight.file,
        fallbackColor: '#291538',
        scrimColor: '#1E0E2A',
        scrimOpacity: 0.25,
        ambientEffect: 'starlight',
        parallaxEnabled: false,
    },
    'UI-SHOP': {
        screenId: 'UI-SHOP',
        resourceKey: V22_BG_FILES.shopGrowth.key,
        filePath: V22_BG_FILES.shopGrowth.file,
        fallbackColor: '#3A1F33',
        scrimColor: '#2E182B',
        scrimOpacity: 0.38,
        ambientEffect: 'fireflies',
        parallaxEnabled: false,
    },
    'UI-GROWTH': {
        screenId: 'UI-GROWTH',
        resourceKey: V22_BG_FILES.shopGrowth.key,
        filePath: V22_BG_FILES.shopGrowth.file,
        fallbackColor: '#3A1F33',
        scrimColor: '#2E182B',
        scrimOpacity: 0.32,
        ambientEffect: 'fireflies',
        parallaxEnabled: true,
    },
    'UI-TASK': {
        screenId: 'UI-TASK',
        resourceKey: V22_BG_FILES.shopGrowth.key,
        filePath: V22_BG_FILES.shopGrowth.file,
        fallbackColor: '#3A1F33',
        scrimColor: '#2E182B',
        scrimOpacity: 0.42,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
    'UI-DEX': {
        screenId: 'UI-DEX',
        resourceKey: V22_BG_FILES.shopGrowth.key,
        filePath: V22_BG_FILES.shopGrowth.file,
        fallbackColor: '#3A1F33',
        scrimColor: '#2E182B',
        scrimOpacity: 0.42,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
    'UI-PAUSE': {
        screenId: 'UI-PAUSE',
        resourceKey: V22_BG_FILES.pauseResult.key,
        filePath: V22_BG_FILES.pauseResult.file,
        fallbackColor: '#241226',
        scrimColor: '#1A0B1C',
        scrimOpacity: 0.56,
        ambientEffect: 'petals',
        parallaxEnabled: false,
    },
    'UI-RESULT': {
        screenId: 'UI-RESULT',
        resourceKey: V22_BG_FILES.pauseResult.key,
        filePath: V22_BG_FILES.pauseResult.file,
        fallbackColor: '#241226',
        scrimColor: '#1A0B1C',
        scrimOpacity: 0.48,
        ambientEffect: 'petals',
        parallaxEnabled: false,
    },
    'UI-SETTING': {
        screenId: 'UI-SETTING',
        resourceKey: V22_BG_FILES.pauseResult.key,
        filePath: V22_BG_FILES.pauseResult.file,
        fallbackColor: '#241226',
        scrimColor: '#1A0B1C',
        scrimOpacity: 0.55,
        ambientEffect: 'none',
        parallaxEnabled: false,
    },
};

/**
 * 获取指定页面在当前可访问性/画质设置下的最终背景规格。
 */
export function resolveScreenBackground(
    screenId: AllUIScreenId,
    options: VisualAccessibilityOptions = {
        reduceFlash: false,
        reduceCameraMotion: false,
        qualityLevel: 'medium',
    }
): ScreenBackgroundSpec {
    const base = BASE_SCREEN_BACKGROUNDS[screenId];
    const disableAmbient = options.reduceFlash || options.qualityLevel === 'low';
    return {
        ...base,
        ambientEffect: disableAmbient ? 'none' : base.ambientEffect,
        parallaxEnabled: options.reduceCameraMotion ? false : base.parallaxEnabled,
    };
}

/**
 * 列出所有新版 V2.2 背景资源文件清单（用于资源完整性检查与预加载）。
 */
export function getAllV22BackgroundFiles(): string[] {
    return Object.values(V22_BG_FILES).map((v) => v.file);
}
