/**
 * 萤火软糖森林 V2.2 - 核心框架共享类型
 * 零 Cocos 依赖，可被 headless 测试直接引用。
 */

/** 本局运行状态 */
export type RunState = 'ready' | 'running' | 'paused' | 'dead' | 'settling' | 'ended';

/** 暂停原因，用于计数式暂停/恢复 */
export type PauseReason =
    | 'modal'
    | 'shop'
    | 'levelup'
    | 'fusion'
    | 'chest'
    | 'manual'
    | 'background'
    | 'event';

/** 难度标识 */
export type DifficultyId = 'simple' | 'hard' | 'hell';

/** 12 个基础技能 ID */
export type SkillId =
    | 'starlight'
    | 'orbit'
    | 'pulse'
    | 'swift'
    | 'magnet'
    | 'vitality'
    | 'moonblade'
    | 'thunder'
    | 'lantern'
    | 'frost'
    | 'fountain'
    | 'bubble';

/** 融合技能 ID */
export type FusionId = string;

/** 资源/货币 ID */
export type CurrencyId = 'dust' | 'voucher' | 'fireflyCrystal' | 'xp' | 'shield';

/** 可被追踪的战斗属性 */
export type StatKey =
    | 'maxHp'
    | 'moveSpeed'
    | 'damage'
    | 'attackSpeed'
    | 'attackRadius'
    | 'pickupRadius'
    | 'shield'
    | 'projectileSpeed'
    | 'projectileCount'
    | 'cooldownReduction'
    | 'xpGain';

/** 属性贡献操作类型 */
export type StatOperation = 'add' | 'multiply' | 'override';

/** 属性贡献项 */
export interface StatContribution {
    /** 来源唯一标识，用于移除/重算 */
    sourceId: string;
    /** 属性键 */
    stat: StatKey;
    /** 操作类型 */
    operation: StatOperation;
    /** 数值 */
    value: number;
    /** 可选：有效时间到期后自动移除（毫秒） */
    expiresAtEffectiveMs?: number;
}

/** 奖励请求 */
export interface RewardRequest {
    /** 事务唯一 ID */
    transactionId: string;
    /** 幂等键，同一键只成功提交一次 */
    idempotencyKey: string;
    /** 来源类型，如 kill / stage / boss / shop / blessing */
    sourceType: string;
    /** 来源具体 ID */
    sourceId: string;
    /** 奖励列表 */
    rewards: Array<{ currencyId: CurrencyId; amount: number }>;
}

/** 奖励结果 */
export interface RewardResult {
    success: boolean;
    duplicate?: boolean;
    balances?: Record<CurrencyId, number>;
    error?: string;
}

/** 模态请求 */
export interface ModalRequest {
    /** 事件唯一标识，用于去重 */
    eventId: string;
    /** 模态类型 */
    modalType: string;
    /** 优先级，数字越大优先级越高；死亡/结算为最高 */
    priority: number;
    /** 创建时的有效时间（毫秒） */
    createdAtEffectiveMs: number;
    /** 过期有效时间；超过该时间后不再展示 */
    expireAtEffectiveMs?: number;
    /** 附加数据 */
    payload?: unknown;
}

/** 领域事件基础字段 */
export interface DomainEvent {
    eventId: string;
    runId: string;
    effectiveTimeMs: number;
    sourceId: string;
    type: string;
    payload?: unknown;
}

/** 运行启动配置 */
export interface RunStartConfig {
    runId: string;
    difficulty: DifficultyId;
    seed: number;
}

/** 运行时上下文快照 */
export interface RunContext {
    runId: string;
    difficulty: DifficultyId;
    seed: number;
    startEffectiveMs: number;
}
