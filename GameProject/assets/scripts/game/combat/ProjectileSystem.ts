import { SeededRandom } from '../../framework/SeededRandom';
import { EventBus } from '../../framework/EventBus';
import { FusionId, SkillId } from '../../framework/types';
import { DamageSystem } from './DamageSystem';
import { EnemySystem } from '../enemy/EnemySystem';
import { EnemyEntity, PlayerEntity, ProjectileEntity, Vec2 } from './CombatEntity';
import { SkillSystem, OwnedFusion, OwnedSkill } from '../skill/SkillSystem';
import { AttackBehavior, SkillLevelEntry } from '../skill/SkillConfigTypes';

interface CooldownState {
    elapsed: number;
}

interface ProjectileSource {
    key: string;
    skill?: SkillId;
    fusionId?: FusionId;
    entry: SkillLevelEntry;
    behavior: AttackBehavior;
}

/**
 * 纯逻辑弹道系统。
 *
 * 该系统只执行配置中 type 为 projectile 的行为。节点创建、渲染和特效
 * 由上层适配层负责，敌人伤害统一交给 EnemySystem 结算。
 */
export class ProjectileSystem {
    private readonly projectiles: ProjectileEntity[] = [];
    private readonly cooldowns = new Map<string, CooldownState>();
    private nextUid = 1;
    private destroyed = false;

    private vfxSeq = 0;

    constructor(
        private readonly skills: SkillSystem,
        private readonly enemies: EnemySystem,
        private readonly damage: DamageSystem,
        private readonly rng: SeededRandom = new SeededRandom(1),
        private readonly bus?: EventBus,
    ) {}

    /** 返回当前活动弹道。 */
    getProjectiles(): ReadonlyArray<ProjectileEntity> {
        return this.projectiles;
    }

    /** 清理弹道并重置技能冷却。 */
    reset(): void {
        this.projectiles.length = 0;
        this.cooldowns.clear();
        this.nextUid = 1;
        this.destroyed = false;
    }

    /** 生命周期结束后注销运行状态。 */
    destroy(): void {
        this.reset();
        this.destroyed = true;
    }

    /**
     * 更新技能冷却、生成弹道并推进现有弹道。
     * player 可以传入完整 PlayerEntity，也可以只传玩家坐标，方便纯逻辑测试。
     */
    update(dt: number, player: Readonly<PlayerEntity> | Readonly<Vec2>): void {
        if (this.destroyed || !Number.isFinite(dt) || dt < 0) return;
        const playerPosition = 'position' in player ? player.position : player;
        const safeDt = Math.max(0, dt);

        for (const source of this.getSources()) {
            this.updateSource(source, safeDt, playerPosition);
        }

        this.updateProjectiles(safeDt);
    }

    private getSources(): ProjectileSource[] {
        const sources: ProjectileSource[] = [];
        for (const skill of this.skills.getBaseSkills()) {
            const entry = this.skills.getBaseLevelEntry(skill.id, skill.level);
            if (!entry) continue;
            this.addEntrySources(sources, `base:${skill.id}`, skill, undefined, entry);
        }
        for (const fusion of this.skills.getFusionSkills()) {
            const entry = this.skills.getFusionLevelEntry(fusion.id, fusion.level);
            if (!entry) continue;
            this.addEntrySources(sources, `fusion:${fusion.id}`, undefined, fusion, entry);
        }
        return sources;
    }

    private addEntrySources(
        result: ProjectileSource[],
        prefix: string,
        skill: OwnedSkill | undefined,
        fusion: OwnedFusion | undefined,
        entry: SkillLevelEntry,
    ): void {
        entry.behaviors.forEach((behavior, index) => {
            if (behavior.type !== 'projectile') return;
            result.push({
                key: `${prefix}:${index}`,
                skill: skill?.id,
                fusionId: fusion?.id,
                entry,
                behavior,
            });
        });
    }

    private updateSource(source: ProjectileSource, dt: number, playerPosition: Readonly<Vec2>): void {
        const interval = Number.isFinite(source.behavior.interval) && source.behavior.interval > 0
            ? source.behavior.interval
            : 0.001;
        const state = this.cooldowns.get(source.key) ?? { elapsed: 0 };
        state.elapsed += dt;

        // A large frame step may cover more than one interval. Cap catch-up to
        // avoid creating unbounded work after a paused tab resumes.
        let attempts = 0;
        while (state.elapsed >= interval && attempts < 8) {
            const spawned = this.spawnForSource(source, playerPosition);
            if (!spawned) break;
            state.elapsed -= interval;
            attempts++;
        }
        this.cooldowns.set(source.key, state);
    }

