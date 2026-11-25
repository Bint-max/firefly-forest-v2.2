import { DifficultyId, SkillId, CurrencyId, StatKey } from "../types";

/** 游戏全局规则配置 */
export interface GameGlobalConfig {
    schemaVersion: number;
    gameplayVersion: string;
    configRevision: number;
    /** 最大有效时间上限（秒），防止异常 */
    maxRunDurationSeconds: number;
    /** 玩家半径 */
    playerRadius: number;
    /** 基础攻击半径 */
    baseAttackRadius: number;
    /** 基础拾取半径 */
    basePickupRadius: number;
    /** 活动敌人上限 */
    maxEnemies: number;
    /** 活动弹道上限 */
    maxProjectiles: number;
    /** 经验实体上限 */
    maxXpItems: number;
    /** Boss 间隔（秒） */
    bossIntervalSeconds: number;
    /** Boss 预警时间（秒） */
    bossWarningSeconds: number;
    /** 商店间隔（秒） */
    shopIntervalSeconds: number;
    /** 星象事件最早开始时间（秒） */
    astralEventStartSeconds: number;
}

/** 玩家基础属性配置 */
export interface PlayerConfig {
    playerId: string;
    baseHp: number;
    baseMoveSpeed: number;
    hitInvulnerabilitySeconds: number;
    baseAttackRadius: number;
    baseAttackCooldown: number;
    basePickupRadius: number;
}

/** 单条等级经验需求 */
export interface XpLevelEntry {
    level: number;
    xpRequired: number;
}

/** 经验曲线配置 */
export interface XpCurveConfig {
    formula:
        | {
              /** 旧版通用多项式曲线，继续支持以兼容已保存的配置。 */
              type: "polynomial";
              coefficient: number;
              power: number;
              offset: number;
          }
        | {
              /** V2.2 玩法曲线，等级参数使用当前等级。 */
              type: "v22";
              base: number;
              linear: number;
              coefficient: number;
              power: number;
              minimum: number;
          };
    /** 显式等级表，覆盖公式结果 */
    explicitLevels: XpLevelEntry[];
}

/** 敌人基础配置 */
export interface EnemyEntry {
    id: string;
    role: string;
    hp: number;
    moveSpeed: number;
    contactDamage: number;
    radius: number;
    xpReward: number;
    stardustReward: number;
    enabled: boolean;
}

/** 敌人生成主题时间段 */
export interface SpawnThemeEntry {
    id: string;
    startSeconds: number;
    endSeconds: number | null;
    enemyWeights: Record<string, number>;
    spawnRate: number;
    eliteChance: number;
    targetCountMultiplier: number;
    enabled: boolean;
}

/** 难度配置 */
export interface DifficultyEntry {
    id: DifficultyId;
    name: string;
    enemyHpMultiplier: number;
    enemyDamageMultiplier: number;
    enemySpeedMultiplier: number;
    spawnRateMultiplier: number;
    targetCountMultiplier: number;
    bossHpMultiplier: number;
    bossMinions: number;
    bossPhases: number;
    arenaRadius: number;
    rewardMultiplier: number;
    enabled: boolean;
}

/** 阶段目标配置 */
export interface StageGoalConfig {
    id: string;
    title: string;
    description: string;
    /** 目标类型 */
    type: "kill_quota" | "elite_hunt" | "survive_timer" | "collect_stardust" | "event_complete" | "boss_survive" | "skill_growth" | "fusion_create";
    /** 最早可出现的有效时间（秒） */
    minSurvivalSeconds: number;
    /** 最晚可出现的有效时间（秒），undefined 表示无上限 */
    maxSurvivalSeconds?: number;
    /** 允许的难度掩码 */
    difficultyMask: DifficultyId[];
    /** 目标数值 */
    targetValue: number;
    /** 对应奖励 ID */
    rewardId: string;
    /** 抽取权重 */
    weight: number;
    /** 是否要求本阶段存在随机事件 */
    requiresEvent?: boolean;
    /** 是否要求本阶段存在 Boss */
    requiresBoss?: boolean;
    /** 是否要求玩家存在可达成融合路径 */
    requiresFusionPath?: boolean;
    enabled: boolean;
}

