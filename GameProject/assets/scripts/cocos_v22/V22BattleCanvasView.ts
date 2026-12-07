import { Color, Graphics, Node, UITransform } from 'cc';
import { GameFacade } from '../game/GameFacade';
import { UI_PALETTE } from '../game/ui/UITheme';
import { hexColor } from './StorybookUIKit';

interface ActiveVfx {
    kind: 'ring' | 'lightning' | 'burst';
    skillId: string;
    isFusion: boolean;
    x: number;
    y: number;
    tx?: number;
    ty?: number;
    maxRadius: number;
    age: number;
    duration: number;
}

/**
 * 《萤火软糖森林 V2.2》梦幻手绘软糖星光风战斗实景渲染层。
 *
 * 12 种基础技能 & 12 种融合技能差异化视觉表现：
 * - 星辉弹 / 融合星弹：发光四角星芒 + 樱粉/紫金双色拖尾
 * - 泡泡炮 (bubble)：半透明虹彩软糖大泡 + 白色高光弧
 * - 月刃 (moonblade)：银蓝樱粉弯月弧光斩击
 * - 雷电 (thunder)：亮青/金黄折线闪电链
 * - 星环 (orbit)：围绕主角持续旋转的 2~5 枚发光星环光球 + 柔和星轨
 * - 脉冲花 (pulse) / 糖霜 (frost) / 光环 (aura)：扩散型多层樱花粉/冰晶青波纹
 * - 召唤物 (lantern / fountain)：漂浮发光灯笼与星光攻击连线
 */
export class V22BattleCanvasView {
    readonly rootNode: Node;
    private readonly g: Graphics;
    private viewHalfW = 520;
    private viewHalfH = 320;
    private pulsePhase = 0;
    private orbitPhase = 0;
    private readonly vfxList: ActiveVfx[] = [];
    private static readonly MAX_VFX = 32;

    constructor(width: number, height: number) {
        this.rootNode = new Node('V22BattleCanvas');
        const ui = this.rootNode.addComponent(UITransform);
        ui.setContentSize(width, height);
        this.viewHalfW = width * 0.5 + 64;
        this.viewHalfH = height * 0.5 + 64;
        this.g = this.rootNode.addComponent(Graphics);
    }

    resize(width: number, height: number): void {
        const ui = this.rootNode.getComponent(UITransform);
        ui?.setContentSize(width, height);
        this.viewHalfW = width * 0.5 + 64;
        this.viewHalfH = height * 0.5 + 64;
    }

    /**
     * 触发来自 SkillBehaviorExecutor 或击杀事件的即时视觉特效。
     */
    pushSkillVfx(payload: {
        skillId: string;
        isFusion?: boolean;
        behaviorType: string;
        originX: number;
        originY: number;
        targetX: number;
        targetY: number;
        radius: number;
    }): void {
        if (this.vfxList.length >= V22BattleCanvasView.MAX_VFX) {
            this.vfxList.shift();
        }
        if (payload.behaviorType === 'pulse' || payload.behaviorType === 'aura') {
            this.vfxList.push({
                kind: 'ring',
                skillId: payload.skillId,
                isFusion: Boolean(payload.isFusion),
                x: payload.originX,
                y: payload.originY,
                maxRadius: Math.max(80, payload.radius),
                age: 0,
                duration: 0.42,
            });
        } else if (payload.behaviorType === 'summon') {
            this.vfxList.push({
                kind: 'lightning',
                skillId: payload.skillId,
                isFusion: Boolean(payload.isFusion),
                x: payload.originX,
                y: payload.originY,
                tx: payload.targetX,
                ty: payload.targetY,
                maxRadius: 30,
                age: 0,
                duration: 0.24,
            });
        }
    }

    pushKillBurst(x: number, y: number): void {
        if (this.vfxList.length >= V22BattleCanvasView.MAX_VFX) {
            this.vfxList.shift();
        }
        this.vfxList.push({
            kind: 'burst',
            skillId: 'kill',
            isFusion: false,
            x,
            y,
            maxRadius: 34,
            age: 0,
            duration: 0.28,
        });
    }

