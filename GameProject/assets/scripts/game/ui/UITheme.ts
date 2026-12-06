/**
 * 《萤火软糖森林 V2.2》全新 UI 视觉设计系统（"软糖星语 Gummy Starlight"）
 *
 * 设计原则：
 * 1. 粉色、卡通、可爱、精致的手绘感软糖森林美学。
 * 2. 横屏俯视角（重点适配 852×393 异形屏与 1280×720 标准屏），安全区不裁切。
 * 3. 信息层级分明：危险预警 > 生存生命/护盾 > 阶段与 Boss > 技能与装饰。
 * 4. 关键状态不只依赖颜色，均配备符号/形状/文本双重编码。
 * 5. 原生支持 reduceFlash（减闪烁）与 lowQuality（低画质）降级配置。
 */

export interface SafeAreaInsets {
    top: number;
    bottom: number;
    left: number;
    right: number;
}

export interface RectBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ResponsiveUILayout {
    viewportWidth: number;
    viewportHeight: number;
    safeRect: RectBox;
    scale: number;
    isCompactLandscape: boolean;
    /** 最小可点击热区尺寸（逻辑像素） */
    minTouchTarget: number;
    /** 左上：生命/护盾/等级经验区 */
    hudTopLeft: RectBox;
    /** 中上：有效时间/击杀/Boss血条区 */
    hudTopCenter: RectBox;
    /** 右上：星屑/暂停/阶段目标区 */
    hudTopRight: RectBox;
    /** 底部：基础技能6槽 + 独立融合技能区 */
    hudBottomSkills: RectBox;
    /** 单指拖动触控安全区（严格避开暂停键与顶部信息条） */
    touchMoveZone: RectBox;
    /** 弹窗安全容器区 */
    modalContainer: RectBox;
}

export interface VisualAccessibilityOptions {
    reduceFlash: boolean;
    reduceCameraMotion: boolean;
    qualityLevel: 'low' | 'medium' | 'high';
}

export interface ThemeMotionTokens {
    modalEnterMs: number;
    modalExitMs: number;
    cardHoverScale: number;
    pulseOpacityMin: number;
    pulseOpacityMax: number;
    enableBlurBackdrop: boolean;
    enableParticles: boolean;
    enableScreenShake: boolean;
}

/**
 * 软糖星语（Gummy Starlight）主色板
 */
export const UI_PALETTE = {
    // 背景与面板底色（暖粉奶油层次）
    bgDeepPlum: '#2E182B',
    bgForestNight: '#3D213A',
    panelCream: '#FFF7FA',
    panelBlush: '#FFE8F1',
    panelBorderSoft: '#F7B7D2',
    panelBorderStrong: '#E66BA2',

    // 品牌强调色
    primaryPink: '#FF5C9E',
    primaryPinkPressed: '#D94382',
    primaryPinkGlow: '#FF9BC5',
    fireflyGold: '#FFD166',
    fireflyGoldDeep: '#D99B16',
    fusionViolet: '#9D6BFF',
    fusionVioletGlow: '#D5BFFF',

    // 语义功能色（高对比度）
    hpCrimson: '#FF4D6D',
    hpTrack: '#522238',
    shieldMint: '#3CE0B8',
    shieldTrack: '#1C4D47',
    xpStarlight: '#64C7FF',
    xpTrack: '#223A59',
    successLeaf: '#34C77B',
    warningAmber: '#FFB703',
    dangerRed: '#FF2E54',

    // 文字色
    textOnLight: '#3B1D35',
    textOnLightMuted: '#7A5471',
    textOnDark: '#FFF9FC',
    textOnDarkMuted: '#E5C4D8',
    disabledBg: '#D8C7D2',
    disabledText: '#8E7887',
} as const;

/**
 * 字体与圆角规范
 */
export const UI_TYPOGRAPHY = {
    titleSize: 32,
    headingSize: 22,
    subheadingSize: 18,
    bodySize: 15,
    captionSize: 12,
    hudNumericSize: 18,
    badgeSize: 11,
    radiusPanel: 22,
    radiusCard: 16,
    radiusButton: 14,
    radiusPill: 999,
} as const;

/**
 * 关键状态双重编码（图标/符号 + 文案前缀，避免仅靠颜色传达信息）
 */
export const STATUS_SYMBOLS = {
    hp: '♥',
    shield: '◆',
    xp: '★',
    stardust: '✦',
    crystal: '◈',
    warning: '▲',
    danger: '⚠',
    fusion: '✧',
    locked: '🔒',
    completed: '✓',
    newBadge: 'NEW',
    maxLevel: 'MAX',
} as const;

