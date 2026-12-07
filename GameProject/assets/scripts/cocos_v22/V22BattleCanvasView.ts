import { Graphics, Node, UITransform } from 'cc';
import { GameFacade } from '../game/GameFacade';
import { UI_PALETTE } from '../game/ui/UITheme';
import { hexColor } from './StorybookUIKit';

type VfxKind =
    | 'sakura_wave'
    | 'snowflake'
    | 'fountain_volley'
    | 'wind_blades'
    | 'bubble_pop'
    | 'lightning_chain'
    | 'moon_ricochet'
    | 'lantern_beam'
    | 'star_spark'
    | 'kill_burst';

interface ActiveVfx {
    kind: VfxKind;
    skillId: string;
    isFusion: boolean;
    x: number;
    y: number;
    tx?: number;
    ty?: number;
    maxRadius: number;
    rays: number;
    seed: number;
    age: number;
    duration: number;
}

export interface SkillVfxPayload {
    skillId: string;
    isFusion?: boolean;
    behaviorType: string;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
    radius: number;
    level?: number;
}

/**
 * 《萤火软糖森林 V2.2》梦幻手绘软糖星光风战斗实景渲染层。
 *
 * 12 种基础技能 + 12 种融合技能完全差异化视觉语言（拒绝同质化圆圈）：
 * - starlight (星辉弹)：锋利四角星芒 + 双色彗星光带，Lv5/6 命中绽放六向星针爆裂
 * - orbit (星环)：虚线星轨 + 1~4 枚拖尾星芒光珠 + 接触十字星花
 * - pulse (脉冲花)：六瓣樱花波纹轮廓（非纯圆）+ 金色花蕊内环
 * - swift (疾风步)：翠青流风尾迹 + 三向弯弧风刃切斩
 * - magnet (星尘磁力)：四向星屑引力罗盘 + 经验宝石吸附光丝
 * - vitality (生命护符)：柔和翠绿/蔷薇双色生命十字微光环绕
 * - moonblade (月牙回旋)：旋转双弧月牙刃 + 折返银蓝弯月弧线
 * - thunder (雷铃连锁)：高能青金电球 + 5 段折线分叉闪电链
 * - lantern (森灵灯柱)：浮空六角暖金灯笼炮台 + 聚焦萤火光束
 * - frost (糖霜环域)：旋转六边形冰晶结界 + 六芒雪花枝晶扩散
 * - fountain (星屑喷泉)：6/8/10 道同步齐射放射星矛烟花
 * - bubble (泡泡糖盾)：虹彩肥皂泡护盾罩（带高光弧）+ 8 颗爆裂小泡泡
 * - 12 种融合技能：紫金强化复合轮廓，同时保留双源技能特征
 */
export class V22BattleCanvasView {
    readonly rootNode: Node;
    private readonly g: Graphics;
    private viewHalfW = 520;
    private viewHalfH = 320;
    private pulsePhase = 0;
    private orbitPhase = 0;
    private vfxSeedCounter = 0;
    private prevPlayerX = 0;
    private prevPlayerY = 0;
    private moveDirX = 1;
    private moveDirY = 0;
    private readonly vfxList: ActiveVfx[] = [];
    private static readonly MAX_VFX = 36;

    constructor(width: number, height: number) {
        this.rootNode = new Node('V22BattleCanvas');
        const ui = this.rootNode.addComponent(UITransform);
        ui.setContentSize(width, height);
        this.viewHalfW = width * 0.5 + 72;
        this.viewHalfH = height * 0.5 + 72;
        this.g = this.rootNode.addComponent(Graphics);
    }

    resize(width: number, height: number): void {
        const ui = this.rootNode.getComponent(UITransform);
        ui?.setContentSize(width, height);
        this.viewHalfW = width * 0.5 + 72;
        this.viewHalfH = height * 0.5 + 72;
    }

