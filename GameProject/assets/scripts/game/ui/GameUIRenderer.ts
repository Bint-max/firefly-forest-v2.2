import { BattleHUDSnapshot } from './BattleHUDModel';
import { UINavigationState } from './UINavigationController';
import { AllUIScreenId, ScreenLayoutBlueprint, getScreenLayoutBlueprint } from './UILayoutBlueprints';
import { ScreenBackgroundSpec, resolveScreenBackground } from './UIBackgroundManager';
import {
    ResponsiveUILayout,
    SafeAreaInsets,
    ThemeMotionTokens,
    VisualAccessibilityOptions,
    computeResponsiveLayout,
    resolveMotionTokens,
} from './UITheme';

export interface UIRenderFrame {
    navigation: UINavigationState;
    hud: BattleHUDSnapshot;
    layout: ResponsiveUILayout;
    motion: ThemeMotionTokens;
    /** 当前激活页面的全新改版精确布局蓝图 */
    activeScreenLayout: ScreenLayoutBlueprint;
    /** 当前激活页面的全新 V2.2 背景规格 */
    activeBackground: ScreenBackgroundSpec;
}

/**
 * 渲染层适配器协议：
 * Cocos Creator 3.8.8 场景组件（例如 GameUICanvasComponent）实现本接口，
 * 接收纯逻辑层推送的渲染帧并更新节点、文本、进度条与安全区布局。
 */
export interface IUIRenderer {
    onFrame(frame: UIRenderFrame): void;
}

/**
 * UI 渲染桥接控制器：
 * - 汇总导航状态、战斗 HUD 快照、响应式布局（852×393 等）与降级动效配置。
 * - 将完整 UIRenderFrame 推送给挂载的渲染器（Cocos 节点或测试桩）。
 */
export class UIRenderBridge {
    private layout: ResponsiveUILayout;
    private motion: ThemeMotionTokens;
    private accessibility: VisualAccessibilityOptions;
    private insets: Partial<SafeAreaInsets>;
    private renderer: IUIRenderer | null = null;
    private readonly layoutCache = new Map<AllUIScreenId, ScreenLayoutBlueprint>();
    private readonly bgCache = new Map<AllUIScreenId, ScreenBackgroundSpec>();

    constructor(
        viewportWidth = 852,
        viewportHeight = 393,
        insets: Partial<SafeAreaInsets> = {},
        accessibility: VisualAccessibilityOptions = {
            reduceFlash: false,
            reduceCameraMotion: false,
            qualityLevel: 'medium',
        }
    ) {
        this.insets = { ...insets };
        this.accessibility = { ...accessibility };
        this.layout = computeResponsiveLayout(viewportWidth, viewportHeight, insets);
        this.motion = resolveMotionTokens(accessibility);
    }

    attachRenderer(renderer: IUIRenderer | null): void {
        this.renderer = renderer;
    }

    updateViewport(width: number, height: number, insets: Partial<SafeAreaInsets> = {}): ResponsiveUILayout {
        this.insets = { ...insets };
        this.layout = computeResponsiveLayout(width, height, insets);
        this.layoutCache.clear();
        return this.layout;
    }

    updateAccessibility(options: VisualAccessibilityOptions): ThemeMotionTokens {
        this.accessibility = { ...options };
        this.motion = resolveMotionTokens(options);
        this.bgCache.clear();
        return this.motion;
    }

    getLayout(): ResponsiveUILayout {
        return this.layout;
    }

    getMotion(): ThemeMotionTokens {
        return this.motion;
    }

    pushFrame(navigation: UINavigationState, hud: BattleHUDSnapshot): UIRenderFrame {
        const activeScreenId = this.resolveActiveScreenId(navigation);
        let activeScreenLayout = this.layoutCache.get(activeScreenId);
        if (!activeScreenLayout) {
            activeScreenLayout = getScreenLayoutBlueprint(
                activeScreenId,
                this.layout.viewportWidth,
                this.layout.viewportHeight,
                this.insets
            );
            this.layoutCache.set(activeScreenId, activeScreenLayout);
        }

        let activeBackground = this.bgCache.get(activeScreenId);
        if (!activeBackground) {
            activeBackground = resolveScreenBackground(activeScreenId, this.accessibility);
            this.bgCache.set(activeScreenId, activeBackground);
        }

        const frame: UIRenderFrame = {
            navigation,
            hud,
            layout: this.layout,
            motion: this.motion,
            activeScreenLayout,
            activeBackground,
        };
        this.renderer?.onFrame(frame);
        return frame;
    }

    private resolveActiveScreenId(nav: UINavigationState): AllUIScreenId {
        // 允许在暂停弹窗内打开设置页，返回时自动回到暂停弹窗
        if (nav.currentPage === 'UI-SETTING') return 'UI-SETTING';
        const modalType = nav.activeModal?.modalType;
        if (modalType === 'death_result') return 'UI-RESULT';
        if (modalType === 'levelup' || modalType === 'level_up') return 'UI-LEVEL';
        if (modalType === 'fusion') return 'UI-FUSION';
        if (modalType === 'shop') return 'UI-SHOP';
        if (modalType === 'pause') return 'UI-PAUSE';
        if (modalType === 'star_event' || modalType === 'chest') return 'UI-EVENT';
        if (modalType === 'stage') return 'UI-STAGE';
        return nav.currentPage;
    }
}
