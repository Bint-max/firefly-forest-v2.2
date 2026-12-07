import { EventBus } from '../../framework/EventBus';
import { SeededRandom } from '../../framework/SeededRandom';
import { DifficultyEntry, EnemyEntry, SpawnThemeEntry } from '../../framework/config/ConfigLoader';
import { EnemyEntity, PlayerEntity, Vec2, XpGemEntity, StardustEntity } from '../combat/CombatEntity';

export interface EnemySystemConfig {
    maxEnemies: number;
    recycleDistance: number;
    openingWaveCount: number;
    openingSpawnMin: number;
    openingSpawnMax: number;
    /** 经验实体上限，旧构造未提供时默认 100。 */
    maxXpItems?: number;
}

export interface EnemySpawnResult {
    enemies: EnemyEntity[];
    xpGems: XpGemEntity[];
    stardust: StardustEntity[];
}

/**
 * 敌人系统。
 * - 管理敌人实体生命周期。
 * - 按刷怪主题和难度生成敌人。
 * - 更新敌人行为（追击玩家）。
 * - 处理精英怪和召唤物预算。
 */
export class EnemySystem {
    private enemies: EnemyEntity[] = [];
    private xpGems: XpGemEntity[] = [];
    private stardust: StardustEntity[] = [];
    private nextUid = 1000;
    private spawnTimer = 0;
    private nextEliteAt = 150;
    private uidCounter = 1;
    private spawnRateMultipliers = new Map<string, number>();
    private xpMultipliers = new Map<string, number>();

    constructor(
        private readonly bus: EventBus,
        private readonly rng: SeededRandom,
        private readonly config: EnemySystemConfig,
        private readonly enemyConfigs: Readonly<Record<string, EnemyEntry>>,
        private readonly spawnThemes: ReadonlyArray<SpawnThemeEntry>,
        private readonly difficulty: DifficultyEntry
    ) {}

    /**
     * 重置系统。
     */
    reset(): void {
        this.enemies = [];
        this.xpGems = [];
        this.stardust = [];
        this.spawnTimer = 0;
        this.nextEliteAt = 150;
        this.spawnRateMultipliers.clear();
        this.xpMultipliers.clear();
    }

    /**
     * 生成开局第一波敌人。
     */
    spawnOpeningWave(playerX: number, playerY: number): void {
        for (let i = 0; i < this.config.openingWaveCount; i++) {
            this.spawnEnemy('chaser', playerX, playerY, false, true);
        }
    }

    /**
     * 每帧更新。
     */
    update(dt: number, effectiveTime: number, player: Readonly<PlayerEntity>, threatTier: number): void {
        if (!player.active) return;

        this.spawnTimer += dt;
        const theme = this.getThemeForTime(effectiveTime);
        const spawnRate = Math.min(4.2, this.computeSpawnRate(theme, threatTier) * this.getMultiplier(this.spawnRateMultipliers));
        const targetActive = this.computeTargetActive(theme, threatTier);

        if (this.spawnTimer >= 1 / spawnRate && this.enemies.length < targetActive) {
            this.spawnTimer = 0;
            const id = this.pickEnemyId(theme);
            this.spawnEnemy(id, player.position.x, player.position.y, false, false, undefined, threatTier);
        }

        if (effectiveTime >= this.nextEliteAt) {
            this.spawnEnemy('brute', player.position.x, player.position.y, true, false, undefined, threatTier);
            this.nextEliteAt += this.getEliteInterval(effectiveTime);
        }

        this.updateEnemies(dt, player);
        this.updateDrops(dt, player);
    }

    /**
     * 获取当前敌人列表副本。
     */
    getEnemies(): ReadonlyArray<Readonly<EnemyEntity>> {
        return this.enemies;
    }

    /**
     * 获取掉落物。
     */
    getXpGems(): ReadonlyArray<Readonly<XpGemEntity>> {
        return this.xpGems;
    }

    getStardust(): ReadonlyArray<Readonly<StardustEntity>> {
        return this.stardust;
    }