    render(facade: GameFacade, dtSec: number, reduceFlash: boolean): void {
        this.pulsePhase += dtSec * (reduceFlash ? 1.5 : 4.5);
        this.orbitPhase += dtSec * 2.8;
        const g = this.g;
        g.clear();

        if (facade.navigation.getState().currentPage !== 'UI-RUN') return;

        const player = facade.player.getPlayer();
        const camX = player.position.x;
        const camY = player.position.y;
        const toScreenX = (wx: number) => wx - camX;
        const toScreenY = (wy: number) => wy - camY;

        // 1. 柔和星光草地参考点
        this.drawSubtleForestDots(camX, camY);

        // 2. Boss 地面危险预警圈（双重编码：脉冲描边 + 暖金内环，绝不被技能覆盖）
        for (const boss of facade.bosses.getActiveBosses()) {
            if (boss.telegraphTimer > 0) {
                const bx = toScreenX(boss.entity.position.x);
                const by = toScreenY(boss.entity.position.y);
                const r = boss.telegraphRadius;
                const alpha = reduceFlash ? 90 : Math.round(70 + Math.abs(Math.sin(this.pulsePhase)) * 75);
                g.fillColor = hexColor(UI_PALETTE.dangerRed, Math.round(alpha * 0.45));
                g.circle(bx, by, r);
                g.fill();

                g.strokeColor = hexColor(UI_PALETTE.dangerRed, 235);
                g.lineWidth = 3;
                g.circle(bx, by, r);
                g.stroke();

                g.strokeColor = hexColor(UI_PALETTE.fireflyGold, 210);
                g.lineWidth = 2;
                g.circle(bx, by, r * 0.65);
                g.stroke();
            }
        }

        // 3. 持续型环绕/光环/召唤技能常驻特效（围绕主角，视觉清晰且柔和）
        this.drawPassiveAndOrbitSkills(facade, reduceFlash);

        // 4. 瞬时技能特效队列（脉冲波纹、闪电链、击杀星尘爆裂）
        this.updateAndDrawVfx(dtSec, toScreenX, toScreenY, reduceFlash);

        // 5. XP 蓝星宝石与四角金星屑（视口裁剪 + 合并单次 fill 批处理，大幅降低 Graphics 顶点提交次数）
        const halfW = this.viewHalfW;
        const halfH = this.viewHalfH;
        const xpGems = facade.enemies.getXpGems();
        if (xpGems.length > 0) {
            g.fillColor = hexColor(UI_PALETTE.xpStarlight, 245);
            for (let i = 0; i < xpGems.length; i++) {
                const xp = xpGems[i];
                if (!xp.active) continue;
                const sx = xp.position.x - camX;
                const sy = xp.position.y - camY;
                if (sx < -halfW || sx > halfW || sy < -halfH || sy > halfH) continue;
                g.moveTo(sx, sy + 6);
                g.lineTo(sx + 6, sy);
                g.lineTo(sx, sy - 6);
                g.lineTo(sx - 6, sy);
                g.close();
            }
            g.fill();
        }
        const stardusts = facade.enemies.getStardust();
        if (stardusts.length > 0) {
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, 245);
            for (let i = 0; i < stardusts.length; i++) {
                const dust = stardusts[i];
                if (!dust.active) continue;
                const sx = dust.position.x - camX;
                const sy = dust.position.y - camY;
                if (sx < -halfW || sx > halfW || sy < -halfH || sy > halfH) continue;
                g.moveTo(sx, sy + 7);
                g.lineTo(sx + 7, sy);
                g.lineTo(sx, sy - 7);
                g.lineTo(sx - 7, sy);
                g.close();
            }
            g.fill();
        }