    /**
     * 触发来自 ProjectileSystem / SkillBehaviorExecutor 的差异化技能特效。
     */
    pushSkillVfx(payload: SkillVfxPayload): void {
        const sid = payload.skillId || 'starlight';
        const isFusion = Boolean(payload.isFusion || sid.includes('-'));
        const btype = payload.behaviorType || 'pulse';
        const level = payload.level ?? 1;

        const push = (vfx: Omit<ActiveVfx, 'age' | 'seed'>) => {
            if (this.vfxList.length >= V22BattleCanvasView.MAX_VFX) {
                this.vfxList.shift();
            }
            this.vfxSeedCounter += 1;
            this.vfxList.push({ ...vfx, age: 0, seed: this.vfxSeedCounter });
        };

        // 1. 连锁闪电 / 月刃弹射
        if (btype === 'chain') {
            push({
                kind: 'lightning_chain',
                skillId: sid,
                isFusion,
                x: payload.originX,
                y: payload.originY,
                tx: payload.targetX,
                ty: payload.targetY,
                maxRadius: Math.max(24, payload.radius),
                rays: 5,
                duration: 0.28,
            });
            return;
        }
        if (btype === 'bounce') {
            push({
                kind: 'moon_ricochet',
                skillId: sid,
                isFusion,
                x: payload.originX,
                y: payload.originY,
                tx: payload.targetX,
                ty: payload.targetY,
                maxRadius: Math.max(26, payload.radius),
                rays: 3,
                duration: 0.26,
            });
            return;
        }

        // 2. 弹道命中 / 命中星爆 / 融合泡影
        if (btype === 'projectile_hit') {
            if (sid.includes('bubble')) {
                push({
                    kind: 'bubble_pop',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: Math.max(28, payload.radius * 1.15),
                    rays: 6,
                    duration: 0.28,
                });
            } else {
                push({
                    kind: 'star_spark',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: Math.max(20, payload.radius),
                    rays: isFusion ? 6 : 4,
                    duration: 0.2,
                });
            }
            return;
        }

        if (btype === 'pulse_on_hit') {
            if (sid.includes('pulse')) {
                push({
                    kind: 'sakura_wave',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: Math.max(56, payload.radius),
                    rays: 6,
                    duration: 0.36,
                });
            } else if (sid.includes('thunder')) {
                push({
                    kind: 'lightning_chain',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    tx: payload.originX + payload.radius * 0.75,
                    ty: payload.originY + payload.radius * 0.45,
                    maxRadius: Math.max(55, payload.radius),
                    rays: 6,
                    duration: 0.26,
                });
            } else {
                push({
                    kind: 'star_spark',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: Math.max(52, payload.radius),
                    rays: 6,
                    duration: 0.3,
                });
            }
            return;
        }

        // 3. 召唤物攻击（灯柱激光 / 森霜灯域冰晶光束+目标雪花）
        if (btype === 'summon') {
            push({
                kind: 'lantern_beam',
                skillId: sid,
                isFusion,
                x: payload.originX,
                y: payload.originY,
                tx: payload.targetX,
                ty: payload.targetY,
                maxRadius: Math.max(36, payload.radius),
                rays: 6,
                duration: 0.28,
            });
            if (sid.includes('frost')) {
                push({
                    kind: 'snowflake',
                    skillId: sid,
                    isFusion,
                    x: payload.targetX,
                    y: payload.targetY,
                    maxRadius: Math.max(68, payload.radius * 1.4),
                    rays: 6,
                    duration: 0.42,
                });
            }
            return;
        }

        // 4. 星环接触火花（星环花火融合额外绽放樱花波）
        if (btype === 'orbit_hit') {
            push({
                kind: sid === 'orbit-pulse' ? 'sakura_wave' : 'star_spark',
                skillId: sid,
                isFusion,
                x: payload.originX,
                y: payload.originY,
                maxRadius: sid === 'orbit-pulse' ? 54 : 26,
                rays: sid === 'orbit-pulse' ? 6 : 4,
                duration: 0.24,
            });
            return;
        }

        // 5. 范围脉冲 / 光环：按技能 ID 严格区分几何形态，绝不全部画成圆圈！
        if (btype === 'pulse' || btype === 'aura') {
            const r = Math.max(95, payload.radius);
            if (sid === 'fountain') {
                const rays = level >= 6 ? 10 : level >= 3 ? 8 : 6;
                push({
                    kind: 'fountain_volley',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: r,
                    rays,
                    duration: 0.44,
                });
            } else if (sid === 'frost' || sid.includes('frost')) {
                push({
                    kind: 'snowflake',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: r,
                    rays: 6,
                    duration: 0.46,
                });
            } else if (sid === 'swift' || sid === 'pulse-swift') {
                push({
                    kind: 'wind_blades',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: r,
                    rays: sid === 'pulse-swift' ? 4 : 3,
                    duration: 0.38,
                });
            } else if (sid === 'bubble' || sid.includes('bubble')) {
                push({
                    kind: 'bubble_pop',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: r,
                    rays: 8,
                    duration: 0.44,
                });
            } else {
                // pulse (脉冲花) 及其他脉冲型：六瓣樱花波纹
                push({
                    kind: 'sakura_wave',
                    skillId: sid,
                    isFusion,
                    x: payload.originX,
                    y: payload.originY,
                    maxRadius: r,
                    rays: 6,
                    duration: 0.45,
                });
            }
        }
    }

    pushKillBurst(x: number, y: number): void {
        if (this.vfxList.length >= V22BattleCanvasView.MAX_VFX) {
            this.vfxList.shift();
        }
        this.vfxSeedCounter += 1;
        this.vfxList.push({
            kind: 'kill_burst',
            skillId: 'kill',
            isFusion: false,
            x,
            y,
            maxRadius: 30,
            rays: 4,
            seed: this.vfxSeedCounter,
            age: 0,
            duration: 0.26,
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

        // 追踪主角移动朝向，用于疾风步风带尾迹
        const mdx = camX - this.prevPlayerX;
        const mdy = camY - this.prevPlayerY;
        const mLen = Math.hypot(mdx, mdy);
        if (mLen > 0.5) {
            this.moveDirX = mdx / mLen;
            this.moveDirY = mdy / mLen;
        }
        this.prevPlayerX = camX;
        this.prevPlayerY = camY;

        const toScreenX = (wx: number) => wx - camX;
        const toScreenY = (wy: number) => wy - camY;

        // 1. 柔和星光草地参考点
        this.drawSubtleForestDots(camX, camY);

        // 2. Boss 地面危险预警圈（双重编码：脉冲描边 + 暖金内环，最高可读优先级）
        for (const boss of facade.bosses.getActiveBosses()) {
            if (boss.telegraphTimer > 0) {
                const bx = toScreenX(boss.entity.position.x);
                const by = toScreenY(boss.entity.position.y);
                const r = boss.telegraphRadius;
                const alpha = reduceFlash ? 90 : Math.round(70 + Math.abs(Math.sin(this.pulsePhase)) * 75);
                g.fillColor = hexColor(UI_PALETTE.dangerRed, Math.round(alpha * 0.42));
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

        // 3. 常驻/环绕/被动技能差异化光场（星环/六角冰霜结界/浮空灯笼/泡泡护盾/疾风尾迹/磁力光丝/生命十字）
        this.drawPassiveAndOrbitSkills(facade, camX, camY, reduceFlash);

        // 4. 瞬时差异化技能特效（樱花波/六芒雪花/放射星泉/三向风刃/爆裂泡泡/闪电链/月牙弧/灯柱光束/星针爆裂）
        this.updateAndDrawVfx(dtSec, toScreenX, toScreenY, reduceFlash);

        // 5. XP 蓝星宝石与四角金星屑（视口裁剪 + 批处理单次 fill）
        const halfW = this.viewHalfW;
        const halfH = this.viewHalfH;
        const xpGems = facade.enemies.getXpGems();
        if (xpGems.length > 0) {
            let drawn = 0;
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
                drawn++;
            }
            if (drawn > 0) g.fill();
        }
        const stardusts = facade.enemies.getStardust();
        if (stardusts.length > 0) {
            let drawn = 0;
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
                drawn++;
            }
            if (drawn > 0) g.fill();
        }

        // 6. 普通/精英软糖怪（视口裁剪 + 零 new Color 分配）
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
                this.drawBubbleDome(pr + 9, reduceFlash, 1);
            }
        }

        // 9. 差异化梦幻弹道渲染（修复 proj.skill / proj.fusionId 字段，带视口裁剪）
        const projectiles = facade.projectiles.getProjectiles();
        for (let i = 0; i < projectiles.length; i++) {
            const proj = projectiles[i];
            if (!proj.active) continue;
            const px = proj.position.x - camX;
            const py = proj.position.y - camY;
            if (px < -halfW || px > halfW || py < -halfH || py > halfH) continue;
            const resolvedSkillId = proj.fusionId ?? proj.skill ?? 'starlight';
            const isFusion = Boolean(proj.fusionId);
            this.drawStyledProjectile(
                px,
                py,
                proj.velocity.x,
                proj.velocity.y,
                proj.radius,
                resolvedSkillId,
                isFusion,
                proj.life,
                reduceFlash
            );
        }
    }