    /**
     * 玩家拾取星屑。
     * @returns 是否拾取成功
     */
    collectStardust(uid: number): boolean {
        const index = this.stardust.findIndex((s) => s.uid === uid && s.active);
        if (index < 0) return false;
        const dust = this.stardust[index];
        dust.active = false;
        this.stardust.splice(index, 1);
        this.bus.emit({
            eventId: `stardust-collect-${Date.now()}-${dust.uid}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'EnemySystem',
            type: 'stardust_collected',
            payload: { amount: dust.value, uid: dust.uid },
        });
        return true;
    }

    /** 玩家拾取经验宝石，重复调用不会重复发放。 */
    collectXpGem(uid: number): boolean {
        const index = this.xpGems.findIndex((gem) => gem.uid === uid && gem.active);
        if (index < 0) return false;
        const gem = this.xpGems[index];
        gem.active = false;
        this.xpGems.splice(index, 1);
        this.bus.emit({
            eventId: `xp-gem-collect-${gem.uid}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'EnemySystem',
            type: 'xp_gem_collected',
            payload: { uid: gem.uid, amount: gem.value },
        });
        return true;
    }

    /**
     * 根据 UID 查找敌人索引。
     */
    findEnemyIndex(uid: number): number {
        return this.enemies.findIndex((e) => e.uid === uid);
    }

    /**
     * 对指定索引敌人造成伤害。
     */
    damageEnemyAt(index: number, amount: number): boolean {
        const enemy = this.enemies[index];
        if (!enemy || !enemy.active) return false;
        enemy.hp -= amount;
        if (enemy.hp <= 0) {
            this.killEnemy(index);
            return true;
        }
        return true;
    }

    /**
     * 获取当前活动敌人数量（含召唤物）。
     */
    getActiveCount(): number {
        return this.enemies.filter((e) => e.active).length;
    }

    /** 清理指定事件实例生成的敌人，不产生击杀奖励。 */
    removeEventEnemies(sourceId: string): number {
        if (!sourceId) return 0;
        let removed = 0;
        this.enemies = this.enemies.filter((enemy) => {
            if (enemy.sourceId !== sourceId) return true;
            enemy.active = false;
            removed++;
            return false;
        });
        return removed;
    }

    setSpawnRateMultiplier(sourceId: string, multiplier: number): void {
        if (multiplier <= 0 || !Number.isFinite(multiplier)) return;
        this.spawnRateMultipliers.set(sourceId, multiplier);
    }

    removeSpawnRateMultiplier(sourceId: string): void {
        this.spawnRateMultipliers.delete(sourceId);
    }

    setXpMultiplier(sourceId: string, multiplier: number): void {
        if (multiplier <= 0 || !Number.isFinite(multiplier)) return;
        this.xpMultipliers.set(sourceId, multiplier);
    }

    removeXpMultiplier(sourceId: string): void {
        this.xpMultipliers.delete(sourceId);
    }

    /** 事件生成入口，严格遵守全局敌人上限。 */
    spawnEventEnemies(
        configId: string,
        count: number,
        playerX: number,
        playerY: number,
        elite = false,
        sourceId = 'event'
    ): number {
        let spawned = 0;
        for (let i = 0; i < Math.max(0, Math.floor(count)); i++) {
            const enemy = this.spawnEnemy(configId, playerX, playerY, elite, false, sourceId);
            if (!enemy) break;
            spawned++;
        }
        return spawned;
    }

    /** 在玩家附近生成额外经验，达到上限后合并到最近实体。 */
    spawnXpNearPlayer(playerX: number, playerY: number, value: number, sourceId = 'event'): XpGemEntity | null {
        if (!Number.isFinite(value) || value <= 0) return null;
        const maxItems = this.config.maxXpItems ?? 100;
        if (this.xpGems.length >= maxItems) {
            const nearest = this.xpGems.reduce((best, gem) => {
                const bestDistance = Math.hypot(best.position.x - playerX, best.position.y - playerY);
                const gemDistance = Math.hypot(gem.position.x - playerX, gem.position.y - playerY);
                return gemDistance < bestDistance ? gem : best;
            }, this.xpGems[0]);
            if (nearest) {
                nearest.value += value;
                return nearest;
            }
            return null;
        }
        const angle = this.rng.next() * Math.PI * 2;
        const distance = 90 + this.rng.next() * 170;
        const gem: XpGemEntity = {
            uid: this.nextUid++,
            position: { x: playerX + Math.cos(angle) * distance, y: playerY + Math.sin(angle) * distance },
            radius: 5,
            active: true,
            value,
            magnetized: false,
        };
        this.xpGems.push(gem);
        this.bus.emit({ eventId: `xp-gem-spawn-${gem.uid}`, runId: '', effectiveTimeMs: 0, sourceId: 'EnemySystem', type: 'xp_gem_spawned', payload: { uid: gem.uid, amount: value, sourceId } });
        return gem;
    }

