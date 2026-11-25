import { EventBus } from '../../framework/EventBus';
import { EnemyEntity, PlayerEntity, ProjectileEntity, Vec2, DamageHit } from '../combat/CombatEntity';

/**
 * 伤害系统。
 * - 处理弹道与敌人碰撞检测。
 * - 防止同一弹道对同一敌人重复伤害。
 * - 处理 AOE/脉冲等范围伤害。
 * - 坦克正面减伤示例（待完整实现）。
 */
export class DamageSystem {
    /** 记录已处理 hit 的唯一键，防止重复结算 */
    private processedHits = new Set<string>();

    constructor(private readonly bus: EventBus) {}

    /**
     * 重置状态。
     */
    reset(): void {
        this.processedHits.clear();
    }

    /**
     * 检测弹道与所有敌人的碰撞，返回命中列表。
     */
    checkProjectileHits(projectile: Readonly<ProjectileEntity>, enemies: ReadonlyArray<Readonly<EnemyEntity>>): EnemyEntity[] {
        const hits: EnemyEntity[] = [];
        if (!projectile.active) return hits;
        for (const enemy of enemies) {
            if (!enemy.active) continue;
            if (projectile.hitTargets.has(enemy.uid)) continue;
            const dx = projectile.position.x - enemy.position.x;
            const dy = projectile.position.y - enemy.position.y;
            const distSq = dx * dx + dy * dy;
            const radiusSum = projectile.radius + enemy.radius;
            if (distSq <= radiusSum * radiusSum) {
                hits.push(enemy);
            }
        }
        return hits;
    }

    /**
     * 检测脉冲/AOE 范围内的敌人。
     */
    findEnemiesInRadius(center: Readonly<Vec2>, radius: number, enemies: ReadonlyArray<Readonly<EnemyEntity>>): EnemyEntity[] {
        const result: EnemyEntity[] = [];
        const r2 = radius * radius;
        for (const enemy of enemies) {
            if (!enemy.active) continue;
            const dx = center.x - enemy.position.x;
            const dy = center.y - enemy.position.y;
            if (dx * dx + dy * dy <= r2) {
                result.push(enemy);
            }
        }
        return result;
    }

    /**
     * 应用伤害到指定敌人。
     * @returns 实际造成的伤害（考虑减伤后）
     */
    applyDamage(enemy: EnemyEntity, baseDamage: number, sourceUid: number, tags: string[] = []): number {
        const hitKey = `${sourceUid}->${enemy.uid}`;
        if (this.processedHits.has(hitKey)) return 0;
        this.processedHits.add(hitKey);

        let damage = baseDamage;

        // 坦克正面减伤示例
        if (enemy.role === 'melee_tank') {
            const dot = enemy.facingX * (enemy.position.x - 0) + enemy.facingY * (enemy.position.y - 0);
            if (dot > 0.5) {
                damage *= 0.5;
            }
        }

        enemy.hp -= damage;

        this.bus.emit({
            eventId: `damage-${Date.now()}-${enemy.uid}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'DamageSystem',
            type: 'enemy_damaged',
            payload: { enemyUid: enemy.uid, damage, sourceUid, tags },
        });

        return damage;
    }

    /**
     * 判断玩家是否被敌人接触伤害命中。
     */
    checkPlayerContact(player: Readonly<PlayerEntity>, enemy: Readonly<EnemyEntity>): boolean {
        if (!player.active || !enemy.active) return false;
        const dx = player.position.x - enemy.position.x;
        const dy = player.position.y - enemy.position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        return dist <= player.radius + enemy.radius;
    }

    /**
     * 清除已处理命中记录（例如新波次开始时）。
     */
    clearProcessedHits(): void {
        this.processedHits.clear();
    }
}
