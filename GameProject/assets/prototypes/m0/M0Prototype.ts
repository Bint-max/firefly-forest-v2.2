import {
    _decorator,
    Color,
    Component,
    EventKeyboard,
    EventTouch,
    Game,
    game,
    Graphics,
    HorizontalTextAlignment,
    Input,
    input,
    KeyCode,
    Label,
    Layers,
    Node,
    profiler,
    UITransform,
    Vec3,
    VerticalTextAlignment,
} from 'cc';

const { ccclass } = _decorator;

// M0 tuning values. Change these here, not inside the update loop.
const RUN_DURATION = 300;
const PLAYER_SPEED = 220;
const PLAYER_RADIUS = 18;
const PLAYER_MAX_HP = 100;
const INVULNERABILITY_TIME = 0.6;
const ATTACK_RANGE = 520;
const ATTACK_COOLDOWN = 0.45;
const PROJECTILE_SPEED = 760;
const PROJECTILE_DAMAGE = 28;
const PROJECTILE_LIFE = 0.8;
const PROJECTILE_RADIUS = 7;
const MAX_ENEMIES = 100;
const MAX_PROJECTILES = 80;
const JOYSTICK_DEAD_ZONE = 8;
const JOYSTICK_RADIUS = 64;

type RunState = 'running' | 'paused' | 'dead' | 'won';
type EnemyKind = 'chaser' | 'runner' | 'brute';

interface Enemy {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    radius: number;
    speed: number;
    damage: number;
    kind: EnemyKind;
}

interface Projectile {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
}

const C = {
    bg: new Color(14, 30, 32, 255),
    field: new Color(31, 62, 55, 255),
    fieldLine: new Color(91, 125, 94, 80),
    ink: new Color(237, 232, 204, 255),
    muted: new Color(163, 181, 160, 255),
    panel: new Color(8, 23, 25, 220),
    player: new Color(80, 225, 210, 255),
    playerDark: new Color(20, 88, 86, 255),
    chaser: new Color(237, 78, 108, 255),
    runner: new Color(245, 141, 79, 255),
    brute: new Color(127, 91, 212, 255),
    projectile: new Color(255, 238, 131, 255),
    danger: new Color(255, 94, 108, 255),
    overlay: new Color(4, 13, 15, 205),
    button: new Color(80, 225, 210, 255),
};

@ccclass('M0Prototype')
export class M0Prototype extends Component {
    private g!: Graphics;
    private hudHp!: Label;
    private hudTimer!: Label;
    private hudStats!: Label;
    private debugLabel!: Label;
    private helpLabel!: Label;
    private resultLabel!: Label;
    private restartLabel!: Label;

    private width = 1280;
    private height = 720;
    private state: RunState = 'running';
    private runTime = 0;
    private playerX = 0;
    private playerY = 0;
    private hp = PLAYER_MAX_HP;
    private invulnerability = 0;
    private attackTimer = 0;
    private spawnTimer = 0;
    private kills = 0;
    private elapsedTotal = 0;
    private smoothedFps = 60;
    private enemies: Enemy[] = [];
    private projectiles: Projectile[] = [];

    private touchId = -1;
    private joystickActive = false;
    private joystickOriginX = 0;
    private joystickOriginY = 0;
    private joystickKnobX = 0;
    private joystickKnobY = 0;
    private moveX = 0;
    private moveY = 0;

    private keys = new Set<number>();

    protected start(): void {
        profiler.hideStats();
        const transform = this.node.getComponent(UITransform);
        if (transform) {
            this.width = transform.contentSize.width;
            this.height = transform.contentSize.height;
        }

        this.g = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
        this.createHud();
        this.bindInput();
        this.resetRun();
    }

    protected update(deltaTime: number): void {
        const dt = Math.min(deltaTime, 0.05);
        this.elapsedTotal += dt;
        if (dt > 0) {
            this.smoothedFps += ((1 / dt) - this.smoothedFps) * 0.08;
        }

        if (this.state === 'running') {
            this.simulate(dt);
        }

        this.draw();
    }

    protected onDestroy(): void {
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
        game.off(Game.EVENT_HIDE, this.onGameHide, this);
    }