    private spawnEnemy(id: string, playerX: number, playerY: number, forceElite = false, openingWave = false, sourceId?: string, threatTier = 1): EnemyEntity | null {
        const cfg = this.enemyConfigs[id];
        if (!cfg) return null;
        if (this.getActiveCount() >= this.config.maxEnemies && !openingWave) return null;

        const angle = this.rng.next() * Math.PI * 2;
        const distance = openingWave
            ? this.config.openingSpawnMin + this.rng.next() * (this.config.openingSpawnMax - this.config.openingSpawnMin)
            : 560 + this.rng.next() * 140;
        const x = playerX + Math.cos(angle) * distance;
        const y = playerY + Math.sin(angle) * distance;

        // 对齐 V2.2 §1.4：每 75 秒一个威胁阶段，敌人生命倍率最高 ×4，伤害倍率最高 ×2.5
        const tierOffset = Math.max(0, threatTier - 1);
        const threatHpScale = Math.min(4.0, 1 + tierOffset * 0.22);
        const threatDmgScale = Math.min(2.5, 1 + tierOffset * 0.12);
        const eliteScale = forceElite && id !== 'brute' ? 1.35 : 1;
        const hp = cfg.hp * this.difficulty.enemyHpMultiplier * threatHpScale * eliteScale;
        const enemy: EnemyEntity = {
            uid: this.nextUid++,
            position: { x, y },
            radius: cfg.radius * (forceElite && id !== 'brute' ? 1.18 : 1),
            active: true,
            role: cfg.role as EnemyEntity['role'],
            hp,
            maxHp: hp,
            speed: cfg.moveSpeed * this.difficulty.enemySpeedMultiplier,
            damage: cfg.contactDamage * this.difficulty.enemyDamageMultiplier * threatDmgScale,
            elite: forceElite,
            minion: false,
            slowTimer: 0,
            freezeTimer: 0,
            stunTimer: 0,
            configId: id,
            facingX: 0,
            facingY: -1,
        };
        if (sourceId) (enemy as EnemyEntity & { sourceId?: string }).sourceId = sourceId;
        this.enemies.push(enemy);
        return enemy;
    }

