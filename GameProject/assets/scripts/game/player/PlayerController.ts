import { EventBus } from '../../framework/EventBus';
import { CombatStatService } from '../../framework/CombatStatService';
import { PlayerConfig } from '../../framework/config/ConfigLoader';
import { PlayerEntity, Vec2 } from '../combat/CombatEntity';

/**
 * 玩家控制器。
 * - 管理玩家状态：位置、生命、护盾、无敌时间。
 * - 从 CombatStatService 读取最终属性。
 * - 处理受击伤害（护盾优先吸收）。
 */
export class PlayerController {
    private player: PlayerEntity;
    private nextUid = 1;
    private unsubscribe: (() => void) | null = null;
    private readonly hitInvulnerabilitySeconds: number;

    constructor(
        private readonly bus: EventBus,
        private readonly stats: CombatStatService,
        config: PlayerConfig
    ) {
        this.hitInvulnerabilitySeconds =
            typeof config.hitInvulnerabilitySeconds === 'number' && config.hitInvulnerabilitySeconds >= 0
                ? config.hitInvulnerabilitySeconds
                : 0.8;
        this.player = {
            uid: this.nextUid++,
            position: { x: 0, y: 0 },
            radius: 18,
            active: true,
            hp: config.baseHp,
            maxHp: config.baseHp,
            shield: 0,
            invulnerability: 0,
        };
        this.bindEvents();
    }

    /**
     * 绑定事件监听（防重复注册）。
     */
    bindEvents(): void {
        if (this.unsubscribe) return;
        this.unsubscribe = this.bus.on('player_heal', (event) => {
            const payload = event.payload as { amount?: number } | undefined;
            if (payload && typeof payload.amount === 'number') {
                this.heal(payload.amount);
            }
        });
    }

    /**
     * 销毁或退出战斗时清理监听。
     */
    destroy(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    /**
     * 重置玩家状态。
     */
    reset(x = 0, y = 0): void {
        const maxHp = this.stats.getFinalStat('maxHp');
        this.player.position = { x, y };
        this.player.hp = maxHp;
        this.player.maxHp = maxHp;
        this.player.shield = this.stats.getFinalStat('shield');
        this.player.invulnerability = 0;
        this.player.active = true;
    }

    /**
     * 每帧更新。
     */
    update(dt: number): void {
        if (!this.player.active) return;
        this.player.invulnerability = Math.max(0, this.player.invulnerability - dt);
        // 同步最大生命和护盾（来自属性服务）
        const newMaxHp = this.stats.getFinalStat('maxHp');
        if (newMaxHp !== this.player.maxHp) {
            // 保持当前生命比例
            const ratio = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
            this.player.maxHp = newMaxHp;
            this.player.hp = Math.min(this.player.maxHp, Math.max(1, Math.round(this.player.maxHp * ratio)));
        }
    }

    /**
     * 设置移动输入（传入真实帧间隔 dtSeconds，消除帧率依赖）。
     */
    setMoveInput(dx: number, dy: number, dtSeconds = 1 / 60): void {
        if (!this.player.active) return;
        const dt = Math.max(0, Math.min(0.2, dtSeconds));
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length < 0.001 || dt <= 0) return;
        const speed = this.stats.getFinalStat('moveSpeed');
        const scale = speed / length;
        this.player.position.x += dx * scale * dt;
        this.player.position.y += dy * scale * dt;
    }

    /**
     * 获取玩家碰撞半径。
     */
    getRadius(): number {
        return this.player.radius;
    }

    /**
     * 移动到指定位置。
     */
    setPosition(x: number, y: number): void {
        this.player.position = { x, y };
    }

    /**
     * 对玩家造成伤害。
     * @returns 是否成功命中（无敌时返回 false）
     */
    takeDamage(amount: number, sourceUid: number): boolean {
        if (!this.player.active || this.player.invulnerability > 0) return false;
        if (amount <= 0) return false;

        // 护盾优先吸收
        const shieldAbsorb = Math.min(this.player.shield, amount);
        this.player.shield -= shieldAbsorb;
        amount -= shieldAbsorb;

        if (amount > 0) {
            this.player.hp -= amount;
        }

        // 触发受击无敌时间（从配置读取）
        this.player.invulnerability = this.hitInvulnerabilitySeconds;

        this.bus.emit({
            eventId: `player-hit-${Date.now()}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'PlayerController',
            type: 'player_damaged',
            payload: { hp: this.player.hp, shield: this.player.shield, sourceUid },
        });

        if (this.player.hp <= 0) {
            this.player.hp = 0;
            this.player.active = false;
            this.bus.emit({
                eventId: `player-death-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'PlayerController',
                type: 'player_died',
                payload: {},
            });
        }

        return true;
    }

    /**
     * 治疗玩家。
     */
    heal(amount: number): number {
        if (!this.player.active) return 0;
        if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) return 0;
        const oldHp = this.player.hp;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
        const actualHeal = this.player.hp - oldHp;
        if (actualHeal > 0) {
            this.bus.emit({
                eventId: `player-healed-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'PlayerController',
                type: 'player_healed',
                payload: { hp: this.player.hp, maxHp: this.player.maxHp, actualHeal },
            });
        }
        return actualHeal;
    }

    /**
     * 增加护盾。
     */
    addShield(amount: number): void {
        if (!this.player.active) return;
        this.player.shield += amount;
    }

    /**
     * 获取玩家实体（只读）。
     */
    getPlayer(): Readonly<PlayerEntity> {
        return this.player;
    }

    /**
     * 获取当前位置。
     */
    getPosition(): Readonly<Vec2> {
        return this.player.position;
    }
}

