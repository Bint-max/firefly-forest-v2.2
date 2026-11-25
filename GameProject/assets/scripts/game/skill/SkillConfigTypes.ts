/**
 * 技能配置类型定义。
 * 本文件只定义数据结构，不包含运行逻辑。
 */

import { SkillId, FusionId, StatKey } from '../../framework/types';

/** 攻击行为类型 */
export type AttackType =
    | 'projectile'      // 定向弹道
    | 'orbit'           // 环绕
    | 'pulse'           // 范围脉冲
    | 'aura'            // 持续光环
    | 'summon'          // 召唤物
    | 'passive';        // 纯被动属性

/** 伤害结算方式 */
export type DamageMode = 'direct' | 'dot' | 'aoe';

/** 目标选择方式 */
export type TargetMode = 'nearest' | 'random' | 'allInRange' | 'none';

/** 攻击行为定义 */
export interface AttackBehavior {
    type: AttackType;
    /** 攻击间隔（秒） */
    interval: number;
    /** 伤害值 */
    damage: number;
    /** 射程 */
    range: number;
    /** 弹道速度 / 效果范围 */
    speed?: number;
    /** 作用半径（脉冲/AOE） */
    radius?: number;
    /** 目标选择 */
    targetMode: TargetMode;
    /** 可同时命中目标数 */
    pierce?: number;
    /** 持续时间 */
    duration?: number;
    /** 特殊标签，用于联动 */
    tags?: string[];
}

/** 单等级技能效果 */
export interface SkillLevelEntry {
    level: number;
    /** 展示名称 */
    name: string;
    /** 一句话描述 */
    description: string;
    /** 攻击行为（等级变化时可能改变） */
    behaviors: AttackBehavior[];
    /** 被动属性贡献 */
    statContributions?: Array<{
        stat: StatKey;
        operation: 'add' | 'multiply';
        value: number;
    }>;
    /** 机制变化标签 */
    mechanicTags?: string[];
}

/** 基础技能配置 */
export interface BaseSkillConfig {
    id: SkillId;
    name: string;
    shortName: string;
    /** 战斗定位 */
    role: 'single' | 'group' | 'control' | 'survival' | 'resource' | 'mobility';
    /** 图标资源路径 */
    iconPath: string;
    /** Lv1-Lv6 */
    levels: SkillLevelEntry[];
    /** 技能标签，用于联动和数据分析 */
    tags: string[];
    /** 性能策略 */
    performance: {
        maxInstances: number;
        usePooling: boolean;
    };
}

/** 融合配方 */
export interface FusionRecipe {
    id: FusionId;
    name: string;
    /** 两个源技能 */
    pair: [SkillId, SkillId];
    description: string;
    iconPath: string;
    /** Lv1-Lv3 */
    levels: SkillLevelEntry[];
    tags: string[];
    performance: {
        maxInstances: number;
        usePooling: boolean;
    };
}

/** 技能卡池配置 */
export interface SkillPoolConfig {
    /** 新技能出现时的保护计数 */
    newSkillProtection: number;
    /** 融合卡保底计数 */
    fusionPity: number;
    /** 基础融合卡出现权重 */
    fusionCardWeight: number;
    /** 满级后不再出现 */
    excludeMaxLevel: boolean;
    /** 候选不足时的补给卡 ID */
    fallbackSupplyId: string;
}