    private updateEnemies(dt: number, player: Readonly<PlayerEntity>): void {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const enemy = this.enemies[i];
            if (!enemy.active) continue;

            const dx = player.position.x - enemy.position.x;
            const dy = player.position.y - enemy.position.y;
            const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));

            // 过远非精英回收
            if (dist > this.config.recycleDistance && !enemy.elite && !enemy.minion) {
                enemy.active = false;
                this.enemies.splice(i, 1);
                continue;
            }

            // 减速/冻结/眩晕处理
            enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
            enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
            enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);

            if (enemy.freezeTimer > 0 || enemy.stunTimer > 0) continue;

            const slowMultiplier = enemy.slowTimer > 0 ? 0.68 : 1;
            const moveSpeed = enemy.speed * slowMultiplier;
            enemy.position.x += (dx / dist) * moveSpeed * dt;
            enemy.position.y += (dy / dist) * moveSpeed * dt;
            enemy.facingX = dx / dist;
            enemy.facingY = dy / dist;

            // 碰撞玩家
            if (dist <= enemy.radius + player.radius && player.active) {
                this.bus.emit({
                    eventId: `enemy-contact-${Date.now()}-${enemy.uid}`,
                    runId: '',
                    effectiveTimeMs: 0,
                    sourceId: 'EnemySystem',
                    type: 'enemy_contact_player',
                    payload: { enemyUid: enemy.uid, damage: enemy.damage },
                });
                // 推开敌人，避免粘住
                const push = enemy.radius + player.radius + 8;
                enemy.position.x = player.position.x - (dx / dist) * push;
                enemy.position.y = player.position.y - (dy / dist) * push;
            }
        }
    }

    private updateDrops(dt: number, player: Readonly<PlayerEntity>): void {
        if (!player.active) return;

        // 星屑向玩家吸附与拾取
        for (let i = this.stardust.length - 1; i >= 0; i--) {
            const dust = this.stardust[i];
            if (!dust.active) {
                this.stardust.splice(i, 1);
                continue;
            }
            const dx = player.position.x - dust.position.x;
            const dy = player.position.y - dust.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const pickupDist = player.radius + dust.radius;

            if (dist <= pickupDist) {
                this.collectStardust(dust.uid);
            } else if (dist < 260) {
                const speed = 640;
                dust.position.x += (dx / Math.max(0.001, dist)) * speed * dt;
                dust.position.y += (dy / Math.max(0.001, dist)) * speed * dt;
            }
        }

        // 经验宝石向玩家吸附
        for (const gem of this.xpGems) {
            if (!gem.active) continue;
            const dx = player.position.x - gem.position.x;
            const dy = player.position.y - gem.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 340) {
                gem.magnetized = true;
            }
            if (gem.magnetized) {
                const speed = 720;
                gem.position.x += (dx / Math.max(0.001, dist)) * speed * dt;
                gem.position.y += (dy / Math.max(0.001, dist)) * speed * dt;
            }
            const pickupDist = player.radius + gem.radius;
            const updatedDx = player.position.x - gem.position.x;
            const updatedDy = player.position.y - gem.position.y;
            if (Math.sqrt(updatedDx * updatedDx + updatedDy * updatedDy) <= pickupDist) {
                this.collectXpGem(gem.uid);
            }
        }
    }

    private killEnemy(index: number): void {
        const enemy = this.enemies[index];
        if (!enemy) return;
        enemy.active = false;

        const cfg = this.enemyConfigs[enemy.configId];
        if (!cfg) return;

        // 掉落星屑（对齐 V2.2 §1.4 & §8.1：普通敌人 1，精英 5；brute 已配置为 5 不再重复 ×5）
        const stardustVal = enemy.elite ? Math.max(5, cfg.stardustReward) : cfg.stardustReward;
        this.stardust.push({
            uid: this.nextUid++,
            position: { ...enemy.position },
            radius: 6,
            active: true,
            value: stardustVal,
        });

        // 掉落经验
        this.xpGems.push({
            uid: this.nextUid++,
            position: { ...enemy.position },
            radius: 5,
            active: true,
            value: cfg.xpReward * this.getMultiplier(this.xpMultipliers),
            magnetized: false,
        });

        this.enemies.splice(index, 1);

        this.bus.emit({
            eventId: `enemy-death-${Date.now()}-${enemy.uid}`,
            runId: '',
            effectiveTimeMs: 0,
            sourceId: 'EnemySystem',
            type: 'enemy_killed',
            payload: { enemyUid: enemy.uid, configId: enemy.configId, elite: enemy.elite },
        });
    }

    private getThemeForTime(effectiveTime: number): SpawnThemeEntry | undefined {
        return this.spawnThemes.find((t) => effectiveTime >= t.startSeconds && (t.endSeconds === null || effectiveTime < t.endSeconds));
    }

    private computeSpawnRate(theme: SpawnThemeEntry | undefined, threatTier: number): number {
        const base = theme?.spawnRate ?? 1;
        return Math.min(4.2, (1.2 + 0.26 * (threatTier - 1)) * base * this.difficulty.spawnRateMultiplier);
    }

    private getMultiplier(values: ReadonlyMap<string, number>): number {
        let result = 1;
        for (const value of values.values()) result *= value;
        return result;
    }

    private computeTargetActive(theme: SpawnThemeEntry | undefined, threatTier: number): number {
        const base = 26 + 7 * (threatTier - 1);
        return Math.min(this.config.maxEnemies, Math.floor(base * (theme?.targetCountMultiplier ?? 1) * this.difficulty.targetCountMultiplier));
    }

    private pickEnemyId(theme: SpawnThemeEntry | undefined): string {
        const weights = theme?.enemyWeights ?? { chaser: 1, runner: 1, brute: 0 };
        const ids = Object.keys(weights);
        const ws = ids.map((id) => weights[id] ?? 0);
        return this.rng.pickWeighted(ids, ws);
    }

    private getEliteInterval(effectiveTime: number): number {
        // 对齐 V2.2 §1.4：首次 02:30，之后每 120s；10:00 (600s) 后 90s；15:00 (900s) 后 75s
        if (effectiveTime >= 900) return 75;
        if (effectiveTime >= 600) return 90;
        return 120;
    }
}
