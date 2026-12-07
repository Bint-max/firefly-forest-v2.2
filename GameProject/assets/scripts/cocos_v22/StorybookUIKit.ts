import {
    Color,
    Graphics,
    ImageAsset,
    Label,
    LabelOutline,
    Node,
    Sprite,
    SpriteFrame,
    Texture2D,
    Tween,
    tween,
    UIOpacity,
    UITransform,
    Vec3,
    resources,
} from 'cc';
import { UI_PALETTE } from '../game/ui/UITheme';

const COLOR_CACHE = new Map<string, Color>();
const ICON_SF_CACHE = new Map<string, SpriteFrame>();

/**
 * 将十六进制颜色字符串转换为 Cocos Color（带全局缓存，杜绝每帧 new Color 造成 GC 抽帧）。
 */
export function hexColor(hex: string, alpha = 255): Color {
    const a = alpha < 0 ? 0 : alpha > 255 ? 255 : (alpha | 0);
    const key = `${hex}_${a}`;
    let cached = COLOR_CACHE.get(key);
    if (!cached) {
        const clean = hex.replace('#', '');
        const r = parseInt(clean.slice(0, 2), 16) || 0;
        const g = parseInt(clean.slice(2, 4), 16) || 0;
        const b = parseInt(clean.slice(4, 6), 16) || 0;
        cached = new Color(r, g, b, a);
        COLOR_CACHE.set(key, cached);
    }
    return cached;
}

/**
 * 将左上角为原点的逻辑布局矩形 (x, y, width, height)
 * 转换为 Cocos Canvas 中心原点坐标 (cx, cy)。
 */
export function toCanvasPos(
    rect: { x: number; y: number; width: number; height: number },
    viewportWidth: number,
    viewportHeight: number
): Vec3 {
    const cx = rect.x + rect.width * 0.5 - viewportWidth * 0.5;
    const cy = viewportHeight * 0.5 - (rect.y + rect.height * 0.5);
    return new Vec3(cx, cy, 0);
}

export interface CardStyleOptions {
    width: number;
    height: number;
    radius?: number;
    fillHex?: string;
    fillAlpha?: number;
    borderHex?: string;
    borderWidth?: number;
    shadowAlpha?: number;
    topHighlight?: boolean;
}

/**
 * 《萤火软糖森林 V2.2》梦幻手绘绘本风 UI 组件工厂。
 * 特色：柔和奶油白磨砂圆角卡、樱花粉双层描边、暖金高光、果冻弹性点击反馈。
 */
export class StorybookUIKit {
    /**
     * 创建带投影、磨砂底色、双层樱花粉描边和顶部柔光边的绘本卡片节点。
     */
    static createStorybookCard(name: string, opts: CardStyleOptions): Node {
        const node = new Node(name);
        const ui = node.addComponent(UITransform);
        ui.setContentSize(opts.width, opts.height);

        const g = node.addComponent(Graphics);
        const w = opts.width;
        const h = opts.height;
        const r = Math.min(opts.radius ?? 20, w * 0.45, h * 0.45);
        const x = -w * 0.5;
        const y = -h * 0.5;

        // 1. 柔和底部投影
        const shadowAlpha = opts.shadowAlpha ?? 72;
        if (shadowAlpha > 0) {
            g.fillColor = hexColor('#2E182B', shadowAlpha);
            g.roundRect(x + 2, y - 5, w, h, r);
            g.fill();
        }

        // 2. 磨砂奶油/樱花底色
        g.fillColor = hexColor(opts.fillHex ?? UI_PALETTE.panelCream, opts.fillAlpha ?? 238);
        g.roundRect(x, y, w, h, r);
        g.fill();

        // 3. 顶部柔光高光带（手绘软糖光泽）
        if (opts.topHighlight !== false && h >= 36) {
            g.fillColor = new Color(255, 255, 255, 95);
            g.roundRect(x + 6, y + h - Math.min(18, h * 0.28) - 4, w - 12, Math.min(14, h * 0.22), Math.max(6, r * 0.5));
            g.fill();
        }

        // 4. 精细描边
        const bw = opts.borderWidth ?? 2.5;
        g.strokeColor = hexColor(opts.borderHex ?? UI_PALETTE.panelBorderSoft, 240);
        g.lineWidth = bw;
        g.roundRect(x + bw * 0.5, y + bw * 0.5, w - bw, h - bw, r);
        g.stroke();

        return node;
    }

