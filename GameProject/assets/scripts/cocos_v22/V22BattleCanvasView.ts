import { Color, Graphics, Node, UITransform } from 'cc';
import { GameFacade } from '../game/GameFacade';
import { UI_PALETTE } from '../game/ui/UITheme';
import { hexColor } from './StorybookUIKit';

/**
 * 《萤火软糖森林 V2.2》手绘绘本风俯视角战斗实景渲染层。
 * 直接消费 GameFacade 中的玩家、敌人、Boss、弹道、XP 宝石、星屑实体并实时绘制。
 * 视觉层级：地面危险预警圈 -> 掉落物 -> 普通/精英软糖怪 -> Boss -> 玩家萤火精灵 -> 发光弹道。
 */
export class V22BattleCanvasView {
    readonly rootNode: Node;
    private readonly g: Graphics;
    private pulsePhase = 0;

    constructor(width: number, height: number) {
        this.rootNode = new Node('V22BattleCanvas');
        const ui = this.rootNode.addComponent(UITransform);
        ui.setContentSize(width, height);
        this.g = this.rootNode.addComponent(Graphics);
    }

    resize(width: number, height: number): void {
        const ui = this.rootNode.getComponent(UITransform);
        ui?.setContentSize(width, height);
    }

    render(facade: GameFacade, dtSec: number, reduceFlash: boolean): void {
        this.pulsePhase += dtSec * (reduceFlash ? 1.5 : 4.5);
        const g = this.g;
        g.clear();

        if (facade.navigation.getState().currentPage !== 'UI-RUN') return;

        const player = facade.player.getPlayer();
        const camX = player.position.x;
        const camY = player.position.y;
        const toScreenX = (wx: number) => wx - camX;
        const toScreenY = (wy: number) => wy - camY;

        // 1. 柔和战场网格点缀（极低透明度，帮助感知移动速度）
        this.drawSubtleForestDots(camX, camY);

        // 2. Boss 地面危险预警圈（双重编码：脉冲描边 + 警示十字，绝不被技能覆盖）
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

                // 内环识别圈
                g.strokeColor = hexColor(UI_PALETTE.fireflyGold, 210);
                g.lineWidth = 2;
                g.circle(bx, by, r * 0.65);
                g.stroke();
            }
        }

        // 3. XP 蓝星宝石与四角金星屑
        for (const xp of facade.enemies.getXpGems()) {
            if (!xp.active) continue;
            const x = toScreenX(xp.position.x);
            const y = toScreenY(xp.position.y);
            this.drawDiamond(x, y, 6, UI_PALETTE.xpStarlight, '#E6F7FF');
        }
        for (const dust of facade.enemies.getStardust()) {
            if (!dust.active) continue;
            const x = toScreenX(dust.position.x);
            const y = toScreenY(dust.position.y);
            this.drawDiamond(x, y, 7, UI_PALETTE.fireflyGold, '#FFF7D6');
        }

        // 4. 普通/精英软糖怪
        for (const enemy of facade.enemies.getEnemies()) {
            if (!enemy.active) continue;
            const ex = toScreenX(enemy.position.x);
            const ey = toScreenY(enemy.position.y);
            const r = enemy.radius;

            // 投影
            g.fillColor = hexColor('#2E182B', 80);
            g.ellipse(ex, ey - r * 0.72, r * 0.9, r * 0.4);
            g.fill();

            // 软糖主体
            const fill = enemy.isElite ? '#FF8A5B' : '#D966B8';
            const border = enemy.isElite ? UI_PALETTE.fireflyGold : '#FFD1EC';
            g.fillColor = hexColor(fill, 240);
            g.circle(ex, ey, r);
            g.fill();

            // 果冻高光点
            g.fillColor = new Color(255, 255, 255, 165);
            g.circle(ex - r * 0.3, ey + r * 0.3, Math.max(2.5, r * 0.22));
            g.fill();

            g.strokeColor = hexColor(border, 245);
            g.lineWidth = enemy.isElite ? 3 : 2;
            g.circle(ex, ey, r);
            g.stroke();

            // 受伤时显示迷你血条
            if (enemy.hp < enemy.maxHp) {
                const bw = Math.max(24, r * 2);
                const ratio = Math.max(0, enemy.hp / enemy.maxHp);
                g.fillColor = hexColor('#2E182B', 200);
                g.roundRect(ex - bw * 0.5, ey + r + 5, bw, 4, 2);
                g.fill();
                g.fillColor = hexColor(UI_PALETTE.hpCrimson, 255);
                g.roundRect(ex - bw * 0.5, ey + r + 5, bw * ratio, 4, 2);
                g.fill();
            }
        }

        // 5. Boss 实体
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

        // 6. 玩家萤火小精灵（中心原点 (0, 0)）
        if (player.active) {
            const pr = player.radius;
            // 萤火暖金外光晕
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, reduceFlash ? 42 : 68);
            g.circle(0, 0, pr * 1.75);
            g.fill();

            // 软糖精灵主体
            g.fillColor = hexColor('#FFF3F8', 255);
            g.circle(0, 0, pr);
            g.fill();
            g.strokeColor = hexColor(UI_PALETTE.primaryPink, 255);
            g.lineWidth = 3;
            g.circle(0, 0, pr);
            g.stroke();

            // 内芯萤火金点
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, 255);
            g.circle(0, 2, pr * 0.42);
            g.fill();

            // 护盾开启时绘制薄荷青独立光环
            if (player.shield > 0) {
                g.strokeColor = hexColor(UI_PALETTE.shieldMint, 230);
                g.lineWidth = 3;
                g.circle(0, 0, pr + 7);
                g.stroke();
            }
        }

        // 7. 发光星辉弹道
        for (const proj of facade.projectiles.getProjectiles()) {
            if (!proj.active) continue;
            const px = toScreenX(proj.position.x);
            const py = toScreenY(proj.position.y);
            g.fillColor = hexColor(UI_PALETTE.fireflyGold, 110);
            g.circle(px, py, proj.radius * 1.8);
            g.fill();
            g.fillColor = hexColor('#FFFDF0', 255);
            g.circle(px, py, proj.radius);
            g.fill();
        }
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