    private spawnForSource(source: ProjectileSource, playerPosition: Readonly<Vec2>): boolean {
        const targets = this.getCandidateTargets(playerPosition, source.behavior);
        if (targets.length === 0) return false;

        const count = this.getProjectileCount(source.behavior);
        let spawned = false;
        for (let i = 0; i < count; i++) {
            const target = source.behavior.targetMode === 'random'
                ? this.rng.pick(targets)
                : targets[Math.min(i, targets.length - 1)];
            const projectile = this.createProjectile(source, playerPosition, target);
            this.projectiles.push(projectile);
            spawned = true;
        }
        return spawned;
    }

    private getCandidateTargets(position: Readonly<Vec2>, behavior: AttackBehavior): EnemyEntity[] {
        const range = Number.isFinite(behavior.range) && behavior.range > 0 ? behavior.range : Number.POSITIVE_INFINITY;
        const rangeSq = range * range;
        const candidates = Array.from(this.enemies.getEnemies()).filter((enemy) => {
            if (!enemy.active) return false;
            const dx = enemy.position.x - position.x;
            const dy = enemy.position.y - position.y;
            return dx * dx + dy * dy <= rangeSq;
        });

        if (behavior.targetMode === 'nearest') {
            candidates.sort((a, b) => this.distanceSq(position, a.position) - this.distanceSq(position, b.position));
        }
        return candidates;
    }

    private createProjectile(
        source: ProjectileSource,
        origin: Readonly<Vec2>,
        target: Readonly<EnemyEntity>,
    ): ProjectileEntity {
        const behavior = source.behavior;
        const speed = Number.isFinite(behavior.speed) && (behavior.speed ?? 0) > 0 ? behavior.speed! : 0;
        const direction = this.direction(origin, target.position);
        const maxLife = speed > 0 && behavior.range > 0
            ? behavior.range / speed
            : 0.25;

        return {
            uid: this.nextUid++,
            position: { ...origin },
            radius: 7,
            active: true,
            velocity: { x: direction.x * speed, y: direction.y * speed },
            life: 0,
            maxLife: Number.isFinite(maxLife) && maxLife > 0 ? maxLife : 0.25,
            damage: Number.isFinite(behavior.damage) ? Math.max(0, behavior.damage) : 0,
            pierce: this.getPierce(behavior),
            hitTargets: new Set<number>(),
            skill: source.skill,
            fusionId: source.fusionId,
            tags: [...(behavior.tags ?? [])],
        };
    }

