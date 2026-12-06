import { EventBus } from '../../framework/EventBus';
import { SeededRandom } from '../../framework/SeededRandom';
import { DifficultyEntry } from '../../framework/config/ConfigLoader';
import { EnemyEntity, PlayerEntity, Vec2 } from '../combat/CombatEntity';

export type BossId = 'deer' | 'queen' | 'warden';

export interface BossConfig {
    id: BossId;
    name: string;
    baseHp: number;
    baseDamage: number;
    moveSpeed: number;
    radius: number;
    /** 攻击模式列表 */
    attackPatterns: BossAttackPattern[];
}

export interface BossAttackPattern {
    id: string;
    /** 冷却时间（秒） */
    cooldown: number;
    /** 预警时间（秒） */
    telegraph: number;
    /** 作用半径 */
    radius: number;
    /** 伤害倍率 */
    damageMultiplier: number;
    /** 是否生成随从 */
    spawnMinions?: boolean;
}

export interface BossInstance {
    uid: number;
    configId: BossId;
    phase: number;
    maxPhase: number;
    entity: EnemyEntity;
    arenaCenter: Vec2;
    arenaRadius: number;
    currentPatternIndex: number;
    patternTimer: number;
    telegraphTimer: number;
    telegraphRadius: number;
    rewardClaimed: boolean;
}

/**
 * Boss 系统。
 * - 管理三个差异化 Boss 的生命周期。
 * - 处理阶段转换、攻击预警、随从召唤。
 * - 清场奖励只结算一次。
 */
export class BossSystem {
    private bosses: BossInstance[] = [];
    private configs: Record<BossId, BossConfig>;
    private nextUid = 5000;

    constructor(
        private readonly bus: EventBus,
        private readonly rng: SeededRandom,
        private readonly difficulty: DifficultyEntry
    ) {
        this.configs = this.buildConfigs();
    }

    /**
     * 获取当前所有活动 Boss 实例。
     */
    getActiveBosses(): ReadonlyArray<BossInstance> {
        return this.bosses.filter((b) => b.entity.active);
    }

    /**
     * 对指定 Boss 造成伤害，触发阶段转换并在归零时自动完成 Boss。
     */
    damageBoss(uid: number, amount: number): boolean {
        if (!Number.isFinite(amount) || amount <= 0) return false;
        const boss = this.bosses.find((b) => b.uid === uid && b.entity.active);
        if (!boss) return false;
        boss.entity.hp = Math.max(0, boss.entity.hp - amount);
        this.advancePhaseIfNeeded(boss);
        if (boss.entity.hp <= 0) {
            this.completeBoss(uid);
        }
        return true;
    }

    /**
     * 重置所有 Boss 状态（用于多局重开）。
     */
    reset(): void {
        this.bosses = [];
    }