    private drawPassiveAndOrbitSkills(
        facade: GameFacade,
        camX: number,
        camY: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const baseSkills = facade.skills.getBaseSkills();
        const fusions = facade.skills.getFusionSkills();

        // A. 糖霜环域 (frost)：旋转六边形冰晶结界（非纯圆）+ 6 个顶点冰晶棱角
        const frost = baseSkills.find((s) => s.id === 'frost');
        if (frost) {
            const r = 152 + frost.level * 10;
            const rot = this.orbitPhase * 0.14;
            g.fillColor = hexColor('#7BE8FF', reduceFlash ? 14 : 22);
            this.traceRegularPolygon(0, 0, r, 6, rot);
            g.fill();

            g.strokeColor = hexColor('#B8F4FF', reduceFlash ? 75 : 125);
            g.lineWidth = 2;
            this.traceRegularPolygon(0, 0, r, 6, rot);
            g.stroke();

            // 6 个冰晶角标
            g.strokeColor = hexColor('#E8FCFF', reduceFlash ? 95 : 160);
            g.lineWidth = 1.6;
            for (let i = 0; i < 6; i++) {
                const a = rot + (Math.PI * 2 * i) / 6;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                g.moveTo(ca * (r - 12), sa * (r - 12));
                g.lineTo(ca * (r + 5), sa * (r + 5));
            }
            g.stroke();
        }

        // B. 星尘磁力 (magnet / magnet-vitality)：四向星屑引力罗盘 + 附近吸附光丝
        const magnet = baseSkills.find((s) => s.id === 'magnet');
        const magnetFusion = fusions.find((f) => f.id === 'magnet-vitality' || f.id === 'magnet-starlight');
        if (magnet || magnetFusion) {
            const mr = 58 + (magnet?.level ?? 4) * 5;
            const mHex = magnetFusion ? UI_PALETTE.fusionVioletGlow : '#8CE8FF';
            const rot = -this.orbitPhase * 0.5;
            g.strokeColor = hexColor(mHex, reduceFlash ? 65 : 105);
            g.lineWidth = 1.8;
            for (let i = 0; i < 4; i++) {
                const a = rot + (Math.PI * 0.5) * i;
                this.arcSegment(0, 0, mr, a - 0.28, a + 0.28);
            }
            g.stroke();

            // 轻量化经验吸附光丝（最多绘制 6 条，保持 60 FPS）
            const xpGems = facade.enemies.getXpGems();
            let lines = 0;
            g.strokeColor = hexColor(mHex, reduceFlash ? 48 : 85);
            g.lineWidth = 1.2;
            for (let i = 0; i < xpGems.length && lines < 6; i++) {
                const xp = xpGems[i];
                if (!xp.active) continue;
                const sx = xp.position.x - camX;
                const sy = xp.position.y - camY;
                const distSq = sx * sx + sy * sy;
                if (distSq > 900 && distSq < 260 * 260) {
                    g.moveTo(0, 0);
                    g.lineTo(sx, sy);
                    lines++;
                }
            }
            if (lines > 0) g.stroke();
        }

        // C. 疾风步 (swift / orbit-swift / pulse-swift)：沿移动反方向飘动的翠青流风尾迹
        const swift = baseSkills.find((s) => s.id === 'swift');
        const swiftFusion = fusions.find((f) => f.id.includes('swift'));
        if (swift || swiftFusion) {
            const backX = -this.moveDirX;
            const backY = -this.moveDirY;
            const perpX = -backY;
            const perpY = backX;
            const wHex = swiftFusion ? '#7BFFDF' : '#63F2C6';
            g.strokeColor = hexColor(wHex, reduceFlash ? 85 : 145);
            g.lineWidth = 2.2;
            for (let s = -1; s <= 1; s++) {
                const sway = Math.sin(this.pulsePhase * 1.4 + s * 1.7) * 5;
                const sx0 = backX * 16 + perpX * (s * 11);
                const sy0 = backY * 16 + perpY * (s * 11);
                const sx1 = backX * 34 + perpX * (s * 14 + sway);
                const sy1 = backY * 34 + perpY * (s * 14 + sway);
                const sx2 = backX * 52 + perpX * (s * 9 - sway * 0.6);
                const sy2 = backY * 52 + perpY * (s * 9 - sway * 0.6);
                g.moveTo(sx0, sy0);
                g.lineTo(sx1, sy1);
                g.lineTo(sx2, sy2);
            }
            g.stroke();
        }

        // D. 生命护符 (vitality / magnet-vitality)：柔和漂浮的翠绿-蔷薇生命小十字
        const vitality = baseSkills.find((s) => s.id === 'vitality');
        const vitFusion = fusions.find((f) => f.id === 'magnet-vitality');
        if (vitality || vitFusion) {
            const count = vitFusion ? 3 : 2;
            const vr = 36;
            const vHex = vitFusion ? '#88FFB8' : '#7BF0A5';
            g.strokeColor = hexColor(vHex, reduceFlash ? 110 : 185);
            g.lineWidth = 2.2;
            for (let i = 0; i < count; i++) {
                const a = this.orbitPhase * 0.65 + (Math.PI * 2 * i) / count;
                const cx = Math.cos(a) * vr;
                const cy = Math.sin(a) * vr;
                g.moveTo(cx - 4.5, cy);
                g.lineTo(cx + 4.5, cy);
                g.moveTo(cx, cy - 4.5);
                g.lineTo(cx, cy + 4.5);
            }
            g.stroke();
        }

        // E. 泡泡糖盾 (bubble)：常驻虹彩肥皂泡护盾罩
        const bubble = baseSkills.find((s) => s.id === 'bubble');
        if (bubble) {
            this.drawBubbleDome(31 + bubble.level * 1.5, reduceFlash, 0.85);
        }

        // F. 星环 (orbit / orbit-pulse / orbit-swift / orbit-lantern)：分段虚线星轨 + 拖尾星芒光珠
        const orbitBase = baseSkills.find((s) => s.id === 'orbit');
        const orbitFusion = fusions.find((f) => f.id.includes('orbit'));
        if (orbitBase || orbitFusion) {
            const lv = orbitBase?.level ?? 6;
            const orbCount = orbitFusion ? (orbitFusion.id === 'orbit-lantern' ? 4 : 5) : lv >= 6 ? 4 : lv >= 3 ? 2 : 1;
            const orbR = orbitFusion ? 118 : 90 + Math.min(25, (lv - 1) * 5);
            const speedMul = orbitFusion?.id === 'orbit-swift' ? 1.55 : 1.0;
            const phase = this.orbitPhase * speedMul;

            const glowHex =
                orbitFusion?.id === 'orbit-swift'
                    ? '#7BFFE0'
                    : orbitFusion?.id === 'orbit-lantern'
                    ? UI_PALETTE.fireflyGold
                    : orbitFusion
                    ? UI_PALETTE.fusionViolet
                    : UI_PALETTE.primaryPinkGlow;
            const coreHex = orbitFusion ? '#FFF6D0' : '#FFFFFF';

            // 虚线分段轨道（12 段独立弧线，视觉比实心圆更精致轻盈）
            g.strokeColor = hexColor(glowHex, reduceFlash ? 50 : 90);
            g.lineWidth = 1.6;
            for (let seg = 0; seg < 12; seg++) {
                const a0 = phase * 0.25 + (Math.PI * 2 * seg) / 12;
                this.arcSegment(0, 0, orbR, a0, a0 + 0.24);
            }
            g.stroke();

            for (let i = 0; i < orbCount; i++) {
                const ang = phase + (Math.PI * 2 * i) / orbCount;
                const ox = Math.cos(ang) * orbR;
                const oy = Math.sin(ang) * orbR;

                // 拖尾弧光
                g.strokeColor = hexColor(glowHex, reduceFlash ? 80 : 145);
                g.lineWidth = orbitFusion?.id === 'orbit-swift' ? 4.5 : 3;
                this.arcSegment(0, 0, orbR, ang - (orbitFusion?.id === 'orbit-swift' ? 0.55 : 0.34), ang);
                g.stroke();

                // 光晕 + 四角星珠核（森灵星轨融合画迷你灯笼）
                g.fillColor = hexColor(glowHex, reduceFlash ? 95 : 145);
                g.circle(ox, oy, 11);
                g.fill();
                if (orbitFusion?.id === 'orbit-lantern') {
                    this.drawMiniLantern(ox, oy, 8, UI_PALETTE.fireflyGold);
                } else {
                    this.drawFourPointStar(ox, oy, 9, 3.6, coreHex, glowHex, ang);
                }
            }
        }

        // G. 森灵灯柱 / 森霜灯域 (lantern / lantern-frost)：浮空六角森林灯笼炮台
        const lanternBase = baseSkills.find((s) => s.id === 'lantern');
        const lanternFusion = fusions.find((f) => f.id === 'lantern-frost');
        if (lanternBase || lanternFusion) {
            const ang = -this.orbitPhase * 0.65;
            const lx = Math.cos(ang) * 62;
            const ly = Math.sin(ang) * 62;
            const bodyHex = lanternFusion ? '#7BE8FF' : UI_PALETTE.fireflyGold;
            const glowHex = lanternFusion ? UI_PALETTE.fusionVioletGlow : '#FFB84D';
            g.fillColor = hexColor(glowHex, reduceFlash ? 48 : 80);
            g.circle(lx, ly, 20);
            g.fill();
            this.drawMiniLantern(lx, ly, 11, bodyHex);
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

            switch (v.kind) {
                case 'sakura_wave':
                    this.drawSakuraWaveVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'snowflake':
                    this.drawSnowflakeVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'fountain_volley':
                    this.drawFountainVolleyVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'wind_blades':
                    this.drawWindBladesVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'bubble_pop':
                    this.drawBubblePopVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'lightning_chain':
                    this.drawLightningChainVfx(sx, sy, toScreenX, toScreenY, v, fade, reduceFlash);
                    break;
                case 'moon_ricochet':
                    this.drawMoonRicochetVfx(sx, sy, toScreenX, toScreenY, v, t, fade);
                    break;
                case 'lantern_beam':
                    this.drawLanternBeamVfx(sx, sy, toScreenX, toScreenY, v, fade, reduceFlash);
                    break;
                case 'star_spark':
                    this.drawStarSparkVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
                case 'kill_burst':
                    this.drawKillBurstVfx(sx, sy, v, t, fade, reduceFlash);
                    break;
            }
        }
    }