/** 阶段奖励配置 */
export interface StageRewardConfig {
    id: string;
    title: string;
    rewards: Array<{ currencyId: CurrencyId; amount: number }>;
    /** 可选：对高难度/后期阶段的额外奖励 */
    bonusByDifficulty?: Partial<Record<DifficultyId, Array<{ currencyId: CurrencyId; amount: number }>>>;
}

/** 星象事件配置 */
export interface StarEventConfig {
    chargeRules: {
        normalKill: number;
        eliteKill: number;
        bossKill: number;
        playerLevelUp: number;
        fusionCreated: number;
        survivalChargePerSecond: number;
        /** 最早开始按秒充能的时间（解决萤火丰饶 05:00 与星象仪 06:00 冲突） */
        survivalChargeStartSeconds: number;
        maxCharge: number;
        triggerThreshold: number;
        /** 事件结束后冷却时间（秒） */
        cooldownSeconds: number;
        /** 额外充能保留上限 */
        overchargeCap: number;
    };
    events: Array<{
        id: string;
        title: string;
        description: string;
        /** 最早可触发时间（秒） */
        minStartSeconds: number;
        /** 事件持续时长（秒） */
        durationSeconds: number;
        /** 抽取权重 */
        weight: number;
        /** 事件类型参数 */
        params?: Record<string, unknown>;
        enabled: boolean;
    }>;
}

/** 森林祝福配置 */
export interface BlessingConfig {
    id: string;
    branch: string;
    title: string;
    description: string;
    maxLevel: number;
    levels: Array<{
        level: number;
        cost: number;
        effect: { stat: StatKey; operation: "add" | "multiply"; value: number };
    }>;
    enabled: boolean;
}

/** 每日任务配置 */
export interface DailyTaskConfig {
    id: string;
    title: string;
    description: string;
    type: "survive_time" | "kill_count" | "stage_complete" | "fusion_create" | "boss_kill" | "collect_stardust";
    targetValue: number;
    rewardId: string;
    weight: number;
    enabled: boolean;
}

/** 成就配置 */
export interface AchievementConfig {
    id: string;
    title: string;
    description: string;
    category: "survival" | "kills" | "skills" | "boss" | "stages" | "difficulty";
    type: "survive_time" | "kill_count" | "skill_unlock" | "fusion_count" | "boss_kill" | "stage_count" | "difficulty_survive";
    targetValue: number;
    rewardId: string;
    hidden: boolean;
    enabled: boolean;
}

/** 图鉴配置 */
export interface BestiaryConfig {
    id: string;
    title: string;
    description: string;
    category: "skill" | "fusion" | "boss" | "enemy";
    unlockCondition: { type: string; targetId?: string; count?: number };
    rewardId?: string;
    enabled: boolean;
}


/** 商店商品配置 */
export interface ShopItemConfig {
    id: string;
    title: string;
    description: string;
    currency: CurrencyId;
    price: number;
    type: "heal" | "xp" | "shield" | "temp_stat";
    value: number | { stat: StatKey; operation: "add" | "multiply"; value: number };
    maxStacks: number;
    enabled: boolean;
}

/** 商店配置 */
export interface ShopConfig {
    shopIntervalSeconds: number;
    firstShopSeconds: number;
    maxVouchers: number;
    items: ShopItemConfig[];
}

/** 配置集合 */
export interface GameConfigBundle {
    global: GameGlobalConfig;
    player: PlayerConfig;
    xpCurve: XpCurveConfig;
    enemies: Record<string, EnemyEntry>;
    spawnThemes: SpawnThemeEntry[];
    difficulties: Record<DifficultyId, DifficultyEntry>;
    stageGoals: StageGoalConfig[];
    stageRewards: Record<string, StageRewardConfig>;
    starEvents: StarEventConfig;
    blessings: BlessingConfig[];
    dailyTasks: DailyTaskConfig[];
    achievements: AchievementConfig[];
    bestiary: BestiaryConfig[];
    shop: ShopConfig;
}

export interface ConfigLoadError {
    file: string;
    message: string;
}

/**
 * 配置加载器。
 * - 负责从 JSON 资源加载配置并做基础校验。
 * - 当前实现为同步加载字符串；Cocos 环境下可替换为 resources.load 异步版本。
 * - 校验策略：核心必需配置缺失时阻止进入战斗。
 */
export class ConfigLoader {
    private bundle: GameConfigBundle | null = null;
    private errors: ConfigLoadError[] = [];