    /**
     * 生成第 N 个 Boss。
     */
    spawnBoss(round: number, playerX: number, playerY: number): BossInstance | null {
        const ids: BossId[] = ['deer', 'queen', 'warden'];
        const bossId = ids[(round - 1) % ids.length];
        const cfg = this.configs[bossId];

        const hp = cfg.baseHp * this.difficulty.bossHpMultiplier;
        const entity: EnemyEntity = {
            uid: this.nextUid++,
            position: { x: playerX + 300, y: playerY },
            radius: cfg.radius,
            active: true,
            role: 'melee_tank',
            hp,
            maxHp: hp,
            speed: cfg.moveSpeed,
            damage: cfg.baseDamage * this.difficulty.enemyDamageMultiplier,
            elite: true,
            minion: false,
            slowTimer: 0,
            freezeTimer: 0,
            stunTimer: 0,
            configId: cfg.id,
            facingX: -1,
            facingY: 0,
        };

        const instance: BossInstance = {
            uid: entity.uid,
            configId: bossId,
            phase: 1,
            maxPhase: this.difficulty.bossPhases,
            entity,
            arenaCenter: { x: playerX, y: playerY },
            arenaRadius: this.difficulty.arenaRadius,
            currentPatternIndex: 0,
            patternTimer: 0,
            telegraphTimer: 0,
            telegraphRadius: 0,
            rewardClaimed: false,
        };

        this.bosses.push(instance);
        this.bus.emit({
            eventId: `boss-spawn-${Date.now()}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'BossSystem',
            type: 'boss_spawned',
            payload: { bossId, uid: instance.uid },
        });
        return instance;
    }

    /**
     * 获取当前 Boss 列表。
     */
    getBosses(): ReadonlyArray<Readonly<BossInstance>> {
        return this.bosses;
    }

    /**
     * 每帧更新。
     */
    update(dt: number, player: Readonly<PlayerEntity>): void {
        for (let i = this.bosses.length - 1; i >= 0; i--) {
            const boss = this.bosses[i];
            if (!boss.entity.active) continue;

            // 将 Boss 限制在竞技场内（简化实现）
            this.clampToArena(boss);

            // 追击玩家
            const dx = player.position.x - boss.entity.position.x;
            const dy = player.position.y - boss.entity.position.y;
            const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
            boss.entity.position.x += (dx / dist) * boss.entity.speed * dt;
            boss.entity.position.y += (dy / dist) * boss.entity.speed * dt;
            boss.entity.facingX = dx / dist;
            boss.entity.facingY = dy / dist;

            // 攻击模式
            this.updateAttackPattern(boss, dt, player);
        }
    }

    /**
     * 完成 Boss（死亡时调用）。
     */
    completeBoss(uid: number): { success: boolean; reward?: { xp: number; stardust: number } } {
        const index = this.bosses.findIndex((b) => b.uid === uid);
        if (index < 0) return { success: false };
        const boss = this.bosses[index];
        if (boss.rewardClaimed) return { success: false, reward: { xp: 0, stardust: 0 } };

        boss.rewardClaimed = true;
        boss.entity.active = false;
        const bossId = boss.configId;
        this.bosses.splice(index, 1);

        const reward = {
            xp: 50 * this.difficulty.rewardMultiplier * boss.phase,
            stardust: 30 * this.difficulty.rewardMultiplier,
        };

        this.bus.emit({
            eventId: `boss-kill-${Date.now()}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'BossSystem',
            type: 'boss_killed',
            payload: { bossUid: uid, bossId, reward, killsNotIncremented: true },
        });

        this.bus.emit({
            eventId: `boss-complete-${Date.now()}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'BossSystem',
            type: 'boss_completed',
            payload: { bossId, bossUid: uid, reward },
        });

        return { success: true, reward };
    }

    /**
     * 判断 Boss 是否进入下一阶段。
     */
    advancePhaseIfNeeded(boss: BossInstance): void {
        if (boss.phase >= boss.maxPhase) return;
        const hpRatio = boss.entity.hp / boss.entity.maxHp;
        const threshold = 1 - boss.phase / boss.maxPhase;
        if (hpRatio <= threshold) {
            boss.phase += 1;
            boss.entity.speed *= 1.15;
            boss.entity.damage *= 1.2;
            this.bus.emit({
                eventId: `boss-phase-${Date.now()}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'BossSystem',
                type: 'boss_phase_changed',
                payload: { bossUid: boss.uid, phase: boss.phase },
            });
        }
    }

    private updateAttackPattern(boss: BossInstance, dt: number, player: Readonly<PlayerEntity>): void {
        const cfg = this.configs[boss.configId];
        const pattern = cfg.attackPatterns[boss.currentPatternIndex];

        boss.patternTimer -= dt;

        if (boss.telegraphTimer > 0) {
            boss.telegraphTimer -= dt;
            if (boss.telegraphTimer <= 0) {
                // 执行攻击
                const dx = player.position.x - boss.entity.position.x;
                const dy = player.position.y - boss.entity.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= boss.telegraphRadius + player.radius) {
                    this.bus.emit({
                        eventId: `boss-attack-${Date.now()}`,
                        runId: '',
                        effectiveTimeMs: 0,
                        sourceId: 'BossSystem',
                        type: 'boss_attack_hit',
                        payload: {
                            bossUid: boss.uid,
                            patternId: pattern.id,
                            damage: boss.entity.damage * pattern.damageMultiplier,
                        },
                    });
                }
                boss.patternTimer = pattern.cooldown;
                boss.currentPatternIndex = (boss.currentPatternIndex + 1) % cfg.attackPatterns.length;
            }
        } else if (boss.patternTimer <= 0) {
            // 开始预警
            boss.telegraphTimer = pattern.telegraph;
            boss.telegraphRadius = pattern.radius;
        }
    }

    private clampToArena(boss: BossInstance): void {
        const dx = boss.entity.position.x - boss.arenaCenter.x;
        const dy = boss.entity.position.y - boss.arenaCenter.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > boss.arenaRadius - boss.entity.radius) {
            const scale = (boss.arenaRadius - boss.entity.radius) / Math.max(0.001, dist);
            boss.entity.position.x = boss.arenaCenter.x + dx * scale;
            boss.entity.position.y = boss.arenaCenter.y + dy * scale;
        }
    }

    private buildConfigs(): Record<BossId, BossConfig> {
        return {
            deer: {
                id: 'deer',
                name: '花冠巨鹿',
                baseHp: 2400,
                baseDamage: 25,
                moveSpeed: 55,
                radius: 42,
                attackPatterns: [
                    { id: 'charge', cooldown: 4.5, telegraph: 0.75, radius: 145, damageMultiplier: 1.5 },
                    { id: 'stampede', cooldown: 6, telegraph: 1, radius: 180, damageMultiplier: 1.2, spawnMinions: true },
                ],
            },
            queen: {
                id: 'queen',
                name: '糖霜蜂后',
                baseHp: 1800,
                baseDamage: 20,
                moveSpeed: 70,
                radius: 36,
                attackPatterns: [
                    { id: 'stinger', cooldown: 3.5, telegraph: 0.5, radius: 220, damageMultiplier: 1 },
                    { id: 'swarm', cooldown: 5, telegraph: 0.8, radius: 160, damageMultiplier: 0.8, spawnMinions: true },
                    { id: 'dash', cooldown: 5.5, telegraph: 0.6, radius: 130, damageMultiplier: 1.6 },
                ],
            },
            warden: {
                id: 'warden',
                name: '月影守林人',
                baseHp: 3200,
                baseDamage: 30,
                moveSpeed: 45,
                radius: 48,
                attackPatterns: [
                    { id: 'slam', cooldown: 5, telegraph: 0.9, radius: 160, damageMultiplier: 1.8 },
                    { id: 'howl', cooldown: 7, telegraph: 1.2, radius: 200, damageMultiplier: 1 },
                ],
            },
        };
    }
}