/**
 * 根据可访问性与画质设置生成动效与特效降级配置。
 */
export function resolveMotionTokens(options: VisualAccessibilityOptions): ThemeMotionTokens {
    const low = options.qualityLevel === 'low';
    const reduceFlash = options.reduceFlash;
    return {
        modalEnterMs: reduceFlash ? 80 : 180,
        modalExitMs: reduceFlash ? 60 : 140,
        cardHoverScale: reduceFlash ? 1.0 : 1.04,
        pulseOpacityMin: reduceFlash ? 0.85 : 0.45,
        pulseOpacityMax: 1.0,
        enableBlurBackdrop: !low,
        enableParticles: !low && !reduceFlash,
        enableScreenShake: !options.reduceCameraMotion && !reduceFlash,
    };
}

/**
 * 计算横屏响应式布局（重点保障 852×393 与 1280×720 无重叠、无裁切）。
 */
export function computeResponsiveLayout(
    viewportWidth: number,
    viewportHeight: number,
    insets: Partial<SafeAreaInsets> = {}
): ResponsiveUILayout {
    const w = Math.max(320, viewportWidth);
    const h = Math.max(240, viewportHeight);

    const safeLeft = Math.max(0, insets.left ?? 0);
    const safeRight = Math.max(0, insets.right ?? 0);
    const safeTop = Math.max(0, insets.top ?? 0);
    const safeBottom = Math.max(0, insets.bottom ?? 0);

    const safeRect: RectBox = {
        x: safeLeft,
        y: safeTop,
        width: Math.max(200, w - safeLeft - safeRight),
        height: Math.max(180, h - safeTop - safeBottom),
    };

    const isCompactLandscape = safeRect.height <= 430;
    const scale = Math.max(0.75, Math.min(1.25, safeRect.height / 540));
    const pad = isCompactLandscape ? 8 : 14;
    const topBarHeight = isCompactLandscape ? 64 : 84;
    const bottomBarHeight = isCompactLandscape ? 54 : 68;
    const minTouchTarget = 44;

    const topLeftWidth = Math.round(safeRect.width * 0.28);
    const topRightWidth = Math.round(safeRect.width * 0.28);
    const topCenterWidth = Math.max(120, safeRect.width - topLeftWidth - topRightWidth - pad * 4);

    const hudTopLeft: RectBox = {
        x: safeRect.x + pad,
        y: safeRect.y + pad,
        width: topLeftWidth,
        height: topBarHeight,
    };

    const hudTopCenter: RectBox = {
        x: hudTopLeft.x + hudTopLeft.width + pad,
        y: safeRect.y + pad,
        width: topCenterWidth,
        height: topBarHeight + (isCompactLandscape ? 16 : 24),
    };

    const hudTopRight: RectBox = {
        x: safeRect.x + safeRect.width - pad - topRightWidth,
        y: safeRect.y + pad,
        width: topRightWidth,
        height: topBarHeight + (isCompactLandscape ? 24 : 32),
    };

    const skillsWidth = Math.min(safeRect.width - pad * 2, isCompactLandscape ? 520 : 680);
    const hudBottomSkills: RectBox = {
        x: safeRect.x + Math.round((safeRect.width - skillsWidth) / 2),
        y: safeRect.y + safeRect.height - pad - bottomBarHeight,
        width: skillsWidth,
        height: bottomBarHeight,
    };

    // 单指拖动触控安全区：避开顶部 HUD、右上暂停区与底部技能条
    const touchMoveZone: RectBox = {
        x: safeRect.x + pad,
        y: hudTopLeft.y + hudTopLeft.height + pad,
        width: safeRect.width - pad * 2,
        height: Math.max(80, hudBottomSkills.y - (hudTopLeft.y + hudTopLeft.height + pad * 2)),
    };

    const modalWidth = Math.min(safeRect.width - pad * 2, isCompactLandscape ? 720 : 860);
    const modalHeight = Math.min(safeRect.height - pad * 2, isCompactLandscape ? 350 : 540);
    const modalContainer: RectBox = {
        x: safeRect.x + Math.round((safeRect.width - modalWidth) / 2),
        y: safeRect.y + Math.round((safeRect.height - modalHeight) / 2),
        width: modalWidth,
        height: modalHeight,
    };

    return {
        viewportWidth: w,
        viewportHeight: h,
        safeRect,
        scale,
        isCompactLandscape,
        minTouchTarget,
        hudTopLeft,
        hudTopCenter,
        hudTopRight,
        hudBottomSkills,
        touchMoveZone,
        modalContainer,
    };
}