    /** 脉冲花：6 瓣樱花花瓣波纹 + 内层金色花蕊环（完全告别普通圆圈） */
    private drawSakuraWaveVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const curR = v.maxRadius * (0.28 + 0.72 * t);
        const petals = 6;
        const rot = v.seed * 0.5 + t * 0.55;
        const outerHex = v.isFusion ? UI_PALETTE.fusionVioletGlow : '#FF7EB8';
        const innerHex = v.isFusion ? UI_PALETTE.fireflyGold : '#FFE09E';

        // 外层 6 瓣樱花轮廓（24 顶点波瓣多边形）
        const steps = petals * 4;
        g.fillColor = hexColor(outerHex, Math.round((reduceFlash ? 22 : 44) * fade));
        for (let k = 0; k <= steps; k++) {
            const ang = rot + (Math.PI * 2 * k) / steps;
            const lobe = 0.78 + 0.22 * Math.abs(Math.sin((ang - rot) * (petals * 0.5)));
            const px = sx + Math.cos(ang) * curR * lobe;
            const py = sy + Math.sin(ang) * curR * lobe;
            if (k === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.close();
        g.fill();

        g.strokeColor = hexColor(outerHex, Math.round((reduceFlash ? 145 : 235) * fade));
        g.lineWidth = Math.max(1.8, 4.2 * fade);
        for (let k = 0; k <= steps; k++) {
            const ang = rot + (Math.PI * 2 * k) / steps;
            const lobe = 0.78 + 0.22 * Math.abs(Math.sin((ang - rot) * (petals * 0.5)));
            const px = sx + Math.cos(ang) * curR * lobe;
            const py = sy + Math.sin(ang) * curR * lobe;
            if (k === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.close();
        g.stroke();

        // 内层金色花瓣脉络
        g.strokeColor = hexColor(innerHex, Math.round(180 * fade));
        g.lineWidth = 1.6;
        for (let p = 0; p < petals; p++) {
            const a = rot + (Math.PI * 2 * p) / petals + Math.PI / petals;
            g.moveTo(sx + Math.cos(a) * curR * 0.22, sy + Math.sin(a) * curR * 0.22);
            g.lineTo(sx + Math.cos(a) * curR * 0.72, sy + Math.sin(a) * curR * 0.72);
        }
        g.stroke();
    }

    /** 糖霜环域 / 森霜灯域：6 芒晶体雪花 + 分叉冰晶枝 + 六边形霜环 */
    private drawSnowflakeVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const curR = v.maxRadius * (0.35 + 0.65 * t);
        const rot = v.seed * 0.35 + t * 0.35;
        const hex = v.isFusion ? '#A8E6FF' : '#7BE8FF';

        // 六边形霜环
        g.strokeColor = hexColor(hex, Math.round((reduceFlash ? 120 : 210) * fade));
        g.lineWidth = Math.max(1.5, 3.2 * fade);
        this.traceRegularPolygon(sx, sy, curR, 6, rot);
        g.stroke();

        // 6 条雪花主枝 + 分叉冰晶 V 刺
        g.strokeColor = hexColor('#E8FCFF', Math.round((reduceFlash ? 140 : 235) * fade));
        g.lineWidth = Math.max(1.5, 2.8 * fade);
        const branchStart = curR * 0.58;
        const branchLen = curR * 0.24;
        for (let k = 0; k < 6; k++) {
            const a = rot + (Math.PI * 2 * k) / 6;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            g.moveTo(sx + ca * curR * 0.12, sy + sa * curR * 0.12);
            g.lineTo(sx + ca * curR * 0.96, sy + sa * curR * 0.96);

            const bx = sx + ca * branchStart;
            const by = sy + sa * branchStart;
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(a + 0.6) * branchLen, by + Math.sin(a + 0.6) * branchLen);
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(a - 0.6) * branchLen, by + Math.sin(a - 0.6) * branchLen);
        }
        g.stroke();
    }