    /**
     * 从对象字面量加载配置。可用于测试和运行时注入。
     */
    loadFromObject(bundle: Partial<GameConfigBundle>): boolean {
        this.errors = [];
        this.bundle = this.validateAndFill(bundle);
        return this.errors.length === 0;
    }

    /**
     * 获取加载后的配置。未加载时返回 null。
     */
    getBundle(): GameConfigBundle | null {
        return this.bundle;
    }

    /**
     * 获取 XP 升级门槛。Lv1 -> Lv2 为首次升级。
     */
    getXpToNextLevel(currentLevel: number): number {
        if (!this.bundle) return 8;
        const nextLevel = currentLevel + 1;
        const explicit = this.bundle.xpCurve.explicitLevels.find((e) => e.level === nextLevel);
        if (explicit) return explicit.xpRequired;
        const formula = this.bundle.xpCurve.formula;
        if (formula.type === "v22") {
            const levelOffset = Math.max(0, currentLevel - 1);
            return Math.max(
                formula.minimum,
                Math.ceil(formula.base + formula.linear * levelOffset + formula.coefficient * Math.pow(levelOffset, formula.power))
            );
        }
        return Math.floor(formula.coefficient * Math.pow(nextLevel, formula.power) + formula.offset);
    }

    /**
     * 获取难度配置。缺失时返回简单难度默认值。
     */
    getDifficulty(id: DifficultyId): DifficultyEntry {
        return (
            this.bundle?.difficulties[id] ?? {
                id,
                name: id,
                enemyHpMultiplier: 1,
                enemyDamageMultiplier: 1,
                enemySpeedMultiplier: 1,
                spawnRateMultiplier: 1,
                targetCountMultiplier: 1,
                bossHpMultiplier: 1,
                bossMinions: 4,
                bossPhases: 1,
                arenaRadius: 300,
                rewardMultiplier: 1,
                enabled: true,
            }
        );
    }

    /**
     * 获取阶段目标配置列表。
     */
    getStageGoals(): StageGoalConfig[] {
        return this.bundle?.stageGoals ?? [];
    }

    /**
     * 获取阶段奖励配置。
     */
    getStageReward(id: string): StageRewardConfig | undefined {
        return this.bundle?.stageRewards[id];
    }

    /**
     * 获取森林祝福配置。
     */
    getBlessings(): BlessingConfig[] {
        return this.bundle?.blessings ?? [];
    }

    /**
     * 获取每日任务配置。
     */
    getDailyTasks(): DailyTaskConfig[] {
        return this.bundle?.dailyTasks ?? [];
    }

    /**
     * 获取成就配置。
     */
    getAchievements(): AchievementConfig[] {
        return this.bundle?.achievements ?? [];
    }

    /**
     * 获取商店配置。
     */
    getShop(): ShopConfig {
        return this.bundle?.shop ?? { shopIntervalSeconds: 150, firstShopSeconds: 150, maxVouchers: 3, items: [] };
    }

    /**
     * 获取图鉴配置。
     */
    getBestiary(): BestiaryConfig[] {
        return this.bundle?.bestiary ?? [];
    }

    /**
     * 获取星象事件配置。
     */
    getStarEvents(): StarEventConfig {
        return (
            this.bundle?.starEvents ?? {
                chargeRules: {
                    normalKill: 0.18,
                    eliteKill: 4,
                    bossKill: 15,
                    playerLevelUp: 3,
                    fusionCreated: 5,
                    survivalChargePerSecond: 0.08,
                    survivalChargeStartSeconds: 360,
                    maxCharge: 100,
                    triggerThreshold: 100,
                    cooldownSeconds: 90,
                    overchargeCap: 20,
                },
                events: [],
            }
        );
    }

    /**
     * 获取错误列表。
     */
    getErrors(): ConfigLoadError[] {
        return [...this.errors];
    }