    private createHud(): void {
        this.hudHp = this.makeLabel('HudHp', '', 280, 34, 20, {
            x: -this.width * 0.5 + 24,
            y: this.height * 0.5 - 18,
            ax: 0,
            ay: 1,
            align: HorizontalTextAlignment.LEFT,
            valign: VerticalTextAlignment.TOP,
        });

        this.hudTimer = this.makeLabel('HudTimer', '', 220, 42, 28, {
            x: 0,
            y: this.height * 0.5 - 20,
            ax: 0.5,
            ay: 1,
            align: HorizontalTextAlignment.CENTER,
            valign: VerticalTextAlignment.TOP,
        });

        this.hudStats = this.makeLabel('HudStats', '', 280, 34, 19, {
            x: this.width * 0.5 - 24,
            y: this.height * 0.5 - 18,
            ax: 1,
            ay: 1,
            align: HorizontalTextAlignment.RIGHT,
            valign: VerticalTextAlignment.TOP,
        });

        this.debugLabel = this.makeLabel('DebugStats', '', 620, 78, 16, {
            x: -this.width * 0.5 + 24,
            y: this.height * 0.5 - 96,
            ax: 0,
            ay: 1,
            align: HorizontalTextAlignment.LEFT,
            valign: VerticalTextAlignment.TOP,
        });

        this.helpLabel = this.makeLabel('Help', '拖动左半屏移动 · 自动攻击 · R 重开 · P 暂停 · T 胜利测试 · H 自伤测试',
            720, 28, 16, {
                x: 0,
                y: -this.height * 0.5 + 18,
                ax: 0.5,
                ay: 0,
                align: HorizontalTextAlignment.CENTER,
                valign: VerticalTextAlignment.BOTTOM,
            });
        this.helpLabel.color = C.muted;

        this.resultLabel = this.makeLabel('Result', '', 680, 120, 34, {
            x: 0,
            y: 46,
            ax: 0.5,
            ay: 0.5,
            align: HorizontalTextAlignment.CENTER,
            valign: VerticalTextAlignment.CENTER,
        });
        this.resultLabel.node.active = false;

        this.restartLabel = this.makeLabel('Restart', '点击重新开始', 260, 44, 21, {
            x: 0,
            y: -74,
            ax: 0.5,
            ay: 0.5,
            align: HorizontalTextAlignment.CENTER,
            valign: VerticalTextAlignment.CENTER,
        });
        this.restartLabel.node.active = false;
    }

    private makeLabel(
        name: string,
        text: string,
        width: number,
        height: number,
        fontSize: number,
        layout: {
            x: number;
            y: number;
            ax: number;
            ay: number;
            align: HorizontalTextAlignment;
            valign: VerticalTextAlignment;
        },
    ): Label {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, height);
        transform.setAnchorPoint(layout.ax, layout.ay);
        node.setPosition(layout.x, layout.y, 0);

        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 7;
        label.color = C.ink;
        label.horizontalAlign = layout.align;
        label.verticalAlign = layout.valign;
        label.overflow = Label.Overflow.CLAMP;
        label.enableWrapText = true;