    private updateProjectiles(dt: number): void {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            if (!projectile.active) {
                this.projectiles.splice(i, 1);
                continue;
            }

            projectile.life += dt;
            projectile.position.x += projectile.velocity.x * dt;
            projectile.position.y += projectile.velocity.y * dt;

            this.resolveHits(projectile);
            if (projectile.life >= projectile.maxLife) projectile.active = false;
            if (!projectile.active) this.projectiles.splice(i, 1);
        }
    }

    private resolveHits(projectile: ProjectileEntity): void {
        if (!projectile.active) return;
        const hits = this.damage.checkProjectileHits(projectile, this.enemies.getEnemies());
        if (hits.length === 0) return;

        const special = projectile.tags.includes('bounce') || projectile.tags.includes('chain');
        const targets = special ? hits.slice(0, 1) : hits;
        for (const enemy of targets) {
            if (!projectile.active || projectile.hitTargets.has(enemy.uid)) continue;
            projectile.hitTargets.add(enemy.uid);
            this.damageEnemy(enemy.uid, projectile.damage);
            this.emitProjectileVfx(projectile, 'projectile_hit', enemy.position, enemy.position, Math.max(20, enemy.radius + 12));
            this.triggerPulse(projectile, enemy.position);

            if (special) {
                if (!this.retarget(projectile, enemy.position)) projectile.active = false;
                break;
            }

            if (projectile.hitTargets.size >= projectile.pierce) {
                projectile.active = false;
                break;
            }
        }
    }

    private damageEnemy(uid: number, amount: number): void {
        if (!Number.isFinite(amount) || amount <= 0) return;
        const index = this.enemies.findEnemyIndex(uid);
        if (index >= 0) this.enemies.damageEnemyAt(index, amount);
    }

    private triggerPulse(projectile: ProjectileEntity, center: Readonly<Vec2>): void {
        if (!projectile.tags.includes('pulse_on_hit')) return;
        const radius = this.getPulseRadius(projectile);
        if (radius === undefined) return;
        this.emitProjectileVfx(projectile, 'pulse_on_hit', center, center, radius);
        const nearby = this.damage.findEnemiesInRadius(center, radius, this.enemies.getEnemies());
        for (const enemy of nearby) {
            if (projectile.hitTargets.has(enemy.uid)) continue;
            projectile.hitTargets.add(enemy.uid);
            this.damageEnemy(enemy.uid, projectile.damage);
            if (projectile.hitTargets.size >= projectile.pierce) break;
        }
    }

    private getPulseRadius(projectile: ProjectileEntity): number | undefined {
        // Runtime projectile data carries tags only. A radius is copied into a
        // private lookup through the skill entry when the projectile is created.
        // The fallback remains undefined unless configuration explicitly has a radius.
        const skill = projectile.skill;
        if (skill) {
            const level = this.skills.getBaseLevel(skill);
            const entry = this.skills.getBaseLevelEntry(skill, level);
            const radius = entry?.behaviors.find((b) => b.type === 'projectile' && (b.tags ?? []).includes('pulse_on_hit'))?.radius;
            if (Number.isFinite(radius) && radius! > 0) return radius;
        }
        const fusion = projectile.fusionId;
        if (fusion) {
            const level = this.skills.getFusionLevel(fusion);
            const entry = this.skills.getFusionLevelEntry(fusion, level);
            const radius = entry?.behaviors.find((b) => b.type === 'projectile' && (b.tags ?? []).includes('pulse_on_hit'))?.radius;
            if (Number.isFinite(radius) && radius! > 0) return radius;
        }
        return undefined;
    }

    private retarget(projectile: ProjectileEntity, from: Readonly<Vec2>): boolean {
        const candidates = Array.from(this.enemies.getEnemies()).filter((enemy) => {
            if (!enemy.active || projectile.hitTargets.has(enemy.uid)) return false;
            const range = projectile.maxLife * this.speed(projectile);
            return this.distanceSq(from, enemy.position) <= range * range;
        });
        if (candidates.length === 0) return false;
        candidates.sort((a, b) => this.distanceSq(from, a.position) - this.distanceSq(from, b.position));
        const target = candidates[0];
        const direction = this.direction(projectile.position, target.position);
        const speed = this.speed(projectile);
        projectile.velocity.x = direction.x * speed;
        projectile.velocity.y = direction.y * speed;
        const vfxType = projectile.tags.includes('chain') ? 'chain' : 'bounce';
        this.emitProjectileVfx(projectile, vfxType, from, target.position, 28);
        return true;
    }

    private emitProjectileVfx(
        projectile: ProjectileEntity,
        behaviorType: 'projectile_hit' | 'chain' | 'bounce' | 'pulse_on_hit',
        origin: Readonly<Vec2>,
        target: Readonly<Vec2>,
        radius: number,
    ): void {
        if (!this.bus) return;
        const skillId = projectile.fusionId ?? projectile.skill ?? 'starlight';
        this.vfxSeq += 1;
        this.bus.emit({
            eventId: `proj-vfx-${skillId}-${this.vfxSeq}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'ProjectileSystem',
            type: 'skill_vfx',
            payload: {
                skillId,
                isFusion: Boolean(projectile.fusionId),
                behaviorType,
                originX: origin.x,
                originY: origin.y,
                targetX: target.x,
                targetY: target.y,
                radius,
            },
        });
    }

    private speed(projectile: ProjectileEntity): number {
        return Math.sqrt(projectile.velocity.x ** 2 + projectile.velocity.y ** 2);
    }

    private getProjectileCount(behavior: AttackBehavior): number {
        const tags = behavior.tags ?? [];
        if (tags.includes('triple')) return 3;
        if (tags.includes('double')) return 2;
        if (tags.includes('more')) return 3;
        return 1;
    }

    private getPierce(behavior: AttackBehavior): number {
        const configured = behavior.pierce ?? ((behavior.tags ?? []).includes('pierce') ? 2 : 1);
        return Math.max(1, Math.floor(Number.isFinite(configured) ? configured : 1));
    }

    private direction(from: Readonly<Vec2>, to: Readonly<Vec2>): Vec2 {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length <= 0.0001) return { x: 1, y: 0 };
        return { x: dx / length, y: dy / length };
    }

    private distanceSq(a: Readonly<Vec2>, b: Readonly<Vec2>): number {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        return dx * dx + dy * dy;
    }
}