    private validateAndFill(bundle: Partial<GameConfigBundle>): GameConfigBundle {
        const result = {
            global: this.requireObject(bundle.global, "global", {
                schemaVersion: 1,
                gameplayVersion: "2.2.0",
                configRevision: 1,
                maxRunDurationSeconds: 3600,
                playerRadius: 18,
                baseAttackRadius: 360,
                basePickupRadius: 340,
                maxEnemies: 80,
                maxProjectiles: 80,
                maxXpItems: 100,
                bossIntervalSeconds: 240,
                bossWarningSeconds: 5,
                shopIntervalSeconds: 150,
                astralEventStartSeconds: 360,
            }),
            player: this.requireObject(bundle.player, "player", {
                playerId: "default",
                baseHp: 100,
                baseMoveSpeed: 220,
                hitInvulnerabilitySeconds: 0.8,
                baseAttackRadius: 360,
                baseAttackCooldown: 0.45,
                basePickupRadius: 340,
            }),
            xpCurve: this.requireObject(bundle.xpCurve, "xpCurve", {
                formula: { type: "v22" as const, base: 6, linear: 3.5, coefficient: 0.22, power: 1.45, minimum: 8 },
                explicitLevels: [{ level: 2, xpRequired: 8 }],
            }),
            enemies: bundle.enemies ?? {},
            spawnThemes: bundle.spawnThemes ?? [],
            difficulties: bundle.difficulties ?? ({} as Record<DifficultyId, DifficultyEntry>),
            stageGoals: bundle.stageGoals ?? [],
            stageRewards: bundle.stageRewards ?? {},
            starEvents: bundle.starEvents ?? this.defaultStarEventConfig(),
            blessings: bundle.blessings ?? [],
            dailyTasks: bundle.dailyTasks ?? [],
            achievements: bundle.achievements ?? [],
            bestiary: bundle.bestiary ?? [],
            shop: bundle.shop ?? { shopIntervalSeconds: 150, firstShopSeconds: 150, maxVouchers: 3, items: [] },
        };

        this.validateXpCurve(result.xpCurve);
        this.validateEnemies(result.enemies);
        this.validateDifficulties(result.difficulties);
        this.validateStageGoals(result.stageGoals);
        this.validateStarEvents(result.starEvents);
        this.validateBlessings(result.blessings);
        this.validateDailyTasks(result.dailyTasks);
        this.validateAchievements(result.achievements);
        this.validateBestiary(result.bestiary);
        this.validateShop(result.shop);

        return result;
    }

    private validateShop(shop: ShopConfig): void {
        if (shop.shopIntervalSeconds <= 0) this.errors.push({ file: 'shop', message: 'shopIntervalSeconds must be positive' });
        if (shop.firstShopSeconds < 0) this.errors.push({ file: 'shop', message: 'firstShopSeconds cannot be negative' });
        if (shop.maxVouchers < 0) this.errors.push({ file: 'shop', message: 'maxVouchers cannot be negative' });
        const ids = new Set<string>();
        for (const item of shop.items) {
            if (ids.has(item.id)) this.errors.push({ file: 'shop', message: 'duplicate shop item id: ' + item.id });
            ids.add(item.id);
            if (item.price < 0) this.errors.push({ file: 'shop', message: item.id + ': price cannot be negative' });
        }
    }

    private defaultStarEventConfig(): StarEventConfig {
        return {
            chargeRules: {
                normalKill: 0.18,
                eliteKill: 4,
                bossKill: 15,
                playerLevelUp: 3,
                fusionCreated: 5,
                survivalChargePerSecond: 0.08,
                survivalChargeStartSeconds: 360,
                maxCharge: 100,
                triggerThreshold: 100,
                cooldownSeconds: 90,
                overchargeCap: 20,
            },
            events: [],
        };
    }

    private requireObject<T>(value: T | undefined, name: string, fallback: T): T {
        if (value === undefined || value === null) {
            this.errors.push({ file: name, message: "missing required config: " + name });
            return fallback;
        }
        return value;
    }

    private validateXpCurve(config: XpCurveConfig): void {
        if (!config.explicitLevels.some((e) => e.level === 2)) {
            this.errors.push({ file: "xpCurve", message: "missing Lv2 explicit entry; Lv1 first upgrade must be 8 XP" });
        }
        const seenLevels = new Set<number>();
        for (const entry of config.explicitLevels) {
            if (!Number.isInteger(entry.level) || entry.level < 2) {
                this.errors.push({ file: "xpCurve", message: "explicit level must be an integer >= 2" });
            }
            if (!Number.isFinite(entry.xpRequired) || entry.xpRequired <= 0) {
                this.errors.push({ file: "xpCurve", message: "level " + entry.level + " xpRequired must be positive" });
            }
            if (seenLevels.has(entry.level)) {
                this.errors.push({ file: "xpCurve", message: "duplicate explicit level: " + entry.level });
            }
            seenLevels.add(entry.level);
        }

        const formula = config.formula;
        const parameters = formula.type === "v22"
            ? [formula.base, formula.linear, formula.coefficient, formula.power, formula.minimum]
            : [formula.coefficient, formula.power, formula.offset];
        if (parameters.some((value) => !Number.isFinite(value))) {
            this.errors.push({ file: "xpCurve", message: "formula parameters must be finite numbers" });
        }
        if (formula.type === "v22" && (formula.power <= 0 || formula.minimum <= 0)) {
            this.errors.push({ file: "xpCurve", message: "V2.2 power and minimum must be positive" });
        }
    }