    /**
     * 创建梦幻软糖胶囊按钮（支持樱花主按钮 / 萤火金按钮 / 奶油白次级按钮 / 禁用态）。
     */
    static createPillButton(
        name: string,
        labelText: string,
        width: number,
        height: number,
        variant: 'primary' | 'gold' | 'secondary' | 'danger' | 'disabled',
        onClick?: () => void,
        fontSize = 18
    ): Node {
        const palette = {
            primary: { fill: UI_PALETTE.primaryPink, border: '#FFB8D6', text: '#FFFFFF', outline: '#9E2459' },
            gold: { fill: UI_PALETTE.fireflyGold, border: '#FFF0B8', text: '#4B2A0A', outline: '#FFF6D6' },
            secondary: { fill: UI_PALETTE.panelCream, border: UI_PALETTE.panelBorderStrong, text: UI_PALETTE.textOnLight, outline: '#FFFFFF' },
            danger: { fill: UI_PALETTE.dangerRed, border: '#FF9EB2', text: '#FFFFFF', outline: '#7A0E26' },
            disabled: { fill: UI_PALETTE.disabledBg, border: '#BEAAB8', text: UI_PALETTE.disabledText, outline: '#E6DCE3' },
        }[variant];

        const btn = this.createStorybookCard(name, {
            width,
            height,
            radius: Math.min(height * 0.48, 24),
            fillHex: palette.fill,
            fillAlpha: variant === 'secondary' ? 235 : 250,
            borderHex: palette.border,
            borderWidth: 2.5,
            shadowAlpha: variant === 'disabled' ? 20 : 85,
            topHighlight: variant !== 'disabled',
        });

        const lblNode = this.createLabel('Label', labelText, fontSize, palette.text, width - 16, height - 6, palette.outline, 2);
        btn.addChild(lblNode);

        if (onClick && variant !== 'disabled') {
            btn.on(Node.EventType.TOUCH_START, () => {
                Tween.stopAllByTarget(btn);
                tween(btn).to(0.06, { scale: new Vec3(0.95, 0.95, 1) }).start();
            });
            btn.on(Node.EventType.TOUCH_CANCEL, () => {
                Tween.stopAllByTarget(btn);
                tween(btn).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
            });
            btn.on(Node.EventType.TOUCH_END, () => {
                Tween.stopAllByTarget(btn);
                tween(btn).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
                onClick();
            });
        }

        return btn;
    }

    /**
     * 创建精致带描边文本节点。
     */
    static createLabel(
        name: string,
        text: string,
        fontSize: number,
        colorHex: string,
        width: number,
        height: number,
        outlineHex?: string,
        outlineWidth = 2
    ): Node {
        const node = new Node(name);
        const ui = node.addComponent(UITransform);
        ui.setContentSize(width, height);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = Math.round(fontSize * 1.28);
        label.color = hexColor(colorHex, 255);
        label.enableWrapText = true;
        label.overflow = Label.Overflow.SHRINK;

        if (outlineHex) {
            const outline = node.addComponent(LabelOutline);
            outline.color = hexColor(outlineHex, 220);
            outline.width = outlineWidth;
        }
        return node;
    }

    /**
     * 创建双层柔和胶囊进度条（♥HP / ◆护盾 / ★XP 通用）。
     */
    static createProgressBar(
        name: string,
        width: number,
        height: number,
        ratio: number,
        fillHex: string,
        trackHex: string,
        text?: string
    ): Node {
        const node = new Node(name);
        const ui = node.addComponent(UITransform);
        ui.setContentSize(width, height);
        const g = node.addComponent(Graphics);
        const r = height * 0.48;
        const x = -width * 0.5;
        const y = -height * 0.5;

        // 轨道
        g.fillColor = hexColor(trackHex, 235);
        g.roundRect(x, y, width, height, r);
        g.fill();

        // 填充
        const clamped = Math.max(0, Math.min(1, ratio));
        if (clamped > 0.01) {
            const fillW = Math.max(height, width * clamped);
            g.fillColor = hexColor(fillHex, 255);
            g.roundRect(x + 1, y + 1, Math.min(width - 2, fillW - 2), height - 2, Math.max(4, r - 1));
            g.fill();

            // 顶部细高光
            g.fillColor = new Color(255, 255, 255, 90);
            g.roundRect(x + 4, y + height * 0.55, Math.max(4, Math.min(width - 8, fillW - 8)), Math.max(2, height * 0.22), 3);
            g.fill();
        }

        // 外边框
        g.strokeColor = new Color(255, 240, 248, 170);
        g.lineWidth = 1.5;
        g.roundRect(x, y, width, height, r);
        g.stroke();

        if (text) {
            const lbl = this.createLabel('Value', text, Math.max(11, Math.round(height * 0.62)), '#FFFFFF', width - 8, height, '#2E182B', 2);
            node.addChild(lbl);
        }
        return node;
    }

