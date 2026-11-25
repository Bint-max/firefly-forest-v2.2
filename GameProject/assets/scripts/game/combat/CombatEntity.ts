/**
 * 战斗实体共享类型。
 */

import { SkillId, FusionId } from '../../framework/types';

export interface Vec2 {
    x: number;
    y: number;
}

export interface CombatEntity {
    uid: number;
    position: Vec2;
    radius: number;
    active: boolean;
}

export interface PlayerEntity extends CombatEntity {
    hp: number;
    maxHp: number;
    shield: number;
    invulnerability: number;
}

export type EnemyRole = 'melee_chaser' | 'melee_rusher' | 'melee_tank' | 'ranger' | 'summoner' | 'minion';

export interface EnemyEntity extends CombatEntity {
    role: EnemyRole;
    hp: number;
    maxHp: number;
    speed: number;
    damage: number;
    elite: boolean;
    minion: boolean;
    slowTimer: number;
    freezeTimer: number;
    stunTimer: number;
    /** 召唤者 UID，用于预算统计 */
    summonerUid?: number;
    /** 事件实例来源，用于事件结束时定向清理 */
    sourceId?: string;
    /** 敌人配置 ID */
    configId: string;
    /** 当前朝向（用于坦克正面减伤） */
    facingX: number;
    facingY: number;
}

export interface ProjectileEntity extends CombatEntity {
    velocity: Vec2;
    life: number;
    maxLife: number;
    damage: number;
    pierce: number;
    /** 已命中敌人 UID，用于去重 */
    hitTargets: Set<number>;
    skill?: SkillId;
    fusionId?: FusionId;
    /** 是否反弹/连锁等特殊行为 */
    tags: string[];
}

export interface XpGemEntity extends CombatEntity {
    value: number;
    magnetized: boolean;
}

export interface StardustEntity extends CombatEntity {
    value: number;
}

export interface DamageHit {
    sourceUid: number;
    targetUid: number;
    damage: number;
    /** 是否暴击（待实现） */
    critical?: boolean;
    /** 标签，用于联动和统计 */
    tags?: string[];
}