    /** 星屑喷泉：6/8/10 道同步向外喷射的放射星矛烟花 */
    private drawFountainVolleyVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const count = Math.max(6, v.rays);
        const headR = v.maxRadius * (0.22 + 0.78 * t);
        const tailR = Math.max(10, headR - v.maxRadius * 0.34);
        const rot = v.seed * 0.42;

        // 放射星光喷流
        g.strokeColor = hexColor(UI_PALETTE.shieldMint, Math.round((reduceFlash ? 140 : 230) * fade));
        g.lineWidth = Math.max(2, 4.2 * fade);
        for (let k = 0; k < count; k++) {
            const a = rot + (Math.PI * 2 * k) / count;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            g.moveTo(sx + ca * tailR, sy + sa * tailR);
            g.lineTo(sx + ca * headR, sy + sa * headR);
        }
        g.stroke();

        // 每道星矛尖端的金白菱形星屑
        g.fillColor = hexColor(UI_PALETTE.fireflyGold, Math.round(245 * fade));
        const tipSize = Math.max(3.5, 6.5 * fade);
        for (let k = 0; k < count; k++) {
            const a = rot + (Math.PI * 2 * k) / count;
            const tx = sx + Math.cos(a) * headR;
            const ty = sy + Math.sin(a) * headR;
            g.moveTo(tx, ty + tipSize);
            g.lineTo(tx + tipSize, ty);
            g.lineTo(tx, ty - tipSize);
            g.lineTo(tx - tipSize, ty);
            g.close();
        }
        g.fill();
    }

    /** 疾风步 Lv4+ / 风行脉冲：三向/四向旋转弯弧风刃（切斩感十足） */
    private drawWindBladesVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const curR = v.maxRadius * (0.3 + 0.7 * t);
        const blades = Math.max(3, v.rays);
        const spin = v.seed * 0.7 + t * 2.4;
        const primaryHex = v.isFusion ? '#A88BFF' : '#63F2C6';
        const rimHex = '#E6FFF7';

        g.strokeColor = hexColor(primaryHex, Math.round((reduceFlash ? 140 : 235) * fade));
        g.lineWidth = Math.max(2.5, 5.5 * fade);
        for (let k = 0; k < blades; k++) {
            const a = spin + (Math.PI * 2 * k) / blades;
            this.arcSegment(sx, sy, curR, a - 0.45, a + 0.45);
        }
        g.stroke();

        // 内层锋利风切白线
        g.strokeColor = hexColor(rimHex, Math.round(215 * fade));
        g.lineWidth = Math.max(1.2, 2.4 * fade);
        for (let k = 0; k < blades; k++) {
            const a = spin + (Math.PI * 2 * k) / blades;
            this.arcSegment(sx, sy, curR * 0.84, a - 0.34, a + 0.34);
        }
        g.stroke();
    }

    /** 泡泡糖盾 Lv3+ / 星泉泡影：8 颗向外飘散爆裂的虹彩小泡泡 */
    private drawBubblePopVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const count = Math.max(6, v.rays);
        const spreadR = v.maxRadius * (0.25 + 0.75 * t);
        const bubbleR = Math.max(4, (11 - 5 * t) * (v.isFusion ? 1.15 : 1));
        const fillHex = v.isFusion ? '#D59BFF' : '#FF9BD2';
        const rimHex = '#FFF2FA';

        for (let k = 0; k < count; k++) {
            const a = v.seed * 0.6 + (Math.PI * 2 * k) / count;
            const bx = sx + Math.cos(a) * spreadR;
            const by = sy + Math.sin(a) * spreadR;
            const br = bubbleR * (k % 2 === 0 ? 1.12 : 0.78);

            g.fillColor = hexColor(fillHex, Math.round((reduceFlash ? 55 : 95) * fade));
            g.circle(bx, by, br);
            g.fill();

            g.strokeColor = hexColor(rimHex, Math.round(230 * fade));
            g.lineWidth = 1.6;
            g.circle(bx, by, br);
            g.stroke();

            // 白色高光小点
            g.fillColor = hexColor('#FFFFFF', Math.round(210 * fade));
            g.circle(bx - br * 0.3, by + br * 0.3, Math.max(1.3, br * 0.24));
            g.fill();
        }
    }

    /** 雷铃连锁 / 月雷星铃：5 段锯齿折线闪电链（外青/紫光晕 + 亮白电芯） */
    private drawLightningChainVfx(
        sx: number,
        sy: number,
        toScreenX: (wx: number) => number,
        toScreenY: (wy: number) => number,
        v: ActiveVfx,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const tx = v.tx !== undefined ? toScreenX(v.tx) : sx + v.maxRadius;
        const ty = v.ty !== undefined ? toScreenY(v.ty) : sy;
        const dx = tx - sx;
        const dy = ty - sy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const segments = 5;

        const ptsX: number[] = [sx];
        const ptsY: number[] = [sy];
        for (let s = 1; s < segments; s++) {
            const frac = s / segments;
            const jitter = Math.sin(v.seed * 13.7 + s * 5.3 + v.age * 35) * Math.min(22, len * 0.16);
            ptsX.push(sx + dx * frac + nx * jitter);
            ptsY.push(sy + dy * frac + ny * jitter);
        }
        ptsX.push(tx);
        ptsY.push(ty);

        // 外层电弧光晕
        const glowHex = v.isFusion ? UI_PALETTE.fusionVioletGlow : '#55E8FF';
        g.strokeColor = hexColor(glowHex, Math.round((reduceFlash ? 150 : 235) * fade));
        g.lineWidth = Math.max(3, 6 * fade);
        g.moveTo(ptsX[0], ptsY[0]);
        for (let s = 1; s <= segments; s++) g.lineTo(ptsX[s], ptsY[s]);
        g.stroke();

        // 内层锋利白金电芯
        g.strokeColor = hexColor('#FFFDE8', Math.round(255 * fade));
        g.lineWidth = Math.max(1.5, 2.6 * fade);
        g.moveTo(ptsX[0], ptsY[0]);
        for (let s = 1; s <= segments; s++) g.lineTo(ptsX[s], ptsY[s]);
        g.stroke();

        // 目标落点电花星点
        this.drawFourPointStar(tx, ty, 12 * fade + 4, 4 * fade + 1.5, '#FFFFFF', glowHex, v.age * 12);
    }

    /** 月牙回旋折返：银蓝/紫金弯月残影弧 */
    private drawMoonRicochetVfx(
        sx: number,
        sy: number,
        toScreenX: (wx: number) => number,
        toScreenY: (wy: number) => number,
        v: ActiveVfx,
        t: number,
        fade: number
    ): void {
        const g = this.g;
        const tx = v.tx !== undefined ? toScreenX(v.tx) : sx + 40;
        const ty = v.ty !== undefined ? toScreenY(v.ty) : sy;
        const mx = (sx + tx) * 0.5 + (ty - sy) * 0.22;
        const my = (sy + ty) * 0.5 - (tx - sx) * 0.22;
        const hex = v.isFusion ? UI_PALETTE.fusionVioletGlow : '#C8E6FF';

        g.strokeColor = hexColor(hex, Math.round(230 * fade));
        g.lineWidth = Math.max(2, 4.5 * fade);
        g.moveTo(sx, sy);
        g.lineTo(mx, my);
        g.lineTo(tx, ty);
        g.stroke();

        // 起点弯月斩痕
        const ang = Math.atan2(ty - sy, tx - sx);
        g.strokeColor = hexColor('#FFFFFF', Math.round(220 * fade));
        g.lineWidth = 2.6 * fade + 1;
        this.arcSegment(sx, sy, 14 + 14 * t, ang - 0.85, ang + 0.85);
        g.stroke();
    }

    /** 森灵灯柱 / 森霜灯域：从浮空灯笼直击敌人的聚焦萤火光束 */
    private drawLanternBeamVfx(
        sx: number,
        sy: number,
        toScreenX: (wx: number) => number,
        toScreenY: (wy: number) => number,
        v: ActiveVfx,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const tx = v.tx !== undefined ? toScreenX(v.tx) : sx;
        const ty = v.ty !== undefined ? toScreenY(v.ty) : sy;
        const beamHex = v.skillId.includes('frost') ? '#7BE8FF' : UI_PALETTE.fireflyGold;

        // 外光束
        g.strokeColor = hexColor(beamHex, Math.round((reduceFlash ? 120 : 195) * fade));
        g.lineWidth = Math.max(3, 7 * fade);
        g.moveTo(sx, sy);
        g.lineTo(tx, ty);
        g.stroke();

        // 白热光芯
        g.strokeColor = hexColor('#FFFDF0', Math.round(250 * fade));
        g.lineWidth = Math.max(1.4, 2.8 * fade);
        g.moveTo(sx, sy);
        g.lineTo(tx, ty);
        g.stroke();

        // 命中处萤火溅射点
        g.fillColor = hexColor(beamHex, Math.round(210 * fade));
        g.circle(tx, ty, Math.max(5, 14 * fade));
        g.fill();
    }

    /** 星辉弹命中/星爆 / 星环接触：4/6 向放射星针火花 */
    private drawStarSparkVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const curR = v.maxRadius * (0.25 + 0.75 * t);
        const rays = Math.max(4, v.rays);
        const rot = v.seed * 0.65;
        const hex = v.isFusion
            ? UI_PALETTE.fusionVioletGlow
            : v.skillId === 'orbit'
            ? UI_PALETTE.primaryPinkGlow
            : UI_PALETTE.fireflyGold;

        g.strokeColor = hexColor(hex, Math.round((reduceFlash ? 150 : 240) * fade));
        g.lineWidth = Math.max(1.6, 3.6 * fade);
        for (let k = 0; k < rays; k++) {
            const a = rot + (Math.PI * 2 * k) / rays;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            g.moveTo(sx + ca * curR * 0.25, sy + sa * curR * 0.25);
            g.lineTo(sx + ca * curR, sy + sa * curR);
        }
        g.stroke();

        this.drawFourPointStar(sx, sy, Math.max(4, curR * 0.42), Math.max(1.8, curR * 0.16), '#FFFFFF', hex, rot);
    }

    /** 击败敌人：金粉四向星尘爆裂 */
    private drawKillBurstVfx(
        sx: number,
        sy: number,
        v: ActiveVfx,
        t: number,
        fade: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const r = v.maxRadius * t;
        const rot = v.seed * 0.8;
        g.strokeColor = hexColor(UI_PALETTE.fireflyGold, Math.round((reduceFlash ? 120 : 210) * fade));
        g.lineWidth = Math.max(1.4, 2.8 * fade);
        for (let k = 0; k < 4; k++) {
            const a = rot + (Math.PI * 0.5) * k;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            g.moveTo(sx + ca * r * 0.4, sy + sa * r * 0.4);
            g.lineTo(sx + ca * r, sy + sa * r);
        }
        g.stroke();
    }

    /**
     * 差异化弹道绘制：每种弹道技能拥有一眼可辨的几何轮廓与专属色彩。
     */
    private drawStyledProjectile(
        px: number,
        py: number,
        vx: number,
        vy: number,
        radius: number,
        skillId: string,
        isFusion: boolean,
        life: number,
        reduceFlash: boolean
    ): void {
        const g = this.g;
        const speed = Math.hypot(vx, vy) || 1;
        const nx = vx / speed;
        const ny = vy / speed;
        const angle = Math.atan2(ny, nx);

        // 1. 泡泡系（星泉泡影 fountain-bubble / bubble）：虹彩星核泡泡
        if (skillId.includes('bubble')) {
            const r = Math.max(10, radius * 1.6);
            g.fillColor = hexColor(isFusion ? '#D59BFF' : '#FF9BD2', 115);
            g.circle(px, py, r);
            g.fill();
            g.strokeColor = hexColor('#FFF0F8', 235);
            g.lineWidth = 2;
            g.circle(px, py, r);
            g.stroke();
            this.drawFourPointStar(px, py, r * 0.55, r * 0.22, '#FFFDF0', UI_PALETTE.fireflyGold, life * 6);
            g.fillColor = hexColor('#FFFFFF', 210);
            g.circle(px - r * 0.34, py + r * 0.34, r * 0.22);
            g.fill();
            return;
        }

        // 2. 月刃系（月牙回旋 moonblade / 月雷星铃 moonblade-thunder）：旋转双弧弯月刀刃
        if (skillId.includes('moonblade')) {
            const spin = angle + life * 11;
            const r = Math.max(15, radius * 2.2);
            const bladeHex = isFusion ? UI_PALETTE.fusionVioletGlow : '#C8E8FF';
            const edgeHex = isFusion ? UI_PALETTE.fireflyGold : '#FFFFFF';

            // 外弧月身
            g.strokeColor = hexColor(bladeHex, 240);
            g.lineWidth = 5.5;
            this.arcSegment(px, py, r, spin - 1.05, spin + 1.05);
            g.stroke();
            // 内缘亮刃
            g.strokeColor = hexColor(edgeHex, 255);
            g.lineWidth = 2.2;
            this.arcSegment(px, py, r - 2.5, spin - 0.88, spin + 0.88);
            g.stroke();

            // 月雷星铃融合：额外带青色电火花尾迹
            if (skillId.includes('thunder')) {
                g.strokeColor = hexColor('#66F0FF', 235);
                g.lineWidth = 2.4;
                g.moveTo(px - nx * 24, py - ny * 24);
                g.lineTo(px - nx * 12 + ny * 7, py - ny * 12 - nx * 7);
                g.lineTo(px, py);
                g.stroke();
            }
            return;
        }

        // 3. 雷电系（雷铃连锁 thunder）：高能锯齿电弧球
        if (skillId.includes('thunder')) {
            const zig = Math.sin(life * 55) * 7;
            g.strokeColor = hexColor('#55E8FF', 235);
            g.lineWidth = 3.6;
            g.moveTo(px - nx * 28, py - ny * 28);
            g.lineTo(px - nx * 15 + ny * zig, py - ny * 15 - nx * zig);
            g.lineTo(px - nx * 6 - ny * zig * 0.8, py - ny * 6 + nx * zig * 0.8);
            g.lineTo(px, py);
            g.stroke();

            g.fillColor = hexColor('#55E8FF', 135);
            g.circle(px, py, Math.max(9, radius * 1.4));
            g.fill();
            g.fillColor = hexColor('#FFFFFF', 255);
            g.circle(px, py, Math.max(4.5, radius * 0.72));
            g.fill();
            return;
        }

        // 4. 流光追猎 (starlight-swift)：超高速翠紫流星针 + 双风带
        if (skillId === 'starlight-swift') {
            const pxPerp = -ny;
            const pyPerp = nx;
            g.strokeColor = hexColor('#7BFFDF', 210);
            g.lineWidth = 2.4;
            g.moveTo(px - nx * 34 + pxPerp * 5, py - ny * 34 + pyPerp * 5);
            g.lineTo(px, py);
            g.moveTo(px - nx * 34 - pxPerp * 5, py - ny * 34 - pyPerp * 5);
            g.lineTo(px, py);
            g.stroke();

            // 尖锐流星矛头
            g.fillColor = hexColor('#FFFFFF', 255);
            g.moveTo(px + nx * 13, py + ny * 13);
            g.lineTo(px - nx * 7 + pxPerp * 5.5, py - ny * 7 + pyPerp * 5.5);
            g.lineTo(px - nx * 3, py - ny * 3);
            g.lineTo(px - nx * 7 - pxPerp * 5.5, py - ny * 7 - pyPerp * 5.5);
            g.close();
            g.fill();
            return;
        }

        // 5. 引力彗星 (magnet-starlight)：带引力环的紫金重彗星
        if (skillId === 'magnet-starlight') {
            const tailLen = 30;
            g.strokeColor = hexColor(UI_PALETTE.fusionViolet, 190);
            g.lineWidth = 6;
            g.moveTo(px - nx * tailLen, py - ny * tailLen);
            g.lineTo(px, py);
            g.stroke();

            g.strokeColor = hexColor('#8CE8FF', 210);
            g.lineWidth = 2;
            g.circle(px, py, 14 + Math.sin(life * 14) * 2);
            g.stroke();

            this.drawFourPointStar(px, py, 11, 4.8, '#FFFDF0', UI_PALETTE.fusionVioletGlow, life * 8);
            return;
        }

        // 6. 星轨裂光 (starlight-orbit)：紫金星矛 + 弹体自带双微星环
        if (skillId === 'starlight-orbit') {
            g.strokeColor = hexColor(UI_PALETTE.fusionViolet, 210);
            g.lineWidth = 4.5;
            g.moveTo(px - nx * 26, py - ny * 26);
            g.lineTo(px, py);
            g.stroke();

            const satAng = life * 12;
            const sr = 12;
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, 240);
            g.circle(px + Math.cos(satAng) * sr, py + Math.sin(satAng) * sr, 3.6);
            g.circle(px - Math.cos(satAng) * sr, py - Math.sin(satAng) * sr, 3.6);
            g.fill();

            this.drawFourPointStar(px, py, 11, 4.4, '#FFE8FF', UI_PALETTE.fusionVioletGlow, angle);
            return;
        }

        // 7. 脉冲星矛 (pulse-starlight)：细长紫金星光长矛 + 樱粉箭尾
        if (skillId === 'pulse-starlight') {
            const pxPerp = -ny;
            const pyPerp = nx;
            g.strokeColor = hexColor(UI_PALETTE.primaryPinkGlow, 225);
            g.lineWidth = 4;
            g.moveTo(px - nx * 28, py - ny * 28);
            g.lineTo(px + nx * 10, py + ny * 10);
            g.stroke();

            g.fillColor = hexColor(UI_PALETTE.fusionVioletGlow, 250);
            g.moveTo(px + nx * 15, py + ny * 15);
            g.lineTo(px - nx * 5 + pxPerp * 7, py - ny * 5 + pyPerp * 7);
            g.lineTo(px - nx * 1, py - ny * 1);
            g.lineTo(px - nx * 5 - pxPerp * 7, py - ny * 5 - pyPerp * 7);
            g.close();
            g.fill();
            return;
        }

        // 8. 星辉弹 (starlight 默认)：锋利四角星芒 + 樱金双层彗尾
        const tailLen = isFusion ? 26 : 20;
        const glowHex = isFusion ? UI_PALETTE.fusionViolet : UI_PALETTE.fireflyGold;
        const rimHex = isFusion ? UI_PALETTE.fusionVioletGlow : UI_PALETTE.primaryPinkGlow;
        const coreHex = isFusion ? '#FFE8FF' : '#FFFDF2';

        g.strokeColor = hexColor(rimHex, reduceFlash ? 95 : 155);
        g.lineWidth = isFusion ? 6 : 4.5;
        g.moveTo(px - nx * tailLen, py - ny * tailLen);
        g.lineTo(px, py);
        g.stroke();

        g.strokeColor = hexColor(glowHex, reduceFlash ? 140 : 220);
        g.lineWidth = isFusion ? 3 : 2.2;
        g.moveTo(px - nx * (tailLen * 0.72), py - ny * (tailLen * 0.72));
        g.lineTo(px, py);
        g.stroke();

        g.fillColor = hexColor(glowHex, reduceFlash ? 70 : 115);
        g.circle(px, py, Math.max(9, radius * 1.55));
        g.fill();

        this.drawFourPointStar(
            px,
            py,
            Math.max(8, radius * (isFusion ? 1.7 : 1.45)),
            Math.max(3.2, radius * 0.55),
            coreHex,
            glowHex,
            angle
        );
    }

    /** 虹彩泡泡护盾罩（带高光弯弧与小漂浮泡） */
    private drawBubbleDome(r: number, reduceFlash: boolean, opacityScale: number): void {
        const g = this.g;
        g.fillColor = hexColor('#98F5E1', Math.round((reduceFlash ? 24 : 38) * opacityScale));
        g.circle(0, 0, r);
        g.fill();

        g.strokeColor = hexColor(UI_PALETTE.shieldMint, Math.round(215 * opacityScale));
        g.lineWidth = 2.4;
        g.circle(0, 0, r);
        g.stroke();

        // 肥皂泡左上高光弧
        g.strokeColor = hexColor('#FFFFFF', Math.round(210 * opacityScale));
        g.lineWidth = 2.2;
        this.arcSegment(0, 0, r - 4, Math.PI * 0.58, Math.PI * 0.92);
        g.stroke();

        // 边缘漂浮 2 颗微泡
        const a1 = this.orbitPhase * 0.55;
        g.strokeColor = hexColor('#FFD6EC', Math.round(180 * opacityScale));
        g.lineWidth = 1.4;
        g.circle(Math.cos(a1) * (r + 3), Math.sin(a1) * (r + 3), 3.2);
        g.circle(Math.cos(a1 + 3.1) * (r + 2), Math.sin(a1 + 3.1) * (r + 2), 2.4);
        g.stroke();
    }

    /** 浮空六角森林灯笼 */
    private drawMiniLantern(x: number, y: number, r: number, bodyHex: string): void {
        const g = this.g;
        // 灯笼主灯身（六边形）
        g.fillColor = hexColor(bodyHex, 240);
        this.traceRegularPolygon(x, y, r, 6, Math.PI / 6);
        g.fill();
        g.strokeColor = hexColor('#FFF9E0', 240);
        g.lineWidth = 1.6;
        this.traceRegularPolygon(x, y, r, 6, Math.PI / 6);
        g.stroke();

        // 顶部与底部深木灯帽
        g.fillColor = hexColor('#4A2538', 250);
        g.rect(x - r * 0.55, y + r * 0.72, r * 1.1, 3.2);
        g.rect(x - r * 0.45, y - r * 0.95, r * 0.9, 2.8);
        g.fill();

        // 中心暖白烛芯
        g.fillColor = hexColor('#FFFFFF', 255);
        g.circle(x, y, r * 0.36);
        g.fill();
    }

    /** 锋利四角星（8 顶点真正星芒，绝非普通菱形） */
    private drawFourPointStar(
        x: number,
        y: number,
        outerR: number,
        innerR: number,
        fillHex: string,
        borderHex: string,
        rotation: number
    ): void {
        const g = this.g;
        const trace = () => {
            for (let k = 0; k < 8; k++) {
                const a = rotation + (Math.PI * k) / 4;
                const rad = k % 2 === 0 ? outerR : innerR;
                const vx = x + Math.cos(a) * rad;
                const vy = y + Math.sin(a) * rad;
                if (k === 0) g.moveTo(vx, vy);
                else g.lineTo(vx, vy);
            }
            g.close();
        };
        g.fillColor = hexColor(fillHex, 255);
        trace();
        g.fill();
        g.strokeColor = hexColor(borderHex, 235);
        g.lineWidth = 1.4;
        trace();
        g.stroke();
    }

    private arcSegment(cx: number, cy: number, r: number, startAngle: number, endAngle: number): void {
        this.g.moveTo(cx + Math.cos(startAngle) * r, cy + Math.sin(startAngle) * r);
        this.g.arc(cx, cy, r, startAngle, endAngle, false);
    }

    private traceRegularPolygon(cx: number, cy: number, r: number, sides: number, rot: number): void {
        const g = this.g;
        for (let i = 0; i < sides; i++) {
            const a = rot + (Math.PI * 2 * i) / sides;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.close();
    }

    private drawSubtleForestDots(camX: number, camY: number): void {
        const g = this.g;
        const spacing = 120;
        const offsetX = -((camX % spacing) + spacing) % spacing;
        const offsetY = -((camY % spacing) + spacing) % spacing;
        g.fillColor = hexColor('#FFE0F0', 38);
        for (let x = -540 + offsetX; x <= 540; x += spacing) {
            for (let y = -300 + offsetY; y <= 300; y += spacing) {
                g.circle(x, y, 2.2);
            }
        }
        g.fill();
    }
}