    /**
     * 异步加载技能/融合图标（assets/resources/art/skills/*），内置 SpriteFrame 缓存避免重复 IO。
     */
    static createIconSprite(name: string, iconPath: string | undefined, size: number): Node {
        const node = new Node(name);
        const ui = node.addComponent(UITransform);
        ui.setContentSize(size, size);
        const sprite = node.addComponent(Sprite);
        if (!iconPath) return node;

        const cleanKey = iconPath.replace(/\.png$/i, '');
        const cached = ICON_SF_CACHE.get(cleanKey);
        if (cached) {
            sprite.spriteFrame = cached;
            ui.setContentSize(size, size);
            return node;
        }

        resources.load(`${cleanKey}/spriteFrame`, SpriteFrame, (err, sf) => {
            if (!err && sf) {
                ICON_SF_CACHE.set(cleanKey, sf);
                if (sprite.isValid) {
                    sprite.spriteFrame = sf;
                    ui.setContentSize(size, size);
                }
                return;
            }
            resources.load(cleanKey, ImageAsset, (imgErr, img) => {
                if (imgErr || !img) return;
                const tex = new Texture2D();
                tex.image = img;
                const sf2 = new SpriteFrame();
                sf2.texture = tex;
                ICON_SF_CACHE.set(cleanKey, sf2);
                if (sprite.isValid) {
                    sprite.spriteFrame = sf2;
                    ui.setContentSize(size, size);
                }
            });
        });
        return node;
    }

    /**
     * 零重建原地更新进度条 Graphics 与文本（供战斗 HUD 高频刷新使用，杜绝节点重建抽帧）。
     */
    static redrawProgressBar(
        node: Node,
        width: number,
        height: number,
        ratio: number,
        fillHex: string,
        trackHex: string,
        text?: string
    ): void {
        const g = node.getComponent(Graphics);
        if (g) {
            g.clear();
            const r = height * 0.48;
            const x = -width * 0.5;
            const y = -height * 0.5;
            g.fillColor = hexColor(trackHex, 235);
            g.roundRect(x, y, width, height, r);
            g.fill();

            const clamped = Math.max(0, Math.min(1, ratio));
            if (clamped > 0.01) {
                const fillW = Math.max(height, width * clamped);
                g.fillColor = hexColor(fillHex, 255);
                g.roundRect(x + 1, y + 1, Math.min(width - 2, fillW - 2), height - 2, Math.max(4, r - 1));
                g.fill();
            }

            g.strokeColor = hexColor('#FFF0F8', 170);
            g.lineWidth = 1.5;
            g.roundRect(x, y, width, height, r);
            g.stroke();
        }
        if (text !== undefined) {
            const valNode = node.getChildByName('Value');
            const lbl = valNode?.getComponent(Label);
            if (lbl && lbl.string !== text) {
                lbl.string = text;
            }
        }
    }

    /**
     * 加载全新 V2.2 背景图到 Sprite 节点，支持自动 Cover 铺满与平滑淡入。
     */
    static applyBackgroundTexture(
        bgSprite: Sprite,
        scrimGraphic: Graphics,
        resourceKey: string,
        fallbackColor: string,
        scrimColor: string,
        scrimOpacity: number,
        viewportWidth: number,
        viewportHeight: number
    ): void {
        const ui = bgSprite.node.getComponent(UITransform) ?? bgSprite.node.addComponent(UITransform);
        ui.setContentSize(viewportWidth, viewportHeight);

        // 先绘制回退底色与氛围遮罩，避免切换闪黑
        scrimGraphic.clear();
        scrimGraphic.fillColor = hexColor(fallbackColor, 255);
        scrimGraphic.rect(-viewportWidth * 0.5, -viewportHeight * 0.5, viewportWidth, viewportHeight);
        scrimGraphic.fill();

        const applyCover = (sf: SpriteFrame) => {
            if (!bgSprite.isValid) return;
            bgSprite.spriteFrame = sf;
            const orig = sf.originalSize;
            if (orig.width > 0 && orig.height > 0) {
                const scale = Math.max(viewportWidth / orig.width, viewportHeight / orig.height);
                ui.setContentSize(orig.width * scale, orig.height * scale);
            }
            // 重绘纯氛围遮罩（透明露出底层精美背景图）
            scrimGraphic.clear();
            if (scrimOpacity > 0.01) {
                scrimGraphic.fillColor = hexColor(scrimColor, Math.round(scrimOpacity * 255));
                scrimGraphic.rect(-viewportWidth * 0.5, -viewportHeight * 0.5, viewportWidth, viewportHeight);
                scrimGraphic.fill();
            }
            const op = bgSprite.node.getComponent(UIOpacity) ?? bgSprite.node.addComponent(UIOpacity);
            op.opacity = 255;
        };

        // Cocos 3.8 中 jpg 资源既可能以 /spriteFrame 加载，也可能以 ImageAsset 加载
        resources.load(`${resourceKey}/spriteFrame`, SpriteFrame, (err, sf) => {
            if (!err && sf) {
                applyCover(sf);
                return;
            }
            resources.load(resourceKey, ImageAsset, (imgErr, img) => {
                if (imgErr || !img) return;
                const tex = new Texture2D();
                tex.image = img;
                const sf2 = new SpriteFrame();
                sf2.texture = tex;
                applyCover(sf2);
            });
        });
    }
}