        // 6. 普通/精英软糖怪（视口裁剪 + 移除高开销 ellipse/roundRect + 零 new Color 分配）
        const enemies = facade.enemies.getEnemies();
        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i];
            if (!enemy.active) continue;
            const ex = enemy.position.x - camX;
            const ey = enemy.position.y - camY;
            const r = enemy.radius;
            if (ex < -halfW - r || ex > halfW + r || ey < -halfH - r || ey > halfH + r) continue;

            const fill = enemy.elite ? '#FF8A5B' : '#D966B8';
            const border = enemy.elite ? UI_PALETTE.fireflyGold : '#FFD1EC';
            g.fillColor = hexColor(fill, 240);
            g.circle(ex, ey, r);
            g.fill();

            g.strokeColor = hexColor(border, 245);
            g.lineWidth = enemy.elite ? 3 : 1.8;
            g.circle(ex, ey, r);
            g.stroke();

            if (enemy.hp < enemy.maxHp) {
                const bw = Math.max(24, r * 2);
                const ratio = Math.max(0, enemy.hp / enemy.maxHp);
                g.fillColor = hexColor('#2E182B', 200);
                g.rect(ex - bw * 0.5, ey + r + 4, bw, 4);
                g.fill();
                g.fillColor = hexColor(UI_PALETTE.hpCrimson, 255);
                g.rect(ex - bw * 0.5, ey + r + 4, bw * ratio, 4);
                g.fill();
            }
        }

        // 7. Boss 实体
        for (const boss of facade.bosses.getActiveBosses()) {
            const bx = toScreenX(boss.entity.position.x);
            const by = toScreenY(boss.entity.position.y);
            const r = boss.entity.radius;
            g.fillColor = hexColor('#6E235C', 245);
            g.circle(bx, by, r);
            g.fill();
            g.strokeColor = hexColor(UI_PALETTE.fireflyGold, 255);
            g.lineWidth = 4;
            g.circle(bx, by, r);
            g.stroke();
        }

        // 8. 玩家萤火小精灵（中心原点 (0, 0)）
        if (player.active) {
            const pr = player.radius;
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, reduceFlash ? 40 : 65);
            g.circle(0, 0, pr * 1.75);
            g.fill();

            g.fillColor = hexColor('#FFF3F8', 255);
            g.circle(0, 0, pr);
            g.fill();
            g.strokeColor = hexColor(UI_PALETTE.primaryPink, 255);
            g.lineWidth = 3;
            g.circle(0, 0, pr);
            g.stroke();

            g.fillColor = hexColor(UI_PALETTE.fireflyGold, 255);
            g.circle(0, 2, pr * 0.42);
            g.fill();

            if (player.shield > 0) {
                g.strokeColor = hexColor(UI_PALETTE.shieldMint, 230);
                g.lineWidth = 3;
                g.circle(0, 0, pr + 7);
                g.stroke();
            }
        }

        // 9. 差异化梦幻弹道渲染（带视口裁剪）
        const projectiles = facade.projectiles.getProjectiles();
        for (let i = 0; i < projectiles.length; i++) {
            const proj = projectiles[i];
            if (!proj.active) continue;
            const px = proj.position.x - camX;
            const py = proj.position.y - camY;
            if (px < -halfW || px > halfW || py < -halfH || py > halfH) continue;
            this.drawStyledProjectile(px, py, proj.velocity.x, proj.velocity.y, proj.radius, proj.skillId, reduceFlash);
        }
    }

    private drawPassiveAndOrbitSkills(facade: GameFacade, reduceFlash: boolean): void {
        const g = this.g;
        const baseSkills = facade.skills.getBaseSkills();
        const fusions = facade.skills.getFusionSkills();

        // 星环（orbit 或包含 orbit 的融合）：围绕玩家旋转 2~5 枚发光樱金光球
        const orbitBase = baseSkills.find((s) => s.id === 'orbit');
        const orbitFusion = fusions.find((f) => f.id.includes('orbit'));
        if (orbitBase || orbitFusion) {
            const orbCount = orbitFusion ? 5 : Math.min(5, 1 + Math.ceil((orbitBase?.level ?? 1) * 0.7));
            const orbR = orbitFusion ? 128 : 96 + (orbitBase?.level ?? 1) * 6;
            const glowHex = orbitFusion ? UI_PALETTE.fusionViolet : UI_PALETTE.primaryPinkGlow;
            const coreHex = orbitFusion ? UI_PALETTE.fireflyGold : '#FFF6FB';

            g.strokeColor = hexColor(glowHex, reduceFlash ? 55 : 85);
            g.lineWidth = 1.6;
            g.circle(0, 0, orbR);
            g.stroke();

            for (let i = 0; i < orbCount; i++) {
                const ang = this.orbitPhase + (Math.PI * 2 * i) / orbCount;
                const ox = Math.cos(ang) * orbR;
                const oy = Math.sin(ang) * orbR;
                g.fillColor = hexColor(glowHex, reduceFlash ? 95 : 135);
                g.circle(ox, oy, 13);
                g.fill();
                g.fillColor = hexColor(coreHex, 250);
                g.circle(ox, oy, 7);
                g.fill();
            }
        }

        // 糖霜/磁力光环柔和范围圈
        const frost = baseSkills.find((s) => s.id === 'frost');
        if (frost) {
            const r = 135 + frost.level * 14;
            g.fillColor = hexColor('#8CE8FF', reduceFlash ? 16 : 26);
            g.circle(0, 0, r);
            g.fill();
            g.strokeColor = hexColor('#B8F2FF', reduceFlash ? 65 : 110);
            g.lineWidth = 1.8;
            g.circle(0, 0, r);
            g.stroke();
        }

        // 萤火灯笼/喷泉召唤物浮空光球
        const lantern = baseSkills.find((s) => s.id === 'lantern' || s.id === 'fountain');
        if (lantern) {
            const lx = Math.cos(-this.orbitPhase * 0.65) * 62;
            const ly = Math.sin(-this.orbitPhase * 0.65) * 62;
            const color = lantern.id === 'fountain' ? UI_PALETTE.shieldMint : UI_PALETTE.fireflyGold;
            g.fillColor = hexColor(color, 115);
            g.circle(lx, ly, 15);
            g.fill();
            g.fillColor = hexColor('#FFFFFF', 240);
            g.circle(lx, ly, 6.5);
            g.fill();
        }
    }

    private updateAndDrawVfx(
        dtSec: number,
        toScreenX: (wx: number) => number,
        toScreenY: (wy: number) => number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        for (let i = this.vfxList.length - 1; i >= 0; i--) {
            const v = this.vfxList[i];
            v.age += dtSec;
            if (v.age >= v.duration) {
                this.vfxList.splice(i, 1);
                continue;
            }
            const t = v.age / v.duration;
            const fade = Math.max(0, 1 - t);
            const sx = toScreenX(v.x);
            const sy = toScreenY(v.y);

            if (v.kind === 'ring') {
                const curR = v.maxRadius * (0.25 + 0.75 * t);
                const hex = v.isFusion
                    ? UI_PALETTE.fusionViolet
                    : v.skillId.includes('frost')
                    ? '#7AE7FF'
                    : UI_PALETTE.primaryPinkGlow;
                g.strokeColor = hexColor(hex, Math.round((reduceFlash ? 130 : 220) * fade));
                g.lineWidth = Math.max(1.5, 5 * fade);
                g.circle(sx, sy, curR);
                g.stroke();

                g.fillColor = hexColor(hex, Math.round((reduceFlash ? 24 : 46) * fade));
                g.circle(sx, sy, curR);
                g.fill();
            } else if (v.kind === 'lightning' && v.tx !== undefined && v.ty !== undefined) {
                const tx = toScreenX(v.tx);
                const ty = toScreenY(v.ty);
                const mx = (sx + tx) * 0.5 + Math.sin(v.age * 45) * 14;
                const my = (sy + ty) * 0.5 + Math.cos(v.age * 45) * 14;
                const hex = v.isFusion ? UI_PALETTE.fusionVioletGlow : '#80F3FF';
                g.strokeColor = hexColor(hex, Math.round(235 * fade));
                g.lineWidth = Math.max(2, 4.5 * fade);
                g.moveTo(sx, sy);
                g.lineTo(mx, my);
                g.lineTo(tx, ty);
                g.stroke();
            } else if (v.kind === 'burst') {
                const curR = v.maxRadius * t;
                g.strokeColor = hexColor(UI_PALETTE.fireflyGold, Math.round((reduceFlash ? 120 : 210) * fade));
                g.lineWidth = Math.max(1.2, 3 * fade);
                g.circle(sx, sy, curR);
                g.stroke();
            }
        }
    }

    private drawStyledProjectile(
        px: number,
        py: number,
        vx: number,
        vy: number,
        radius: number,
        skillId: string,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const speed = Math.hypot(vx, vy) || 1;
        const nx = vx / speed;
        const ny = vy / speed;
        const isFusion = skillId.includes('-');

        if (skillId.includes('bubble')) {
            // 软糖泡泡：半透明樱粉虹彩大泡 + 高光点
            const r = Math.max(9, radius * 1.45);
            g.fillColor = hexColor('#FF9BD2', 115);
            g.circle(px, py, r);
            g.fill();
            g.strokeColor = hexColor('#FFF0F8', 225);
            g.lineWidth = 2;
            g.circle(px, py, r);
            g.stroke();
            g.fillColor = new Color(255, 255, 255, 190);
            g.circle(px - r * 0.3, py + r * 0.3, r * 0.25);
            g.fill();
            return;
        }

        if (skillId.includes('moonblade')) {
            // 弯月斩击波：垂直速度方向的宽弧光
            const angle = Math.atan2(ny, nx);
            const r = Math.max(13, radius * 1.9);
            g.strokeColor = hexColor(isFusion ? UI_PALETTE.fusionVioletGlow : '#C8E6FF', 240);
            g.lineWidth = 4;
            g.arc(px, py, r, angle - 0.9, angle + 0.9, false);
            g.stroke();
            return;
        }

        if (skillId.includes('thunder')) {
            // 雷电球与短电弧尾迹
            g.strokeColor = hexColor('#7AF0FF', 220);
            g.lineWidth = 3;
            g.moveTo(px - nx * 22, py - ny * 22);
            g.lineTo(px - nx * 10 + ny * 6, py - ny * 10 - nx * 6);
            g.lineTo(px, py);
            g.stroke();
            g.fillColor = hexColor('#E8FDFF', 255);
            g.circle(px, py, Math.max(5, radius));
            g.fill();
            return;
        }

        // 星辉弹 & 融合星弹：拖尾 + 发光四角星芒
        const tailLen = isFusion ? 26 : 18;
        const glowHex = isFusion ? UI_PALETTE.fusionViolet : UI_PALETTE.fireflyGold;
        const coreHex = isFusion ? '#FFE6FF' : '#FFFDF2';

        g.strokeColor = hexColor(glowHex, reduceFlash ? 110 : 175);
        g.lineWidth = isFusion ? 5 : 3.5;
        g.moveTo(px - nx * tailLen, py - ny * tailLen);
        g.lineTo(px, py);
        g.stroke();

        g.fillColor = hexColor(glowHex, reduceFlash ? 90 : 130);
        g.circle(px, py, Math.max(8, radius * (isFusion ? 2.1 : 1.7)));
        g.fill();

        this.drawDiamond(px, py, Math.max(6, radius * (isFusion ? 1.5 : 1.2)), coreHex, glowHex);
    }

    private drawSubtleForestDots(camX: number, camY: number): void {
        const g = this.g;
        const spacing = 120;
        const offsetX = -((camX % spacing) + spacing) % spacing;
        const offsetY = -((camY % spacing) + spacing) % spacing;
        g.fillColor = new Color(255, 224, 240, 38);
        for (let x = -540 + offsetX; x <= 540; x += spacing) {
            for (let y = -300 + offsetY; y <= 300; y += spacing) {
                g.circle(x, y, 2.2);
            }
        }
        g.fill();
    }

    private drawDiamond(x: number, y: number, r: number, fillHex: string, borderHex: string): void {
        const g = this.g;
        g.fillColor = hexColor(fillHex, 245);
        g.moveTo(x, y + r);
        g.lineTo(x + r, y);
        g.lineTo(x, y - r);
        g.lineTo(x - r, y);
        g.close();
        g.fill();

        g.strokeColor = hexColor(borderHex, 220);
        g.lineWidth = 1.5;
        g.moveTo(x, y + r);
        g.lineTo(x + r, y);
        g.lineTo(x, y - r);
        g.lineTo(x - r, y);
        g.close();
        g.stroke();
    }
}
