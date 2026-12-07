import { CombatStatService } from '../../framework/CombatStatService';
import { EventBus } from '../../framework/EventBus';
import { SkillSystem } from '../skill/SkillSystem';
import { AttackBehavior } from '../skill/SkillConfigTypes';
import { EnemySystem } from '../enemy/EnemySystem';
import { BossSystem } from '../boss/BossSystem';
import { Vec2 } from './CombatEntity';

export interface UnifiedCombatTarget {
    uid: number;
    kind: 'enemy' | 'boss';
    position: Vec2;
    radius: number;
    applyDamage: (amount: number, sourceId: string) => void;
}

/**
 * 统一战斗目标伤害与非弹道技能行为执行器（orbit / pulse / aura / summon）。
 * - 补齐 ProjectileSystem 之外的环绕、脉冲、光环、召唤物行为。
 * - 统一查询普通敌人（EnemySystem）与活动 Boss（BossSystem），打通 Boss 自动受击链路。
 * - 消费 CombatStatService 最终 damage 与 attackSpeed 属性。
 */
export class SkillBehaviorExecutor {
    private readonly cooldowns = new Map<string, number>();
    private readonly orbitAngles = new Map<string, number>();

    constructor(
        private readonly skills: SkillSystem,
        private readonly enemies: EnemySystem,
        private readonly stats: CombatStatService,
        private readonly bus: EventBus,
        private readonly bosses?: BossSystem
    ) {}

    reset(): void {
        this.cooldowns.clear();
        this.orbitAngles.clear();
    }

    /**
     * 获取当前所有可受击目标（普通敌人 + 活动 Boss）。
     */
    collectTargets(): UnifiedCombatTarget[] {
        const targets: UnifiedCombatTarget[] = [];
        for (const enemy of this.enemies.getEnemies()) {
            if (!enemy.active) continue;
            targets.push({
                uid: enemy.uid,
                kind: 'enemy',
                position: enemy.position,
                radius: enemy.radius,
                applyDamage: (amount) => {
                    const idx = this.enemies.findEnemyIndex(enemy.uid);
                    if (idx >= 0) {
                        this.enemies.damageEnemyAt(idx, amount);
                    }
                },
            });
        }
        if (this.bosses) {
            for (const boss of this.bosses.getActiveBosses()) {
                targets.push({
                    uid: boss.uid,
                    kind: 'boss',
                    position: boss.entity.position,
                    radius: boss.entity.radius,
                    applyDamage: (amount) => {
                        this.bosses!.damageBoss(boss.uid, amount);
                    },
                });
            }
        }
        return targets;
    }

