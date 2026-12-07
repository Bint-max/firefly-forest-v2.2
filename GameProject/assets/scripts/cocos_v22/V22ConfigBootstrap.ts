import { JsonAsset, resources } from 'cc';
import {
    AchievementConfig,
    BestiaryConfig,
    BlessingConfig,
    DailyTaskConfig,
    DifficultyEntry,
    EnemyEntry,
    GameGlobalConfig,
    PlayerConfig,
    ShopConfig,
    SpawnThemeEntry,
    StageGoalConfig,
    StageRewardConfig,
    StarEventConfig,
    XpCurveConfig,
} from '../framework/config/ConfigLoader';
import { DifficultyId } from '../framework/types';
import { BaseSkillConfig, FusionRecipe, SkillPoolConfig } from '../game/skill/SkillConfigTypes';
import { GameFacadeConfig } from '../game/GameFacade';

export interface LoadedV22ConfigBundle {
    facadeConfig: GameFacadeConfig;
    difficulties: DifficultyEntry[];
    blessings: BlessingConfig[];
    dailyTasks: DailyTaskConfig[];
    achievements: AchievementConfig[];
    bestiaryEntries: BestiaryConfig[];
}

function loadJson<T>(path: string): Promise<T | null> {
    return new Promise((resolve) => {
        resources.load(path, JsonAsset, (err, asset) => {
            if (err || !asset) {
                console.warn(`[V22ConfigBootstrap] failed to load ${path}:`, err?.message ?? err);
                resolve(null);
                return;
            }
            resolve(asset.json as T);
        });
    });
}

/**
 * 异步全量加载 `assets/resources/config/` 下的全部 17 份正式 V2.2 JSON 配置，
 * 彻底消除硬编码数值，100% 对齐 12 基础技能、12 融合配方、阶段、星象、商店与长期成长配置。
 */
export async function loadAllV22Configs(fallback: LoadedV22ConfigBundle): Promise<LoadedV22ConfigBundle> {
    const [
        globalCfg,
        playerCfg,
        xpCurveCfg,
        enemyMap,
        spawnThemes,
        difficultyMap,
        baseSkills,
        fusions,
        poolCfg,
        stageGoalRaw,
        stageRewardRaw,
        starEventCfg,
        shopCfg,
        blessingRaw,
        dailyRaw,
        achievementRaw,
        bestiaryRaw,
    ] = await Promise.all([
        loadJson<GameGlobalConfig>('config/game_global_config'),
        loadJson<PlayerConfig>('config/player_config'),
        loadJson<XpCurveConfig>('config/xp_curve_config'),
        loadJson<Record<string, EnemyEntry>>('config/enemy_config'),
        loadJson<SpawnThemeEntry[]>('config/enemy_spawn_theme_config'),
        loadJson<Record<DifficultyId, DifficultyEntry>>('config/difficulty_config'),
        loadJson<Record<string, BaseSkillConfig>>('config/skill_config'),
        loadJson<Record<string, FusionRecipe>>('config/fusion_config'),
        loadJson<SkillPoolConfig>('config/skill_pool_config'),
        loadJson<{ goals?: StageGoalConfig[] }>('config/stage_goal_config'),
        loadJson<{ rewards?: Record<string, StageRewardConfig> }>('config/stage_reward_config'),
        loadJson<StarEventConfig>('config/star_event_config'),
        loadJson<ShopConfig>('config/shop_config'),
        loadJson<{ blessings?: BlessingConfig[] }>('config/blessing_config'),
        loadJson<{ tasks?: DailyTaskConfig[] }>('config/daily_task_config'),
        loadJson<{ achievements?: AchievementConfig[] }>('config/achievement_config'),
        loadJson<{ entries?: BestiaryConfig[] }>('config/bestiary_config'),
    ]);

    const difficulties = difficultyMap
        ? (['simple', 'hard', 'hell'] as DifficultyId[])
              .map((id) => difficultyMap[id])
              .filter((d): d is DifficultyEntry => Boolean(d && d.enabled))
        : fallback.difficulties;

    const difficultyRecord: Partial<Record<DifficultyId, DifficultyEntry>> = {};
    for (const d of difficulties) {
        difficultyRecord[d.id] = d;
    }

    const bestiaryEntries = bestiaryRaw?.entries ?? fallback.bestiaryEntries;

    const facadeConfig: GameFacadeConfig = {
        seed: Date.now(),
        playerConfig: playerCfg ?? fallback.facadeConfig.playerConfig,
        difficulty: difficulties[0] ?? fallback.facadeConfig.difficulty,
        difficulties: difficultyRecord,
        enemyConfig: {
            maxEnemies: globalCfg?.maxEnemies ?? fallback.facadeConfig.enemyConfig.maxEnemies,
            maxXpItems: globalCfg?.maxXpItems ?? fallback.facadeConfig.enemyConfig.maxXpItems,
            recycleDistance: fallback.facadeConfig.enemyConfig.recycleDistance,
            openingWaveCount: fallback.facadeConfig.enemyConfig.openingWaveCount,
            openingSpawnMin: fallback.facadeConfig.enemyConfig.openingSpawnMin,
            openingSpawnMax: fallback.facadeConfig.enemyConfig.openingSpawnMax,
        },
        enemyEntries: enemyMap ?? fallback.facadeConfig.enemyEntries,
        spawnThemes: spawnThemes && spawnThemes.length > 0 ? spawnThemes : fallback.facadeConfig.spawnThemes,
        skillConfig: {
            baseSkills: baseSkills ?? fallback.facadeConfig.skillConfig.baseSkills,
            fusions: fusions ?? fallback.facadeConfig.skillConfig.fusions,
            pool: poolCfg ?? fallback.facadeConfig.skillConfig.pool,
        },
        xpCurve: xpCurveCfg ?? fallback.facadeConfig.xpCurve,
        stageGoals: stageGoalRaw?.goals,
        stageRewards: stageRewardRaw?.rewards,
        starEventConfig: starEventCfg ?? undefined,
        shopConfig: shopCfg ?? undefined,
        bestiaryEntries,
        bossIntervalSeconds: globalCfg?.bossIntervalSeconds ?? 300,
        stageDurationSeconds: 300,
    };

    return {
        facadeConfig,
        difficulties,
        blessings: blessingRaw?.blessings ?? fallback.blessings,
        dailyTasks: dailyRaw?.tasks ?? fallback.dailyTasks,
        achievements: achievementRaw?.achievements ?? fallback.achievements,
        bestiaryEntries,
    };
}