        this.node.addChild(node);
        return label;
    }

    private bindInput(): void {
        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
        game.on(Game.EVENT_HIDE, this.onGameHide, this);
    }

    private onTouchStart(event: EventTouch): void {
        if (this.state === 'paused') {
            this.state = 'running';
            return;
        }

        if (this.state !== 'running') {
            const point = this.toLocal(event);
            if (this.isInsideRestart(point.x, point.y)) {
                this.resetRun();
            }
            return;
        }

        if (this.touchId !== -1) {
            return;
        }

        const point = this.toLocal(event);
        this.touchId = event.getID();
        this.joystickActive = true;
        this.joystickOriginX = point.x;
        this.joystickOriginY = point.y;
        this.joystickKnobX = point.x;
        this.joystickKnobY = point.y;
    }

    private onTouchMove(event: EventTouch): void {
        if (!this.joystickActive || event.getID() !== this.touchId || this.state !== 'running') {
            return;
        }

        const point = this.toLocal(event);
        const dx = point.x - this.joystickOriginX;
        const dy = point.y - this.joystickOriginY;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length <= JOYSTICK_DEAD_ZONE) {
            this.moveX = 0;
            this.moveY = 0;
            this.joystickKnobX = this.joystickOriginX;
            this.joystickKnobY = this.joystickOriginY;
            return;
        }

        const clamped = Math.min(length, JOYSTICK_RADIUS);
        const nx = dx / length;
        const ny = dy / length;
        this.moveX = nx;
        this.moveY = ny;
        this.joystickKnobX = this.joystickOriginX + nx * clamped;
        this.joystickKnobY = this.joystickOriginY + ny * clamped;
    }

    private onTouchEnd(event: EventTouch): void {
        if (event.getID() !== this.touchId) {
            return;
        }

        this.touchId = -1;
        this.joystickActive = false;
        this.moveX = 0;
        this.moveY = 0;
    }

    private onKeyDown(event: EventKeyboard): void {
        this.keys.add(event.keyCode);

        if (event.keyCode === KeyCode.KEY_R) {
            this.resetRun();
        } else if (event.keyCode === KeyCode.KEY_P && this.state === 'running') {
            this.state = 'paused';
        } else if (event.keyCode === KeyCode.KEY_T && this.state === 'running') {
            this.finishRun(true);
        } else if (event.keyCode === KeyCode.KEY_H && this.state === 'running') {
            this.damagePlayer(34);
        }
    }

    private onKeyUp(event: EventKeyboard): void {
        this.keys.delete(event.keyCode);
    }

    private onGameHide(): void {
        if (this.state === 'running') {
            this.state = 'paused';
        }
    }

    private toLocal(event: EventTouch): Vec3 {
        const ui = event.getUILocation();
        const transform = this.node.getComponent(UITransform);
        return transform
            ? transform.convertToNodeSpaceAR(new Vec3(ui.x, ui.y, 0))
            : new Vec3(ui.x - this.width * 0.5, ui.y - this.height * 0.5, 0);
    }

    private resetRun(): void {
        this.state = 'running';
        this.runTime = 0;
        this.playerX = 0;
        this.playerY = 0;
        this.hp = PLAYER_MAX_HP;
        this.invulnerability = 0;
        this.attackTimer = 0.15;
        this.spawnTimer = 0;
        this.kills = 0;
        this.enemies.length = 0;
        this.projectiles.length = 0;
        this.touchId = -1;
        this.joystickActive = false;
        this.moveX = 0;
        this.moveY = 0;
        this.resultLabel.node.active = false;
        this.restartLabel.node.active = false;

        for (let i = 0; i < 7; i++) {
            this.spawnEnemy('chaser');
        }
    }

    private simulate(dt: number): void {
        this.runTime += dt;
        this.invulnerability = Math.max(0, this.invulnerability - dt);
        this.attackTimer -= dt;
        this.spawnTimer += dt;

        const keyX = (this.keys.has(KeyCode.KEY_D) || this.keys.has(KeyCode.ARROW_RIGHT) ? 1 : 0)
            - (this.keys.has(KeyCode.KEY_A) || this.keys.has(KeyCode.ARROW_LEFT) ? 1 : 0);
        const keyY = (this.keys.has(KeyCode.KEY_W) || this.keys.has(KeyCode.ARROW_UP) ? 1 : 0)
            - (this.keys.has(KeyCode.KEY_S) || this.keys.has(KeyCode.ARROW_DOWN) ? 1 : 0);
        let moveX = this.moveX + keyX;
        let moveY = this.moveY + keyY;
        const moveLength = Math.sqrt(moveX * moveX + moveY * moveY);
        if (moveLength > 1) {
            moveX /= moveLength;
            moveY /= moveLength;
        }

        this.playerX += moveX * PLAYER_SPEED * dt;
        this.playerY += moveY * PLAYER_SPEED * dt;
        this.playerX = this.clamp(this.playerX, -this.width * 0.5 + PLAYER_RADIUS + 8, this.width * 0.5 - PLAYER_RADIUS - 8);
        this.playerY = this.clamp(this.playerY, -this.height * 0.5 + PLAYER_RADIUS + 8, this.height * 0.5 - PLAYER_RADIUS - 8);

        const spawnRate = 1.2 + Math.min(1.8, this.runTime / RUN_DURATION * 2.4);
        if (this.spawnTimer >= 1 / spawnRate && this.enemies.length < MAX_ENEMIES) {
            this.spawnTimer = 0;
            this.spawnEnemy(this.pickEnemyKind());
        }

        for (const enemy of this.enemies) {
            const dx = this.playerX - enemy.x;
            const dy = this.playerY - enemy.y;
            const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
            enemy.x += (dx / dist) * enemy.speed * dt;
            enemy.y += (dy / dist) * enemy.speed * dt;

            if (dist <= enemy.radius + PLAYER_RADIUS && this.invulnerability <= 0) {
                this.damagePlayer(enemy.damage);
                const push = enemy.radius + PLAYER_RADIUS + 8;
                enemy.x = this.playerX - (dx / dist) * push;
                enemy.y = this.playerY - (dy / dist) * push;
                break;
            }
        }

        if (this.attackTimer <= 0) {
            const target = this.findNearestEnemy();
            if (target) {
                const dx = target.x - this.playerX;
                const dy = target.y - this.playerY;
                const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
                if (this.projectiles.length < MAX_PROJECTILES) {
                    this.projectiles.push({
                        x: this.playerX + (dx / dist) * (PLAYER_RADIUS + 8),
                        y: this.playerY + (dy / dist) * (PLAYER_RADIUS + 8),
                        vx: (dx / dist) * PROJECTILE_SPEED,
                        vy: (dy / dist) * PROJECTILE_SPEED,
                        life: PROJECTILE_LIFE,
                    });
                }
                this.attackTimer = ATTACK_COOLDOWN;
            }
        }

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            projectile.x += projectile.vx * dt;
            projectile.y += projectile.vy * dt;
            projectile.life -= dt;
            if (projectile.life <= 0
                || Math.abs(projectile.x) > this.width * 0.55
                || Math.abs(projectile.y) > this.height * 0.58) {
                this.projectiles.splice(i, 1);
            }
        }

        this.resolveProjectileHits();

        if (this.hp <= 0) {
            this.finishRun(false);
        } else if (this.runTime >= RUN_DURATION) {
            this.finishRun(true);
        }
    }

    private resolveProjectileHits(): void {
        for (let p = this.projectiles.length - 1; p >= 0; p--) {
            const projectile = this.projectiles[p];
            let hit = false;
            for (let e = this.enemies.length - 1; e >= 0; e--) {
                const enemy = this.enemies[e];
                const dx = enemy.x - projectile.x;
                const dy = enemy.y - projectile.y;
                const radius = enemy.radius + PROJECTILE_RADIUS;
                if (dx * dx + dy * dy <= radius * radius) {
                    enemy.hp -= PROJECTILE_DAMAGE;
                    hit = true;
                    if (enemy.hp <= 0) {
                        this.enemies.splice(e, 1);
                        this.kills++;
                    }
                    break;
                }
            }
            if (hit) {
                this.projectiles.splice(p, 1);
            }
        }
    }

    private spawnEnemy(kind: EnemyKind): void {
        if (this.enemies.length >= MAX_ENEMIES) {
            return;
        }

        const config = kind === 'runner'
            ? { radius: 14, hp: 18, speed: 130, damage: 6 }
            : kind === 'brute'
                ? { radius: 26, hp: 180, speed: 52, damage: 18 }
                : { radius: 16, hp: 28, speed: 80, damage: 8 };
        const angle = Math.random() * Math.PI * 2;
        const distance = 340 + Math.random() * 180;
        const x = this.clamp(this.playerX + Math.cos(angle) * distance, -this.width * 0.5 + 28, this.width * 0.5 - 28);
        const y = this.clamp(this.playerY + Math.sin(angle) * distance, -this.height * 0.5 + 28, this.height * 0.5 - 28);

        this.enemies.push({
            x,
            y,
            hp: config.hp,
            maxHp: config.hp,
            radius: config.radius,
            speed: config.speed,
            damage: config.damage,
            kind,
        });
    }

    private pickEnemyKind(): EnemyKind {
        const roll = Math.random();
        if (this.runTime > 25 && roll > 0.92) {
            return 'brute';
        }
        if (roll > 0.8) {
            return 'runner';
        }
        return 'chaser';
    }

    private findNearestEnemy(): Enemy | null {
        let nearest: Enemy | null = null;
        let nearestSq = ATTACK_RANGE * ATTACK_RANGE;
        for (const enemy of this.enemies) {
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            const distSq = dx * dx + dy * dy;
            if (distSq < nearestSq) {
                nearestSq = distSq;
                nearest = enemy;
            }
        }
        return nearest;
    }

    private damagePlayer(amount: number): void {
        if (this.invulnerability > 0 || this.state !== 'running') {
            return;
        }
        this.hp = Math.max(0, this.hp - amount);
        this.invulnerability = INVULNERABILITY_TIME;
        if (this.hp <= 0) {
            this.finishRun(false);
        }
    }

    private finishRun(won: boolean): void {
        this.state = won ? 'won' : 'dead';
        this.joystickActive = false;
        this.touchId = -1;
        this.moveX = 0;
        this.moveY = 0;
        this.resultLabel.string = won ? 'M0 完成\n你撑到了计时结束' : 'M0 失败\n你被怪潮吞没了';
        this.resultLabel.node.active = true;
        this.restartLabel.node.active = true;
    }

    private isInsideRestart(x: number, y: number): boolean {
        return x >= -150 && x <= 150 && y >= -112 && y <= -40;
    }

    private draw(): void {
        const g = this.g;
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        g.clear();

        g.fillColor = C.bg;
        g.rect(-halfW, -halfH, this.width, this.height);
        g.fill();

        g.fillColor = C.field;
        g.rect(-halfW + 12, -halfH + 12, this.width - 24, this.height - 24);
        g.fill();
        g.strokeColor = C.fieldLine;
        g.lineWidth = 1;
        for (let x = -halfW + 80; x < halfW; x += 80) {
            g.moveTo(x, -halfH + 12);
            g.lineTo(x, halfH - 12);
        }
        for (let y = -halfH + 80; y < halfH; y += 80) {
            g.moveTo(-halfW + 12, y);
            g.lineTo(halfW - 12, y);
        }
        g.stroke();

        this.drawEnemies(g);
        this.drawProjectiles(g);
        this.drawPlayer(g);
        this.drawHud(g);

        this.hudHp.string = `HP  ${this.hp} / ${PLAYER_MAX_HP}`;
        this.hudTimer.string = this.formatTime(Math.max(0, RUN_DURATION - this.runTime));
        this.hudStats.string = `KILLS  ${this.kills}`;
        this.debugLabel.string = [
            `M0  FPS ${Math.round(this.smoothedFps)}  ENEMY ${this.enemies.length}  SHOT ${this.projectiles.length}`,
            `SPD ${PLAYER_SPEED}  DMG ${PROJECTILE_DAMAGE}  CD ${ATTACK_COOLDOWN.toFixed(2)}s  STATE ${this.state.toUpperCase()}`,
        ].join('\n');
        this.helpLabel.node.active = this.state === 'running';

        if (this.state === 'paused') {
            g.fillColor = C.overlay;
            g.rect(-halfW, -halfH, this.width, this.height);
            g.fill();
            this.resultLabel.string = '已暂停\n点击画面继续';
            this.resultLabel.node.active = true;
            this.restartLabel.node.active = false;
        } else if (this.state === 'dead' || this.state === 'won') {
            g.fillColor = C.overlay;
            g.rect(-halfW, -halfH, this.width, this.height);
            g.fill();
            g.fillColor = C.button;
            g.roundRect(-150, -112, 300, 72, 22);
            g.fill();
        } else {
            this.resultLabel.node.active = false;
            this.restartLabel.node.active = false;
        }
    }

    private drawPlayer(g: Graphics): void {
        const blink = this.invulnerability > 0 && Math.floor(this.invulnerability * 20) % 2 === 0;
        if (!blink) {
            g.fillColor = C.player;
            g.rect(this.playerX - PLAYER_RADIUS, this.playerY - PLAYER_RADIUS, PLAYER_RADIUS * 2, PLAYER_RADIUS * 2);
            g.fill();
            g.strokeColor = C.ink;
            g.lineWidth = 3;
            g.rect(this.playerX - PLAYER_RADIUS, this.playerY - PLAYER_RADIUS, PLAYER_RADIUS * 2, PLAYER_RADIUS * 2);
            g.stroke();
        }
        g.strokeColor = C.playerDark;
        g.lineWidth = 3;
        g.moveTo(this.playerX, this.playerY);
        g.lineTo(this.playerX + this.moveX * 24, this.playerY + this.moveY * 24);
        g.stroke();
    }

    private drawEnemies(g: Graphics): void {
        for (const enemy of this.enemies) {
            g.fillColor = enemy.kind === 'chaser' ? C.chaser : enemy.kind === 'runner' ? C.runner : C.brute;
            g.lineWidth = 2;
            g.strokeColor = C.ink;
            if (enemy.kind === 'runner') {
                const r = enemy.radius;
                g.moveTo(enemy.x + r, enemy.y);
                g.lineTo(enemy.x - r * 0.72, enemy.y + r * 0.82);
                g.lineTo(enemy.x - r * 0.72, enemy.y - r * 0.82);
                g.close();
                g.fill();
                g.stroke();
            } else {
                g.rect(enemy.x - enemy.radius, enemy.y - enemy.radius, enemy.radius * 2, enemy.radius * 2);
                g.fill();
                g.stroke();
            }

            if (enemy.hp < enemy.maxHp) {
                const barWidth = enemy.radius * 2;
                const barY = enemy.y + enemy.radius + 6;
                g.fillColor = C.panel;
                g.rect(enemy.x - barWidth * 0.5, barY, barWidth, 4);
                g.fill();
                g.fillColor = C.danger;
                g.rect(enemy.x - barWidth * 0.5, barY, barWidth * Math.max(0, enemy.hp / enemy.maxHp), 4);
                g.fill();
            }
        }
    }

    private drawProjectiles(g: Graphics): void {
        g.fillColor = C.projectile;
        for (const projectile of this.projectiles) {
            g.circle(projectile.x, projectile.y, PROJECTILE_RADIUS);
            g.fill();
        }
    }

    private drawHud(g: Graphics): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;

        g.fillColor = C.panel;
        g.roundRect(-halfW + 16, halfH - 76, 300, 58, 20);
        g.roundRect(-92, halfH - 64, 184, 48, 20);
        g.roundRect(halfW - 240, halfH - 62, 224, 44, 17);
        g.fill();

        const hpRatio = Math.max(0, this.hp / PLAYER_MAX_HP);
        g.fillColor = new Color(55, 71, 66, 255);
        g.roundRect(-halfW + 130, halfH - 62, 160, 14, 7);
        g.fill();
        g.fillColor = C.danger;
        if (hpRatio > 0) {
            g.roundRect(-halfW + 132, halfH - 60, 156 * hpRatio, 10, 5);
            g.fill();
        }

        const timeRatio = Math.max(0, 1 - this.runTime / RUN_DURATION);
        g.fillColor = new Color(55, 71, 66, 255);
        g.roundRect(-76, halfH - 30, 152, 8, 4);
        g.fill();
        g.fillColor = C.player;
        if (timeRatio > 0) {
            g.roundRect(-76, halfH - 30, 152 * timeRatio, 8, 4);
            g.fill();
        }

        const baseX = this.joystickActive ? this.joystickOriginX : -halfW + 92;
        const baseY = this.joystickActive ? this.joystickOriginY : -halfH + 92;
        g.strokeColor = new Color(237, 232, 204, 125);
        g.lineWidth = 3;
        g.circle(baseX, baseY, JOYSTICK_RADIUS + 18);
        g.circle(baseX, baseY, JOYSTICK_RADIUS);
        g.stroke();

        const knobX = this.joystickActive ? this.joystickKnobX : baseX + 20;
        const knobY = this.joystickActive ? this.joystickKnobY : baseY + 20;
        g.fillColor = new Color(80, 225, 210, 155);
        g.circle(knobX, knobY, 28);
        g.fill();

        g.fillColor = C.panel;
        g.roundRect(halfW - 194, -halfH + 48, 170, 48, 18);
        g.fill();
        g.fillColor = C.player;
        g.circle(halfW - 164, -halfH + 72, 14);
        g.fill();
        g.strokeColor = C.ink;
        g.lineWidth = 2;
        g.moveTo(halfW - 172, -halfH + 72);
        g.lineTo(halfW - 156, -halfH + 72);
        g.moveTo(halfW - 164, -halfH + 64);
        g.lineTo(halfW - 164, -halfH + 80);
        g.stroke();
    }

    private formatTime(seconds: number): string {
        const total = Math.max(0, Math.ceil(seconds));
        const minutes = Math.floor(total / 60);
        const remaining = total % 60;
        const minuteText = minutes < 10 ? `0${minutes}` : `${minutes}`;
        const secondText = remaining < 10 ? `0${remaining}` : `${remaining}`;
        return `${minuteText}:${secondText}`;
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(max, value));
    }
}