    /**
     * 每帧推进 orbit / pulse / aura / summon 技能行为。
     */
    update(dtSeconds: number, playerPos: Vec2, effectiveTimeMs: number): number {
        if (dtSeconds <= 0) return 0;
        const targets = this.collectTargets();
        if (targets.length === 0) return 0;

        const bonusDamage = Math.max(0, this.stats.getFinalStat('damage'));
        const attackSpeed = Math.max(0.25, this.stats.getFinalStat('attackSpeed'));
        let totalHits = 0;

        const entries: Array<{ keyPrefix: string; behaviors: AttackBehavior[] }> = [];
        for (const s of this.skills.getBaseSkills()) {
            const entry = this.skills.getBaseLevelEntry(s.id, s.level);
            if (entry) entries.push({ keyPrefix: `base:${s.id}`, behaviors: entry.behaviors });
        }
        for (const f of this.skills.getFusionSkills()) {
            const entry = this.skills.getFusionLevelEntry(f.id, f.level);
            if (entry) entries.push({ keyPrefix: `fusion:${f.id}`, behaviors: entry.behaviors });
        }

        for (const { keyPrefix, behaviors } of entries) {
            for (let idx = 0; idx < behaviors.length; idx++) {
                const behavior = behaviors[idx];
                if (behavior.type === 'projectile' || behavior.type === 'passive') continue;

                const cdKey = `${keyPrefix}:${idx}`;
                const nextCd = (this.cooldowns.get(cdKey) ?? 0) - dtSeconds;
                if (nextCd > 0) {
                    this.cooldowns.set(cdKey, nextCd);
                    continue;
                }

                const interval = Math.max(0.08, (behavior.interval > 0 ? behavior.interval : 1) / attackSpeed);
                this.cooldowns.set(cdKey, interval);

                const finalDamage = Math.max(1, Math.round(behavior.damage + bonusDamage));

                const skillId = keyPrefix.split(':')[1] ?? keyPrefix;
                const level = keyPrefix.startsWith('fusion:')
                    ? this.skills.getFusionLevel(skillId)
                    : this.skills.getBaseLevel(skillId as never);

                if (behavior.type === 'pulse' || behavior.type === 'aura') {
                    const radius = behavior.radius ?? behavior.range ?? 140;
                    const hits = this.applyCircleHit(playerPos, radius, finalDamage, cdKey, targets, effectiveTimeMs);
                    totalHits += hits;
                    this.emitBehaviorVfx(keyPrefix, behavior.type, playerPos, playerPos, radius, effectiveTimeMs, level);
                } else if (behavior.type === 'orbit') {
                    const orbitRadius = behavior.range > 0 ? behavior.range : 110;
                    const prevAngle = this.orbitAngles.get(cdKey) ?? 0;
                    const nextAngle = prevAngle + Math.PI * 0.65;
                    this.orbitAngles.set(cdKey, nextAngle);
                    const orbPos: Vec2 = {
                        x: playerPos.x + Math.cos(nextAngle) * orbitRadius,
                        y: playerPos.y + Math.sin(nextAngle) * orbitRadius,
                    };
                    const hitRadius = behavior.radius ?? 48;
                    const hits = this.applyCircleHit(orbPos, hitRadius, finalDamage, cdKey, targets, effectiveTimeMs);
                    totalHits += hits;
                    if (hits > 0) {
                        this.emitBehaviorVfx(keyPrefix, 'orbit_hit', orbPos, orbPos, hitRadius, effectiveTimeMs, level);
                    }
                } else if (behavior.type === 'summon') {
                    const range = behavior.range > 0 ? behavior.range : 320;
                    const nearest = this.findNearestTarget(playerPos, range, targets);
                    if (nearest) {
                        nearest.applyDamage(finalDamage, cdKey);
                        totalHits += 1;
                        this.emitBehaviorHit(cdKey, nearest.uid, finalDamage, effectiveTimeMs);
                        const angle = (effectiveTimeMs * 0.0018) % (Math.PI * 2);
                        const turretPos: Vec2 = {
                            x: playerPos.x + Math.cos(-angle) * 62,
                            y: playerPos.y + Math.sin(-angle) * 62,
                        };
                        this.emitBehaviorVfx(keyPrefix, 'summon', turretPos, nearest.position, behavior.radius ?? 48, effectiveTimeMs, level);
                    }
                }
            }
        }

        return totalHits;
    }

    private applyCircleHit(
        center: Vec2,
        radius: number,
        damage: number,
        sourceId: string,
        targets: UnifiedCombatTarget[],
        effectiveTimeMs: number
    ): number {
        let hits = 0;
        for (const target of targets) {
            const dx = target.position.x - center.x;
            const dy = target.position.y - center.y;
            const reach = radius + target.radius;
            if (dx * dx + dy * dy <= reach * reach) {
                target.applyDamage(damage, sourceId);
                hits++;
                this.emitBehaviorHit(sourceId, target.uid, damage, effectiveTimeMs);
            }
        }
        return hits;
    }

    private findNearestTarget(origin: Vec2, maxRange: number, targets: UnifiedCombatTarget[]): UnifiedCombatTarget | null {
        let best: UnifiedCombatTarget | null = null;
        let bestDistSq = maxRange * maxRange;
        for (const t of targets) {
            const dx = t.position.x - origin.x;
            const dy = t.position.y - origin.y;
            const distSq = dx * dx + dy * dy;
            if (distSq <= bestDistSq) {
                bestDistSq = distSq;
                best = t;
            }
        }
        return best;
    }

    private emitBehaviorHit(sourceId: string, targetUid: number, damage: number, effectiveTimeMs: number): void {
        this.bus.emit({
            eventId: `skill-hit-${sourceId}-${targetUid}-${effectiveTimeMs}`,
            runId: '',
            effectiveTimeMs,
            sourceId,
            type: 'skill_behavior_hit',
            payload: { sourceId, targetUid, damage },
        });
    }

    private emitBehaviorVfx(
        keyPrefix: string,
        behaviorType: 'pulse' | 'aura' | 'orbit' | 'orbit_hit' | 'summon',
        origin: Vec2,
        target: Vec2,
        radius: number,
        effectiveTimeMs: number,
        level = 1
    ): void {
        const skillId = keyPrefix.split(':')[1] ?? keyPrefix;
        this.bus.emit({
            eventId: `skill-vfx-${keyPrefix}-${effectiveTimeMs}`,
            runId: '',
            effectiveTimeMs,
            sourceId: 'SkillBehaviorExecutor',
            type: 'skill_vfx',
            payload: {
                skillId,
                isFusion: keyPrefix.startsWith('fusion:'),
                behaviorType,
                originX: origin.x,
                originY: origin.y,
                targetX: target.x,
                targetY: target.y,
                radius,
                level,
            },
        });
    }
}