    private validateEnemies(enemies: Record<string, EnemyEntry>): void {
        for (const [id, entry] of Object.entries(enemies)) {
            if (entry.hp <= 0) this.errors.push({ file: "enemy", message: id + ": hp must be positive" });
            if (entry.moveSpeed < 0) this.errors.push({ file: "enemy", message: id + ": moveSpeed cannot be negative" });
            if (entry.radius <= 0) this.errors.push({ file: "enemy", message: id + ": radius must be positive" });
        }
    }

    private validateDifficulties(difficulties: Record<DifficultyId, DifficultyEntry>): void {
        for (const [id, entry] of Object.entries(difficulties)) {
            if (entry.bossPhases < 1) {
                this.errors.push({ file: "difficulty", message: id + ": bossPhases must be >= 1" });
            }
        }
    }

    private validateStageGoals(goals: StageGoalConfig[]): void {
        const ids = new Set<string>();
        for (const goal of goals) {
            if (ids.has(goal.id)) {
                this.errors.push({ file: "stageGoals", message: "duplicate stage goal id: " + goal.id });
            }
            ids.add(goal.id);
            if (goal.targetValue <= 0) {
                this.errors.push({ file: "stageGoals", message: goal.id + ": targetValue must be positive" });
            }
            if (goal.weight < 0) {
                this.errors.push({ file: "stageGoals", message: goal.id + ": weight cannot be negative" });
            }
        }
    }

    private validateStarEvents(cfg: StarEventConfig): void {
        if (cfg.chargeRules.triggerThreshold <= 0) {
            this.errors.push({ file: "starEvents", message: "triggerThreshold must be positive" });
        }
        if (cfg.chargeRules.maxCharge < cfg.chargeRules.triggerThreshold) {
            this.errors.push({ file: "starEvents", message: "maxCharge must be >= triggerThreshold" });
        }
    }

    private validateBlessings(blessings: BlessingConfig[]): void {
        const ids = new Set<string>();
        for (const b of blessings) {
            if (ids.has(b.id)) this.errors.push({ file: "blessings", message: "duplicate blessing id: " + b.id });
            ids.add(b.id);
            if (b.maxLevel <= 0) this.errors.push({ file: "blessings", message: b.id + ": maxLevel must be positive" });
            if (b.levels.length !== b.maxLevel) this.errors.push({ file: "blessings", message: b.id + ": levels count must match maxLevel" });
        }
    }

    private validateDailyTasks(tasks: DailyTaskConfig[]): void {
        const ids = new Set<string>();
        for (const t of tasks) {
            if (ids.has(t.id)) this.errors.push({ file: "dailyTasks", message: "duplicate task id: " + t.id });
            ids.add(t.id);
            if (t.targetValue <= 0) this.errors.push({ file: "dailyTasks", message: t.id + ": targetValue must be positive" });
        }
    }

    private validateAchievements(achievements: AchievementConfig[]): void {
        const ids = new Set<string>();
        for (const a of achievements) {
            if (ids.has(a.id)) this.errors.push({ file: "achievements", message: "duplicate achievement id: " + a.id });
            ids.add(a.id);
            if (a.targetValue <= 0) this.errors.push({ file: "achievements", message: a.id + ": targetValue must be positive" });
        }
    }

    private validateBestiary(bestiary: BestiaryConfig[]): void {
        const ids = new Set<string>();
        for (const e of bestiary) {
            if (ids.has(e.id)) this.errors.push({ file: "bestiary", message: "duplicate bestiary id: " + e.id });
            ids.add(e.id);
        }
    }
}
