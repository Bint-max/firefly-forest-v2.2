import {
    _decorator,
    AudioClip,
    AudioSource,
    Color,
    Component,
    EventKeyboard,
    EventTouch,
    Game,
    game,
    Graphics,
    HorizontalTextAlignment,
    ImageAsset,
    Input,
    input,
    JsonAsset,
    KeyCode,
    Label,
    Layers,
    Node,
    profiler,
    resources,
    Sprite,
    SpriteFrame,
    Texture2D,
    sys,
    UITransform,
    Vec3,
    Vec2,
    VerticalTextAlignment,
} from 'cc';
import { SignedLeaderboardEntry, TrustedLeaderboardClient } from './TrustedLeaderboardClient';

const { ccclass } = _decorator;

const THREAT_DURATION = 75;
const SHOP_INTERVAL = 150;
const PLAYER_SPEED = 220;
const PLAYER_RADIUS = 18;
const PLAYER_MAX_HP = 100;
const INVULNERABILITY_TIME = 0.8;
const ATTACK_RANGE = 360;
const ATTACK_COOLDOWN = 0.45;
const PROJECTILE_SPEED = 760;
const PROJECTILE_DAMAGE = 28;
const PROJECTILE_LIFE = 0.8;
const PROJECTILE_RADIUS = 7;
const MAX_ENEMIES = 80;
const MAX_PROJECTILES = 80;
const MAX_XP_ITEMS = 100;
const JOYSTICK_DEAD_ZONE = 8;
const JOYSTICK_RADIUS = 64;
const BASE_PICKUP_RADIUS = 340;
const MAGNET_SPEED = 720;
const MAX_SKILL_LEVEL = 6;
const FULL_BUILD_SUPPLY_INTERVAL = 5;
const ENEMY_RECYCLE_DISTANCE = 1300;
const WORLD_REBASE_DISTANCE = 10000;
const OPENING_WAVE_COUNT = 6;
const OPENING_SPAWN_MIN = 420;
const OPENING_SPAWN_MAX = 540;
const FIRST_ELITE_AT = 150;
const ELITE_INTERVAL = 120;
const LATE_GAME_PREP_START = 600;
const LATE_GAME_AT = 900;
const LATE_GAME_ELITE_INTERVAL = 90;
const FINAL_ELITE_INTERVAL = 75;
const MAX_SELECTED_BASE_SKILLS = 6;
const MAX_FUSION_SLOTS = 6;
const MAX_FUSION_LEVEL = 3;
const FUSION_CARD_CHANCE = 0.45;
const FUSION_CARD_PITY = 3;
const BOSS_INTERVAL = 240;
const BOSS_WARNING_TIME = 5;
const ASTRAL_EVENT_START = 360;
const ASTRAL_GAUGE_MAX = 100;
const ASTRAL_EVENT_COOLDOWN = 90;
const ENABLE_DEBUG_TOOLS = false;
const BEST_RECORD_KEY = 'm0.best-record.v1';
const LEADERBOARD_KEY = 'm0.local-leaderboard.v1';
const TUTORIAL_KEY = 'm0.tutorial.v1';
const SOUND_KEY = 'm0.sound.v1';
const DIFFICULTY_KEY = 'm0.difficulty.v1';
const REDUCE_FLASH_KEY = 'm0.reduce-flash.v1';
const REDUCE_CAMERA_MOTION_KEY = 'm0.reduce-camera-motion.v1';

type RunState = 'home' | 'difficulty' | 'running' | 'levelup' | 'shop' | 'fusion' | 'paused' | 'chest' | 'endingConfirm' | 'leaderboard' | 'social' | 'dead';
type EnemyKind = 'chaser' | 'runner' | 'brute';
type DifficultyId = 'simple' | 'hard' | 'hell';
type SkillId = 'starlight' | 'orbit' | 'pulse' | 'swift' | 'magnet' | 'vitality'
    | 'moonblade' | 'thunder' | 'lantern' | 'frost' | 'fountain' | 'bubble';
type SkillBarId = SkillId | 'fusion';
type RewardId = 'dust' | 'voucher' | 'heal' | 'shield' | 'haste' | 'damage';
type FusionCardChoice = `fusion-new:${string}` | `fusion-upgrade:${string}`;
type UpgradeChoice = SkillId | RewardId | FusionCardChoice;
type ShopItemId = 'heal' | 'xp' | 'move' | 'shield' | 'damage';
type FusionId = string;
type SoundEvent = 'hit' | 'kill' | 'hurt' | 'upgrade' | 'select';
type BossState = 'none' | 'warning' | 'active' | 'chest';
type RandomEventId = 'bounty' | 'twin-hunt' | 'frost-storm' | 'meteor-rain' | 'star-tide';
type ChestChoice = 'fusion' | 'skill' | 'supply';

interface Enemy {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    radius: number;
    speed: number;
    damage: number;
    kind: EnemyKind;
    elite: boolean;
    boss: boolean;
    bossPhase: number;
    minion: boolean;
    slowTimer: number;
}

interface Projectile {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    damage: number;
    skill: SkillId;
    fusionId: FusionId | null;
}

interface XpGem {
    x: number;
    y: number;
    value: number;
    magnetized: boolean;
}

interface ImpactVfx {
    x: number;
    y: number;
    age: number;
    duration: number;
    kind: SkillId;
    fusion: boolean;
    fusionId: FusionId | null;
    originX: number;
    originY: number;
    scale: number;
    seed: number;
}

interface AttackVfx {
    kind: SkillId;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
    age: number;
    duration: number;
    scale: number;
    fusionId: FusionId | null;
    seed: number;
}

interface ShopOffer {
    id: ShopItemId;
    name: string;
    cost: number;
    description: string;
    sold: boolean;
    fullHealBlocked: boolean;
    currency: 'dust' | 'voucher';
}

interface StageBuffs {
    movePct: number;
    shield: number;
    damagePct: number;
}

interface EnemyConfig {
    hp: number;
    speed: number;
    damage: number;
    radius: number;
    xp: number;
    dust: number;
}

interface BestRecord {
    time: number;
    kills: number;
    level: number;
    threat: number;
    endReason: 'death' | 'active';
}

interface LeaderboardEntry extends BestRecord {
    timestamp: number;
}

interface FusionRecipe {
    id: FusionId;
    name: string;
    pair: [SkillId, SkillId];
    description: string;
}

interface FusionInstance {
    id: FusionId;
    level: number;
}

interface EventHazard {
    x: number;
    y: number;
    age: number;
    duration: number;
    radius: number;
    damage: number;
}

interface DifficultyProfile {
    id: DifficultyId;
    name: string;
    enemyHp: number;
    enemyDamage: number;
    enemySpeed: number;
    spawnRate: number;
    targetCount: number;
    bossHp: number;
    bossMinions: number;
    bossPhases: number;
    arenaRadius: number;
    rewardMultiplier: number;
}

const SKILL_ORDER: SkillId[] = [
    'starlight',
    'orbit',
    'pulse',
    'swift',
    'magnet',
    'vitality',
    'moonblade',
    'thunder',
    'lantern',
    'frost',
    'fountain',
    'bubble',
];

const SKILL_META: Record<SkillId, { name: string; short: string }> = {
    starlight: { name: '星辉弹', short: '弹' },
    orbit: { name: '星环', short: '环' },
    pulse: { name: '脉冲花', short: '花' },
    swift: { name: '疾风步', short: '步' },
    magnet: { name: '星尘磁力', short: '磁' },
    vitality: { name: '生命护符', short: '护' },
    moonblade: { name: '月牙回旋', short: '月' },
    thunder: { name: '雷铃连锁', short: '雷' },
    lantern: { name: '森灵灯柱', short: '灯' },
    frost: { name: '糖霜环域', short: '霜' },
    fountain: { name: '星屑喷泉', short: '泉' },
    bubble: { name: '泡泡糖盾', short: '泡' },
};

const REWARD_META: Record<RewardId, { name: string; short: string }> = {
    dust: { name: '星屑补给', short: '屑' },
    voucher: { name: '补给券', short: '券' },
    heal: { name: '战地修复', short: '愈' },
    shield: { name: '软糖护盾', short: '盾' },
    haste: { name: '疾行香氛', short: '速' },
    damage: { name: '过载核心', short: '力' },
};

const REWARD_ORDER: RewardId[] = ['dust', 'voucher', 'heal', 'shield', 'haste', 'damage'];

const SPECIAL_FUSION_RECIPES: FusionRecipe[] = [
    { id: 'starlight-orbit', name: '星轨裂光', pair: ['starlight', 'orbit'], description: '穿透星弹 + 强化星环' },
    { id: 'pulse-starlight', name: '脉冲星矛', pair: ['starlight', 'pulse'], description: '星弹命中产生范围脉冲' },
    { id: 'starlight-swift', name: '流光追猎', pair: ['starlight', 'swift'], description: '高移速强化弹道与射速' },
    { id: 'orbit-pulse', name: '星环花火', pair: ['orbit', 'pulse'], description: '星环与脉冲同时强化' },
    { id: 'orbit-swift', name: '流星步', pair: ['orbit', 'swift'], description: '高速移动星环构筑' },
    { id: 'pulse-swift', name: '风行脉冲', pair: ['pulse', 'swift'], description: '移动加速并强化脉冲花' },
    { id: 'magnet-vitality', name: '丰饶护符', pair: ['magnet', 'vitality'], description: '经验拾取转化为续航' },
    { id: 'moonblade-thunder', name: '月雷星铃', pair: ['moonblade', 'thunder'], description: '月刃命中后向附近目标弹射雷链' },
    { id: 'lantern-frost', name: '森霜灯域', pair: ['lantern', 'frost'], description: '灯柱光弹在目标处制造霜环' },
    { id: 'fountain-bubble', name: '星泉泡影', pair: ['fountain', 'bubble'], description: '喷泉星滴与护盾泡泡同时爆发' },
    { id: 'magnet-starlight', name: '引力彗星', pair: ['starlight', 'magnet'], description: '穿透星弹并牵引经验' },
    { id: 'orbit-lantern', name: '森灵星轨', pair: ['lantern', 'orbit'], description: '灯柱与星环共同索敌' },
];

const FUSION_RECIPE_LIST: FusionRecipe[] = [...SPECIAL_FUSION_RECIPES];

const FUSION_RECIPES: Record<FusionId, FusionRecipe> = {};
for (const recipe of FUSION_RECIPE_LIST) FUSION_RECIPES[recipe.id] = recipe;

const ENEMY_CONFIG: Record<EnemyKind, EnemyConfig> = {
    chaser: { hp: 28, speed: 72, damage: 6, radius: 16, xp: 1, dust: 1 },
    runner: { hp: 18, speed: 118, damage: 5, radius: 14, xp: 1, dust: 1 },
    brute: { hp: 160, speed: 48, damage: 12, radius: 26, xp: 5, dust: 5 },
};

const DIFFICULTY_PROFILES: Record<DifficultyId, DifficultyProfile> = {
    simple: {
        id: 'simple',
        name: '简单',
        enemyHp: 0.85,
        enemyDamage: 0.8,
        enemySpeed: 0.92,
        spawnRate: 0.9,
        targetCount: 0.85,
        bossHp: 0.8,
        bossMinions: 4,
        bossPhases: 1,
        arenaRadius: 330,
        rewardMultiplier: 1,
    },
    hard: {
        id: 'hard',
        name: '困难',
        enemyHp: 1.2,
        enemyDamage: 1.15,
        enemySpeed: 1.05,
        spawnRate: 1.1,
        targetCount: 1.1,
        bossHp: 1.35,
        bossMinions: 8,
        bossPhases: 2,
        arenaRadius: 280,
        rewardMultiplier: 1.2,
    },
    hell: {
        id: 'hell',
        name: '炼狱',
        enemyHp: 1.55,
        enemyDamage: 1.45,
        enemySpeed: 1.12,
        spawnRate: 1.22,
        targetCount: 1.2,
        bossHp: 1.75,
        bossMinions: 12,
        bossPhases: 3,
        arenaRadius: 230,
        rewardMultiplier: 1.4,
    },
};

const RANDOM_EVENT_DEFS: Array<{
    id: RandomEventId;
    name: string;
    earliest: number;
    weight: number;
    duration: number;
}> = [
    { id: 'bounty', name: '萤火丰饶', earliest: 300, weight: 20, duration: 30 },
    { id: 'twin-hunt', name: '双子猎场', earliest: 420, weight: 25, duration: 35 },
    { id: 'frost-storm', name: '糖霜风暴', earliest: 480, weight: 20, duration: 30 },
    { id: 'meteor-rain', name: '月陨流星', earliest: 540, weight: 15, duration: 30 },
    { id: 'star-tide', name: '星潮突袭', earliest: 600, weight: 20, duration: 45 },
];

const THREAT_NAMES = ['萤火林地', '月雾小径', '深夜林心', '星潮回廊'];

const C = {
    bg: new Color(35, 16, 40, 255),
    field0: new Color(65, 28, 66, 255),
    field1: new Color(73, 31, 72, 255),
    field2: new Color(49, 23, 57, 255),
    fieldLine: new Color(255, 218, 235, 42),
    ink: new Color(255, 246, 240, 255),
    muted: new Color(244, 194, 216, 255),
    panel: new Color(42, 18, 43, 224),
    panelSoft: new Color(66, 28, 63, 236),
    player: new Color(255, 177, 206, 255),
    playerDark: new Color(152, 57, 112, 255),
    chaser: new Color(255, 117, 166, 255),
    runner: new Color(255, 178, 112, 255),
    brute: new Color(194, 142, 255, 255),
    projectile: new Color(255, 240, 150, 255),
    orbit: new Color(128, 239, 227, 255),
    pulse: new Color(255, 170, 200, 255),
    xp: new Color(255, 225, 119, 255),
    danger: new Color(255, 94, 137, 255),
    overlay: new Color(31, 12, 32, 102),
    button: new Color(255, 178, 207, 255),
    card: new Color(61, 25, 58, 238),
    cardBorder: new Color(255, 232, 242, 255),
    disabled: new Color(120, 86, 112, 255),
    outline: new Color(65, 22, 62, 255),
    face: new Color(255, 221, 218, 255),
    hair: new Color(104, 47, 62, 255),
    candyGlow: new Color(255, 227, 241, 120),
    gold: new Color(255, 226, 119, 255),
    spark: new Color(255, 244, 210, 255),
    cream: new Color(255, 240, 232, 255),
    vitality: new Color(255, 111, 159, 255),
    moonblade: new Color(200, 216, 255, 255),
    thunder: new Color(255, 226, 110, 255),
    lantern: new Color(255, 196, 107, 255),
    frost: new Color(167, 232, 255, 255),
    fountain: new Color(255, 125, 176, 255),
    bubble: new Color(255, 185, 223, 255),
};

const SKILL_ACCENT: Record<SkillId, Color> = {
    starlight: new Color(255, 225, 119, 255),
    orbit: new Color(128, 239, 227, 255),
    pulse: new Color(255, 170, 200, 255),
    swift: new Color(255, 184, 126, 255),
    magnet: new Color(158, 184, 255, 255),
    vitality: new Color(255, 117, 157, 255),
    moonblade: new Color(200, 216, 255, 255),
    thunder: new Color(255, 226, 110, 255),
    lantern: new Color(255, 196, 107, 255),
    frost: new Color(167, 232, 255, 255),
    fountain: new Color(255, 125, 176, 255),
    bubble: new Color(255, 185, 223, 255),
};

@ccclass('V12Prototype')
export class V12Prototype extends Component {
    private g!: Graphics;
    private artBackgroundNode!: Node;
    private artBackgroundSprite!: Sprite;
    private artBackgroundTransform!: UITransform;
    private artFrames: Partial<Record<RunState, SpriteFrame>> = {};
    private skillIconFrames = new Map<SkillId, SpriteFrame>();
    private fusionIconFrames = new Map<FusionId, SpriteFrame>();
    private skillBarIcons: Sprite[] = [];
    private fusionBarIcons: Sprite[] = [];
    private cardSkillIcons: Sprite[] = [];
    private fusionChoiceIcons: Sprite[] = [];
    private hudHp!: Label;
    private hudLevel!: Label;
    private hudTimer!: Label;
    private hudClock!: Label;
    private hudStats!: Label;
    private debugLabel!: Label;
    private helpLabel!: Label;
    private dustLabel!: Label;
    private autoLabel!: Label;
    private skillLabels: Label[] = [];
    private fusionBarLabels: Label[] = [];
    private modalTitle!: Label;
    private modalSubtitle!: Label;
    private modalFooter!: Label;
    private cardLabels: Label[] = [];
    private levelUpNameLabels: Label[] = [];
    private levelUpLevelLabels: Label[] = [];
    private levelUpDescLabels: Label[] = [];
    private levelUpActionLabels: Label[] = [];
    private levelUpGlyphLabels: Label[] = [];
    private extraCardLabels: Label[] = [];
    private fusionLabels: Label[] = [];
    private homeTitle!: Label;
    private homeSubtitle!: Label;
    private homeBest!: Label;
    private homeStart!: Label;
    private homeHints!: Label;
    private homeRank!: Label;
    private homeSocial!: Label;
    private homeFooter!: Label;

    private width = 1280;
    private height = 720;
    private state: RunState = 'home';
    private difficulty: DifficultyId = 'simple';
    private pauseReturnState: RunState = 'running';
    private levelUpReturnState: 'running' | 'shop' = 'running';
    private fusionReturnState: 'running' | 'paused' = 'running';
    private playerX = 0;
    private playerY = 0;
    private cameraX = 0;
    private cameraY = 0;
    private hp = PLAYER_MAX_HP;
    private maxHp = PLAYER_MAX_HP;
    private shield = 0;
    private invulnerability = 0;
    private attackTimer = 0;
    private spawnTimer = 0;
    private kills = 0;
    private dust = 0;
    private vouchers = 0;
    private score = 0;
    private level = 1;
    private xp = 0;
    private queuedLevelUps = 0;
    private elapsedTotal = 0;
    private effectiveElapsed = 0;
    private threatTier = 1;
    private nextShopAt = SHOP_INTERVAL;
    private nextEliteAt = FIRST_ELITE_AT;
    private supplyMeter = 0;
    private queuedSupplyDecisions = 0;
    private smoothedFps = 60;
    private orbitAngle = 0;
    private orbitTick = 0;
    private pulseTimer = 0;
    private pulseFlash = 0;
    private pulseRadius = 0;
    private advancedTimers: Record<SkillId, number> = {
        starlight: 0,
        orbit: 0,
        pulse: 0,
        swift: 0,
        magnet: 0,
        vitality: 0,
        moonblade: 0,
        thunder: 0,
        lantern: 0,
        frost: 0,
        fountain: 0,
        bubble: 0,
    };
    private lanternX = 0;
    private lanternY = 0;
    private lanternLife = 0;
    private lanternFireTimer = 0;
    private bossState: BossState = 'none';
    private bossWarningTimer = 0;
    private bossRound = 1;
    private nextBossAt = BOSS_INTERVAL;
    private bossArenaX = 0;
    private bossArenaY = 0;
    private bossArenaRadius = 280;
    private bossSlamTimer = 0;
    private bossSlamTelegraph = 0;
    private bossSlamRadius = 150;
    private bossChestX = 0;
    private bossChestY = 0;
    private chestSource: 'boss' | 'star-tide' = 'boss';
    private chestChoices: ChestChoice[] = [];
    private astralGauge = 0;
    private astralCarry = 0;
    private astralCooldown = 0;
    private randomEventId: RandomEventId | null = null;
    private pendingRandomEvent: RandomEventId | null = null;
    private randomEventTimer = 0;
    private randomEventDuration = 0;
    private randomEventWarning = 0;
    private randomEventTick = 0;
    private eventHazards: EventHazard[] = [];
    private enemies: Enemy[] = [];
    private projectiles: Projectile[] = [];
    private xpGems: XpGem[] = [];
    private shopOffers: ShopOffer[] = [];
    private upgradeChoices: UpgradeChoice[] = [];
    private decisionKind: 'skill' | 'supply' = 'skill';
    private fusionSelection: SkillId[] = [];
    private selectedSkillIds: SkillId[] = ['starlight'];
    private retiredSkillIds = new Set<SkillId>();
    private fusionReady = false;
    private fusionUsed = false;
    private fusionPromptPending = false;
    private fullBuildUnlocked = false;
    private fusionId: FusionId | null = null;
    private fusionSlots: FusionInstance[] = [];
    private fusionTimers: Record<FusionId, number> = {};
    private fusionCardPity = 0;
    private endReason: 'death' | 'active' = 'death';
    private tutorialStep = 0;
    private tutorialMoveTime = 0;
    private soundEnabled = true;
    private reduceFlash = false;
    private reduceCameraMotion = false;
    private hitSoundCooldown = 0;
    private audioContext: AudioContext | null = null;
    private sfxSource: AudioSource | null = null;
    private audioClips: Partial<Record<SoundEvent, AudioClip[]>> = {};
    private resumeInputLock = false;
    private screenInputLock = 0;
    private resultInputLock = 0;
    private endingConfirmTimer = 0;
    private hitStopTimer = 0;
    private trauma = 0;
    private shakeOffsetX = 0;
    private shakeOffsetY = 0;
    private shakeClock = 0;
    private fusionBurstTimer = 0;
    private fusionBurstId: FusionId | null = null;
    private impactVfx: ImpactVfx[] = [];
    private playerHitFlash = 0;
    private skillPulseTimers: Record<SkillId, number> = {
        starlight: 0,
        orbit: 0,
        pulse: 0,
        swift: 0,
        magnet: 0,
        vitality: 0,
        moonblade: 0,
        thunder: 0,
        lantern: 0,
        frost: 0,
        fountain: 0,
        bubble: 0,
    };
    private attackVfx: AttackVfx[] = [];
    private pendingConfirmAction: 'restart' | 'end' | 'home' = 'end';
    private tempMovePct = 0;
    private tempDamagePct = 0;
    private hasteTimer = 0;
    private overdriveTimer = 0;
    private menuFromHome = false;
    private socialStatus = '尚未申请授权';
    private newBestRecord = false;
    private platformLoggedIn = false;
    private loginCode = '';
    private playerId = '';
    private runtimeConfigVersion = 'v1.4.0';
    private onlineClient = new TrustedLeaderboardClient();
    private onlineEntries: SignedLeaderboardEntry[] = [];
    private onlineStatus = 'local-only';
    private runStartTokenReady = false;
    private friendBoardNode: Node | null = null;
    private friendBoardTexture: Texture2D | null = null;
    private friendBoardVisible = false;
    private skillLevels: Record<SkillId, number> = {
        starlight: 1,
        orbit: 0,
        pulse: 0,
        swift: 0,
        magnet: 0,
        vitality: 0,
        moonblade: 0,
        thunder: 0,
        lantern: 0,
        frost: 0,
        fountain: 0,
        bubble: 0,
    };
    private activeBuffs: StageBuffs = { movePct: 0, shield: 0, damagePct: 0 };
    private pendingBuffs: StageBuffs = { movePct: 0, shield: 0, damagePct: 0 };
    private rngState = 0x51a7c0de;

    private touchId = -1;
    private joystickActive = false;
    private joystickOriginX = 0;
    private joystickOriginY = 0;
    private joystickKnobX = 0;
    private joystickKnobY = 0;
    private moveX = 0;
    private moveY = 0;
    private keys = new Set<number>();
    private bestRecord: BestRecord = { time: 0, kills: 0, level: 1, threat: 1, endReason: 'death' };
    private localLeaderboard: LeaderboardEntry[] = [];

    protected start(): void {
        profiler.hideStats();
        const transform = this.node.getComponent(UITransform);
        if (transform) {
            this.width = transform.contentSize.width;
            this.height = transform.contentSize.height;
        }
        this.createArtLayers();
        this.loadArtBackgrounds();
        this.createHud();
        this.loadSkillIcons();
        this.bindInput();
        this.setupAudio();
        this.setupOnlineServices();
        this.loadDifficultyPreference();
        this.loadBestRecord();
        this.loadTutorialState();
        this.resetRun(false);
        if (ENABLE_DEBUG_TOOLS) {
            this.installDebugHooks();
        }
    }

    private createArtLayers(): void {
        this.artBackgroundNode = new Node('PinkArtBackground');
        this.artBackgroundNode.layer = Layers.Enum.UI_2D;
        this.artBackgroundTransform = this.artBackgroundNode.addComponent(UITransform);
        this.artBackgroundTransform.setContentSize(this.width, this.height);
        this.artBackgroundTransform.setAnchorPoint(0.5, 0.5);
        this.artBackgroundSprite = this.artBackgroundNode.addComponent(Sprite);
        this.artBackgroundSprite.type = Sprite.Type.SIMPLE;
        this.artBackgroundSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        this.artBackgroundSprite.trim = false;
        this.artBackgroundNode.setPosition(0, 0, 0);
        this.node.addChild(this.artBackgroundNode);
        this.artBackgroundNode.setSiblingIndex(0);

        const gameplayNode = new Node('GameplayGraphics');
        gameplayNode.layer = Layers.Enum.UI_2D;
        const gameplayTransform = gameplayNode.addComponent(UITransform);
        gameplayTransform.setContentSize(this.width, this.height);
        gameplayTransform.setAnchorPoint(0.5, 0.5);
        gameplayNode.setPosition(0, 0, 0);
        this.node.addChild(gameplayNode);
        this.g = gameplayNode.addComponent(Graphics);
    }

    private loadArtBackgrounds(): void {
        this.loadArtBackground('home', 'home');
        this.loadArtBackground('difficulty', 'home');
        this.loadArtBackground('running', 'battle');
        this.loadArtBackground('levelup', 'levelup');
        this.loadArtBackground('shop', 'shop');
        this.loadArtBackground('fusion', 'fusion');
        this.loadArtBackground('paused', 'pause');
        this.loadArtBackground('chest', 'levelup');
        this.loadArtBackground('endingConfirm', 'pause');
        this.loadArtBackground('dead', 'results');
        this.loadArtBackground('leaderboard', 'leaderboard');
        this.loadArtBackground('social', 'leaderboard');
    }

    private loadArtBackground(state: RunState, name: string): void {
        resources.load(`art/pink-${name}-background/texture`, Texture2D, (error, texture) => {
            if (error) {
                console.warn(`[V12] background load failed: ${name}`, error);
                return;
            }
            const frame = new SpriteFrame();
            frame.texture = texture;
            this.artFrames[state] = frame;
            if (this.state === state) this.syncArtBackground();
        });
    }

    private loadSkillIcons(): void {
        for (const id of SKILL_ORDER) {
            resources.load(`art/skills/skill-${id}/texture`, Texture2D, (error, texture) => {
                if (error) {
                    console.warn(`[V12] skill icon load failed: ${id}`, error);
                    return;
                }
                const frame = new SpriteFrame();
                frame.texture = texture;
                this.skillIconFrames.set(id, frame);
                this.updateSkillIconVisuals();
            });
        }
        for (const recipe of FUSION_RECIPE_LIST) {
            resources.load(`art/skills/fusion-${recipe.id}/texture`, Texture2D, (error, texture) => {
                if (error) {
                    console.warn(`[V12] fusion icon load failed: ${recipe.id}`, error);
                    return;
                }
                const frame = new SpriteFrame();
                frame.texture = texture;
                this.fusionIconFrames.set(recipe.id, frame);
                this.updateSkillIconVisuals();
            });
        }
    }

    private syncArtBackground(): void {
        const frame = this.artFrames[this.state];
        this.artBackgroundSprite.spriteFrame = frame ?? null;
        this.artBackgroundSprite.color = new Color(255, 255, 255, 255);
        this.artBackgroundTransform.setContentSize(this.width, this.height);
        if (this.state === 'running') {
            const driftX = ((this.cameraX * -0.035) % 42);
            const driftY = ((this.cameraY * -0.025) % 24);
            this.artBackgroundNode.setPosition(driftX, driftY, 0);
            this.artBackgroundNode.setScale(1.08, 1.08, 1);
        } else {
            this.artBackgroundNode.setPosition(0, 0, 0);
            this.artBackgroundNode.setScale(1, 1, 1);
        }
    }

    protected update(deltaTime: number): void {
        const dt = Math.min(deltaTime, 0.05);
        this.elapsedTotal += dt;
        if (dt > 0) {
            this.smoothedFps += ((1 / dt) - this.smoothedFps) * 0.08;
        }
        this.resultInputLock = Math.max(0, this.resultInputLock - dt);
        this.screenInputLock = Math.max(0, this.screenInputLock - dt);
        this.endingConfirmTimer = Math.max(0, this.endingConfirmTimer - dt);
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        this.updateVisualTimers(dt);

        if (this.state === 'running' && this.hitStopTimer <= 0) {
            this.simulate(dt);
        }

        this.draw();
    }

    private updateVisualTimers(dt: number): void {
        for (const id of SKILL_ORDER) {
            this.skillPulseTimers[id] = Math.max(0, this.skillPulseTimers[id] - dt);
        }
        for (let i = this.attackVfx.length - 1; i >= 0; i--) {
            const effect = this.attackVfx[i];
            effect.age += dt;
            if (effect.age >= effect.duration) this.attackVfx.splice(i, 1);
        }
        for (let i = this.impactVfx.length - 1; i >= 0; i--) {
            const effect = this.impactVfx[i];
            effect.age += dt;
            if (effect.age >= effect.duration) this.impactVfx.splice(i, 1);
        }
        this.fusionBurstTimer = Math.max(0, this.fusionBurstTimer - dt);
        this.playerHitFlash = Math.max(0, this.playerHitFlash - dt);
        if (this.fusionBurstTimer <= 0) this.fusionBurstId = null;
        this.trauma = Math.max(0, this.trauma - dt * 1.4);
        this.shakeClock += dt;
        if (this.trauma <= 0 || this.reduceCameraMotion) {
            this.shakeOffsetX = 0;
            this.shakeOffsetY = 0;
            return;
        }
        const shake = this.trauma * this.trauma;
        this.shakeOffsetX = 4 * shake * Math.sin(this.shakeClock * 23);
        this.shakeOffsetY = 3 * shake * Math.sin(this.shakeClock * 31 + 0.7);
    }

    private addTrauma(amount: number): void {
        if (this.reduceCameraMotion) return;
        this.trauma = Math.min(1, this.trauma + amount);
    }

    private startHitStop(duration: number): void {
        this.hitStopTimer = Math.max(this.hitStopTimer, Math.min(0.12, duration));
    }

    private pulseSkillIcon(id: SkillId, duration = 0.18): void {
        this.skillPulseTimers[id] = Math.max(this.skillPulseTimers[id], duration);
    }

    private getCameraScreenX(worldX: number): number {
        return worldX - this.cameraX - this.shakeOffsetX;
    }

    private getCameraScreenY(worldY: number): number {
        return worldY - this.cameraY - this.shakeOffsetY;
    }

    protected onDestroy(): void {
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        input.off(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.off(Input.EventType.KEY_UP, this.onKeyUp, this);
        game.off(Game.EVENT_HIDE, this.onGameHide, this);
        if (ENABLE_DEBUG_TOOLS) {
            const root = globalThis as unknown as Record<string, unknown>;
            delete root.__V12_DEBUG__;
            const platform = root.tt as Record<string, unknown> | undefined;
            if (platform) delete platform.__V12_DEBUG__;
        }
    }

    private installDebugHooks(): void {
        const hooks = {
            snapshot: () => ({
                state: this.state,
                difficulty: this.difficulty,
                elapsed: this.effectiveElapsed,
                threat: this.threatTier,
                level: this.level,
                xp: this.xp,
                xpToNext: this.xpToNext(),
                queuedLevelUps: this.queuedLevelUps,
                supplyMeter: this.supplyMeter,
                queuedSupplyDecisions: this.queuedSupplyDecisions,
                kills: this.kills,
                dust: this.dust,
                vouchers: this.vouchers,
                hp: this.hp,
                maxHp: this.maxHp,
                shield: this.shield,
                skills: { ...this.skillLevels },
                fusionReady: this.fusionReady,
                fusionUsed: this.fusionUsed,
                fusionId: this.fusionId,
                selectedSkills: [...this.selectedSkillIds],
                retiredSkills: [...this.retiredSkillIds],
                fusionSlots: this.fusionSlots.map((fusion) => ({ ...fusion })),
                fusionRecipeCount: FUSION_RECIPE_LIST.length,
                skillIconsLoaded: this.skillIconFrames.size,
                fusionIconsLoaded: this.fusionIconFrames.size,
                bossState: this.bossState,
                bossRound: this.bossRound,
                nextBossAt: this.nextBossAt,
                astralGauge: this.astralGauge,
                randomEventId: this.randomEventId,
                pendingRandomEvent: this.pendingRandomEvent,
                enemies: this.enemies.length,
                eliteEnemies: this.enemies.filter((enemy) => enemy.elite).length,
                projectiles: this.projectiles.length,
                attackVfx: this.attackVfx.length,
                impactVfx: this.impactVfx.length,
                lastAttackVfxKind: this.attackVfx[this.attackVfx.length - 1]?.kind ?? null,
                lastAttackVfxFusion: this.attackVfx[this.attackVfx.length - 1]?.fusionId ?? null,
                xpItems: this.xpGems.length,
                nextShopAt: this.nextShopAt,
                nextEliteAt: this.nextEliteAt,
                threatCycle: this.getLateThreatCycle(),
                eliteInterval: this.getCurrentEliteInterval(),
                lateGame: this.effectiveElapsed >= LATE_GAME_AT,
                enemyHpMultiplier: this.getEnemyHpMultiplier(),
                enemyDamageMultiplier: this.getEnemyDamageMultiplier(),
                shopOffers: this.shopOffers.map((offer) => ({ ...offer })),
                upgradeChoices: [...this.upgradeChoices],
            }),
            addXp: (amount: number) => this.addExperience(Math.max(0, Math.floor(amount))),
            openLevelChoices: (count = 1) => {
                this.queuedLevelUps = Math.max(1, Math.floor(count));
                this.openLevelUp('running');
            },
            chooseUpgrade: (index: number) => this.chooseUpgrade(index),
            chooseDifficulty: (id: DifficultyId) => this.confirmDifficulty(DIFFICULTY_PROFILES[id]),
            grantAllSkills: () => {
                this.skillLevels = {
                    starlight: 6,
                    orbit: 6,
                    pulse: 6,
                    swift: 6,
                    magnet: 6,
                    vitality: 6,
                    moonblade: 6,
                    thunder: 6,
                    lantern: 6,
                    frost: 6,
                    fountain: 6,
                    bubble: 6,
                };
                this.selectedSkillIds = SKILL_ORDER.slice(0, MAX_SELECTED_BASE_SKILLS);
                this.fullBuildUnlocked = true;
                this.fusionReady = true;
            },
            grantSkills: (ids: SkillId[], level = MAX_SKILL_LEVEL) => {
                this.selectedSkillIds = ids.slice(0, MAX_SELECTED_BASE_SKILLS);
                for (const id of this.selectedSkillIds) this.skillLevels[id] = Math.max(1, level);
                this.syncFullBuildState();
            },
            grantFusion: (fusionId?: FusionId) => {
                const ids = fusionId ? [fusionId] : this.getEligibleNewFusionIds().slice(0, 6);
                for (const id of ids) {
                    if (FUSION_RECIPES[id]) this.applyFusionChoice(`fusion-new:${id}`);
                }
            },
            upgradeFusion: (fusionId: FusionId) => this.applyFusionChoice(`fusion-upgrade:${fusionId}`),
            forceBoss: () => {
                this.nextBossAt = this.effectiveElapsed;
                this.bossState = 'none';
                this.startBossEncounter();
            },
            defeatBoss: () => {
                const boss = this.enemies.find((enemy) => enemy.boss);
                if (!boss) return;
                const index = this.enemies.indexOf(boss);
                if (index >= 0) this.damageEnemyAt(index, boss.hp + 1);
            },
            openChest: () => {
                if (this.hp <= 0) return;
                this.chestChoices = ['fusion', 'skill', 'supply'];
                this.state = 'chest';
                this.joystickActive = false;
                this.touchId = -1;
            },
            chooseChest: (index: number) => this.chooseChestReward(index),
            forceEvent: (id: RandomEventId) => this.activateRandomEvent(id),
            openFusion: () => this.openFusion(),
            selectFusion: (id: SkillId) => this.toggleFusionSkill(id),
            confirmFusion: () => this.confirmFusion(),
            setElapsed: (seconds: number) => {
                this.effectiveElapsed = Math.max(0, seconds);
                this.threatTier = this.getThreatTier();
            },
            openShop: () => this.openShop(),
            setDust: (amount: number) => {
                this.dust = Math.max(0, Math.floor(amount));
            },
            setVouchers: (amount: number) => {
                this.vouchers = Math.max(0, Math.floor(amount));
            },
            buy: (index: number) => this.buyShopOffer(index),
            continueShop: () => this.continueFromShop(),
            damage: (amount: number) => this.damagePlayer(Math.max(0, amount)),
            endRun: () => this.finishRun('active'),
            runTimeline: (seconds: number, sampleInterval = 60) => {
                const samples: Array<Record<string, unknown>> = [];
                const tick = 0.05;
                const totalSteps = Math.max(1, Math.ceil(seconds / tick));
                const sampleSteps = Math.max(1, Math.ceil(sampleInterval / tick));
                this.invulnerability = 1000000000;
                for (let step = 0; step < totalSteps; step++) {
                    if (this.state === 'running') {
                        this.simulate(tick);
                    } else if (this.state === 'levelup') {
                        this.chooseUpgrade(0);
                    } else if (this.state === 'shop') {
                        this.continueFromShop();
                    } else if (this.state === 'fusion') {
                        this.skipFusion();
                    } else {
                        break;
                    }
                    if ((step + 1) % sampleSteps === 0) {
                        samples.push({
                            elapsed: this.effectiveElapsed,
                            state: this.state,
                            threat: this.threatTier,
                            level: this.level,
                            kills: this.kills,
                            enemies: this.enemies.length,
                            elites: this.enemies.filter((enemy) => enemy.elite).length,
                            projectiles: this.projectiles.length,
                            xpItems: this.xpGems.length,
                            nextShopAt: this.nextShopAt,
                            nextEliteAt: this.nextEliteAt,
                            threatCycle: this.getLateThreatCycle(),
                            eliteInterval: this.getCurrentEliteInterval(),
                            lateGame: this.effectiveElapsed >= LATE_GAME_AT,
                            enemyHpMultiplier: this.getEnemyHpMultiplier(),
                            enemyDamageMultiplier: this.getEnemyDamageMultiplier(),
                            skills: { ...this.skillLevels },
                            fusionUsed: this.fusionUsed,
                        });
                    }
                }
                this.invulnerability = 0;
                return JSON.stringify(samples);
            },
            pause: () => {
                if (this.state === 'running') {
                    this.pauseReturnState = 'running';
                    this.state = 'paused';
                }
            },
            restart: () => this.resetRun(),
            home: () => this.resetRun(false),
        };
        const root = globalThis as unknown as Record<string, unknown>;
        root.__V12_DEBUG__ = hooks;
        const platform = root.tt as Record<string, unknown> | undefined;
        if (platform) {
            platform.__V12_DEBUG__ = hooks;
        }
        console.log('[V12] debug hooks installed', Boolean(platform));
    }

    private createHud(): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        this.createSkillIconNodes(halfW, halfH);
        this.hudHp = this.makeLabel('HudHp', '', 278, 24, 19, {
            x: -halfW + 38, y: halfH - 16, ax: 0, ay: 1,
            align: HorizontalTextAlignment.LEFT, valign: VerticalTextAlignment.TOP,
        });
        this.hudLevel = this.makeLabel('HudLevel', '', 278, 22, 15, {
            x: -halfW + 38, y: halfH - 65, ax: 0, ay: 1,
            align: HorizontalTextAlignment.LEFT, valign: VerticalTextAlignment.TOP,
        });
        this.hudTimer = this.makeLabel('HudTimer', '', 260, 24, 18, {
            x: 0, y: halfH - 15, ax: 0.5, ay: 1,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.TOP,
        });
        this.hudClock = this.makeLabel('HudClock', '', 184, 34, 27, {
            x: 0, y: halfH - 46, ax: 0.5, ay: 1,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.TOP,
        });
        this.hudStats = this.makeLabel('HudStats', '', 214, 24, 18, {
            x: halfW - 40, y: halfH - 16, ax: 1, ay: 1,
            align: HorizontalTextAlignment.RIGHT, valign: VerticalTextAlignment.TOP,
        });
        this.dustLabel = this.makeLabel('Dust', '', 214, 22, 15, {
            x: halfW - 40, y: halfH - 50, ax: 1, ay: 1,
            align: HorizontalTextAlignment.RIGHT, valign: VerticalTextAlignment.TOP,
        });
        this.debugLabel = this.makeLabel('Debug', '', 520, 48, 14, {
            x: -halfW + 26, y: halfH - 100, ax: 0, ay: 1,
            align: HorizontalTextAlignment.LEFT, valign: VerticalTextAlignment.TOP,
        });
        this.debugLabel.color = C.muted;
        this.helpLabel = this.makeLabel('Help', '拖动画面移动 · 自动攻击 · 收集经验升级', 560, 28, 17, {
            x: 0, y: -halfH + 106, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.helpLabel.color = new Color(255, 229, 239, 255);
        this.autoLabel = this.makeLabel('Auto', '自动', 96, 26, 15, {
            x: halfW - 24, y: -halfH + 40, ax: 1, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.autoLabel.color = new Color(255, 223, 237, 255);
        this.hudHp.isBold = true;
        this.hudClock.isBold = true;
        this.hudTimer.isBold = true;
        for (const label of [this.hudHp, this.hudLevel, this.hudTimer, this.hudClock, this.hudStats, this.dustLabel]) {
            this.applyTextContrast(label);
        }

        const skillXs = [-205, -123, -41, 41, 123, 205];
        for (let i = 0; i < MAX_SELECTED_BASE_SKILLS; i++) {
            const label = this.makeLabel(`Skill-${i}`, '', 48, 18, 13, {
                x: skillXs[i], y: -halfH + 28, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            this.skillLabels.push(label);
        }
        for (let i = 0; i < MAX_FUSION_SLOTS; i++) {
            const label = this.makeLabel(`FusionBar-${i}`, '', 44, 14, 10, {
                x: 0, y: -halfH + 18, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            label.node.active = false;
            this.fusionBarLabels.push(label);
        }

        this.modalTitle = this.makeLabel('ModalTitle', '', 980, 52, 31, {
            x: 0, y: 205, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.modalSubtitle = this.makeLabel('ModalSubtitle', '', 980, 40, 18, {
            x: 0, y: 160, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.modalTitle.isBold = true;
        this.modalSubtitle.color = new Color(255, 225, 239, 255);
        this.applyTextContrast(this.modalTitle, 2);
        this.applyTextContrast(this.modalSubtitle);
        this.modalFooter = this.makeLabel('ModalFooter', '', 700, 48, 20, {
            x: 0, y: -278, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        for (let i = 0; i < 3; i++) {
            const label = this.makeLabel(`ModalCard-${i}`, '', 300, 220, 17, {
                x: (i - 1) * 340, y: 18, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            this.cardLabels.push(label);
        }
        for (let i = 0; i < 3; i++) {
            const x = (i - 1) * 340;
            const name = this.makeLabel(`LevelUpName-${i}`, '', 256, 32, 24, {
                x, y: 38, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            const level = this.makeLabel(`LevelUpLevel-${i}`, '', 256, 24, 17, {
                x, y: 7, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            const description = this.makeLabel(`LevelUpDesc-${i}`, '', 258, 54, 18, {
                x, y: -38, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            const action = this.makeLabel(`LevelUpAction-${i}`, '', 226, 24, 17, {
                x, y: -77, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            const glyph = this.makeLabel(`LevelUpGlyph-${i}`, '', 58, 58, 30, {
                x, y: 82, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            name.isBold = true;
            name.color = C.ink;
            level.isBold = true;
            description.color = new Color(255, 235, 242, 255);
            action.color = new Color(246, 205, 224, 245);
            glyph.color = C.projectile;
            glyph.isBold = true;
            this.levelUpNameLabels.push(name);
            this.levelUpLevelLabels.push(level);
            this.levelUpDescLabels.push(description);
            this.levelUpActionLabels.push(action);
            this.levelUpGlyphLabels.push(glyph);
        }
        for (let i = 0; i < 2; i++) {
            const label = this.makeLabel(`ShopExtra-${i}`, '', 250, 150, 16, {
                x: (i === 0 ? -150 : 150), y: -170, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            this.extraCardLabels.push(label);
        }
        for (let i = 0; i < SKILL_ORDER.length; i++) {
            const label = this.makeLabel(`FusionSkill-${i}`, '', 300, 92, 17, {
                x: (i % 3 - 1) * 330, y: i < 3 ? 95 : -25, ax: 0.5, ay: 0.5,
                align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
            });
            this.fusionLabels.push(label);
        }

        this.homeTitle = this.makeLabel('HomeTitle', '萤火软糖森林', 560, 66, 46, {
            x: -245, y: 170, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeTitle.color = new Color(248, 236, 190, 255);
        this.homeTitle.isBold = true;
        this.applyTextContrast(this.homeTitle, 2);
        this.homeSubtitle = this.makeLabel('HomeSubtitle', '粉色萤火森林 · 自动战斗 · 星光构筑', 540, 32, 19, {
            x: -245, y: 111, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeSubtitle.color = new Color(255, 223, 236, 255);
        this.applyTextContrast(this.homeSubtitle);
        this.homeBest = this.makeLabel('HomeBest', '', 510, 78, 19, {
            x: -245, y: 25, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeBest.color = new Color(255, 242, 232, 255);
        this.applyTextContrast(this.homeBest);
        this.homeStart = this.makeLabel('HomeStart', '开始游戏', 360, 68, 26, {
            x: -245, y: -88, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeStart.color = new Color(12, 41, 42, 255);
        this.homeStart.isBold = true;
        this.homeHints = this.makeLabel('HomeHints', '拖动移动  ·  自动攻击  ·  收集经验升级', 540, 28, 16, {
            x: -245, y: -146, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeHints.color = new Color(255, 219, 234, 255);
        this.applyTextContrast(this.homeHints);
        this.homeRank = this.makeLabel('HomeRank', '本机排行榜', 186, 46, 16, {
            x: -350, y: -203, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeSocial = this.makeLabel('HomeSocial', '好友与授权', 186, 46, 16, {
            x: -130, y: -203, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeFooter = this.makeLabel('HomeFooter', 'V2.1 无限生存 · 横屏 1280×720', 620, 26, 14, {
            x: 0, y: -halfH + 26, ax: 0.5, ay: 0.5,
            align: HorizontalTextAlignment.CENTER, valign: VerticalTextAlignment.CENTER,
        });
        this.homeFooter.color = new Color(141, 160, 144, 190);
        this.setHomeVisible(false);
        for (const label of this.extraCardLabels) label.node.active = false;
        for (const label of this.fusionLabels) label.node.active = false;
        for (const label of this.levelUpNameLabels) label.node.active = false;
        for (const label of this.levelUpLevelLabels) label.node.active = false;
        for (const label of this.levelUpDescLabels) label.node.active = false;
        for (const label of this.levelUpActionLabels) label.node.active = false;
        for (const label of this.levelUpGlyphLabels) label.node.active = false;
        this.setModalVisible(false, false);
    }

    private createSkillIconNodes(halfW: number, halfH: number): void {
        for (let i = 0; i < MAX_SELECTED_BASE_SKILLS; i++) {
            this.skillBarIcons.push(this.makeIconSprite(`SkillIcon-${i}`, 42, 0, -halfH + 59, false));
        }
        for (let i = 0; i < MAX_FUSION_SLOTS; i++) {
            this.fusionBarIcons.push(this.makeIconSprite(`FusionBarIcon-${i}`, 36, 0, -halfH + 28, false));
        }
        for (let i = 0; i < 3; i++) {
            this.cardSkillIcons.push(this.makeIconSprite(`UpgradeIcon-${i}`, 72, (i - 1) * 340, 82, false));
        }
        for (let i = 0; i < SKILL_ORDER.length; i++) {
            const x = (i % 3 - 1) * 330;
            const y = i < 3 ? 95 : -25;
            this.fusionChoiceIcons.push(this.makeIconSprite(`FusionIcon-${i}`, 42, x, y + 22, false));
        }
        void halfW;
    }

    private makeIconSprite(name: string, size: number, x: number, y: number, active: boolean): Sprite {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        const transform = node.addComponent(UITransform);
        transform.setContentSize(size, size);
        transform.setAnchorPoint(0.5, 0.5);
        node.setPosition(x, y, 0);
        const sprite = node.addComponent(Sprite);
        sprite.type = Sprite.Type.SIMPLE;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        node.active = active;
        this.node.addChild(node);
        return sprite;
    }

    private applyTextContrast(label: Label, outlineWidth = 0): void {
        label.enableShadow = true;
        label.shadowColor = new Color(24, 7, 28, 190);
        label.shadowOffset = new Vec2(0, -2);
        label.shadowBlur = 3;
        if (outlineWidth > 0) {
            label.enableOutline = true;
            label.outlineColor = new Color(68, 22, 60, 225);
            label.outlineWidth = outlineWidth;
        }
    }

    private drawSoftPanel(
        g: Graphics,
        x: number,
        y: number,
        width: number,
        height: number,
        radius: number,
        fill: Color,
        border: Color,
        shadowAlpha = 92,
    ): void {
        g.fillColor = new Color(17, 7, 24, Math.floor(shadowAlpha * 0.34));
        g.roundRect(x + 7, y - 11, width, height, radius);
        g.fill();
        g.fillColor = new Color(17, 7, 24, Math.floor(shadowAlpha * 0.62));
        g.roundRect(x + 3, y - 6, width, height, radius);
        g.fill();
        g.fillColor = fill;
        g.roundRect(x, y, width, height, radius);
        g.fill();
        g.strokeColor = border;
        g.lineWidth = 1.5;
        g.roundRect(x, y, width, height, radius);
        g.stroke();
    }

    private makeLabel(
        name: string,
        text: string,
        width: number,
        height: number,
        fontSize: number,
        layout: {
            x: number;
            y: number;
            ax: number;
            ay: number;
            align: HorizontalTextAlignment;
            valign: VerticalTextAlignment;
        },
    ): Label {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, height);
        transform.setAnchorPoint(layout.ax, layout.ay);
        node.setPosition(layout.x, layout.y, 0);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 7;
        label.color = C.ink;
        label.horizontalAlign = layout.align;
        label.verticalAlign = layout.valign;
        label.overflow = Label.Overflow.CLAMP;
        label.enableWrapText = true;
        this.node.addChild(node);
        return label;
    }

    private bindInput(): void {
        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        input.on(Input.EventType.KEY_DOWN, this.onKeyDown, this);
        input.on(Input.EventType.KEY_UP, this.onKeyUp, this);
        game.on(Game.EVENT_HIDE, this.onGameHide, this);
    }

    private onTouchStart(event: EventTouch): void {
        const point = this.toLocal(event);
        if (this.state === 'home') {
            if (this.homeStartHit(point.x, point.y)) {
                this.openDifficultySelection();
            } else if (this.inside(point.x, point.y, -445, -226, 190, 46)) {
                this.openLeaderboard(true);
            } else if (this.inside(point.x, point.y, -225, -226, 190, 46)) {
                this.menuFromHome = true;
                this.openSocial();
            }
            return;
        }
        if (this.state === 'difficulty') {
            if (this.screenInputLock > 0) return;
            const index = this.cardIndexAt(point.x, point.y);
            if (index >= 0) {
                this.confirmDifficulty(DIFFICULTY_PROFILES[
                    (['simple', 'hard', 'hell'] as DifficultyId[])[index]
                ]);
            } else if (this.inside(point.x, point.y, -150, this.footerBottomY(52), 300, 52)) {
                this.resetRun(false);
            }
            return;
        }
        if (this.state === 'paused') {
            const index = this.cardIndexAt(point.x, point.y);
            const extra = this.extraCardIndexAt(point.x, point.y);
            if (index === 0) {
                this.state = this.pauseReturnState;
                this.resumeInputLock = true;
            } else if (index === 1) {
                this.pendingConfirmAction = 'restart';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (extra === 0) {
                this.pendingConfirmAction = 'end';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (extra === 1) {
                this.pendingConfirmAction = 'home';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (this.inside(point.x, point.y, -390, -204, 180, 46)) {
                this.toggleSound();
            } else if (this.inside(point.x, point.y, -90, -204, 180, 46)) {
                this.toggleReduceFlash();
            } else if (this.inside(point.x, point.y, 210, -204, 180, 46)) {
                this.toggleReduceCameraMotion();
            }
            return;
        }
        if (this.state === 'endingConfirm') {
            if (point.y >= -40 && point.y <= 80) {
                if (point.x < 0) this.state = 'paused';
                else if (this.endingConfirmTimer <= 0) this.confirmPendingAction();
            }
            return;
        }
        if (this.state === 'fusion') {
            const skillIndex = this.fusionSkillIndexAt(point.x, point.y);
            if (skillIndex >= 0) {
                this.toggleFusionSkill(SKILL_ORDER[skillIndex]);
            } else if (this.inside(point.x, point.y, -150, this.footerBottomY(58), 300, 58)) {
                this.confirmFusion();
            } else if (this.inside(point.x, point.y, -470, this.footerBottomY(58), 180, 58)) {
                this.skipFusion();
            }
            return;
        }
        if (this.state === 'levelup') {
            const index = this.cardIndexAt(point.x, point.y);
            if (index >= 0) {
                this.chooseUpgrade(index);
            }
            return;
        }
        if (this.state === 'chest') {
            const index = this.cardIndexAt(point.x, point.y);
            if (index >= 0) this.chooseChestReward(index);
            return;
        }
        if (this.state === 'shop') {
            const cardIndex = this.shopCardIndexAt(point.x, point.y);
            if (cardIndex >= 0) {
                this.buyShopOffer(cardIndex);
            } else if (this.inside(point.x, point.y, -125, this.footerBottomY(64), 250, 64)) {
                this.continueFromShop();
            }
            return;
        }
        if (this.state === 'leaderboard') {
            if (this.inside(point.x, point.y, -150, this.footerBottomY(62), 300, 62)) {
                this.closeMenu();
            }
            return;
        }
        if (this.state === 'social') {
            const row = this.menuRowIndexAt(point.x, point.y);
            if (row === 0) this.requestPlatformLogin();
            else if (row === 1) this.requestPlatformProfile();
            else if (row === 2) this.requestFriendCapability();
            else if (this.inside(point.x, point.y, -150, this.footerBottomY(62), 300, 62)) this.closeMenu();
            return;
        }
        if (this.state === 'dead') {
            if (this.resultInputLock > 0) return;
            if (this.inside(point.x, point.y, -420, -146, 250, 72)) {
                this.openDifficultySelection();
            } else if (this.inside(point.x, point.y, -90, -146, 180, 72)) {
                this.resetRun(false);
            } else if (this.inside(point.x, point.y, 140, -146, 250, 72)) {
                this.openLeaderboard(false);
            }
            return;
        }
        if (this.state !== 'running') {
            return;
        }
        if (this.resumeInputLock) {
            this.resumeInputLock = false;
            return;
        }
        if (this.inside(point.x, point.y, this.width * 0.5 - 78, this.height * 0.5 - 144, 56, 56)) {
            this.pauseReturnState = 'running';
            this.state = 'paused';
            return;
        }
        if (this.touchId !== -1) {
            return;
        }
        this.touchId = event.getID();
        this.joystickActive = true;
        this.joystickOriginX = point.x;
        this.joystickOriginY = point.y;
        this.joystickKnobX = point.x;
        this.joystickKnobY = point.y;
    }

    private onTouchMove(event: EventTouch): void {
        if (!this.joystickActive || event.getID() !== this.touchId || this.state !== 'running') {
            return;
        }
        const point = this.toLocal(event);
        const dx = point.x - this.joystickOriginX;
        const dy = point.y - this.joystickOriginY;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length <= JOYSTICK_DEAD_ZONE) {
            this.moveX = 0;
            this.moveY = 0;
            this.joystickKnobX = this.joystickOriginX;
            this.joystickKnobY = this.joystickOriginY;
            return;
        }
        const clamped = Math.min(length, JOYSTICK_RADIUS);
        this.moveX = dx / length;
        this.moveY = dy / length;
        this.joystickKnobX = this.joystickOriginX + this.moveX * clamped;
        this.joystickKnobY = this.joystickOriginY + this.moveY * clamped;
    }

    private onTouchEnd(event: EventTouch): void {
        if (event.getID() !== this.touchId) {
            return;
        }
        this.touchId = -1;
        this.joystickActive = false;
        this.moveX = 0;
        this.moveY = 0;
    }

    private onKeyDown(event: EventKeyboard): void {
        this.keys.add(event.keyCode);
        if (this.state === 'home') {
            if (event.keyCode === KeyCode.ENTER || event.keyCode === KeyCode.SPACE) {
                this.openDifficultySelection();
            } else if (event.keyCode === KeyCode.KEY_L) {
                this.openLeaderboard(true);
            } else if (event.keyCode === KeyCode.KEY_F) {
                this.menuFromHome = true;
                this.openSocial();
            }
            return;
        }
        if (this.state === 'difficulty') {
            const modes: DifficultyId[] = ['simple', 'hard', 'hell'];
            if (event.keyCode >= KeyCode.DIGIT_1 && event.keyCode <= KeyCode.DIGIT_3) {
                this.confirmDifficulty(DIFFICULTY_PROFILES[modes[event.keyCode - KeyCode.DIGIT_1]]);
            } else if (event.keyCode === KeyCode.ESCAPE) {
                this.resetRun(false);
            }
            return;
        }
        if (this.state === 'fusion') {
            if (event.keyCode >= KeyCode.DIGIT_1 && event.keyCode <= KeyCode.DIGIT_6) {
                this.toggleFusionSkill(SKILL_ORDER[event.keyCode - KeyCode.DIGIT_1]);
            } else if (event.keyCode === KeyCode.ENTER) {
                this.confirmFusion();
            } else if (event.keyCode === KeyCode.ESCAPE) {
                this.skipFusion();
            }
            return;
        }
        if (this.state === 'endingConfirm') {
            if (event.keyCode === KeyCode.ESCAPE) this.state = 'paused';
            if (event.keyCode === KeyCode.ENTER && this.endingConfirmTimer <= 0) this.confirmPendingAction();
            return;
        }
        if (this.state === 'leaderboard') {
            if (event.keyCode === KeyCode.ESCAPE || event.keyCode === KeyCode.ENTER) {
                this.closeMenu();
            }
            return;
        }
        if (this.state === 'social') {
            if (event.keyCode === KeyCode.DIGIT_1) this.requestPlatformLogin();
            else if (event.keyCode === KeyCode.DIGIT_2) this.requestPlatformProfile();
            else if (event.keyCode === KeyCode.DIGIT_3) this.requestFriendCapability();
            else if (event.keyCode === KeyCode.ESCAPE || event.keyCode === KeyCode.ENTER) this.closeMenu();
            return;
        }
        if (this.state === 'levelup') {
            if (event.keyCode === KeyCode.DIGIT_1) this.chooseUpgrade(0);
            if (event.keyCode === KeyCode.DIGIT_2) this.chooseUpgrade(1);
            if (event.keyCode === KeyCode.DIGIT_3) this.chooseUpgrade(2);
            return;
        }
        if (this.state === 'chest') {
            if (event.keyCode >= KeyCode.DIGIT_1 && event.keyCode <= KeyCode.DIGIT_3) {
                this.chooseChestReward(event.keyCode - KeyCode.DIGIT_1);
            }
            return;
        }
        if (this.state === 'shop') {
            for (let i = 0; i < 5; i++) {
                if (event.keyCode === KeyCode.DIGIT_1 + i) this.buyShopOffer(i);
            }
            if (event.keyCode === KeyCode.DIGIT_0 || event.keyCode === KeyCode.ENTER) {
                this.continueFromShop();
            }
            return;
        }
        if (this.state === 'paused') {
            if (event.keyCode === KeyCode.KEY_P || event.keyCode === KeyCode.ENTER) {
                this.state = this.pauseReturnState;
            } else if (event.keyCode === KeyCode.KEY_F) {
                this.pendingConfirmAction = 'restart';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (event.keyCode === KeyCode.KEY_E) {
                this.pendingConfirmAction = 'end';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (event.keyCode === KeyCode.KEY_M) {
                this.toggleSound();
            } else if (event.keyCode === KeyCode.KEY_X) {
                this.toggleReduceFlash();
            } else if (event.keyCode === KeyCode.KEY_C) {
                this.toggleReduceCameraMotion();
            } else if (event.keyCode === KeyCode.KEY_H) {
                this.pendingConfirmAction = 'home';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            } else if (event.keyCode === KeyCode.KEY_R) {
                this.pendingConfirmAction = 'restart';
                this.state = 'endingConfirm';
                this.endingConfirmTimer = 0.8;
            }
            return;
        }
        if (this.state === 'dead' && event.keyCode === KeyCode.KEY_H) {
            this.resetRun(false);
        } else if (this.state === 'dead' && event.keyCode === KeyCode.KEY_L) {
            this.openLeaderboard(false);
        } else if (event.keyCode === KeyCode.KEY_R) {
            this.openDifficultySelection();
        } else if (event.keyCode === KeyCode.KEY_P && this.state === 'running') {
            this.pauseReturnState = 'running';
            this.state = 'paused';
        } else if (event.keyCode === KeyCode.KEY_M) {
            this.toggleSound();
        }
    }

    private onKeyUp(event: EventKeyboard): void {
        this.keys.delete(event.keyCode);
    }

    private onGameHide(): void {
        if (this.state === 'home' || this.state === 'difficulty') {
            return;
        }
        if (this.state !== 'paused' && this.state !== 'dead' && this.state !== 'leaderboard' && this.state !== 'social') {
            this.pauseReturnState = this.state;
            this.state = 'paused';
        }
    }

    private toLocal(event: EventTouch): Vec3 {
        const ui = event.getUILocation();
        const transform = this.node.getComponent(UITransform);
        return transform
            ? transform.convertToNodeSpaceAR(new Vec3(ui.x, ui.y, 0))
            : new Vec3(ui.x - this.width * 0.5, ui.y - this.height * 0.5, 0);
    }

    private resetRun(startImmediately = true): void {
        this.state = startImmediately ? 'running' : 'home';
        this.pauseReturnState = 'running';
        this.levelUpReturnState = 'running';
        this.fusionReturnState = 'running';
        this.playerX = 0;
        this.playerY = 0;
        this.cameraX = 0;
        this.cameraY = 0;
        this.maxHp = PLAYER_MAX_HP;
        this.hp = this.maxHp;
        this.shield = this.difficulty === 'simple' ? 10 : 0;
        this.invulnerability = 0;
        this.attackTimer = 0.15;
        this.spawnTimer = 0;
        this.kills = 0;
        this.dust = 0;
        this.vouchers = 0;
        this.score = 0;
        this.level = 1;
        this.xp = 0;
        this.queuedLevelUps = 0;
        this.effectiveElapsed = 0;
        this.threatTier = 1;
        this.nextShopAt = SHOP_INTERVAL;
        this.nextEliteAt = FIRST_ELITE_AT;
        this.nextBossAt = BOSS_INTERVAL;
        this.supplyMeter = 0;
        this.queuedSupplyDecisions = 0;
        this.enemies.length = 0;
        this.projectiles.length = 0;
        this.xpGems.length = 0;
        this.shopOffers.length = 0;
        this.upgradeChoices.length = 0;
        this.decisionKind = 'skill';
        this.fusionSelection.length = 0;
        this.selectedSkillIds = ['starlight'];
        this.retiredSkillIds.clear();
        this.fusionReady = false;
        this.fusionUsed = false;
        this.fusionPromptPending = false;
        this.fullBuildUnlocked = false;
        this.fusionId = null;
        this.fusionSlots.length = 0;
        this.fusionTimers = {};
        this.fusionCardPity = 0;
        this.endReason = 'death';
        this.tutorialMoveTime = 0;
        this.resumeInputLock = false;
        this.screenInputLock = 0;
        this.resultInputLock = 0;
        this.endingConfirmTimer = 0;
        this.hitStopTimer = 0;
        this.trauma = 0;
        this.shakeOffsetX = 0;
        this.shakeOffsetY = 0;
        this.fusionBurstTimer = 0;
        this.fusionBurstId = null;
        this.impactVfx.length = 0;
        this.attackVfx.length = 0;
        this.playerHitFlash = 0;
        for (const id of SKILL_ORDER) this.skillPulseTimers[id] = 0;
        for (const id of SKILL_ORDER) this.advancedTimers[id] = 0;
        this.lanternX = 0;
        this.lanternY = 0;
        this.lanternLife = 0;
        this.lanternFireTimer = 0;
        this.bossState = 'none';
        this.bossWarningTimer = 0;
        this.bossRound = 1;
        this.bossArenaX = 0;
        this.bossArenaY = 0;
        this.bossArenaRadius = this.getDifficultyProfile().arenaRadius;
        this.bossSlamTimer = 0;
        this.bossSlamTelegraph = 0;
        this.bossSlamRadius = 150;
        this.bossChestX = 0;
        this.bossChestY = 0;
        this.chestSource = 'boss';
        this.chestChoices.length = 0;
        this.astralGauge = 0;
        this.astralCarry = 0;
        this.astralCooldown = 0;
        this.randomEventId = null;
        this.pendingRandomEvent = null;
        this.randomEventTimer = 0;
        this.randomEventDuration = 0;
        this.randomEventWarning = 0;
        this.randomEventTick = 0;
        this.eventHazards.length = 0;
        this.pendingConfirmAction = 'end';
        this.tempMovePct = 0;
        this.tempDamagePct = 0;
        this.hasteTimer = 0;
        this.overdriveTimer = 0;
        this.menuFromHome = false;
        this.socialStatus = '尚未申请授权';
        this.newBestRecord = false;
        this.runStartTokenReady = false;
        this.friendBoardVisible = false;
        if (this.friendBoardNode) this.friendBoardNode.active = false;
        this.skillLevels = {
            starlight: 1,
            orbit: 0,
            pulse: 0,
            swift: 0,
            magnet: 0,
            vitality: 0,
            moonblade: 0,
            thunder: 0,
            lantern: 0,
            frost: 0,
            fountain: 0,
            bubble: 0,
        };
        this.activeBuffs = { movePct: 0, shield: 0, damagePct: 0 };
        this.pendingBuffs = { movePct: 0, shield: 0, damagePct: 0 };
        this.orbitAngle = 0;
        this.orbitTick = 0;
        this.pulseTimer = 0;
        this.pulseFlash = 0;
        this.touchId = -1;
        this.joystickActive = false;
        this.moveX = 0;
        this.moveY = 0;
        this.setHomeVisible(false);
        this.setModalVisible(false, false);
        for (const label of this.extraCardLabels) label.node.active = false;
        for (const label of this.fusionLabels) label.node.active = false;
        this.setModalVisible(false, false);
        if (startImmediately) {
            for (let i = 0; i < OPENING_WAVE_COUNT; i++) {
                this.spawnEnemy('chaser', false, true);
            }
            void this.startOnlineRunIfPossible();
        }
    }

    private simulate(dt: number): void {
        this.effectiveElapsed += dt;
        this.threatTier = this.getThreatTier();
        this.invulnerability = Math.max(0, this.invulnerability - dt);
        this.attackTimer -= dt;
        this.spawnTimer += dt;
        this.orbitTick -= dt;
        this.pulseTimer -= dt;
        this.pulseFlash = Math.max(0, this.pulseFlash - dt);
        for (const id of SKILL_ORDER) {
            this.advancedTimers[id] = Math.max(-1, this.advancedTimers[id] - dt);
        }
        this.hitSoundCooldown = Math.max(0, this.hitSoundCooldown - dt);
        this.hasteTimer = Math.max(0, this.hasteTimer - dt);
        this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
        if (this.hasteTimer <= 0) this.tempMovePct = 0;
        if (this.overdriveTimer <= 0) this.tempDamagePct = 0;
        this.orbitAngle += dt * 2.1;
        this.cameraX += (this.playerX - this.cameraX) * Math.min(1, dt * 10);
        this.cameraY += (this.playerY - this.cameraY) * Math.min(1, dt * 10);

        const keyX = (this.keys.has(KeyCode.KEY_D) || this.keys.has(KeyCode.ARROW_RIGHT) ? 1 : 0)
            - (this.keys.has(KeyCode.KEY_A) || this.keys.has(KeyCode.ARROW_LEFT) ? 1 : 0);
        const keyY = (this.keys.has(KeyCode.KEY_W) || this.keys.has(KeyCode.ARROW_UP) ? 1 : 0)
            - (this.keys.has(KeyCode.KEY_S) || this.keys.has(KeyCode.ARROW_DOWN) ? 1 : 0);
        let moveX = this.moveX + keyX;
        let moveY = this.moveY + keyY;
        const length = Math.sqrt(moveX * moveX + moveY * moveY);
        if (length > 1) {
            moveX /= length;
            moveY /= length;
        }
        const eventMoveMultiplier = this.randomEventId === 'frost-storm' ? 0.9 : 1;
        const speed = PLAYER_SPEED * (1 + this.skillLevels.swift * 0.08 + this.activeBuffs.movePct + this.tempMovePct) * eventMoveMultiplier;
        this.playerX += moveX * speed * dt;
        this.playerY += moveY * speed * dt;
        if (length > 0.05) {
            this.tutorialMoveTime += dt;
            if (this.tutorialMoveTime >= 1 && this.tutorialStep === 0) this.setTutorialStep(1);
        }
        if (Math.abs(this.playerX) > WORLD_REBASE_DISTANCE || Math.abs(this.playerY) > WORLD_REBASE_DISTANCE) {
            this.rebaseWorld();
        }
        if (this.bossState === 'active') {
            const arenaDx = this.playerX - this.bossArenaX;
            const arenaDy = this.playerY - this.bossArenaY;
            const arenaDistance = Math.sqrt(arenaDx * arenaDx + arenaDy * arenaDy);
            if (arenaDistance > this.bossArenaRadius - PLAYER_RADIUS) {
                const scale = (this.bossArenaRadius - PLAYER_RADIUS) / Math.max(0.001, arenaDistance);
                this.playerX = this.bossArenaX + arenaDx * scale;
                this.playerY = this.bossArenaY + arenaDy * scale;
            }
        }

        const profile = this.getDifficultyProfile();
        const starTideSpawn = this.randomEventId === 'star-tide' ? 1.25 : 1;
        const spawnRate = Math.min(4.2, (1.2 + 0.26 * (this.threatTier - 1)) * profile.spawnRate * starTideSpawn);
        const targetActive = Math.min(MAX_ENEMIES, Math.floor((26 + 7 * (this.threatTier - 1)) * profile.targetCount));
        if (this.bossState === 'none' && this.spawnTimer >= 1 / spawnRate && this.enemies.length < targetActive) {
            this.spawnTimer = 0;
            this.spawnEnemy(this.pickEnemyKind());
        }

        if (this.bossState === 'none' && this.effectiveElapsed >= this.nextEliteAt) {
            this.spawnEnemy('brute', true);
            this.nextEliteAt += this.getCurrentEliteInterval();
            this.playSound('upgrade');
        }

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const enemy = this.enemies[i];
            const dx = this.playerX - enemy.x;
            const dy = this.playerY - enemy.y;
            const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
            if (dist > ENEMY_RECYCLE_DISTANCE && !enemy.elite) {
                this.enemies.splice(i, 1);
                continue;
            }
            enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
            const slowMultiplier = enemy.slowTimer > 0 ? 0.68 : 1;
            enemy.x += (dx / dist) * enemy.speed * slowMultiplier * dt;
            enemy.y += (dy / dist) * enemy.speed * slowMultiplier * dt;
            if (dist <= enemy.radius + PLAYER_RADIUS && this.invulnerability <= 0) {
                this.damagePlayer(enemy.damage);
                const push = enemy.radius + PLAYER_RADIUS + 8;
                enemy.x = this.playerX - (dx / dist) * push;
                enemy.y = this.playerY - (dy / dist) * push;
                break;
            }
        }

        if (this.skillLevels.starlight > 0 && this.attackTimer <= 0) {
            const target = this.findNearestEnemy();
            if (target && this.projectiles.length < MAX_PROJECTILES) {
                const dx = target.x - this.playerX;
                const dy = target.y - this.playerY;
                const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
                const damage = this.getStarlightDamage();
                const projectileFusionId: FusionId | null = null;
                this.projectiles.push({
                    x: this.playerX + (dx / dist) * (PLAYER_RADIUS + 8),
                    y: this.playerY + (dy / dist) * (PLAYER_RADIUS + 8),
                    vx: (dx / dist) * PROJECTILE_SPEED,
                    vy: (dy / dist) * PROJECTILE_SPEED,
                    life: PROJECTILE_LIFE,
                    damage,
                    skill: 'starlight',
                    fusionId: projectileFusionId,
                });
                this.pulseSkillIcon('starlight', 0.1);
                this.spawnImpactVfx('starlight', this.playerX, this.playerY, projectileFusionId ? 0.72 : 0.48, projectileFusionId);
                this.attackTimer = this.getStarlightCooldown();
            }
        }

        this.updateProjectiles(dt);
        this.updateOrbit( );
        this.updatePulse();
        this.updateAdvancedSkills(dt);
        this.updateFusionSkills(dt);
        this.updateBossCombat(dt);
        this.updateXpGems(dt);

        if (this.hp <= 0) {
            this.finishRun('death');
            return;
        }
        if (this.queuedLevelUps > 0) {
            this.openLevelUp('running');
            return;
        }
        if (this.queuedSupplyDecisions > 0) {
            this.openSupplyDecision();
            return;
        }
        if (this.effectiveElapsed >= this.nextShopAt
            && this.bossState === 'none'
            && !this.randomEventId
            && !this.pendingRandomEvent) {
            this.openShop();
            return;
        }
        this.updateBossCycle(dt);
        this.updateRandomEvents(dt);
    }

    private updateProjectiles(dt: number): void {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            const dx = p.x - this.playerX;
            const dy = p.y - this.playerY;
            if (p.life <= 0 || dx * dx + dy * dy > 1200 * 1200) {
                this.projectiles.splice(i, 1);
            }
        }
        for (let p = this.projectiles.length - 1; p >= 0; p--) {
            const projectile = this.projectiles[p];
            let hit = false;
            for (let e = this.enemies.length - 1; e >= 0; e--) {
                const enemy = this.enemies[e];
                const dx = enemy.x - projectile.x;
                const dy = enemy.y - projectile.y;
                const radius = enemy.radius + PROJECTILE_RADIUS;
                if (dx * dx + dy * dy <= radius * radius) {
                    hit = true;
                    this.spawnImpactVfx(
                        projectile.skill,
                        enemy.x,
                        enemy.y,
                        projectile.fusionId ? 1.2 : 0.9,
                        projectile.fusionId,
                    );
                    this.damageEnemyAt(e, projectile.damage);
                    break;
                }
            }
            if (hit) {
                this.projectiles.splice(p, 1);
            }
        }
    }

    private updateOrbit(): void {
        const orbitLevel = this.skillLevels.orbit;
        if (orbitLevel <= 0 || this.orbitTick > 0) {
            return;
        }
        const orbitFusionId: FusionId | null = null;
        this.orbitTick = 0.5;
        const count = Math.min(6, orbitLevel);
        const orbitDamage = [16, 20, 26, 32, 38, 46][Math.max(0, Math.min(5, orbitLevel - 1))];
        const damage = orbitDamage;
        const radius = 90;
        let hitSomething = false;
        for (let star = 0; star < count; star++) {
            const angle = this.orbitAngle + star * Math.PI * 2 / count;
            const sx = this.playerX + Math.cos(angle) * radius;
            const sy = this.playerY + Math.sin(angle) * radius;
            for (let e = this.enemies.length - 1; e >= 0; e--) {
                const enemy = this.enemies[e];
                const dx = enemy.x - sx;
                const dy = enemy.y - sy;
                const radius = enemy.radius + 12;
                if (dx * dx + dy * dy <= radius * radius) {
                    hitSomething = true;
                    this.spawnImpactVfx('orbit', enemy.x, enemy.y, 0.55, orbitFusionId);
                    this.damageEnemyAt(e, damage * (1 + this.activeBuffs.damagePct));
                }
            }
        }
        if (hitSomething) this.pulseSkillIcon('orbit', 0.08);
    }

    private updatePulse(): void {
        const level = this.skillLevels.pulse;
        if (level <= 0 || this.pulseTimer > 0) {
            return;
        }
        const radii = [140, 160, 180, 200, 220, 240];
        const damages = [28, 40, 56, 72, 92, 120];
        const intervals = [4, 3.5, 3, 2.8, 2.6, 2.4];
        const index = Math.max(0, Math.min(5, level - 1));
        const pulseFusionId: FusionId | null = null;
        this.pulseRadius = radii[index];
        const damage = damages[index];
        const interval = intervals[index];
        this.pulseTimer = interval;
        this.pulseFlash = 0.25;
        this.pulseSkillIcon('pulse', 0.24);
        this.spawnImpactVfx('pulse', this.playerX, this.playerY, 0.9, pulseFusionId);
        let visualHits = 0;
        for (let e = this.enemies.length - 1; e >= 0; e--) {
            const enemy = this.enemies[e];
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            if (dx * dx + dy * dy <= (this.pulseRadius + enemy.radius) ** 2) {
                if (pulseFusionId && visualHits < 4) {
                    this.spawnImpactVfx('pulse', enemy.x, enemy.y, 0.62, pulseFusionId);
                    visualHits++;
                }
                this.damageEnemyAt(e, damage * (1 + this.activeBuffs.damagePct));
            }
        }
    }

    private updateXpGems(dt: number): void {
        const magnetLevel = this.skillLevels.magnet;
        const pickupRadius = BASE_PICKUP_RADIUS * (1 + magnetLevel * 0.25);
        for (let i = this.xpGems.length - 1; i >= 0; i--) {
            const gem = this.xpGems[i];
            const dx = this.playerX - gem.x;
            const dy = this.playerY - gem.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist <= pickupRadius) {
                gem.magnetized = true;
            }
            if (gem.magnetized && dist > 0.001) {
                const step = Math.min(dist, MAGNET_SPEED * dt);
                gem.x += dx / dist * step;
                gem.y += dy / dist * step;
            }
            if (dist <= PLAYER_RADIUS + 10) {
                this.xpGems.splice(i, 1);
                this.addExperience(gem.value);
                if (magnetLevel > 0 && this.xpGems.length % 4 === 0) {
                    this.spawnImpactVfx('magnet', gem.x, gem.y, 0.55, null);
                    this.pulseSkillIcon('magnet', 0.08);
                }
                if (this.tutorialStep === 1) this.setTutorialStep(2);
            }
        }
    }

    private addExperience(amount: number): void {
        this.xp += amount;
        while (this.xp >= this.xpToNext()) {
            this.xp -= this.xpToNext();
            this.level++;
            this.addAstralCharge(3);
            if (this.fullBuildUnlocked || this.hasAllBaseSkillsMaxed()) {
                this.supplyMeter++;
                if (this.supplyMeter >= FULL_BUILD_SUPPLY_INTERVAL) {
                    this.supplyMeter -= FULL_BUILD_SUPPLY_INTERVAL;
                    this.queuedSupplyDecisions++;
                }
            } else {
                this.queuedLevelUps++;
            }
        }
        this.score = Math.floor(this.effectiveElapsed * 10) + this.kills * 5 + this.level;
    }

    private xpToNext(): number {
        if (this.level === 1) return 8;
        const levelOffset = Math.max(0, this.level - 1);
        return Math.ceil(6 + 3.5 * levelOffset + 0.22 * Math.pow(levelOffset, 1.45));
    }

    private getThreatTier(): number {
        return Math.floor(this.effectiveElapsed / THREAT_DURATION) + 1;
    }

    private rebaseWorld(): void {
        const offsetX = this.playerX;
        const offsetY = this.playerY;
        this.playerX -= offsetX;
        this.playerY -= offsetY;
        this.cameraX -= offsetX;
        this.cameraY -= offsetY;
        for (const enemy of this.enemies) {
            enemy.x -= offsetX;
            enemy.y -= offsetY;
        }
        for (const projectile of this.projectiles) {
            projectile.x -= offsetX;
            projectile.y -= offsetY;
        }
        for (const gem of this.xpGems) {
            gem.x -= offsetX;
            gem.y -= offsetY;
        }
    }

    private hasAllBaseSkillsMaxed(): boolean {
        return this.selectedSkillIds.length >= MAX_SELECTED_BASE_SKILLS
            && this.selectedSkillIds.every((id) => this.skillLevels[id] >= MAX_SKILL_LEVEL);
    }

    private openShop(): void {
        this.nextShopAt += SHOP_INTERVAL;
        this.shopOffers = [
            { id: 'heal', name: '温热果汤', cost: 25, description: '恢复 30 生命', sold: false, fullHealBlocked: false, currency: 'dust' },
            { id: 'xp', name: '经验罐', cost: 30, description: '获得 20 XP', sold: false, fullHealBlocked: false, currency: 'dust' },
            { id: 'move', name: '风铃靴', cost: 25, description: '移速 +10%（至下次商店）', sold: false, fullHealBlocked: false, currency: 'dust' },
            { id: 'shield', name: '树皮护符', cost: 1, description: '获得 20 护盾', sold: false, fullHealBlocked: false, currency: 'voucher' },
            { id: 'damage', name: '月火磨刀石', cost: 1, description: '伤害 +10%（至下次商店）', sold: false, fullHealBlocked: false, currency: 'voucher' },
        ];
        this.state = 'shop';
        this.joystickActive = false;
        this.touchId = -1;
        if (this.tutorialStep === 3) this.setTutorialStep(4);
    }

    private buyShopOffer(index: number): void {
        if (this.state !== 'shop') {
            return;
        }
        const offer = this.shopOffers[index];
        if (!offer || offer.sold) {
            return;
        }
        if (offer.id === 'heal') {
            if (this.hp >= this.maxHp) {
                offer.fullHealBlocked = true;
                return;
            }
        }
        const balance = offer.currency === 'voucher' ? this.vouchers : this.dust;
        if (balance < offer.cost) {
            return;
        }
        if (offer.currency === 'voucher') this.vouchers -= offer.cost;
        else this.dust -= offer.cost;
        offer.sold = true;
        this.playSound('select');
        if (offer.id === 'heal') {
            this.hp = Math.min(this.maxHp, this.hp + 30);
            this.spawnImpactVfx('vitality', this.playerX, this.playerY, 0.8, null);
        } else if (offer.id === 'xp') {
            this.addExperience(20);
            if (this.queuedLevelUps > 0) {
                this.openLevelUp('shop');
            } else if (this.queuedSupplyDecisions > 0) {
                this.openSupplyDecision('shop');
            }
        } else if (offer.id === 'move') {
            this.pendingBuffs.movePct += 0.1;
        } else if (offer.id === 'shield') {
            this.pendingBuffs.shield += 20;
        } else if (offer.id === 'damage') {
            this.pendingBuffs.damagePct += 0.1;
        }
    }

    private continueFromShop(): void {
        if (this.state !== 'shop') {
            return;
        }
        this.spawnTimer = 0;
        this.activeBuffs = {
            movePct: this.pendingBuffs.movePct,
            shield: this.pendingBuffs.shield,
            damagePct: this.pendingBuffs.damagePct,
        };
        this.pendingBuffs = { movePct: 0, shield: 0, damagePct: 0 };
        this.shield = this.activeBuffs.shield;
        this.state = 'running';
    }

    private openLevelUp(returnState: 'running' | 'shop'): void {
        if (this.queuedLevelUps <= 0) {
            this.state = returnState;
            return;
        }
        this.levelUpReturnState = returnState;
        this.decisionKind = 'skill';
        this.upgradeChoices = this.generateUpgradeChoices();
        this.state = 'levelup';
        this.joystickActive = false;
        this.touchId = -1;
        this.moveX = 0;
        this.moveY = 0;
    }

    private openSupplyDecision(returnState: 'running' | 'shop' = 'running'): void {
        if (this.queuedSupplyDecisions <= 0) {
            this.state = returnState;
            return;
        }
        this.levelUpReturnState = returnState;
        this.decisionKind = 'supply';
        this.upgradeChoices = this.pickRewardChoices(3);
        this.state = 'levelup';
        this.joystickActive = false;
        this.touchId = -1;
        this.moveX = 0;
        this.moveY = 0;
    }

    private chooseUpgrade(index: number): void {
        const choice = this.upgradeChoices[index];
        if (!choice || this.state !== 'levelup') {
            return;
        }
        const wasNewSkill = this.isSkillChoice(choice) && this.selectedSkillIds.indexOf(choice) < 0;
        if (this.isSkillChoice(choice)) {
            if (this.skillLevels[choice] < MAX_SKILL_LEVEL) this.skillLevels[choice]++;
            if (wasNewSkill && this.selectedSkillIds.length < MAX_SELECTED_BASE_SKILLS) {
                this.selectedSkillIds.push(choice);
            }
            if (choice === 'vitality') {
                this.maxHp += 20;
                this.hp = Math.min(this.maxHp, this.hp + 20);
            }
            this.pulseSkillIcon(choice, 0.28);
            this.spawnImpactVfx(choice, this.playerX, this.playerY, 1.15, null);
            if (this.tutorialStep <= 2) this.setTutorialStep(3);
        } else if (this.isFusionChoice(choice)) {
            this.applyFusionChoice(choice);
        } else {
            this.applyReward(choice);
        }
        if (!this.isFusionChoice(choice) && this.fusionReady) this.fusionCardPity++;
        if (this.decisionKind === 'supply') {
            this.queuedSupplyDecisions = Math.max(0, this.queuedSupplyDecisions - 1);
        } else {
            this.queuedLevelUps = Math.max(0, this.queuedLevelUps - 1);
        }
        this.playSound('upgrade');
        this.syncFullBuildState();
        if (this.queuedLevelUps > 0) {
            this.openLevelUp(this.levelUpReturnState);
        } else if (this.queuedSupplyDecisions > 0) {
            this.openSupplyDecision(this.levelUpReturnState);
        } else {
            this.state = this.levelUpReturnState;
            this.upgradeChoices = [];
        }
    }

    private generateUpgradeChoices(): UpgradeChoice[] {
        const baseCandidates = SKILL_ORDER.filter((id) => {
            if (this.retiredSkillIds.has(id)) return false;
            if (this.selectedSkillIds.indexOf(id) >= 0) return this.skillLevels[id] < MAX_SKILL_LEVEL;
            return this.selectedSkillIds.length < MAX_SELECTED_BASE_SKILLS;
        });
        this.shuffle(baseCandidates);
        const result: UpgradeChoice[] = baseCandidates.slice(0, 3);
        const fusionChoice = this.pickFusionCardChoice();
        if (fusionChoice) {
            if (result.length < 3) result.push(fusionChoice);
            else result[result.length - 1] = fusionChoice;
        }
        if (result.length < 3) {
            const rewards = this.pickRewardChoices(3 - result.length);
            result.push(...rewards);
        } else if (this.level >= 3 && this.random() < 0.2 && !result.some((choice) => this.isFusionChoice(choice))) {
            result.pop();
            const reward = this.pickRewardChoices(1)[0];
            if (reward) result.push(reward);
        }
        this.shuffle(result);
        return result;
    }

    private isSkillChoice(choice: UpgradeChoice): choice is SkillId {
        return SKILL_ORDER.indexOf(choice as SkillId) >= 0;
    }

    private isFusionChoice(choice: UpgradeChoice): choice is FusionCardChoice {
        return typeof choice === 'string'
            && (choice.startsWith('fusion-new:') || choice.startsWith('fusion-upgrade:'));
    }

    private getChoiceAccent(choice: UpgradeChoice): Color {
        if (this.isSkillChoice(choice)) return SKILL_ACCENT[choice];
        if (this.isFusionChoice(choice)) return C.gold;
        return C.xp;
    }

    private pickRandomBaseSkill(candidates: SkillId[]): SkillId {
        return candidates[Math.floor(this.random() * candidates.length)] ?? candidates[0];
    }

    private getEligibleNewFusionIds(): FusionId[] {
        if (this.fusionSlots.length >= MAX_FUSION_SLOTS || this.selectedSkillIds.length < 2) return [];
        const acquired = new Set(this.fusionSlots.map((fusion) => fusion.id));
        return FUSION_RECIPE_LIST
            .filter((recipe) => {
                if (acquired.has(recipe.id)) return false;
                return recipe.pair.every((id) => this.selectedSkillIds.indexOf(id) >= 0
                    && this.skillLevels[id] >= MAX_SKILL_LEVEL);
            })
            .map((recipe) => recipe.id);
    }

    private getEligibleFusionUpgradeIds(): FusionId[] {
        return this.fusionSlots.filter((fusion) => fusion.level < MAX_FUSION_LEVEL).map((fusion) => fusion.id);
    }

    private pickFusionCardChoice(): FusionCardChoice | null {
        if (!this.fusionReady) return null;
        const newIds = this.getEligibleNewFusionIds();
        const upgradeIds = this.getEligibleFusionUpgradeIds();
        if (newIds.length === 0 && upgradeIds.length === 0) return null;
        const force = this.fusionCardPity >= FUSION_CARD_PITY - 1;
        if (!force && this.random() >= FUSION_CARD_CHANCE) return null;
        const chooseNew = newIds.length > 0 && (upgradeIds.length === 0 || this.random() < 0.6);
        const id = chooseNew
            ? newIds[Math.floor(this.random() * newIds.length)]
            : upgradeIds[Math.floor(this.random() * upgradeIds.length)];
        return `${chooseNew ? 'fusion-new' : 'fusion-upgrade'}:${id}` as FusionCardChoice;
    }

    private applyFusionChoice(choice: FusionCardChoice): void {
        const separator = choice.indexOf(':');
        const kind = choice.slice(0, separator);
        const fusionId = choice.slice(separator + 1);
        const recipe = FUSION_RECIPES[fusionId];
        if (!recipe) return;
        if (kind === 'fusion-new') {
            if (this.fusionSlots.length >= MAX_FUSION_SLOTS
                || this.fusionSlots.some((fusion) => fusion.id === fusionId)) {
                return;
            }
            if (!recipe.pair.every((id) => this.selectedSkillIds.indexOf(id) >= 0
                && this.skillLevels[id] >= MAX_SKILL_LEVEL)) {
                return;
            }
            this.fusionSlots.push({ id: fusionId, level: 1 });
            this.fusionTimers[fusionId] = 0.3;
            for (const sourceId of recipe.pair) {
                const sourceIndex = this.selectedSkillIds.indexOf(sourceId);
                if (sourceIndex >= 0) this.selectedSkillIds.splice(sourceIndex, 1);
                if (sourceId === 'vitality') {
                    this.maxHp = Math.max(PLAYER_MAX_HP, this.maxHp - this.skillLevels.vitality * 20);
                    this.hp = Math.min(this.hp, this.maxHp);
                }
                this.skillLevels[sourceId] = 0;
                this.advancedTimers[sourceId] = 0;
                if (sourceId === 'starlight') this.projectiles.length = 0;
                if (sourceId === 'pulse') this.pulseFlash = 0;
                if (sourceId === 'lantern') {
                    this.lanternLife = 0;
                    this.lanternFireTimer = 0;
                }
                this.retiredSkillIds.add(sourceId);
            }
        } else {
            const existing = this.fusionSlots.find((fusion) => fusion.id === fusionId);
            if (!existing || existing.level >= MAX_FUSION_LEVEL) return;
            existing.level++;
        }
        this.fusionId = fusionId;
        this.fusionUsed = this.fusionSlots.length > 0;
        this.fusionCardPity = 0;
        this.fusionBurstId = fusionId;
        this.fusionBurstTimer = 0.8;
        this.pulseSkillIcon(recipe.pair[0], 0.28);
        this.pulseSkillIcon(recipe.pair[1], 0.28);
        this.spawnImpactVfx(recipe.pair[0], this.playerX, this.playerY, 1.1, fusionId);
        this.addTrauma(0.3);
        this.startHitStop(0.06);
        this.addAstralCharge(5);
        this.syncFullBuildState();
    }

    private pickRewardChoices(count: number): RewardId[] {
        const valid = REWARD_ORDER.filter((id) => {
            if (id === 'voucher' && this.vouchers >= 3) return false;
            return true;
        });
        this.shuffle(valid);
        return valid.slice(0, count);
    }

    private applyReward(reward: RewardId): void {
        const fullBuild = this.fullBuildUnlocked;
        if (reward === 'dust') {
            this.dust += fullBuild ? Math.min(80, 40 + this.threatTier * 5) : 20;
        } else if (reward === 'voucher') {
            this.vouchers = Math.min(3, this.vouchers + (fullBuild ? 2 : 1));
        } else if (reward === 'heal') {
            const heal = fullBuild ? Math.max(30, this.maxHp * 0.35) : 15;
            this.hp = Math.min(this.maxHp, this.hp + heal);
            this.shield = Math.min(99, this.shield + (fullBuild ? 15 : 10));
            this.spawnImpactVfx('vitality', this.playerX, this.playerY, fullBuild ? 1 : 0.78, null);
        } else if (reward === 'shield') {
            this.shield = Math.min(99, this.shield + (fullBuild ? 15 : 10));
            this.spawnImpactVfx('orbit', this.playerX, this.playerY, fullBuild ? 0.95 : 0.72, null);
        } else if (reward === 'haste') {
            this.tempMovePct = fullBuild ? 0.15 : 0.05;
            this.hasteTimer = fullBuild ? 60 : 20;
            this.spawnImpactVfx('swift', this.playerX, this.playerY, 0.7, null);
        } else if (reward === 'damage') {
            this.tempDamagePct = fullBuild ? 0.25 : 0.05;
            this.overdriveTimer = fullBuild ? 60 : 20;
            this.spawnImpactVfx('starlight', this.playerX, this.playerY, 0.7, null);
        }
    }

    private syncFullBuildState(): void {
        this.fusionReady = this.getEligibleNewFusionIds().length > 0
            || this.getEligibleFusionUpgradeIds().length > 0;
        this.fullBuildUnlocked = this.hasAllBaseSkillsMaxed();
        this.fusionPromptPending = false;
        this.fusionUsed = this.fusionSlots.length > 0;
    }

    private openFusion(returnState: 'running' | 'paused' = this.state === 'paused' ? 'paused' : 'running'): void {
        if (!this.fusionReady || this.fusionUsed) return;
        this.fusionReturnState = returnState;
        this.fusionSelection = [];
        this.state = 'fusion';
        this.joystickActive = false;
        this.touchId = -1;
    }

    private toggleFusionSkill(id: SkillId): void {
        if (this.state !== 'fusion' || this.skillLevels[id] < MAX_SKILL_LEVEL) return;
        const selected = this.fusionSelection.indexOf(id);
        if (selected >= 0) {
            this.fusionSelection.splice(selected, 1);
        } else if (this.fusionSelection.length < 2) {
            this.fusionSelection.push(id);
        } else {
            this.fusionSelection.splice(0, 1, id);
        }
        this.playSound('select');
    }

    private confirmFusion(): void {
        if (this.state !== 'fusion' || this.fusionSelection.length !== 2) return;
        const [a, b] = this.fusionSelection;
        const recipe = FUSION_RECIPE_LIST.find((item) => {
            const pair = new Set(item.pair);
            return pair.has(a) && pair.has(b);
        });
        if (!recipe) return;
        this.applyFusionChoice(`fusion-new:${recipe.id}`);
        this.fusionPromptPending = false;
        this.fusionSelection = [];
        this.state = this.fusionReturnState;
        this.playSound('upgrade');
    }

    private skipFusion(): void {
        if (this.state !== 'fusion') return;
        this.fusionPromptPending = false;
        this.fusionSelection = [];
        this.state = this.fusionReturnState;
    }

    private getFusionName(): string {
        return this.fusionId ? FUSION_RECIPES[this.fusionId]?.name ?? '融合技能' : '';
    }

    private getFusionPrimarySkill(): SkillId {
        if (!this.fusionId) return 'starlight';
        return FUSION_RECIPES[this.fusionId]?.pair[0] ?? 'starlight';
    }

    private openSocial(): void {
        this.state = 'social';
        this.socialStatus = '请点击具体权限卡片，逐项申请';
        this.friendBoardVisible = false;
        if (this.friendBoardNode) this.friendBoardNode.active = false;
        this.joystickActive = false;
        this.touchId = -1;
    }

    private closeMenu(): void {
        this.friendBoardVisible = false;
        if (this.friendBoardNode) this.friendBoardNode.active = false;
        this.state = this.menuFromHome ? 'home' : 'dead';
    }

    private openLeaderboard(fromHome: boolean): void {
        this.menuFromHome = fromHome;
        this.state = 'leaderboard';
        void this.refreshOnlineLeaderboard();
    }

    private confirmPendingAction(): void {
        if (this.pendingConfirmAction === 'restart') {
            this.resetRun();
        } else if (this.pendingConfirmAction === 'home') {
            this.resetRun(false);
        } else {
            this.finishRun('active');
        }
    }

    private getPlatformName(): string {
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, unknown> | undefined;
        return platform ? '抖音平台能力已检测到，授权仅在主动操作后申请' : '当前为本地预览，平台好友接口不可用';
    }

    private getSocialCapabilityText(): string {
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, unknown> | undefined;
        if (!platform) return '降级结果：本机排行榜可用；登录和好友功能保持关闭。';
        const login = typeof platform.login === 'function';
        const profile = typeof platform.getUserInfo === 'function';
        const friends = typeof platform.getFriendCloudStorage === 'function'
            || typeof platform.getUserCloudStorage === 'function';
        return `能力检测：登录 ${login ? '可用' : '不可用'} · 资料 ${profile ? '可用' : '不可用'} · 好友 ${friends ? '可用' : '不可用'}`;
    }

    private setupOnlineServices(): void {
        try {
            this.playerId = sys.localStorage.getItem('m0.player-id.v1')
                || `player-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
            sys.localStorage.setItem('m0.player-id.v1', this.playerId);
        } catch {
            this.playerId = `player-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
        }
        resources.load('config/runtime', JsonAsset, (error, asset) => {
            if (error || !asset) {
                this.onlineStatus = 'local-only';
                return;
            }
            const config = asset.json as Partial<{
                leaderboardUrl: string;
                leaderboardPublicKey: string;
                configVersion: string;
            }>;
            this.runtimeConfigVersion = config.configVersion || 'v1.4.0';
            this.onlineClient.configure(config, this.playerId);
            this.onlineStatus = this.onlineClient.isOnlineConfigured() ? '在线服务已配置' : 'local-only';
        });
    }

    private async startOnlineRunIfPossible(): Promise<void> {
        if (!this.platformLoggedIn || !this.loginCode || !this.onlineClient.isOnlineConfigured()) {
            this.runStartTokenReady = false;
            return;
        }
        this.runStartTokenReady = await this.onlineClient.startRun();
        this.onlineStatus = this.runStartTokenReady ? '运行票据已签发' : '在线服务不可用，已回退本机';
    }

    private async submitOnlineResult(): Promise<void> {
        if (!this.runStartTokenReady || this.endReason !== 'death') return;
        const result = await this.onlineClient.submit({
            difficulty: this.difficulty,
            activeDurationMs: Math.round(this.effectiveElapsed * 1000),
            kills: this.kills,
            level: this.level,
            threatTier: this.threatTier,
            skillLevels: SKILL_ORDER.map((id) => this.skillLevels[id]),
            stardust: this.dust,
            endReason: this.endReason,
        });
        this.onlineStatus = result.status === 'accepted'
            ? result.entry?.verified ? '已上榜并验证签名' : '已上榜但签名验证失败'
            : result.error || result.status;
        if (result.entry?.verified) {
            this.onlineEntries = [result.entry, ...this.onlineEntries.filter((entry) => entry.payload.entryId !== result.entry!.payload.entryId)];
        }
    }

    private async refreshOnlineLeaderboard(): Promise<void> {
        if (!this.onlineClient.isOnlineConfigured()) {
            this.onlineStatus = 'local-only';
            return;
        }
        try {
            this.onlineStatus = '正在加载签名榜…';
            this.onlineEntries = await this.onlineClient.fetchLeaderboard(20);
            this.onlineStatus = this.onlineEntries.length > 0 ? '签名榜已加载' : '在线榜暂无成绩';
        } catch (error) {
            this.onlineStatus = `在线榜不可用：${error instanceof Error ? error.message : 'unknown'}`;
        }
    }

    private requestPlatformLogin(): void {
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, any> | undefined;
        if (!platform || typeof platform.login !== 'function') {
            this.socialStatus = '登录接口不可用，本机榜仍可正常使用';
            return;
        }
        if (this.platformLoggedIn) {
            if (typeof platform.logout === 'function') {
                platform.logout({
                    success: () => {
                        this.platformLoggedIn = false;
                        this.loginCode = '';
                        this.runStartTokenReady = false;
                        this.onlineStatus = '登录已撤销，回退本机榜';
                        this.socialStatus = '已撤销登录授权；好友缓存停止使用';
                    },
                    fail: () => { this.socialStatus = '撤销请求失败，请稍后重试'; },
                });
            } else {
                this.platformLoggedIn = false;
                this.socialStatus = '本地登录状态已清除；平台接口不支持主动退出';
            }
            return;
        }
        this.socialStatus = '正在请求登录授权…';
        platform.login({
            success: (result: any) => {
                this.platformLoggedIn = true;
                this.loginCode = typeof result?.code === 'string' ? result.code : '';
                this.socialStatus = '登录成功；未自动申请资料或好友权限';
                if (this.state === 'running') void this.startOnlineRunIfPossible();
            },
            fail: () => { this.socialStatus = '登录被拒绝或失败；本机榜继续可用'; },
        });
    }

    private requestPlatformProfile(): void {
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, any> | undefined;
        if (!platform || typeof platform.getUserInfo !== 'function') {
            this.socialStatus = '公开资料接口不可用，将以匿名玩家显示';
            return;
        }
        this.socialStatus = '正在请求昵称与头像授权…';
        platform.getUserInfo({
            success: () => { this.socialStatus = '资料授权成功；仅用于排行榜展示'; },
            fail: () => { this.socialStatus = '资料授权被拒绝；核心玩法不受影响'; },
        });
    }

    private requestFriendCapability(): void {
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, any> | undefined;
        const available = Boolean(platform && typeof platform.getOpenDataContext === 'function');
        if (!available) {
            this.socialStatus = '当前基础库不提供好友能力；已降级为本机榜';
            return;
        }
        try {
            const openDataContext = platform!.getOpenDataContext();
            const sharedCanvas = openDataContext?.canvas
                ?? (typeof platform!.getSharedCanvas === 'function' ? platform!.getSharedCanvas() : null);
            if (!sharedCanvas) {
                this.socialStatus = '开放数据画布不可用；本机榜继续可用';
                return;
            }
            sharedCanvas.width = 860;
            sharedCanvas.height = 430;
            this.ensureFriendBoard(sharedCanvas);
            openDataContext.postMessage({ type: 'friendLeaderboard' });
            this.socialStatus = '已请求好友开放数据；真实好友成绩由开放数据域读取';
        } catch {
            this.socialStatus = '好友接口不可用；已降级为本机榜';
        }
    }

    private ensureFriendBoard(sharedCanvas: HTMLCanvasElement): void {
        if (!this.friendBoardNode) {
            const node = new Node('FriendOpenDataBoard');
            node.layer = Layers.Enum.UI_2D;
            const transform = node.addComponent(UITransform);
            transform.setContentSize(860, 430);
            node.setPosition(0, -28, 0);
            const sprite = node.addComponent(Sprite);
            const texture = new Texture2D();
            const image = new ImageAsset(sharedCanvas);
            texture.image = image;
            const frame = new SpriteFrame();
            frame.texture = texture;
            sprite.spriteFrame = frame;
            this.node.addChild(node);
            this.friendBoardNode = node;
            this.friendBoardTexture = texture;
        }
        this.friendBoardVisible = true;
        this.friendBoardNode.active = true;
    }

    private spawnEnemy(kind: EnemyKind, forceElite = false, openingWave = false): void {
        if (this.enemies.length >= MAX_ENEMIES) {
            return;
        }
        const config = ENEMY_CONFIG[kind];
        const hpMultiplier = this.getEnemyHpMultiplier();
        const damageMultiplier = this.getEnemyDamageMultiplier();
        const profile = this.getDifficultyProfile();
        const elite = forceElite || kind === 'brute';
        const angle = this.random() * Math.PI * 2;
        const distance = openingWave
            ? OPENING_SPAWN_MIN + this.random() * (OPENING_SPAWN_MAX - OPENING_SPAWN_MIN)
            : 560 + this.random() * 140;
        const x = this.playerX + Math.cos(angle) * distance;
        const y = this.playerY + Math.sin(angle) * distance;
        const eliteScale = forceElite ? 1.35 : 1;
        this.enemies.push({
            x,
            y,
            hp: config.hp * hpMultiplier * eliteScale * profile.enemyHp,
            maxHp: config.hp * hpMultiplier * eliteScale * profile.enemyHp,
            radius: config.radius * (forceElite ? 1.18 : 1),
            speed: config.speed * profile.enemySpeed,
            damage: config.damage * damageMultiplier * profile.enemyDamage,
            kind,
            elite,
            boss: false,
            bossPhase: 1,
            minion: false,
            slowTimer: 0,
        });
    }

    private pickEnemyKind(): EnemyKind {
        const roll = this.random() * 100;
        const tier = this.threatTier;
        let brute = Math.min(20, Math.max(0, (tier - 2) * 5));
        let runner = Math.min(45, Math.max(10, 10 + (tier - 1) * 6));
        const cycle = this.getLateThreatCycle();
        if (cycle === 0) {
            brute = Math.max(15, brute - 5);
            runner = Math.min(60, runner + 15);
        } else if (cycle === 1) {
            brute = Math.min(30, brute + 10);
            runner = Math.max(35, runner - 10);
        } else if (cycle === 2) {
            brute = Math.max(15, brute - 5);
            runner = Math.max(30, runner - 10);
        }
        if (roll < brute) return 'brute';
        if (roll < brute + runner) return 'runner';
        return 'chaser';
    }

    private getLateThreatCycle(): number {
        if (this.effectiveElapsed < LATE_GAME_AT) return -1;
        return Math.floor((this.effectiveElapsed - LATE_GAME_AT) / 300) % 3;
    }

    private getCurrentEliteInterval(): number {
        if (this.effectiveElapsed >= LATE_GAME_AT + 300) return FINAL_ELITE_INTERVAL;
        if (this.effectiveElapsed >= LATE_GAME_AT) return LATE_GAME_ELITE_INTERVAL;
        return ELITE_INTERVAL;
    }

    private getLateGameProgress(): number {
        return this.clamp(
            (this.effectiveElapsed - LATE_GAME_PREP_START) / (LATE_GAME_AT - LATE_GAME_PREP_START),
            0,
            1,
        );
    }

    private getEnemyHpMultiplier(): number {
        const tierMultiplier = 1 + 0.12 * (this.threatTier - 1);
        return Math.min(4, tierMultiplier + this.getLateGameProgress() * 1.6);
    }

    private getEnemyDamageMultiplier(): number {
        const tierMultiplier = 1 + 0.06 * (this.threatTier - 1);
        return Math.min(2.5, tierMultiplier + this.getLateGameProgress() * 0.8);
    }

    private getThreatDisplayName(): string {
        return THREAT_NAMES[(this.threatTier - 1) % THREAT_NAMES.length];
    }

    private getBossName(): string {
        return ['花冠巨鹿', '糖霜蜂后', '月影守林人'][(this.bossRound - 1) % 3];
    }

    private updateBossCombat(dt: number): void {
        if (this.bossState !== 'active') return;
        const boss = this.enemies.find((enemy) => enemy.boss);
        if (!boss) return;
        this.bossSlamTimer -= dt;
        if (this.bossSlamTimer <= 0 && this.bossSlamTelegraph <= 0) {
            this.bossSlamTelegraph = 0.75;
        }
        if (this.bossSlamTelegraph > 0) {
            this.bossSlamTelegraph = Math.max(0, this.bossSlamTelegraph - dt);
            if (this.bossSlamTelegraph <= 0) {
                const dx = this.playerX - boss.x;
                const dy = this.playerY - boss.y;
                this.bossSlamRadius = 145;
                this.spawnImpactVfx('pulse', boss.x, boss.y, 1.45, null);
                if (dx * dx + dy * dy <= this.bossSlamRadius * this.bossSlamRadius) {
                    this.damagePlayer(18 * this.getDifficultyProfile().enemyDamage);
                }
                this.addTrauma(0.35);
                this.bossSlamTimer = 4.5;
            }
        }
    }

    private updateBossCycle(dt: number): void {
        if (this.randomEventId || this.pendingRandomEvent) return;
        if (this.bossState === 'none') {
            if (this.effectiveElapsed >= this.nextBossAt) {
                this.bossState = 'warning';
                this.bossWarningTimer = BOSS_WARNING_TIME;
                this.bossArenaX = this.playerX;
                this.bossArenaY = this.playerY;
                this.bossArenaRadius = this.getDifficultyProfile().arenaRadius;
                this.nextBossAt += BOSS_INTERVAL;
                this.playSound('select');
            }
            return;
        }
        if (this.bossState === 'warning') {
            this.bossArenaX = this.playerX;
            this.bossArenaY = this.playerY;
            this.bossWarningTimer = Math.max(0, this.bossWarningTimer - dt);
            if (this.bossWarningTimer <= 0) this.startBossEncounter();
            return;
        }
        if (this.bossState === 'chest') {
            if (this.enemies.some((enemy) => enemy.minion)) {
                this.enemies = this.enemies.filter((enemy) => !enemy.minion);
            }
            const dx = this.playerX - this.bossChestX;
            const dy = this.playerY - this.bossChestY;
            if (dx * dx + dy * dy <= 58 * 58) {
                this.chestChoices = ['fusion', 'skill', 'supply'];
                this.state = 'chest';
                this.joystickActive = false;
                this.touchId = -1;
            }
        }
    }

    private startBossEncounter(): void {
        const profile = this.getDifficultyProfile();
        this.bossState = 'active';
        this.bossArenaX = this.playerX;
        this.bossArenaY = this.playerY;
        this.bossArenaRadius = profile.arenaRadius;
        this.bossSlamTimer = 3.2;
        this.bossSlamTelegraph = 0;
        this.enemies.length = 0;
        const bossHp = 2200
            * this.getEnemyHpMultiplier()
            * profile.bossHp
            * (1 + 0.22 * (this.bossRound - 1));
        const angle = this.random() * Math.PI * 2;
        this.enemies.push({
            x: this.bossArenaX + Math.cos(angle) * this.bossArenaRadius * 0.48,
            y: this.bossArenaY + Math.sin(angle) * this.bossArenaRadius * 0.48,
            hp: bossHp,
            maxHp: bossHp,
            radius: 42,
            speed: 38 * profile.enemySpeed,
            damage: 22 * this.getEnemyDamageMultiplier() * profile.enemyDamage,
            kind: 'brute',
            elite: true,
            boss: true,
            bossPhase: 1,
            minion: false,
            slowTimer: 0,
        });
        this.spawnBossMinions(profile.bossMinions);
        this.addTrauma(0.35);
        this.startHitStop(0.05);
        this.playSound('upgrade');
    }

    private spawnBossMinions(count: number): void {
        const profile = this.getDifficultyProfile();
        for (let i = 0; i < count && this.enemies.length < MAX_ENEMIES; i++) {
            const angle = i * Math.PI * 2 / Math.max(1, count) + this.random() * 0.2;
            const distance = this.bossArenaRadius * (0.34 + this.random() * 0.28);
            const kind: EnemyKind = i % 3 === 0 ? 'runner' : 'chaser';
            const config = ENEMY_CONFIG[kind];
            const hp = config.hp * this.getEnemyHpMultiplier() * profile.enemyHp * 1.2;
            this.enemies.push({
                x: this.bossArenaX + Math.cos(angle) * distance,
                y: this.bossArenaY + Math.sin(angle) * distance,
                hp,
                maxHp: hp,
                radius: config.radius * 0.95,
                speed: config.speed * profile.enemySpeed * 0.94,
                damage: config.damage * this.getEnemyDamageMultiplier() * profile.enemyDamage,
                kind,
                elite: false,
                boss: false,
                bossPhase: 1,
                minion: true,
                slowTimer: 0,
            });
        }
    }

    private updateBossPhase(enemy: Enemy): void {
        if (!enemy.boss) return;
        const profile = this.getDifficultyProfile();
        if (profile.bossPhases <= 1) return;
        const ratio = enemy.hp / Math.max(1, enemy.maxHp);
        let desiredPhase = 1;
        if (profile.bossPhases === 2 && ratio <= 0.5) desiredPhase = 2;
        if (profile.bossPhases >= 3) {
            if (ratio <= 0.33) desiredPhase = 3;
            else if (ratio <= 0.66) desiredPhase = 2;
        }
        if (desiredPhase > enemy.bossPhase) {
            enemy.bossPhase = desiredPhase;
            this.spawnBossMinions(2 + desiredPhase);
            this.spawnImpactVfx('pulse', enemy.x, enemy.y, 1.55, null);
            this.addTrauma(0.3);
            this.startHitStop(0.04);
        }
    }

    private completeBoss(enemy: Enemy): void {
        const index = this.enemies.indexOf(enemy);
        if (index >= 0) this.enemies.splice(index, 1);
        this.kills++;
        this.dust += 18 + this.bossRound * 6;
        this.bossChestX = enemy.x;
        this.bossChestY = enemy.y;
        this.chestSource = 'boss';
        this.bossState = 'chest';
        this.chestChoices = [];
        this.addAstralCharge(15);
        this.addTrauma(0.65);
        this.startHitStop(0.1);
        this.spawnImpactVfx('pulse', enemy.x, enemy.y, 1.8, null);
        this.playSound('kill');
    }

    private chooseChestReward(index: number): void {
        if (this.state !== 'chest' || this.hp <= 0 || index < 0 || index >= this.chestChoices.length) return;
        const choice = this.chestChoices[index];
        if (choice === 'fusion') {
            if (!this.grantChestFusion()) this.applyChestSupply();
        } else if (choice === 'skill') {
            if (!this.grantChestSkillUpgrade() && !this.grantChestFusion()) this.applyChestSupply();
        } else {
            this.applyChestSupply();
        }
        this.chestChoices.length = 0;
        this.state = 'running';
        this.resumeInputLock = true;
        if (this.chestSource === 'boss') {
            this.bossRound++;
            this.bossState = 'none';
            this.nextBossAt = this.effectiveElapsed + BOSS_INTERVAL;
        } else {
            this.bossState = 'none';
        }
        this.playSound('upgrade');
    }

    private grantChestFusion(): boolean {
        const newIds = this.getEligibleNewFusionIds();
        const upgrades = this.getEligibleFusionUpgradeIds();
        if (newIds.length > 0 && (upgrades.length === 0 || this.random() < 0.6)) {
            const id = newIds[Math.floor(this.random() * newIds.length)];
            this.applyFusionChoice(`fusion-new:${id}`);
            return true;
        }
        if (upgrades.length > 0) {
            const id = upgrades[Math.floor(this.random() * upgrades.length)];
            this.applyFusionChoice(`fusion-upgrade:${id}`);
            return true;
        }
        return false;
    }

    private grantChestSkillUpgrade(): boolean {
        const candidates = this.selectedSkillIds.filter((id) => this.skillLevels[id] < MAX_SKILL_LEVEL);
        if (candidates.length === 0) return false;
        const id = this.pickRandomBaseSkill(candidates);
        this.skillLevels[id]++;
        if (id === 'vitality') {
            this.maxHp += 20;
            this.hp = Math.min(this.maxHp, this.hp + 20);
        }
        this.pulseSkillIcon(id, 0.28);
        this.spawnImpactVfx(id, this.playerX, this.playerY, 1, null);
        this.syncFullBuildState();
        return true;
    }

    private applyChestSupply(): void {
        const multiplier = this.getDifficultyProfile().rewardMultiplier;
        this.dust += Math.round(60 * multiplier);
        this.vouchers = Math.min(3, this.vouchers + Math.max(1, Math.floor(multiplier)));
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.25 * multiplier);
        this.shield = Math.min(99, this.shield + Math.round(20 * multiplier));
        this.spawnImpactVfx('vitality', this.playerX, this.playerY, 1, null);
    }

    private addAstralCharge(amount: number): void {
        if (this.effectiveElapsed < ASTRAL_EVENT_START || this.bossState === 'active' || this.randomEventId) return;
        this.astralGauge = Math.min(ASTRAL_GAUGE_MAX + 20, this.astralGauge + amount);
    }

    private updateRandomEvents(dt: number): void {
        this.astralCooldown = Math.max(0, this.astralCooldown - dt);
        for (let i = this.eventHazards.length - 1; i >= 0; i--) {
            const hazard = this.eventHazards[i];
            hazard.age += dt;
            if (hazard.age >= hazard.duration) {
                const dx = this.playerX - hazard.x;
                const dy = this.playerY - hazard.y;
                this.spawnImpactVfx('starlight', hazard.x, hazard.y, 1.35, null);
                if (dx * dx + dy * dy <= hazard.radius * hazard.radius) {
                    this.damagePlayer(hazard.damage);
                }
                this.eventHazards.splice(i, 1);
            }
        }
        if (this.pendingRandomEvent) {
            this.randomEventWarning = Math.max(0, this.randomEventWarning - dt);
            if (this.randomEventWarning <= 0) {
                this.activateRandomEvent(this.pendingRandomEvent);
            }
            return;
        }
        if (this.randomEventId) {
            this.randomEventTimer = Math.max(0, this.randomEventTimer - dt);
            this.randomEventTick -= dt;
            if (this.randomEventTick <= 0) {
                this.randomEventTick = 2;
                this.applyRandomEventTick();
            }
            if (this.randomEventTimer <= 0) this.finishRandomEvent();
            return;
        }
        if (this.bossState !== 'none' || this.astralCooldown > 0 || this.effectiveElapsed < ASTRAL_EVENT_START) return;
        this.astralGauge = Math.min(ASTRAL_GAUGE_MAX + 20, this.astralGauge + dt * 0.08);
        if (this.astralGauge < ASTRAL_GAUGE_MAX) return;
        this.astralGauge -= ASTRAL_GAUGE_MAX;
        this.astralCarry = Math.min(20, this.astralGauge);
        const event = this.pickRandomEvent();
        if (!event) return;
        this.pendingRandomEvent = event.id;
        this.randomEventWarning = 3;
        this.playSound('select');
    }

    private pickRandomEvent(): (typeof RANDOM_EVENT_DEFS)[number] | null {
        const candidates = RANDOM_EVENT_DEFS.filter((event) => this.effectiveElapsed >= event.earliest);
        if (candidates.length === 0) return null;
        const total = candidates.reduce((sum, event) => sum + event.weight, 0);
        let roll = this.random() * total;
        for (const event of candidates) {
            roll -= event.weight;
            if (roll <= 0) return event;
        }
        return candidates[candidates.length - 1];
    }

    private activateRandomEvent(id: RandomEventId): void {
        const definition = RANDOM_EVENT_DEFS.find((event) => event.id === id);
        if (!definition) return;
        this.pendingRandomEvent = null;
        this.randomEventId = id;
        this.randomEventTimer = definition.duration;
        this.randomEventDuration = definition.duration;
        this.randomEventTick = 1;
        this.playSound('upgrade');
        if (id === 'twin-hunt') {
            this.spawnEnemy('brute', true);
            this.spawnEnemy('brute', true);
        } else if (id === 'star-tide') {
            this.spawnEnemy('brute', true);
        }
    }

    private applyRandomEventTick(): void {
        const factor = this.getDifficultyProfile().rewardMultiplier;
        if (this.randomEventId === 'bounty') {
            const angle = this.random() * Math.PI * 2;
            const distance = 90 + this.random() * 170;
            this.spawnXpGem(this.playerX + Math.cos(angle) * distance, this.playerY + Math.sin(angle) * distance, 1);
        } else if (this.randomEventId === 'frost-storm') {
            this.spawnImpactVfx('frost', this.playerX, this.playerY, 1.4, null);
        } else if (this.randomEventId === 'meteor-rain') {
            const angle = this.random() * Math.PI * 2;
            const distance = 80 + this.random() * 130;
            const x = this.playerX + Math.cos(angle) * distance;
            const y = this.playerY + Math.sin(angle) * distance;
            this.eventHazards.push({
                x,
                y,
                age: 0,
                duration: 0.9,
                radius: 72,
                damage: 7 * factor,
            });
        } else if (this.randomEventId === 'star-tide') {
            this.spawnEnemy('runner');
            this.spawnImpactVfx('orbit', this.playerX, this.playerY, 1.15, null);
        }
    }

    private finishRandomEvent(): void {
        const wasStarTide = this.randomEventId === 'star-tide';
        this.randomEventId = null;
        this.randomEventTimer = 0;
        this.randomEventDuration = 0;
        this.randomEventTick = 0;
        this.astralCooldown = ASTRAL_EVENT_COOLDOWN;
        this.astralGauge = Math.min(20, this.astralCarry);
        this.astralCarry = 0;
        if (wasStarTide) {
            this.eventHazards.length = 0;
            this.chestSource = 'star-tide';
            this.chestChoices = ['fusion', 'skill', 'supply'];
            this.state = 'chest';
            this.joystickActive = false;
            this.touchId = -1;
        }
    }

    private damageEnemyAt(index: number, amount: number): void {
        const enemy = this.enemies[index];
        if (!enemy) return;
        if (this.hitSoundCooldown <= 0) {
            this.playSound('hit');
            this.hitSoundCooldown = 0.08;
        }
        enemy.hp -= amount;
        if (enemy.hp > 0) {
            if (enemy.boss) this.updateBossPhase(enemy);
            return;
        }
        if (enemy.boss) {
            this.completeBoss(enemy);
            return;
        }
        const config = ENEMY_CONFIG[enemy.kind];
        this.kills++;
        this.dust += enemy.elite ? 5 : config.dust;
        this.addAstralCharge(enemy.elite ? 4 : 0.18);
        const xpMultiplier = 1 + 0.18 * (this.threatTier - 1);
        this.spawnXpGem(enemy.x, enemy.y, Math.max(1, Math.ceil(config.xp * xpMultiplier)));
        this.enemies.splice(index, 1);
        if (enemy.elite) {
            this.addTrauma(0.3);
            this.startHitStop(0.04);
            this.spawnImpactVfx('pulse', enemy.x, enemy.y, 1.35);
        }
        this.playSound('kill');
    }

    private spawnXpGem(x: number, y: number, value: number): void {
        if (this.randomEventId === 'bounty') value = Math.ceil(value * 1.5);
        else if (this.randomEventId === 'star-tide') value = Math.ceil(value * 1.3);
        if (this.xpGems.length >= 80) {
            const first = this.xpGems.shift();
            const second = this.xpGems.shift();
            const merged = value + (first?.value ?? 0) + (second?.value ?? 0);
            this.xpGems.push({ x, y, value: merged, magnetized: false });
            return;
        }
        this.xpGems.push({ x, y, value, magnetized: false });
    }

    private findNearestEnemy(): Enemy | null {
        let nearest: Enemy | null = null;
        let nearestSq = ATTACK_RANGE * ATTACK_RANGE;
        for (const enemy of this.enemies) {
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            const distSq = dx * dx + dy * dy;
            if (distSq < nearestSq) {
                nearestSq = distSq;
                nearest = enemy;
            }
        }
        return nearest;
    }

    private updateAdvancedSkills(dt: number): void {
        const level = this.skillLevels;

        if (level.moonblade > 0 && this.advancedTimers.moonblade <= 0) {
            const target = this.findNearestEnemyWithin(420);
            if (target) {
                const targetIndex = this.enemies.indexOf(target);
                const fusionId: FusionId | null = null;
                this.spawnAttackVfx('moonblade', this.playerX, this.playerY, target.x, target.y, 1.1, fusionId, 0.55);
                this.spawnImpactVfx('moonblade', target.x, target.y, 1, fusionId);
                this.spawnImpactVfx('moonblade', this.playerX, this.playerY, 0.5, fusionId);
                if (targetIndex >= 0) {
                    this.damageEnemyAt(targetIndex, 28 + level.moonblade * 12);
                }
                this.pulseSkillIcon('moonblade', 0.1);
            }
            this.advancedTimers.moonblade = Math.max(1.1, 2 - level.moonblade * 0.12);
        }

        if (level.thunder > 0 && this.advancedTimers.thunder <= 0) {
            const targets = this.enemies
                .filter((enemy) => {
                    const dx = enemy.x - this.playerX;
                    const dy = enemy.y - this.playerY;
                    return dx * dx + dy * dy <= 330 * 330;
                })
                .sort((a, b) => Math.hypot(a.x - this.playerX, a.y - this.playerY) - Math.hypot(b.x - this.playerX, b.y - this.playerY))
                .slice(0, Math.min(5, 1 + level.thunder));
            const fusionId: FusionId | null = null;
            let chainX = this.playerX;
            let chainY = this.playerY;
            for (const target of targets) {
                this.spawnAttackVfx('thunder', chainX, chainY, target.x, target.y, 0.95, fusionId, 0.42);
                this.spawnImpactVfx('thunder', target.x, target.y, 0.85, fusionId);
                const index = this.enemies.indexOf(target);
                if (index >= 0) {
                    this.damageEnemyAt(index, 20 + level.thunder * 7);
                }
                chainX = target.x;
                chainY = target.y;
            }
            if (targets.length > 0) this.pulseSkillIcon('thunder', 0.12);
            this.advancedTimers.thunder = Math.max(1.7, 2.9 - level.thunder * 0.16);
        }

        if (level.lantern > 0) {
            if (this.lanternLife <= 0) {
                if (this.advancedTimers.lantern <= 0) {
                    const fusionId: FusionId | null = null;
                    this.lanternX = this.playerX;
                    this.lanternY = this.playerY;
                    this.lanternLife = Math.min(7, 4 + level.lantern * 0.45);
                    this.lanternFireTimer = 0.15;
                    this.advancedTimers.lantern = 12;
                    this.spawnImpactVfx('lantern', this.lanternX, this.lanternY, 1, fusionId);
                }
            } else {
                this.lanternLife = Math.max(0, this.lanternLife - dt);
                this.lanternFireTimer -= dt;
                if (this.lanternFireTimer <= 0) {
                    const targets = this.enemies
                        .filter((enemy) => {
                            const dx = enemy.x - this.lanternX;
                            const dy = enemy.y - this.lanternY;
                            return dx * dx + dy * dy <= 330 * 330;
                        })
                        .sort((a, b) => Math.hypot(a.x - this.lanternX, a.y - this.lanternY) - Math.hypot(b.x - this.lanternX, b.y - this.lanternY));
                    const target = targets[0];
                    if (target) {
                        const fusionId: FusionId | null = null;
                        this.spawnAttackVfx('lantern', this.lanternX, this.lanternY, target.x, target.y, 0.9, fusionId, 0.42);
                        this.spawnImpactVfx('lantern', target.x, target.y, 0.7, fusionId);
                        const index = this.enemies.indexOf(target);
                        if (index >= 0) this.damageEnemyAt(index, 14 + level.lantern * 6);
                    }
                    this.lanternFireTimer = Math.max(0.45, 0.9 - level.lantern * 0.05);
                }
            }
        }

        if (level.frost > 0 && this.advancedTimers.frost <= 0) {
            const radius = 150 + level.frost * 10;
            const fusionId: FusionId | null = null;
            let visualHits = 0;
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const enemy = this.enemies[i];
                const dx = enemy.x - this.playerX;
                const dy = enemy.y - this.playerY;
                if (dx * dx + dy * dy <= (radius + enemy.radius) ** 2) {
                    enemy.slowTimer = Math.max(enemy.slowTimer, 1.2 + level.frost * 0.08);
                    this.damageEnemyAt(i, 8 + level.frost * 6);
                    if (fusionId && visualHits < 6) {
                        this.spawnImpactVfx('frost', enemy.x, enemy.y, 0.55, fusionId);
                        visualHits++;
                    }
                }
            }
            this.spawnAttackVfx('frost', this.playerX, this.playerY, this.playerX, this.playerY, radius / 120, fusionId, 0.55);
            this.spawnImpactVfx('frost', this.playerX, this.playerY, radius / 120, fusionId);
            this.pulseSkillIcon('frost', 0.15);
            this.advancedTimers.frost = Math.max(3.4, 5.2 - level.frost * 0.25);
        }

        if (level.fountain > 0 && this.advancedTimers.fountain <= 0) {
            const radius = 170 + level.fountain * 10;
            const fusionId: FusionId | null = null;
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const enemy = this.enemies[i];
                const dx = enemy.x - this.playerX;
                const dy = enemy.y - this.playerY;
                if (dx * dx + dy * dy <= (radius + enemy.radius) ** 2) {
                    this.damageEnemyAt(i, 10 + level.fountain * 5);
                }
            }
            this.spawnAttackVfx('fountain', this.playerX, this.playerY, this.playerX, this.playerY, radius / 130, fusionId, 0.66);
            this.spawnImpactVfx('fountain', this.playerX, this.playerY, radius / 130, fusionId);
            this.pulseSkillIcon('fountain', 0.14);
            this.advancedTimers.fountain = Math.max(2.4, 4.2 - level.fountain * 0.22);
        }

        if (level.bubble > 0 && this.advancedTimers.bubble <= 0) {
            const gain = 8 + level.bubble * 4;
            const fusionId: FusionId | null = null;
            this.shield = Math.min(99, this.shield + gain);
            this.spawnAttackVfx('bubble', this.playerX, this.playerY, this.playerX, this.playerY, 1, fusionId, 0.45);
            this.spawnImpactVfx('bubble', this.playerX, this.playerY, 0.9, fusionId);
            this.pulseSkillIcon('bubble', 0.14);
            this.advancedTimers.bubble = Math.max(5, 8.5 - level.bubble * 0.5);
        }
    }

    private updateFusionSkills(dt: number): void {
        const activeVisualSkills: SkillId[] = [
            'starlight',
            'orbit',
            'pulse',
            'moonblade',
            'thunder',
            'lantern',
            'frost',
            'fountain',
            'bubble',
        ];
        for (const fusion of this.fusionSlots) {
            const timer = (this.fusionTimers[fusion.id] ?? 0) - dt;
            if (timer > 0) {
                this.fusionTimers[fusion.id] = timer;
                continue;
            }
            const recipe = FUSION_RECIPES[fusion.id];
            if (!recipe) {
                this.fusionTimers[fusion.id] = 0;
                continue;
            }
            const visualSkill = recipe.pair.find((id) => activeVisualSkills.indexOf(id) >= 0) ?? 'starlight';
            const radial = visualSkill === 'orbit'
                || visualSkill === 'pulse'
                || visualSkill === 'frost'
                || visualSkill === 'fountain'
                || visualSkill === 'bubble';
            const target = this.findNearestEnemyWithin(560);
            if (!target) {
                this.fusionTimers[fusion.id] = 0.25;
                continue;
            }
            const damage = 96 + fusion.level * 32;
            const radius = 130 + fusion.level * 18;
            if (radial) {
                this.spawnAttackVfx(
                    visualSkill,
                    this.playerX,
                    this.playerY,
                    this.playerX,
                    this.playerY,
                    radius / 140,
                    fusion.id,
                    0.52,
                );
                for (let i = this.enemies.length - 1; i >= 0; i--) {
                    const enemy = this.enemies[i];
                    if (!enemy) continue;
                    const dx = enemy.x - this.playerX;
                    const dy = enemy.y - this.playerY;
                    if (dx * dx + dy * dy <= (radius + enemy.radius) ** 2) {
                        this.damageEnemyAt(i, damage);
                    }
                }
            } else {
                this.spawnAttackVfx(
                    visualSkill,
                    this.playerX,
                    this.playerY,
                    target.x,
                    target.y,
                    1.15 + fusion.level * 0.12,
                    fusion.id,
                    0.5,
                );
                const targetIndex = this.enemies.indexOf(target);
                if (targetIndex >= 0) this.damageEnemyAt(targetIndex, damage);
                for (let i = this.enemies.length - 1; i >= 0; i--) {
                    const enemy = this.enemies[i];
                    if (!enemy) continue;
                    if (enemy === target) continue;
                    const dx = enemy.x - target.x;
                    const dy = enemy.y - target.y;
                    if (dx * dx + dy * dy <= 90 * 90) {
                        this.damageEnemyAt(i, damage * 0.45);
                    }
                }
            }
            this.spawnImpactVfx(visualSkill, target.x, target.y, 1.18 + fusion.level * 0.08, fusion.id);
            this.pulseSkillIcon(recipe.pair[0], 0.14);
            this.pulseSkillIcon(recipe.pair[1], 0.14);
            if (recipe.pair.indexOf('vitality') >= 0) {
                this.hp = Math.min(this.maxHp, this.hp + 2 + fusion.level * 2);
            }
            if (recipe.pair.indexOf('magnet') >= 0) {
                for (const gem of this.xpGems) gem.magnetized = true;
            }
            this.fusionTimers[fusion.id] = Math.max(2.2, 4.2 - fusion.level * 0.45);
        }
    }

    private findNearestEnemyWithin(range: number): Enemy | null {
        let nearest: Enemy | null = null;
        let nearestSq = range * range;
        for (const enemy of this.enemies) {
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            const distSq = dx * dx + dy * dy;
            if (distSq < nearestSq) {
                nearest = enemy;
                nearestSq = distSq;
            }
        }
        return nearest;
    }

    private damagePlayer(amount: number): void {
        if (this.invulnerability > 0 || this.state !== 'running') return;
        let remaining = amount;
        if (this.shield > 0) {
            const absorbed = Math.min(this.shield, remaining);
            this.shield -= absorbed;
            remaining -= absorbed;
            if (absorbed > 0) this.spawnImpactVfx('bubble', this.playerX, this.playerY, 0.72, null);
        }
        this.hp = Math.max(0, this.hp - remaining);
        this.invulnerability = INVULNERABILITY_TIME;
        this.playerHitFlash = 0.18;
        this.addTrauma(0.5);
        this.startHitStop(0.04);
        this.playSound('hurt');
        if (this.hp <= 0) this.finishRun('death');
    }

    private finishRun(reason: 'death' | 'active'): void {
        this.endReason = reason;
        this.recordBestResult();
        void this.submitOnlineResult();
        this.state = 'dead';
        this.resultInputLock = 0.5;
        this.joystickActive = false;
        this.touchId = -1;
        this.moveX = 0;
        this.moveY = 0;
    }

    private getRunElapsed(): number {
        return this.effectiveElapsed;
    }

    private loadBestRecord(): void {
        const key = this.getBestRecordKey();
        try {
            const raw = sys.localStorage.getItem(key)
                || (this.difficulty === 'simple' ? sys.localStorage.getItem(BEST_RECORD_KEY) : null);
            if (!raw) return;
            const parsed = JSON.parse(raw) as Partial<BestRecord>;
            this.bestRecord = {
                time: Math.max(0, Number(parsed.time) || 0),
                kills: Math.max(0, Math.floor(Number(parsed.kills) || 0)),
                level: Math.max(1, Math.floor(Number(parsed.level) || 1)),
                threat: Math.max(1, Math.floor(Number(parsed.threat) || 1)),
                endReason: parsed.endReason === 'active' ? 'active' : 'death',
            };
        } catch (error) {
            console.warn('[V12] best record load failed', error);
            this.bestRecord = { time: 0, kills: 0, level: 1, threat: 1, endReason: 'death' };
        }
        try {
            this.soundEnabled = sys.localStorage.getItem(SOUND_KEY) !== '0';
            this.reduceFlash = sys.localStorage.getItem(REDUCE_FLASH_KEY) === '1';
            this.reduceCameraMotion = sys.localStorage.getItem(REDUCE_CAMERA_MOTION_KEY) === '1';
        } catch {
            this.soundEnabled = true;
            this.reduceFlash = false;
            this.reduceCameraMotion = false;
        }
        this.loadLocalLeaderboard();
    }

    private getBestRecordKey(): string {
        return `${BEST_RECORD_KEY}.${this.difficulty}`;
    }

    private recordBestResult(): void {
        const elapsed = this.getRunElapsed();
        const isBetter = elapsed > this.bestRecord.time
            || (elapsed === this.bestRecord.time && this.kills > this.bestRecord.kills)
            || (elapsed === this.bestRecord.time && this.kills === this.bestRecord.kills && this.level > this.bestRecord.level);
        if (isBetter) {
            this.newBestRecord = true;
            this.bestRecord = {
                time: elapsed,
                kills: this.kills,
                level: this.level,
                threat: this.threatTier,
                endReason: this.endReason,
            };
            try {
                sys.localStorage.setItem(this.getBestRecordKey(), JSON.stringify(this.bestRecord));
            } catch (error) {
                console.warn('[V12] best record save failed', error);
            }
            this.publishFriendScore();
        }
        this.localLeaderboard.push({ ...this.bestRecord, timestamp: Date.now() });
        this.localLeaderboard.sort((a, b) => b.time - a.time || b.kills - a.kills || b.level - a.level);
        this.localLeaderboard = this.localLeaderboard.slice(0, 10);
        try {
            sys.localStorage.setItem(this.getLeaderboardKey(), JSON.stringify(this.localLeaderboard));
        } catch (error) {
            console.warn('[V12] leaderboard save failed', error);
        }
    }

    private loadLocalLeaderboard(): void {
        try {
            const raw = sys.localStorage.getItem(this.getLeaderboardKey())
                || (this.difficulty === 'simple' ? sys.localStorage.getItem(LEADERBOARD_KEY) : null);
            const parsed = raw ? JSON.parse(raw) as LeaderboardEntry[] : [];
            this.localLeaderboard = Array.isArray(parsed) ? parsed.slice(0, 10) : [];
        } catch (error) {
            console.warn('[V12] leaderboard load failed', error);
            this.localLeaderboard = [];
        }
    }

    private getLeaderboardKey(): string {
        return `${LEADERBOARD_KEY}.${this.difficulty}`;
    }

    private publishFriendScore(): void {
        if (!this.platformLoggedIn) return;
        const platform = (globalThis as unknown as Record<string, unknown>).tt as Record<string, any> | undefined;
        if (!platform || typeof platform.setUserCloudStorage !== 'function') return;
        try {
            platform.setUserCloudStorage({
                KVDataList: [{
                    key: 'best',
                    value: JSON.stringify({
                        difficulty: this.difficulty,
                        time: this.bestRecord.time,
                        kills: this.bestRecord.kills,
                        level: this.bestRecord.level,
                        threat: this.bestRecord.threat,
                    }),
                }],
                fail: () => { this.socialStatus = '好友成绩同步失败，本机记录保留'; },
            });
        } catch {
            this.socialStatus = '好友成绩同步不可用，本机记录保留';
        }
    }

    private loadTutorialState(): void {
        try {
            this.tutorialStep = Math.max(0, Math.min(5, Number(sys.localStorage.getItem(TUTORIAL_KEY)) || 0));
        } catch {
            this.tutorialStep = 0;
        }
    }

    private setTutorialStep(step: number): void {
        this.tutorialStep = Math.max(this.tutorialStep, Math.min(5, step));
        try {
            sys.localStorage.setItem(TUTORIAL_KEY, String(this.tutorialStep));
        } catch {
            // Local tutorial state is optional.
        }
    }

    private getTutorialText(): string {
        if (this.tutorialStep <= 0) return '拖动画面移动 · 攻击自动进行';
        if (this.tutorialStep === 1) return '靠近黄色经验球，经验会自动吸附';
        if (this.tutorialStep === 2) return `选择技能构筑·本局最多 ${MAX_SELECTED_BASE_SKILLS} 项`;
        if (this.tutorialStep === 3) return '两项匹配配方达到 Lv6 可融合，融合会消耗两项基础技能';
        if (this.tutorialStep === 4) return 'Boss 围猎时只能挑战 Boss 与小怪，宝箱提供三选一';
        return '星象仪充满会触发随机事件 · 15 分钟不再强制星潮';
    }

    private getStarlightDamage(): number {
        const level = Math.max(1, this.skillLevels.starlight);
        const levelMod = Math.pow(1.2, level - 1);
        return PROJECTILE_DAMAGE * levelMod
            * (1 + this.activeBuffs.damagePct + this.tempDamagePct);
    }

    private getStarlightCooldown(): number {
        const level = Math.max(1, this.skillLevels.starlight);
        return Math.max(0.18, ATTACK_COOLDOWN * Math.pow(0.9, level - 1));
    }

    private draw(): void {
        const g = this.g;
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        g.clear();
        this.syncArtBackground();
        const hasArt = Boolean(this.artBackgroundSprite.spriteFrame);

        if (this.state === 'home') {
            if (!hasArt) this.drawFallbackBackground(g);
            this.drawHome(g);
            this.updateLabels();
            return;
        }

        const homeMenu = this.menuFromHome && (this.state === 'leaderboard' || this.state === 'social');
        if (!hasArt) this.drawFallbackBackground(g);
        if (homeMenu) {
            this.drawOverlay(g);
            this.updateLabels();
            return;
        }

        if (this.state === 'running') {
            this.drawBossArena(g);
            this.drawXpGems(g);
            this.drawEnemies(g);
            this.drawBossChest(g);
            this.drawAttackVfx(g);
            this.drawImpactVfx(g);
            this.drawProjectiles(g);
            this.drawPlayer(g);
            this.drawFusionBurst(g);
            this.drawPlayerHitFeedback(g);
            this.drawCombatHud(g);
            this.drawBossHud(g);
            this.drawRandomEventHud(g);
        }
        this.drawOverlay(g);
        this.updateLabels();
    }

    private drawFallbackBackground(g: Graphics): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        g.fillColor = C.bg;
        g.rect(-halfW, -halfH, this.width, this.height);
        g.fill();
        const fieldIndex = (this.threatTier - 1) % 3;
        g.fillColor = fieldIndex === 0 ? C.field0 : fieldIndex === 1 ? C.field1 : C.field2;
        g.rect(-halfW + 12, -halfH + 12, this.width - 24, this.height - 24);
        g.fill();
        g.strokeColor = C.fieldLine;
        g.lineWidth = 1;
        const gridOffsetX = ((-this.cameraX % 80) + 80) % 80;
        const gridOffsetY = ((-this.cameraY % 80) + 80) % 80;
        for (let x = -halfW + gridOffsetX; x < halfW; x += 80) {
            g.moveTo(x, -halfH + 12);
            g.lineTo(x, halfH - 12);
        }
        for (let y = -halfH + gridOffsetY; y < halfH; y += 80) {
            g.moveTo(-halfW + 12, y);
            g.lineTo(halfW - 12, y);
        }
        g.stroke();
    }

    private drawHome(g: Graphics): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        const panelX = -halfW + 34;
        const panelY = -halfH + 42;
        const panelW = 600;
        const panelH = this.height - 84;
        this.drawSoftPanel(
            g,
            panelX,
            panelY,
            panelW,
            panelH,
            34,
            new Color(31, 13, 39, 174),
            new Color(255, 216, 235, 70),
            104,
        );
        g.fillColor = new Color(255, 229, 241, 22);
        g.roundRect(panelX + 18, panelY + panelH - 205, panelW - 36, 188, 28);
        g.fill();
        g.fillColor = new Color(255, 220, 150, 125);
        g.roundRect(panelX + 28, panelY + panelH - 13, panelW - 56, 2, 1);
        g.fill();

        this.drawSoftPanel(
            g,
            -515,
            -36,
            540,
            103,
            24,
            new Color(23, 12, 33, 182),
            new Color(255, 224, 238, 48),
            56,
        );

        const startX = -245;
        const startY = -88;
        const startW = Math.min(400, this.width * 0.39);
        const startH = 68;
        g.fillColor = new Color(22, 8, 28, 92);
        g.roundRect(startX - startW * 0.5 + 5, startY - startH * 0.5 - 10, startW, startH, 26);
        g.fill();
        g.fillColor = C.button;
        g.roundRect(startX - startW * 0.5, startY - startH * 0.5, startW, startH, 26);
        g.fill();
        g.strokeColor = new Color(255, 244, 248, 235);
        g.lineWidth = 2;
        g.roundRect(startX - startW * 0.5, startY - startH * 0.5, startW, startH, 26);
        g.stroke();

        for (const x of [-445, -225]) {
            this.drawSoftPanel(
                g,
                x,
                -226,
                190,
                46,
                16,
                new Color(37, 18, 45, 224),
                new Color(255, 220, 236, 62),
                46,
            );
        }
    }

    private homeStartHit(x: number, y: number): boolean {
        const buttonWidth = Math.min(400, this.width * 0.39);
        return this.inside(x, y, -245 - buttonWidth * 0.5, -122, buttonWidth, 68);
    }

    private openDifficultySelection(): void {
        if (this.state !== 'home') this.resetRun(false);
        this.state = 'difficulty';
        this.screenInputLock = 0.35;
        this.joystickActive = false;
        this.touchId = -1;
        this.moveX = 0;
        this.moveY = 0;
    }

    private confirmDifficulty(profile: DifficultyProfile): void {
        this.difficulty = profile.id;
        try {
            sys.localStorage.setItem(DIFFICULTY_KEY, this.difficulty);
        } catch {
            // Difficulty preference is optional.
        }
        this.loadBestRecord();
        this.resetRun();
    }

    private loadDifficultyPreference(): void {
        try {
            const stored = sys.localStorage.getItem(DIFFICULTY_KEY);
            if (stored === 'simple' || stored === 'hard' || stored === 'hell') {
                this.difficulty = stored;
            }
        } catch {
            this.difficulty = 'simple';
        }
    }

    private getDifficultyProfile(): DifficultyProfile {
        return DIFFICULTY_PROFILES[this.difficulty];
    }

    private drawPlayer(g: Graphics): void {
        const px = this.getCameraScreenX(this.playerX);
        const moving = Math.abs(this.moveX) + Math.abs(this.moveY) > 0.08;
        const bob = moving ? Math.sin(this.elapsedTotal * 11) * 2 : Math.sin(this.elapsedTotal * 3) * 0.8;
        const py = this.getCameraScreenY(this.playerY) + bob;
        const blink = this.invulnerability > 0 && Math.floor(this.invulnerability * 20) % 2 === 0;

        if (this.skillLevels.swift > 0 && moving) {
            const length = Math.max(0.001, Math.hypot(this.moveX, this.moveY));
            const nx = this.moveX / length;
            const ny = this.moveY / length;
            const swiftLevel = this.skillLevels.swift;
            const offsets = swiftLevel >= 5 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
            g.strokeColor = new Color(255, 196, 140, 110);
            g.lineWidth = 3;
            for (const offset of offsets) {
                const offX = -ny * offset * 9;
                const offY = nx * offset * 9;
                g.moveTo(px - nx * 22 + offX, py - ny * 22 + offY);
                g.lineTo(px - nx * 40 + offX, py - ny * 40 + offY);
            }
            g.stroke();
        }

        g.fillColor = new Color(40, 12, 36, 96);
        g.circle(px, py - 25, 17);
        g.fill();

        if (!blink) {
            g.fillColor = new Color(218, 71, 121, 255);
            g.moveTo(px - 18, py - 16);
            g.lineTo(px - 13, py - 31);
            g.lineTo(px + 14, py - 31);
            g.lineTo(px + 18, py - 16);
            g.lineTo(px, py - 5);
            g.close();
            g.fill();
            g.strokeColor = C.outline;
            g.lineWidth = 2;
            g.stroke();

            g.fillColor = new Color(255, 237, 232, 255);
            g.roundRect(px - 12, py - 21, 24, 28, 9);
            g.fill();
            g.strokeColor = C.outline;
            g.lineWidth = 2;
            g.roundRect(px - 12, py - 21, 24, 28, 9);
            g.stroke();

            g.fillColor = C.player;
            g.circle(px, py + 8, 16);
            g.fill();
            g.strokeColor = C.outline;
            g.lineWidth = 2;
            g.circle(px, py + 8, 16);
            g.stroke();

            g.fillColor = C.face;
            g.circle(px, py + 7, 11);
            g.fill();
            g.fillColor = C.hair;
            g.roundRect(px - 12, py + 12, 24, 6, 4);
            g.fill();
            g.fillColor = C.outline;
            g.circle(px - 4, py + 7, 1.4);
            g.circle(px + 4, py + 7, 1.4);
            g.fill();
            g.strokeColor = C.outline;
            g.lineWidth = 1.4;
            g.moveTo(px - 3, py + 2);
            g.lineTo(px, py + 1);
            g.lineTo(px + 3, py + 2);
            g.stroke();

            g.fillColor = C.orbit;
            g.roundRect(px - 13, py - 2, 26, 8, 3);
            g.fill();

            g.fillColor = new Color(255, 245, 192, 255);
            g.circle(px + 18, py - 6, 4);
            g.fill();
            g.strokeColor = new Color(244, 179, 91, 255);
            g.lineWidth = 1;
            g.circle(px + 18, py - 6, 4);
            g.stroke();
        }
        if (this.shield > 0) {
            g.strokeColor = new Color(255, 210, 232, 220);
            g.lineWidth = 4;
            g.circle(px, py + 2, PLAYER_RADIUS + 15);
            g.stroke();
        }
        if (this.skillLevels.vitality > 0) {
            g.fillColor = new Color(255, 109, 157, 170);
            g.circle(px - 4, py + 34, 4);
            g.circle(px + 4, py + 34, 4);
            g.moveTo(px - 8, py + 36);
            g.lineTo(px, py + 28);
            g.lineTo(px + 8, py + 36);
            g.lineTo(px, py + 45);
            g.close();
            g.fill();
        }
        if (this.fusionSlots.length > 0) {
            const primarySlot = this.fusionSlots[Math.floor(this.elapsedTotal / 3) % this.fusionSlots.length];
            this.drawFusionAura(g, px, py, primarySlot.id, 0);
        }
        const orbitLevel = this.skillLevels.orbit;
        if (orbitLevel > 0) {
            const count = Math.min(6, orbitLevel);
            const radius = 90;
            g.strokeColor = new Color(167, 240, 189, 78);
            g.lineWidth = 1.5;
            g.circle(px, py, radius);
            g.stroke();
            for (let i = 0; i < count; i++) {
                const angle = this.orbitAngle + i * Math.PI * 2 / count;
                const sx = px + Math.cos(angle) * radius;
                const sy = py + Math.sin(angle) * radius;
                g.strokeColor = new Color(167, 240, 189, 105);
                g.lineWidth = 2;
                g.moveTo(sx - Math.cos(angle - Math.PI * 0.5) * 13, sy - Math.sin(angle - Math.PI * 0.5) * 13);
                g.lineTo(sx, sy);
                g.stroke();
                g.fillColor = new Color(128, 239, 227, 42);
                g.circle(sx, sy, 14);
                g.fill();
                g.fillColor = C.orbit;
                g.circle(sx, sy, 9);
                g.fill();
                this.drawStarGlyph(g, sx, sy, 6, new Color(255, 245, 196, 255), 205, 4, angle);
            }
        }
        if (this.pulseFlash > 0 && this.pulseRadius > 0) {
            this.drawPulseBurst(g, px, py);
        }
        if (this.lanternLife > 0) {
            const lx = this.getCameraScreenX(this.lanternX);
            const ly = this.getCameraScreenY(this.lanternY);
            const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * 7);
            g.fillColor = new Color(255, 196, 107, 190);
            g.roundRect(lx - 7, ly - 10, 14, 20, 5);
            g.fill();
            g.strokeColor = new Color(255, 244, 210, 170);
            g.lineWidth = 2;
            g.circle(lx, ly, 10 + pulse * 3);
            g.stroke();
            this.drawBaseSkillSigil(g, 'lantern', lx, ly, 8, new Color(255, 217, 120, 255), 210);
        }
        if (this.skillLevels.frost > 0) {
            g.strokeColor = new Color(167, 232, 255, 42 + this.skillLevels.frost * 4);
            g.lineWidth = 1.5;
            g.circle(px, py, 26 + this.skillLevels.frost * 2);
            g.stroke();
        }
        if (this.skillLevels.bubble > 0 && this.shield > 0) {
            g.strokeColor = new Color(255, 185, 223, 120);
            g.lineWidth = 2;
            g.circle(px, py + 2, PLAYER_RADIUS + 12 + Math.sin(this.elapsedTotal * 3) * 2);
            g.stroke();
        }
    }

    private drawPulseBurst(g: Graphics, px: number, py: number): void {
        const alpha = Math.floor(255 * this.pulseFlash / 0.25 * (this.reduceFlash ? 0.66 : 1));
        const radius = this.pulseRadius;
        const moveAngle = Math.atan2(this.moveY, this.moveX);
        const moving = Math.hypot(this.moveX, this.moveY) > 0.08;
        const fusionId: FusionId | null = null;
        const basePulse = new Color(255, 143, 185, 255);
        const gold = C.gold;

        if (fusionId === 'pulse-swift') {
            this.drawArcLine(g, px, py, radius, radius * 0.62, moveAngle - Math.PI * 0.9, moveAngle + Math.PI * 0.9, basePulse, alpha * 0.86, 4);
            this.drawArcLine(g, px, py, radius * 0.72, radius * 0.5, moveAngle - Math.PI * 0.8, moveAngle + Math.PI * 0.8, gold, alpha * 0.54, 2);
            this.drawTrailWing(g, px, py, Math.cos(moveAngle), Math.sin(moveAngle), radius * 0.55, new Color(255, 184, 126, 255), alpha * 0.8, 3);
        } else if (fusionId === 'magnet-pulse') {
            g.strokeColor = new Color(basePulse.r, basePulse.g, basePulse.b, alpha);
            g.lineWidth = 4;
            g.circle(px, py, radius);
            g.stroke();
            g.strokeColor = new Color(158, 184, 255, Math.floor(alpha * 0.72));
            g.lineWidth = 2;
            g.circle(px, py, radius * 0.78);
            g.stroke();
            this.drawMagnetGlyph(g, px, py, 18, new Color(158, 184, 255, 255), alpha, 0);
            for (let i = 0; i < 6; i++) {
                const angle = i * Math.PI * 2 / 6 + this.elapsedTotal;
                const sx = px + Math.cos(angle) * radius * 0.55;
                const sy = py + Math.sin(angle) * radius * 0.42;
                this.drawCurvedTether(g, sx, sy, px, py, 7, new Color(158, 184, 255, 255), alpha * 0.5, 1.3);
            }
        } else if (fusionId === 'pulse-vitality') {
            for (let i = 0; i < 5; i++) {
                const angle = this.elapsedTotal * 0.9 + i * Math.PI * 2 / 5;
                this.drawPetalGlyph(g, px, py, radius * 0.9, angle, basePulse, alpha * 0.55);
            }
            g.strokeColor = new Color(255, 184, 126, alpha * 0.74);
            g.lineWidth = 3;
            g.circle(px, py, radius * 0.74);
            g.stroke();
            this.drawHeartGlyph(g, px, py, 15, C.vitality, alpha);
        } else if (fusionId === 'orbit-pulse') {
            g.strokeColor = new Color(167, 240, 189, alpha * 0.75);
            g.lineWidth = 4;
            g.circle(px, py, radius);
            g.stroke();
            g.strokeColor = new Color(basePulse.r, basePulse.g, basePulse.b, alpha * 0.62);
            g.lineWidth = 2;
            g.circle(px, py, radius * 0.8);
            g.stroke();
            for (let i = 0; i < 5; i++) {
                const angle = this.elapsedTotal * 1.2 + i * Math.PI * 2 / 5;
                this.drawPetalGlyph(g, px + Math.cos(angle) * radius * 0.9, py + Math.sin(angle) * radius * 0.9, 13, angle, basePulse, alpha * 0.9);
            }
        } else if (fusionId === 'pulse-starlight') {
            g.strokeColor = new Color(basePulse.r, basePulse.g, basePulse.b, alpha);
            g.lineWidth = 4;
            g.circle(px, py, radius);
            g.stroke();
            g.strokeColor = new Color(102, 232, 222, alpha * 0.65);
            g.lineWidth = 2;
            g.circle(px, py, radius * 0.68);
            g.stroke();
            this.drawStarGlyph(g, px, py, 18, gold, alpha, 6, this.elapsedTotal * 2);
        } else {
            g.fillColor = new Color(basePulse.r, basePulse.g, basePulse.b, Math.floor(alpha * 0.07));
            g.circle(px, py, radius);
            g.fill();
            g.strokeColor = new Color(255, 163, 105, alpha);
            g.lineWidth = 5;
            g.circle(px, py, radius);
            g.stroke();
            g.strokeColor = new Color(gold.r, gold.g, gold.b, Math.floor(alpha * 0.55));
            g.lineWidth = 2;
            g.circle(px, py, radius * 0.72);
            g.stroke();
            for (let i = 0; i < 5; i++) {
                const angle = this.elapsedTotal * 0.8 + i * Math.PI * 2 / 5;
                this.drawPetalGlyph(g, px, py, radius * 0.86, angle, basePulse, alpha * 0.65);
            }
        }
        if (!moving && fusionId === 'pulse-swift') {
            this.drawArcLine(g, px, py, radius * 0.86, radius * 0.58, 0, Math.PI * 2, gold, alpha * 0.42, 2);
        }
    }

    private drawFusionAura(g: Graphics, px: number, py: number, fusionId: FusionId | null = this.fusionId, slotIndex = 0): void {
        if (!fusionId) return;
        const recipe = FUSION_RECIPES[fusionId];
        if (!recipe) return;
        const slotAlpha = slotIndex === 0 ? 1 : Math.max(0.45, 1 - slotIndex * 0.1);
        const [a, b] = recipe.pair;
        const colorA = this.skillVisualColor(a);
        const colorB = this.skillVisualColor(b);
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * 4.2);
        const moving = Math.abs(this.moveX) + Math.abs(this.moveY) > 0.08;
        const moveAngle = moving ? Math.atan2(this.moveY, this.moveX) : 0;
        const moveX = Math.cos(moveAngle);
        const moveY = Math.sin(moveAngle);

        g.strokeColor = new Color(255, 226, 119, Math.floor((70 + pulse * 45) * slotAlpha));
        g.lineWidth = 2;
        g.circle(px, py + 2, 27 + pulse * 2);
        g.stroke();

        g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, Math.floor(82 * slotAlpha));
        g.lineWidth = 2;
        g.circle(px, py + 2, 34 + pulse * 3);
        g.stroke();
        g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(82 * slotAlpha));
        g.circle(px, py + 2, 39 + (1 - pulse) * 3);
        g.stroke();

        if (fusionId === 'starlight-orbit') {
            this.drawArcLine(g, px, py - 2, 52, 24, this.elapsedTotal * 1.8, this.elapsedTotal * 1.8 + Math.PI * 1.55, colorB, 130, 2.2);
            this.drawArcLine(g, px, py - 2, 52, 24, this.elapsedTotal * 1.8 + Math.PI, this.elapsedTotal * 1.8 + Math.PI * 2.55, colorA, 130, 2.2);
            const starAngle = this.elapsedTotal * 1.8;
            this.drawStarGlyph(g, px + Math.cos(starAngle) * 52, py - 2 + Math.sin(starAngle) * 24, 5, C.gold, 210, 4, starAngle);
            this.drawStarGlyph(g, px - Math.cos(starAngle) * 52, py - 2 - Math.sin(starAngle) * 24, 4, colorA, 190, 4, -starAngle);
        } else if (fusionId === 'pulse-starlight') {
            this.drawStarGlyph(g, px, py - 48 - pulse * 3, 8, C.gold, 220, 5, this.elapsedTotal * 2);
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 125);
            g.lineWidth = 2;
            g.moveTo(px, py - 38);
            g.lineTo(px, py - 23);
            g.stroke();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 95);
            g.lineWidth = 1.5;
            g.circle(px, py + 4, 47 + pulse * 4);
            g.stroke();
        } else if (fusionId === 'starlight-swift') {
            if (moving) this.drawTrailWing(g, px, py, moveX, moveY, 74, colorB, 150, 2.8);
            this.drawStarGlyph(g, px + moveX * 31, py + moveY * 31, 7 + pulse * 1.5, C.gold, 205, 4, moveAngle);
            this.drawArcLine(g, px, py, 44, 31, moveAngle - Math.PI * 0.45, moveAngle + Math.PI * 0.45, colorA, moving ? 125 : 55, 2);
        } else if (fusionId === 'magnet-starlight') {
            this.drawMagnetGlyph(g, px + 37, py - 21, 12, colorB, 155, 0.3);
            this.drawCurvedTether(g, px + 32, py - 15, px, py, 13, colorA, 110, 1.6);
            this.drawStarGlyph(g, px, py, 6 + pulse * 1.2, C.gold, 210, 5, this.elapsedTotal * 2.4);
            for (let i = 0; i < 2; i++) {
                const angle = this.elapsedTotal * 1.4 + i * Math.PI;
                this.drawArcLine(g, px, py, 58, 31, angle, angle + Math.PI * 0.8, colorB, 78, 1.4);
            }
        } else if (fusionId === 'starlight-vitality') {
            this.drawStarGlyph(g, px, py - 39, 7 + pulse * 1.5, C.gold, 210, 4, Math.PI / 4);
            this.drawHeartGlyph(g, px, py - 57, 8 + pulse * 2, colorB, 160);
            for (let i = 0; i < 2; i++) {
                const size = 28 + i * 8 + pulse * 4;
                this.drawArcLine(g, px, py - 36, size, size * 0.56, -Math.PI, 0, colorB, 54, 1.2);
            }
        } else if (fusionId === 'orbit-pulse') {
            if (this.pulseFlash <= 0) {
                for (let i = 0; i < 5; i++) {
                    const angle = this.elapsedTotal * 0.8 + i * Math.PI * 2 / 5;
                    this.drawPetalGlyph(g, px + Math.cos(angle) * 51, py + Math.sin(angle) * 33, 12, angle, colorB, 105 + pulse * 45);
                }
            }
            this.drawStarGlyph(g, px, py + 2, 8, C.gold, 190, 6, this.elapsedTotal * 2.6);
        } else if (fusionId === 'orbit-swift') {
            for (let i = -1; i <= 1; i++) {
                this.drawArcLine(
                    g,
                    px - moveX * i * 11,
                    py - moveY * i * 11,
                    39 + i * 7,
                    26 + i * 5,
                    moveAngle - Math.PI * 0.65,
                    moveAngle + Math.PI * 0.65,
                    i === 0 ? colorA : colorB,
                    moving ? 118 - Math.abs(i) * 28 : 38,
                    2,
                );
            }
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 120);
            g.lineWidth = 2;
            g.circle(px, py, 43 + pulse * 3);
            g.stroke();
        } else if (fusionId === 'magnet-orbit') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 125);
            g.lineWidth = 2.5;
            g.circle(px, py, 56 + pulse * 4);
            g.stroke();
            for (let i = 0; i < 4; i++) {
                const angle = this.elapsedTotal * 0.7 + i * Math.PI / 2;
                const sx = px + Math.cos(angle) * 58;
                const sy = py + Math.sin(angle) * 42;
                this.drawMagnetGlyph(g, sx, sy, 6, colorB, 120, angle);
                this.drawCurvedTether(g, sx, sy, px, py, 9, colorB, 62, 1.2);
            }
        } else if (fusionId === 'orbit-vitality') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 125);
            g.lineWidth = 3;
            g.circle(px, py, 48 + pulse * 2);
            g.stroke();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 150);
            g.lineWidth = 2;
            g.circle(px, py, 55 + (1 - pulse) * 3);
            g.stroke();
            this.drawHeartGlyph(g, px, py + 2, 8 + pulse * 1.5, colorB, 175);
        } else if (fusionId === 'pulse-swift') {
            if (this.pulseFlash <= 0) {
                this.drawArcLine(g, px, py, 56, 32, moveAngle - Math.PI * 0.8, moveAngle + Math.PI * 0.8, colorB, moving ? 125 : 46, 2.2);
            }
            if (moving) this.drawTrailWing(g, px, py, moveX, moveY, 61, colorB, 105, 2.2);
            this.drawPetalGlyph(g, px + moveX * 30, py + moveY * 30, 15, moveAngle, C.pulse, 160);
        } else if (fusionId === 'magnet-pulse') {
            this.drawMagnetGlyph(g, px, py + 2, 14, colorA, 175, Math.PI / 2);
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 108);
            g.lineWidth = 2;
            g.circle(px, py, 39 + pulse * 3);
            g.stroke();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 75);
            g.circle(px, py, 49 + (1 - pulse) * 3);
            g.stroke();
        } else if (fusionId === 'pulse-vitality') {
            if (this.pulseFlash <= 0) {
                for (let i = 0; i < 5; i++) {
                    const angle = this.elapsedTotal * 0.72 + i * Math.PI * 2 / 5;
                    this.drawPetalGlyph(g, px, py, 43 + pulse * 4, angle, colorA, 120);
                }
            }
            this.drawHeartGlyph(g, px, py + 1, 10 + pulse * 1.5, colorB, 205);
        } else if (fusionId === 'magnet-swift') {
            if (moving) this.drawTrailWing(g, px, py, moveX, moveY, 69, colorB, 140, 2.5);
            this.drawMagnetGlyph(g, px + Math.cos(this.elapsedTotal * 1.7) * 42, py + Math.sin(this.elapsedTotal * 1.7) * 26, 7, colorA, 150, this.elapsedTotal * 1.7);
            this.drawStarGlyph(g, px, py - 1, 6 + pulse * 1.2, C.gold, 190, 5, this.elapsedTotal * 2);
        } else if (fusionId === 'swift-vitality') {
            for (let i = 0; i < 3; i++) {
                this.drawArcLine(
                    g,
                    px - moveX * i * 7,
                    py - moveY * i * 7,
                    34 + i * 8 + pulse * 2,
                    30 + i * 6,
                    moveAngle - Math.PI * 0.72,
                    moveAngle + Math.PI * 0.72,
                    i === 0 ? colorB : colorA,
                    (moving ? 140 : 64) - i * 24,
                    2.8 - i * 0.45,
                );
            }
            this.drawHeartGlyph(g, px, py + 2, 7 + pulse, colorB, 155);
        } else if (fusionId === 'magnet-vitality') {
            const alternating = Math.floor(this.elapsedTotal * 2) % 2 === 0;
            if (alternating) {
                this.drawMagnetGlyph(g, px, py + 2, 13, colorA, 150, Math.PI / 2);
            } else {
                this.drawHeartGlyph(g, px, py + 2, 10 + pulse * 1.4, colorB, 175);
            }
            this.drawArcLine(g, px, py, 51, 38, this.elapsedTotal * 1.2, this.elapsedTotal * 1.2 + Math.PI * 1.1, C.gold, 78, 1.6);
            this.drawArcLine(g, px, py, 51, 38, this.elapsedTotal * 1.2 + Math.PI, this.elapsedTotal * 1.2 + Math.PI * 2.1, colorB, 72, 1.4);
        } else {
            this.drawCompositeFusionSigil(g, recipe, px, py, 52, 170 * slotAlpha, this.elapsedTotal * 1.3);
        }
    }

    private drawFusionBurst(g: Graphics): void {
        if (!this.fusionBurstId || this.fusionBurstTimer <= 0) return;
        const recipe = FUSION_RECIPES[this.fusionBurstId];
        if (!recipe) return;
        const px = this.getCameraScreenX(this.playerX);
        const py = this.getCameraScreenY(this.playerY);
        const progress = 1 - this.fusionBurstTimer / 0.8;
        const eased = 1 - Math.pow(1 - Math.max(0, Math.min(1, progress)), 3);
        const alpha = Math.max(0, Math.floor((this.reduceFlash ? 72 : 190) * (1 - eased)));
        const colorA = this.skillVisualColor(recipe.pair[0]);
        const colorB = this.skillVisualColor(recipe.pair[1]);

        g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, alpha);
        g.lineWidth = 4;
        g.circle(px, py, 24 + eased * 72);
        g.stroke();
        g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, Math.floor(alpha * 0.8));
        g.lineWidth = 3;
        g.circle(px, py, 20 + eased * 52);
        g.stroke();
        g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(alpha * 0.72));
        g.lineWidth = 2;
        g.circle(px, py, 18 + eased * 38);
        g.stroke();

        g.fillColor = new Color(C.spark.r, C.spark.g, C.spark.b, alpha);
        for (let i = 0; i < 12; i++) {
            const angle = i * Math.PI / 6 + eased * 0.6;
            const inner = 18 + eased * 18;
            const outer = 30 + eased * 54;
            g.circle(px + Math.cos(angle) * (inner + outer) * 0.5, py + Math.sin(angle) * (inner + outer) * 0.5, 2.4);
        }
        g.fill();

        const burstAngle = Math.atan2(this.moveY, this.moveX);
        if (recipe.id === 'starlight-orbit') {
            g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, Math.floor(alpha * 0.82));
            g.lineWidth = 3;
            g.moveTo(px - 30 - eased * 54, py - 14);
            g.lineTo(px + 30 + eased * 54, py + 14);
            g.moveTo(px - 30 - eased * 54, py + 14);
            g.lineTo(px + 30 + eased * 54, py - 14);
            g.stroke();
        } else if (recipe.id === 'pulse-starlight') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, Math.floor(alpha * 0.85));
            g.lineWidth = 3;
            g.moveTo(px - 22 - eased * 60, py);
            g.lineTo(px + 22 + eased * 60, py);
            g.stroke();
            this.drawStarGlyph(g, px + 22 + eased * 60, py, 8, C.gold, alpha * 0.8, 5);
        } else if (recipe.id === 'starlight-swift') {
            this.drawTrailWing(g, px, py, Math.cos(burstAngle), Math.sin(burstAngle), 70 + eased * 55, colorB, alpha * 0.7, 3);
        } else if (recipe.id === 'magnet-starlight') {
            for (let i = 0; i < 3; i++) {
                const angle = -Math.PI * 0.75 + i * Math.PI * 0.75;
                this.drawCurvedTether(
                    g,
                    px + Math.cos(angle) * (48 + eased * 30),
                    py + Math.sin(angle) * (48 + eased * 30),
                    px,
                    py,
                    14,
                    i % 2 === 0 ? colorA : colorB,
                    alpha * 0.52,
                    1.8,
                );
            }
        } else if (recipe.id === 'starlight-vitality') {
            for (let i = 0; i < 5; i++) {
                const angle = i * Math.PI * 2 / 5 - Math.PI / 2;
                this.drawHeartGlyph(g, px + Math.cos(angle) * (45 + eased * 40), py + Math.sin(angle) * (32 + eased * 30), 5, colorB, alpha * 0.58);
            }
        } else if (recipe.id === 'orbit-pulse') {
            for (let i = 0; i < 5; i++) {
                const angle = i * Math.PI * 2 / 5 + eased * 0.7;
                this.drawPetalGlyph(g, px + Math.cos(angle) * (46 + eased * 42), py + Math.sin(angle) * (32 + eased * 30), 12, angle, colorB, alpha * 0.7);
            }
        } else if (recipe.id === 'orbit-swift') {
            for (let i = 0; i < 3; i++) {
                this.drawArcLine(
                    g,
                    px - Math.cos(burstAngle) * (14 + eased * 44 + i * 8),
                    py - Math.sin(burstAngle) * (14 + eased * 44 + i * 8),
                    25 + i * 7,
                    17 + i * 4,
                    burstAngle - Math.PI * 0.65,
                    burstAngle + Math.PI * 0.65,
                    i === 0 ? colorB : colorA,
                    alpha * (0.72 - i * 0.16),
                    2.5,
                );
            }
        } else if (recipe.id === 'magnet-orbit') {
            for (let i = 0; i < 4; i++) {
                const angle = i * Math.PI / 2 + eased * 0.5;
                this.drawMagnetGlyph(g, px + Math.cos(angle) * (37 + eased * 42), py + Math.sin(angle) * (27 + eased * 29), 6, colorB, alpha * 0.58, angle);
            }
        } else if (recipe.id === 'orbit-vitality') {
            for (let i = 0; i < 2; i++) {
                this.drawArcLine(g, px, py, 46 + i * 15 + eased * 22, 35 + i * 10 + eased * 16, -Math.PI * 1.1, -Math.PI * 0.1, i === 0 ? colorB : colorA, alpha * (0.6 - i * 0.14), 3 - i);
            }
            this.drawHeartGlyph(g, px, py, 12, colorB, alpha * 0.74);
        } else if (recipe.id === 'pulse-swift') {
            this.drawArcLine(g, px, py, 55 + eased * 65, 22 + eased * 25, burstAngle - Math.PI * 0.95, burstAngle + Math.PI * 0.95, colorB, alpha * 0.7, 3);
            this.drawTrailWing(g, px, py, Math.cos(burstAngle), Math.sin(burstAngle), 64 + eased * 42, colorA, alpha * 0.58, 2.5);
        } else if (recipe.id === 'magnet-pulse') {
            this.drawMagnetGlyph(g, px, py, 18 + eased * 5, colorA, alpha * 0.78, 0);
            for (let i = 0; i < 8; i++) {
                const angle = i * Math.PI / 4;
                this.drawCurvedTether(
                    g,
                    px + Math.cos(angle) * (36 + eased * 44),
                    py + Math.sin(angle) * (28 + eased * 31),
                    px,
                    py,
                    5,
                    colorB,
                    alpha * 0.38,
                    1.2,
                );
            }
        } else if (recipe.id === 'pulse-vitality') {
            for (let i = 0; i < 5; i++) {
                const angle = i * Math.PI * 2 / 5 + eased * 1.1;
                this.drawPetalGlyph(g, px, py, 40 + eased * 52, angle, colorA, alpha * 0.48);
            }
            this.drawHeartGlyph(g, px, py, 12 + eased * 4, colorB, alpha * 0.8);
        } else if (recipe.id === 'magnet-swift') {
            this.drawTrailWing(g, px, py, Math.cos(burstAngle), Math.sin(burstAngle), 67 + eased * 48, colorB, alpha * 0.62, 3);
            this.drawStarGlyph(g, px + Math.cos(burstAngle) * (34 + eased * 42), py + Math.sin(burstAngle) * (34 + eased * 42), 7, C.gold, alpha * 0.7, 5);
        } else if (recipe.id === 'swift-vitality') {
            for (let i = 0; i < 3; i++) {
                this.drawArcLine(
                    g,
                    px - Math.cos(burstAngle) * i * 6,
                    py - Math.sin(burstAngle) * i * 6,
                    34 + eased * 48 + i * 9,
                    28 + eased * 38 + i * 6,
                    burstAngle - Math.PI * 0.75,
                    burstAngle + Math.PI * 0.75,
                    i === 0 ? colorB : colorA,
                    alpha * (0.68 - i * 0.16),
                    3 - i * 0.55,
                );
            }
        } else if (recipe.id === 'magnet-vitality') {
            this.drawMagnetGlyph(g, px - 22 - eased * 18, py, 12, colorA, alpha * 0.62, Math.PI / 2);
            this.drawHeartGlyph(g, px + 22 + eased * 18, py, 11, colorB, alpha * 0.68);
            this.drawCurvedTether(g, px - 22, py, px + 22, py, 22, C.gold, alpha * 0.48, 1.8);
        } else {
            this.drawCompositeFusionSigil(g, recipe, px, py, 18 + eased * 34, alpha * 0.78, eased * Math.PI);
        }
    }

    private spawnAttackVfx(
        kind: SkillId,
        originX: number,
        originY: number,
        targetX: number,
        targetY: number,
        scale = 1,
        fusionId: FusionId | null = null,
        duration = 0.34,
    ): void {
        if (this.attackVfx.length >= 18) this.attackVfx.shift();
        this.attackVfx.push({
            kind,
            originX,
            originY,
            targetX,
            targetY,
            age: 0,
            duration,
            scale,
            fusionId,
            seed: (this.attackVfx.length + 1) * 0.91 + this.elapsedTotal * 0.17,
        });
    }

    private spawnImpactVfx(
        kind: SkillId,
        x: number,
        y: number,
        scale = 1,
        fusionId: FusionId | null = null,
    ): void {
        if (this.impactVfx.length >= 24) this.impactVfx.shift();
        this.impactVfx.push({
            x,
            y,
            age: 0,
            duration: kind === 'pulse' ? 0.34 : kind === 'vitality' ? 0.3 : 0.22,
            kind,
            fusion: Boolean(fusionId),
            fusionId,
            originX: this.playerX,
            originY: this.playerY,
            scale,
            seed: this.impactVfx.length * 0.73,
        });
    }

    private drawStarGlyph(
        g: Graphics,
        x: number,
        y: number,
        radius: number,
        color: Color,
        alpha: number,
        points = 4,
        rotation = 0,
    ): void {
        const inner = radius * 0.34;
        g.fillColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        for (let i = 0; i < points * 2; i++) {
            const angle = rotation + i * Math.PI / points;
            const distance = i % 2 === 0 ? radius : inner;
            const pointX = x + Math.cos(angle) * distance;
            const pointY = y + Math.sin(angle) * distance;
            if (i === 0) g.moveTo(pointX, pointY);
            else g.lineTo(pointX, pointY);
        }
        g.close();
        g.fill();
    }

    private drawHeartGlyph(
        g: Graphics,
        x: number,
        y: number,
        radius: number,
        color: Color,
        alpha: number,
    ): void {
        g.fillColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.moveTo(x, y - radius * 0.28);
        g.lineTo(x + radius * 0.2, y - radius * 0.08);
        g.lineTo(x + radius * 0.72, y - radius * 0.04);
        g.lineTo(x + radius * 0.86, y + radius * 0.3);
        g.lineTo(x, y + radius);
        g.lineTo(x - radius * 0.86, y + radius * 0.3);
        g.lineTo(x - radius * 0.72, y - radius * 0.04);
        g.lineTo(x - radius * 0.2, y - radius * 0.08);
        g.close();
        g.fill();
    }

    private drawArcLine(
        g: Graphics,
        x: number,
        y: number,
        radiusX: number,
        radiusY: number,
        start: number,
        end: number,
        color: Color,
        alpha: number,
        width = 2,
        steps = 14,
    ): void {
        g.strokeColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.lineWidth = width;
        for (let i = 0; i <= steps; i++) {
            const angle = start + (end - start) * (i / steps);
            const px = x + Math.cos(angle) * radiusX;
            const py = y + Math.sin(angle) * radiusY;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.stroke();
    }

    private drawMagnetGlyph(
        g: Graphics,
        x: number,
        y: number,
        size: number,
        color: Color,
        alpha: number,
        rotation = 0,
    ): void {
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);
        g.strokeColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.lineWidth = Math.max(2, size * 0.22);
        for (const side of [-1, 1]) {
            const legX = x + side * size * 0.52;
            g.moveTo(legX, y + size * 0.55);
            g.lineTo(legX, y + size * 0.1);
        }
        for (let i = 0; i <= 10; i++) {
            const angle = Math.PI + i * Math.PI / 10;
            const localX = Math.cos(angle) * size * 0.52;
            const localY = Math.sin(angle) * size * 0.52 + size * 0.1;
            const px = x + localX * cos - localY * sin;
            const py = y + localX * sin + localY * cos;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.stroke();
        g.fillColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        for (const side of [-1, 1]) {
            const localX = side * size * 0.52;
            const localY = size * 0.55;
            g.circle(x + localX * cos - localY * sin, y + localX * sin + localY * cos, size * 0.13);
        }
        g.fill();
    }

    private drawPetalGlyph(
        g: Graphics,
        x: number,
        y: number,
        length: number,
        angle: number,
        color: Color,
        alpha: number,
    ): void {
        const directionX = Math.cos(angle);
        const directionY = Math.sin(angle);
        const sideX = -directionY;
        const sideY = directionX;
        g.fillColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.moveTo(x, y);
        g.lineTo(x + directionX * length * 0.55 + sideX * length * 0.2, y + directionY * length * 0.55 + sideY * length * 0.2);
        g.lineTo(x + directionX * length, y + directionY * length);
        g.lineTo(x + directionX * length * 0.55 - sideX * length * 0.2, y + directionY * length * 0.55 - sideY * length * 0.2);
        g.close();
        g.fill();
    }

    private drawTrailWing(
        g: Graphics,
        x: number,
        y: number,
        directionX: number,
        directionY: number,
        length: number,
        color: Color,
        alpha: number,
        width = 2.5,
    ): void {
        const sideX = -directionY;
        const sideY = directionX;
        g.strokeColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.lineWidth = width;
        for (const sign of [-1, 1]) {
            g.moveTo(x - directionX * 6 + sideX * sign * 4, y - directionY * 6 + sideY * sign * 4);
            g.lineTo(x - directionX * length * 0.55 + sideX * sign * 12, y - directionY * length * 0.55 + sideY * sign * 12);
            g.lineTo(x - directionX * length + sideX * sign * 4, y - directionY * length + sideY * sign * 4);
        }
        g.stroke();
    }

    private drawCurvedTether(
        g: Graphics,
        fromX: number,
        fromY: number,
        toX: number,
        toY: number,
        bend: number,
        color: Color,
        alpha: number,
        width = 1.5,
    ): void {
        const dx = toX - fromX;
        const dy = toY - fromY;
        const length = Math.max(0.001, Math.hypot(dx, dy));
        const sideX = -dy / length;
        const sideY = dx / length;
        g.strokeColor = new Color(color.r, color.g, color.b, Math.max(0, Math.floor(alpha)));
        g.lineWidth = width;
        for (let i = 0; i <= 10; i++) {
            const t = i / 10;
            const arc = Math.sin(t * Math.PI) * bend;
            const px = fromX + dx * t + sideX * arc;
            const py = fromY + dy * t + sideY * arc;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.stroke();
    }

    private drawBaseSkillSigil(
        g: Graphics,
        id: SkillId,
        x: number,
        y: number,
        size: number,
        color: Color,
        alpha: number,
        rotation = 0,
    ): void {
        if (id === 'starlight') {
            this.drawStarGlyph(g, x, y, size, color, alpha, 4, rotation);
        } else if (id === 'orbit') {
            this.drawArcLine(g, x, y, size, size * 0.62, rotation, rotation + Math.PI * 1.65, color, alpha, Math.max(1, size * 0.16));
            g.fillColor = new Color(color.r, color.g, color.b, alpha);
            g.circle(x + Math.cos(rotation) * size, y + Math.sin(rotation) * size, Math.max(1.5, size * 0.22));
            g.fill();
        } else if (id === 'pulse') {
            this.drawPetalGlyph(g, x, y, size, rotation, color, alpha);
            g.fillColor = new Color(255, 226, 119, alpha);
            g.circle(x, y, Math.max(1.5, size * 0.22));
            g.fill();
        } else if (id === 'swift') {
            this.drawTrailWing(g, x + Math.cos(rotation) * size, y + Math.sin(rotation) * size, Math.cos(rotation), Math.sin(rotation), size * 1.5, color, alpha, Math.max(1, size * 0.2));
        } else if (id === 'magnet') {
            this.drawMagnetGlyph(g, x, y, size * 0.72, color, alpha, rotation);
        } else if (id === 'vitality') {
            this.drawHeartGlyph(g, x, y, size * 0.72, color, alpha);
        } else if (id === 'moonblade') {
            this.drawArcLine(g, x, y, size, size * 0.82, rotation - Math.PI * 0.8, rotation + Math.PI * 0.7, color, alpha, Math.max(1.5, size * 0.24));
            this.drawArcLine(g, x, y, size * 0.7, size * 0.58, rotation + Math.PI * 0.1, rotation + Math.PI * 1.5, C.cream, alpha * 0.7, 1.2);
        } else if (id === 'thunder') {
            g.strokeColor = new Color(color.r, color.g, color.b, alpha);
            g.lineWidth = Math.max(1.5, size * 0.2);
            g.moveTo(x - size * 0.5, y - size);
            g.lineTo(x + size * 0.15, y - size * 0.18);
            g.lineTo(x - size * 0.18, y + size * 0.12);
            g.lineTo(x + size * 0.55, y + size);
            g.stroke();
        } else if (id === 'lantern') {
            g.strokeColor = new Color(color.r, color.g, color.b, alpha);
            g.lineWidth = 2;
            g.circle(x, y, size * 0.52);
            g.stroke();
            g.moveTo(x, y - size);
            g.lineTo(x, y - size * 0.52);
            g.stroke();
            g.fillColor = new Color(255, 226, 119, alpha);
            g.circle(x, y, size * 0.24);
            g.fill();
        } else if (id === 'frost') {
            for (let i = 0; i < 6; i++) {
                const angle = rotation + i * Math.PI / 3;
                g.moveTo(x, y);
                g.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
            }
            g.strokeColor = new Color(color.r, color.g, color.b, alpha);
            g.lineWidth = Math.max(1.3, size * 0.15);
            g.stroke();
        } else if (id === 'fountain') {
            for (let i = -2; i <= 2; i++) {
                g.fillColor = new Color(color.r, color.g, color.b, alpha * (1 - Math.abs(i) * 0.12));
                g.circle(x + i * size * 0.35, y - Math.abs(i) * size * 0.18, Math.max(1.5, size * 0.18));
            }
            g.fill();
        } else {
            g.strokeColor = new Color(color.r, color.g, color.b, alpha);
            g.lineWidth = 2;
            g.circle(x, y, size * 0.68);
            g.stroke();
            g.fillColor = new Color(C.cream.r, C.cream.g, C.cream.b, alpha * 0.6);
            g.circle(x - size * 0.22, y + size * 0.2, size * 0.16);
            g.fill();
        }
    }

    private drawCompositeFusionSigil(
        g: Graphics,
        recipe: FusionRecipe,
        x: number,
        y: number,
        radius: number,
        alpha: number,
        rotation: number,
    ): void {
        const colorA = this.skillVisualColor(recipe.pair[0]);
        const colorB = this.skillVisualColor(recipe.pair[1]);
        const sideX = Math.cos(rotation + Math.PI);
        const sideY = Math.sin(rotation + Math.PI);
        this.drawBaseSkillSigil(
            g,
            recipe.pair[0],
            x - sideX * radius * 0.62,
            y - sideY * radius * 0.62,
            radius * 0.48,
            colorA,
            alpha,
            rotation,
        );
        this.drawBaseSkillSigil(
            g,
            recipe.pair[1],
            x + sideX * radius * 0.62,
            y + sideY * radius * 0.62,
            radius * 0.48,
            colorB,
            alpha,
            rotation + Math.PI,
        );
        this.drawStarGlyph(g, x, y, radius * 0.42, C.gold, alpha, 6, rotation);
        this.drawArcLine(g, x, y, radius * 1.15, radius * 0.76, rotation, rotation + Math.PI * 1.65, C.gold, alpha * 0.55, 1.5);
    }

    private drawAttackVfx(g: Graphics): void {
        for (const effect of this.attackVfx) {
            const progress = this.clamp(effect.age / Math.max(0.001, effect.duration), 0, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const alpha = Math.floor(240 * (1 - progress) * (this.reduceFlash ? 0.72 : 1));
            const color = this.skillVisualColor(effect.kind);
            const originX = this.getCameraScreenX(effect.originX);
            const originY = this.getCameraScreenY(effect.originY);
            const targetX = this.getCameraScreenX(effect.targetX);
            const targetY = this.getCameraScreenY(effect.targetY);
            const deltaX = targetX - originX;
            const deltaY = targetY - originY;
            const distance = Math.max(0.001, Math.hypot(deltaX, deltaY));
            const directionX = deltaX / distance;
            const directionY = deltaY / distance;
            const sideX = -directionY;
            const sideY = directionX;
            const angle = Math.atan2(deltaY, deltaX);
            let fusionAnchorX = targetX;
            let fusionAnchorY = targetY;
            if (effect.kind === 'moonblade' || effect.kind === 'thunder' || effect.kind === 'lantern') {
                g.strokeColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.72));
                g.lineWidth = 5;
                g.circle(originX, originY, 9 + progress * 17);
                g.stroke();
                g.strokeColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.58));
                g.lineWidth = 2.5;
                g.circle(originX, originY, 9 + progress * 17);
                g.stroke();
            }

            if (effect.kind === 'moonblade') {
                const travel = Math.min(1, eased * 1.08);
                for (let ghost = 2; ghost >= 0; ghost--) {
                    const t = Math.max(0, travel - ghost * 0.1);
                    const arc = Math.sin(t * Math.PI) * 34 * effect.scale;
                    const px = originX + deltaX * t + sideX * arc;
                    const py = originY + deltaY * t + sideY * arc;
                    const ghostAlpha = alpha * (1 - ghost * 0.24);
                    this.drawBaseSkillSigil(g, 'moonblade', px, py, 14 + effect.scale * 6, color, ghostAlpha, angle + Math.PI * 0.5);
                }
                this.drawCurvedTether(g, originX, originY, targetX, targetY, 24 * Math.sin(progress * Math.PI), color, alpha * 0.3, 1.2);
                fusionAnchorX = originX + deltaX * travel;
                fusionAnchorY = originY + deltaY * travel - Math.sin(travel * Math.PI) * 8;
            } else if (effect.kind === 'thunder') {
                const segments = 8;
                for (let pass = 0; pass < 3; pass++) {
                    g.strokeColor = pass === 0
                        ? new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.82))
                        : pass === 1
                            ? new Color(102, 232, 222, Math.floor(alpha * 0.72))
                            : new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = pass === 0 ? 9 : pass === 1 ? 5 : 2.5;
                    for (let i = 0; i <= segments; i++) {
                        const t = i / segments;
                        const jitter = i === 0 || i === segments
                            ? 0
                            : Math.sin(i * 2.17 + effect.seed + pass * 0.31) * (8 + pass * 2);
                        const px = originX + deltaX * t + sideX * jitter;
                        const py = originY + deltaY * t + sideY * jitter;
                        if (i === 0) g.moveTo(px, py);
                        else g.lineTo(px, py);
                    }
                    g.stroke();
                }
                g.strokeColor = new Color(255, 246, 184, alpha);
                g.lineWidth = 1.5;
                g.circle(targetX, targetY, 12 + progress * 12);
                g.stroke();
                fusionAnchorX = targetX;
                fusionAnchorY = targetY;
            } else if (effect.kind === 'lantern') {
                const px = originX + deltaX * eased;
                const py = originY + deltaY * eased;
                const tailStartX = originX + deltaX * Math.max(0, eased - 0.22);
                const tailStartY = originY + deltaY * Math.max(0, eased - 0.22);
                g.strokeColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.7));
                g.lineWidth = 7;
                g.moveTo(tailStartX, tailStartY);
                g.lineTo(px, py);
                g.stroke();
                g.strokeColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.45));
                g.lineWidth = 4;
                g.moveTo(tailStartX, tailStartY);
                g.lineTo(px, py);
                g.stroke();
                g.fillColor = new Color(255, 238, 173, Math.floor(alpha * 0.28));
                g.circle(px, py, 16 + effect.scale * 4);
                g.fill();
                this.drawBaseSkillSigil(g, 'lantern', px, py, 8 + effect.scale * 2, color, alpha, angle);
                fusionAnchorX = px;
                fusionAnchorY = py;
            } else if (effect.kind === 'frost') {
                const radius = (18 + progress * 112) * effect.scale;
                g.strokeColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.72));
                g.lineWidth = 6;
                g.circle(targetX, targetY, radius);
                g.circle(targetX, targetY, radius * 0.78);
                g.stroke();
                g.strokeColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.88));
                g.lineWidth = 3;
                g.circle(targetX, targetY, radius);
                g.circle(targetX, targetY, radius * 0.78);
                g.stroke();
                for (let i = 0; i < 6; i++) {
                    const crystalAngle = i * Math.PI / 3 + progress * 0.45 + effect.seed;
                    const inner = radius * 0.2;
                    const outer = radius * (0.52 + (i % 2) * 0.14);
                    const sx = targetX + Math.cos(crystalAngle) * outer;
                    const sy = targetY + Math.sin(crystalAngle) * outer;
                    g.moveTo(targetX + Math.cos(crystalAngle) * inner, targetY + Math.sin(crystalAngle) * inner);
                    g.lineTo(sx, sy);
                    g.stroke();
                    this.drawBaseSkillSigil(g, 'frost', sx, sy, 4 + effect.scale * 2, C.cream, alpha * 0.82, crystalAngle);
                }
                fusionAnchorX = targetX;
                fusionAnchorY = targetY;
            } else if (effect.kind === 'fountain') {
                const radius = 24 + progress * 92 * effect.scale;
                g.strokeColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.7));
                g.lineWidth = 5;
                g.circle(targetX, targetY, radius);
                g.stroke();
                g.strokeColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.52));
                g.lineWidth = 2;
                g.circle(targetX, targetY, radius);
                g.stroke();
                for (let i = 0; i < 10; i++) {
                    const dropletAngle = i * Math.PI * 2 / 10 + effect.seed;
                    const travel = 18 + progress * 82 * effect.scale;
                    const px = targetX + Math.cos(dropletAngle) * travel;
                    const py = targetY + Math.sin(dropletAngle) * travel * 0.62 - Math.sin(progress * Math.PI) * 36 * effect.scale;
                    g.fillColor = new Color(color.r, color.g, color.b, alpha * (0.62 + (i % 3) * 0.12));
                    g.circle(px, py, (3 + (i % 2) * 1.2) * effect.scale);
                    g.fill();
                    this.drawStarGlyph(g, px, py, 3.5 * effect.scale, i % 2 === 0 ? C.gold : C.cream, alpha * 0.72, 4, dropletAngle);
                }
                this.drawBaseSkillSigil(g, 'fountain', targetX, targetY, 12 + progress * 8, color, alpha * 0.82, effect.seed);
                fusionAnchorX = targetX;
                fusionAnchorY = targetY;
            } else if (effect.kind === 'bubble') {
                const radius = (22 + progress * 52) * effect.scale;
                g.strokeColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.72));
                g.lineWidth = 6;
                g.circle(targetX, targetY, radius);
                g.stroke();
                g.fillColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.1));
                g.circle(targetX, targetY, radius);
                g.fill();
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 3;
                g.circle(targetX, targetY, radius);
                g.circle(targetX, targetY, radius * 0.76);
                g.stroke();
                this.drawArcLine(g, targetX, targetY, radius * 0.82, radius * 0.7, -Math.PI * 0.85, -Math.PI * 0.25, C.cream, alpha * 0.82, 2);
                this.drawStarGlyph(g, targetX + radius * 0.42, targetY - radius * 0.36, 4 + effect.scale * 2, C.gold, alpha, 4, progress * Math.PI);
                fusionAnchorX = targetX;
                fusionAnchorY = targetY;
            } else {
                this.drawBaseSkillSigil(g, effect.kind, targetX, targetY, 10 + progress * 8, color, alpha, angle);
            }

            if (effect.fusionId) {
                const recipe = FUSION_RECIPES[effect.fusionId];
                if (recipe) {
                    const fusionRadius = (8 + progress * 9) * Math.max(0.8, effect.scale);
                    g.fillColor = new Color(C.outline.r, C.outline.g, C.outline.b, Math.floor(alpha * 0.42));
                    g.circle(fusionAnchorX, fusionAnchorY, fusionRadius * 1.65);
                    g.fill();
                    this.drawCompositeFusionSigil(
                        g,
                        recipe,
                        fusionAnchorX,
                        fusionAnchorY,
                        fusionRadius,
                        alpha * 0.72,
                        angle + progress * Math.PI,
                    );
                }
            }
        }
    }

    private drawImpactVfx(g: Graphics): void {
        for (const effect of this.impactVfx) {
            const progress = Math.max(0, Math.min(1, effect.age / effect.duration));
            const alpha = Math.floor(220 * (1 - progress) * (this.reduceFlash ? 0.72 : 1));
            const x = this.getCameraScreenX(effect.x);
            const y = this.getCameraScreenY(effect.y);
            const radius = (8 + progress * 20) * effect.scale;
            const color = this.skillVisualColor(effect.kind);
            const originX = this.getCameraScreenX(effect.originX);
            const originY = this.getCameraScreenY(effect.originY);
            const travelX = effect.x - effect.originX;
            const travelY = effect.y - effect.originY;
            const travelLength = Math.max(0.001, Math.hypot(travelX, travelY));
            const directionX = travelX / travelLength;
            const directionY = travelY / travelLength;
            const impactAngle = Math.atan2(directionY, directionX);

            if (effect.fusionId) {
                const recipe = FUSION_RECIPES[effect.fusionId];
                const colorB = recipe ? this.skillVisualColor(recipe.pair[1]) : C.gold;
                if (effect.fusionId === 'starlight-orbit') {
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 2;
                    g.moveTo(x - radius, y);
                    g.lineTo(x + radius, y);
                    g.moveTo(x, y - radius);
                    g.lineTo(x, y + radius);
                    g.stroke();
                    this.drawArcLine(g, x, y, radius * 1.18, radius * 0.62, impactAngle - Math.PI * 0.9, impactAngle + Math.PI * 0.9, colorB, alpha * 0.78);
                    this.drawStarGlyph(g, x, y, radius * 0.72, C.gold, alpha, 4, impactAngle);
                } else if (effect.fusionId === 'pulse-starlight') {
                    this.drawStarGlyph(g, x, y, radius * 0.8, C.gold, alpha, 5, impactAngle);
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 3;
                    g.circle(x, y, radius * 1.5);
                    g.stroke();
                    g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(alpha * 0.7));
                    g.lineWidth = 1.5;
                    g.circle(x, y, radius * 1.9);
                    g.stroke();
                } else if (effect.fusionId === 'starlight-swift') {
                    this.drawTrailWing(g, x, y, directionX, directionY, radius * 1.7, colorB, alpha * 0.9, 2.5);
                    this.drawStarGlyph(g, x + directionX * radius * 0.4, y + directionY * radius * 0.4, radius * 0.52, C.gold, alpha, 4, impactAngle);
                } else if (effect.fusionId === 'magnet-starlight') {
                    this.drawStarGlyph(g, x, y, radius * 0.68, C.gold, alpha, 4, impactAngle);
                    this.drawCurvedTether(g, x, y, originX, originY, 16 * Math.sin(progress * Math.PI), colorB, alpha * 0.72, 1.8);
                    this.drawMagnetGlyph(g, x + directionX * 7, y + directionY * 7, radius * 0.48, colorB, alpha * 0.92, impactAngle + Math.PI);
                } else if (effect.fusionId === 'starlight-vitality') {
                    this.drawStarGlyph(g, x, y, radius * 0.7, C.gold, alpha, 5, impactAngle);
                    this.drawHeartGlyph(g, x, y - radius * 0.55, radius * 0.42, colorB, alpha);
                    g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(alpha * 0.7));
                    g.lineWidth = 1.5;
                    g.circle(x, y, radius * 1.32);
                    g.stroke();
                } else if (effect.fusionId === 'orbit-pulse') {
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 2.5;
                    g.circle(x, y, radius * 1.22);
                    g.stroke();
                    for (let i = 0; i < 5; i++) {
                        const angle = impactAngle + i * Math.PI * 2 / 5 + progress;
                        this.drawPetalGlyph(
                            g,
                            x + Math.cos(angle) * radius * 1.18,
                            y + Math.sin(angle) * radius * 1.18,
                            radius * 0.42,
                            angle,
                            colorB,
                            alpha * 0.82,
                        );
                    }
                    this.drawStarGlyph(g, x, y, radius * 0.58, C.gold, alpha, 6);
                } else if (effect.fusionId === 'orbit-swift') {
                    this.drawArcLine(g, x, y, radius * 1.45, radius * 0.78, impactAngle - Math.PI * 0.8, impactAngle + Math.PI * 0.8, colorB, alpha, 3);
                    this.drawTrailWing(g, x, y, directionX, directionY, radius * 1.5, color, alpha * 0.8);
                } else if (effect.fusionId === 'magnet-orbit') {
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 2.5;
                    g.circle(x, y, radius * 1.25);
                    g.stroke();
                    for (let i = 0; i < 4; i++) {
                        const angle = i * Math.PI * 2 / 4 + progress;
                        this.drawMagnetGlyph(
                            g,
                            x + Math.cos(angle) * radius * 0.9,
                            y + Math.sin(angle) * radius * 0.9,
                            radius * 0.28,
                            colorB,
                            alpha * 0.82,
                            angle,
                        );
                    }
                } else if (effect.fusionId === 'orbit-vitality') {
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 2.5;
                    g.circle(x, y, radius * 1.3);
                    g.stroke();
                    g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(alpha * 0.72));
                    g.lineWidth = 1.5;
                    g.circle(x, y, radius * 1.65);
                    g.stroke();
                    this.drawHeartGlyph(g, x, y, radius * 0.46, colorB, alpha);
                } else if (effect.fusionId === 'pulse-swift') {
                    const moveAngle = Math.atan2(this.moveY, this.moveX);
                    this.drawArcLine(g, x, y, radius * 1.65, radius * 0.72, moveAngle - Math.PI * 0.9, moveAngle + Math.PI * 0.9, colorB, alpha, 3);
                    this.drawTrailWing(g, x, y, directionX, directionY, radius * 1.45, color, alpha * 0.86);
                    this.drawPetalGlyph(g, x, y, radius * 0.7, impactAngle, C.pulse, alpha);
                } else if (effect.fusionId === 'magnet-pulse') {
                    g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                    g.lineWidth = 2.5;
                    g.circle(x, y, radius * 1.35);
                    g.stroke();
                    g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, Math.floor(alpha * 0.75));
                    g.circle(x, y, radius * 1.75);
                    g.stroke();
                    this.drawMagnetGlyph(g, x, y, radius * 0.54, color, alpha, impactAngle);
                } else if (effect.fusionId === 'pulse-vitality') {
                    for (let i = 0; i < 5; i++) {
                        const angle = impactAngle + i * Math.PI * 2 / 5 + progress;
                        this.drawPetalGlyph(
                            g,
                            x,
                            y,
                            radius * (1 + i * 0.08),
                            angle,
                            color,
                            alpha * (0.62 + i * 0.06),
                        );
                    }
                    this.drawHeartGlyph(g, x, y, radius * 0.42, colorB, alpha);
                } else if (effect.fusionId === 'magnet-swift') {
                    this.drawTrailWing(g, x, y, directionX, directionY, radius * 1.65, colorB, alpha, 2.8);
                    this.drawStarGlyph(g, x, y, radius * 0.5, C.gold, alpha, 5, impactAngle);
                    this.drawMagnetGlyph(g, x - directionX * radius * 0.75, y - directionY * radius * 0.75, radius * 0.3, color, alpha * 0.86, impactAngle + Math.PI / 2);
                } else if (effect.fusionId === 'swift-vitality') {
                    for (let i = 0; i < 3; i++) {
                        this.drawArcLine(
                            g,
                            x - directionX * i * 4,
                            y - directionY * i * 4,
                            radius * (0.8 + i * 0.28),
                            radius * (0.72 + i * 0.2),
                            impactAngle - Math.PI * 0.82,
                            impactAngle + Math.PI * 0.82,
                            i === 0 ? colorB : color,
                            alpha * (0.85 - i * 0.18),
                            2.6 - i * 0.35,
                        );
                    }
                } else if (effect.fusionId === 'magnet-vitality') {
                    const alternate = Math.floor(progress * 5) % 2 === 0;
                    if (alternate) this.drawMagnetGlyph(g, x, y, radius * 0.55, color, alpha);
                    else this.drawHeartGlyph(g, x, y, radius * 0.52, colorB, alpha);
                    this.drawArcLine(g, x, y, radius * 1.35, radius * 0.8, impactAngle - Math.PI, impactAngle, C.gold, alpha * 0.62);
                } else if (recipe) {
                    this.drawCompositeFusionSigil(g, recipe, x, y, radius * 1.15, alpha, impactAngle + progress * Math.PI);
                }
            } else if (effect.kind === 'orbit') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                g.circle(x, y, radius);
                g.stroke();
            } else if (effect.kind === 'pulse') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 3;
                g.circle(x, y, radius * 1.7);
                g.stroke();
                for (let i = 0; i < 5; i++) {
                    const angle = this.elapsedTotal * 1.3 + i * Math.PI * 2 / 5;
                    this.drawPetalGlyph(g, x, y, radius * 0.72, angle, color, alpha * 0.78);
                }
            } else if (effect.kind === 'magnet') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                g.circle(x, y, radius * 0.72);
                g.stroke();
                g.moveTo(x - radius, y);
                g.lineTo(x + radius, y);
                g.stroke();
            } else if (effect.kind === 'swift') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                for (let i = -1; i <= 1; i++) {
                    g.moveTo(x - radius, y + i * 7);
                    g.lineTo(x + radius, y + i * 7);
                }
                g.stroke();
            } else if (effect.kind === 'vitality') {
                this.drawHeartGlyph(g, x, y, radius * 0.55, color, alpha);
            } else if (effect.kind === 'moonblade') {
                this.drawBaseSkillSigil(g, 'moonblade', x, y, radius * 0.85, color, alpha, impactAngle);
                this.drawCurvedTether(g, originX, originY, x, y, 18 * Math.sin(progress * Math.PI), color, alpha * 0.45, 1.2);
            } else if (effect.kind === 'thunder') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                const segments = 6;
                for (let i = 0; i <= segments; i++) {
                    const t = i / segments;
                    const px = originX + (x - originX) * t + Math.sin(i * 2.4 + effect.seed) * 8;
                    const py = originY + (y - originY) * t + Math.cos(i * 2.1 + effect.seed) * 8;
                    if (i === 0) g.moveTo(px, py);
                    else g.lineTo(px, py);
                }
                g.stroke();
                this.drawBaseSkillSigil(g, 'thunder', x, y, radius * 0.72, color, alpha);
            } else if (effect.kind === 'lantern') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                g.circle(x, y, radius);
                g.stroke();
                this.drawBaseSkillSigil(g, 'lantern', x, y, radius * 0.7, color, alpha);
            } else if (effect.kind === 'frost') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2.5;
                g.circle(x, y, radius * 1.7);
                g.stroke();
                this.drawBaseSkillSigil(g, 'frost', x, y, radius * 0.72, color, alpha, progress * Math.PI);
            } else if (effect.kind === 'fountain') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                g.circle(x, y, radius * 1.55);
                g.stroke();
                this.drawBaseSkillSigil(g, 'fountain', x, y, radius * 0.75, color, alpha);
            } else if (effect.kind === 'bubble') {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2.5;
                g.circle(x, y, radius * 1.2);
                g.stroke();
                g.fillColor = new Color(color.r, color.g, color.b, Math.floor(alpha * 0.16));
                g.circle(x, y, radius * 1.2);
                g.fill();
            } else {
                g.strokeColor = new Color(color.r, color.g, color.b, alpha);
                g.lineWidth = 2;
                g.moveTo(x - radius, y);
                g.lineTo(x - radius * 0.36, y);
                g.moveTo(x + radius * 0.36, y);
                g.lineTo(x + radius, y);
                g.moveTo(x, y - radius);
                g.lineTo(x, y - radius * 0.36);
                g.moveTo(x, y + radius * 0.36);
                g.lineTo(x, y + radius);
                g.stroke();
            }

            if (effect.fusion) {
                g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, Math.floor(alpha * 0.78));
                g.lineWidth = 1.5;
                g.circle(x, y, radius * 1.15 + 3);
                g.stroke();
            }
        }
    }

    private drawPlayerHitFeedback(g: Graphics): void {
        if (this.playerHitFlash <= 0) return;
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        const strength = this.playerHitFlash / 0.18;
        const alpha = Math.floor((this.reduceFlash ? 18 : 48) * Math.max(0, strength));
        g.fillColor = new Color(255, 67, 116, alpha);
        g.rect(-halfW, halfH - 12, this.width, 12);
        g.rect(-halfW, -halfH, this.width, 12);
        g.rect(-halfW, -halfH, 12, this.height);
        g.rect(halfW - 12, -halfH, 12, this.height);
        g.fill();
    }

    private skillVisualColor(id: SkillId): Color {
        if (id === 'starlight') return new Color(102, 232, 222, 255);
        if (id === 'orbit') return new Color(167, 240, 189, 255);
        if (id === 'pulse') return new Color(255, 143, 185, 255);
        if (id === 'swift') return new Color(255, 178, 123, 255);
        if (id === 'magnet') return new Color(158, 184, 255, 255);
        if (id === 'vitality') return new Color(255, 111, 159, 255);
        if (id === 'moonblade') return new Color(200, 216, 255, 255);
        if (id === 'thunder') return new Color(255, 226, 110, 255);
        if (id === 'lantern') return new Color(255, 196, 107, 255);
        if (id === 'frost') return new Color(167, 232, 255, 255);
        if (id === 'fountain') return new Color(255, 125, 176, 255);
        return new Color(255, 185, 223, 255);
    }

    private drawEnemies(g: Graphics): void {
        for (const enemy of this.enemies) {
            const ex = this.getCameraScreenX(enemy.x);
            const bob = Math.sin(this.elapsedTotal * (enemy.kind === 'brute' ? 3.2 : 6.4) + ex * 0.03) * (enemy.kind === 'brute' ? 1 : 2);
            const ey = this.getCameraScreenY(enemy.y) + bob;
            const radius = enemy.radius;

            g.fillColor = new Color(43, 14, 40, 92);
            g.circle(ex, ey - radius * 0.86, radius * 0.8);
            g.fill();

            if (enemy.boss) {
                const phasePulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * (3 + enemy.bossPhase));
                const bossType = (this.bossRound - 1) % 3;
                g.fillColor = bossType === 0
                    ? new Color(112, 57, 95, 255)
                    : bossType === 1 ? new Color(126, 86, 52, 255) : new Color(70, 58, 123, 255);
                g.circle(ex, ey, radius);
                g.fill();
                g.strokeColor = C.gold;
                g.lineWidth = 4;
                g.circle(ex, ey, radius);
                g.stroke();
                g.strokeColor = new Color(C.danger.r, C.danger.g, C.danger.b, 110 + phasePulse * 85);
                g.lineWidth = 2;
                g.circle(ex, ey, radius + 9 + phasePulse * 3);
                g.stroke();
                for (const sign of [-1, 1]) {
                    g.fillColor = C.gold;
                    g.moveTo(ex + sign * radius * 0.42, ey + radius * 0.55);
                    g.lineTo(ex + sign * radius * 0.82, ey + radius * 1.15);
                    g.lineTo(ex + sign * radius * 0.14, ey + radius * 0.88);
                    g.close();
                    g.fill();
                }
                g.fillColor = C.outline;
                g.circle(ex - radius * 0.28, ey + radius * 0.15, 3);
                g.circle(ex + radius * 0.28, ey + radius * 0.15, 3);
                g.fill();
                g.strokeColor = C.cream;
                g.lineWidth = 2;
                g.moveTo(ex - radius * 0.28, ey - radius * 0.22);
                g.lineTo(ex, ey - radius * 0.38);
                g.lineTo(ex + radius * 0.28, ey - radius * 0.22);
                g.stroke();
                continue;
            }

            g.fillColor = enemy.kind === 'chaser' ? C.chaser : enemy.kind === 'runner' ? C.runner : C.brute;
            g.strokeColor = C.outline;
            g.lineWidth = 2;
            if (enemy.kind === 'runner') {
                g.roundRect(ex - radius * 1.42, ey - radius * 0.72, radius * 2.84, radius * 1.44, radius * 0.7);
                g.fill();
                g.roundRect(ex - radius * 1.42, ey - radius * 0.72, radius * 2.84, radius * 1.44, radius * 0.7);
                g.stroke();
                g.moveTo(ex + radius * 1.15, ey);
                g.lineTo(ex + radius * 1.72, ey + radius * 0.48);
                g.lineTo(ex + radius * 1.72, ey - radius * 0.48);
                g.close();
                g.fill();
                g.stroke();
            } else {
                g.circle(ex, ey, radius);
                g.fill();
                g.circle(ex, ey, radius);
                g.stroke();
                g.fillColor = enemy.kind === 'brute' ? C.brute : C.chaser;
                for (const sign of [-1, 1]) {
                    g.moveTo(ex + sign * radius * 0.58, ey + radius * 0.7);
                    g.lineTo(ex + sign * radius * 0.92, ey + radius * 1.14);
                    g.lineTo(ex + sign * radius * 0.3, ey + radius * 0.92);
                    g.close();
                    g.fill();
                    g.stroke();
                }
            }

            const eyeY = ey + radius * 0.08;
            const eyeSpread = enemy.kind === 'runner' ? radius * 0.58 : radius * 0.34;
            g.fillColor = C.outline;
            g.circle(ex - eyeSpread, eyeY, Math.max(1.5, radius * 0.09));
            g.circle(ex + eyeSpread, eyeY, Math.max(1.5, radius * 0.09));
            g.fill();
            g.strokeColor = C.outline;
            g.lineWidth = 1.5;
            g.moveTo(ex - radius * 0.2, ey - radius * 0.18);
            g.lineTo(ex, ey - radius * 0.3);
            g.lineTo(ex + radius * 0.2, ey - radius * 0.18);
            g.stroke();

            if (enemy.hp < enemy.maxHp) {
                const barWidth = radius * 2;
                const barY = ey + radius + 6;
                g.fillColor = C.panel;
                g.rect(ex - barWidth * 0.5, barY, barWidth, 4);
                g.fill();
                g.fillColor = C.danger;
                g.rect(ex - barWidth * 0.5, barY, barWidth * Math.max(0, enemy.hp / enemy.maxHp), 4);
                g.fill();
            }
            if (enemy.slowTimer > 0) {
                g.strokeColor = new Color(167, 232, 255, 150);
                g.lineWidth = 1.5;
                g.circle(ex, ey, radius + 5);
                g.stroke();
            }
            if (enemy.minion) {
                g.strokeColor = new Color(255, 213, 233, 130);
                g.lineWidth = 1;
                g.circle(ex, ey, radius + 2);
                g.stroke();
            }
        }
    }

    private drawProjectiles(g: Graphics): void {
        for (const projectile of this.projectiles) {
            const px = this.getCameraScreenX(projectile.x);
            const py = this.getCameraScreenY(projectile.y);
            const speed = Math.max(1, Math.hypot(projectile.vx, projectile.vy));
            const directionX = projectile.vx / speed;
            const directionY = projectile.vy / speed;
            const angle = Math.atan2(directionY, directionX);
            if (projectile.fusionId) {
                this.drawFusionProjectile(g, px, py, directionX, directionY, angle, projectile.fusionId);
            } else {
                const level = Math.max(1, this.skillLevels.starlight);
                const tailLength = 16 + level * 2.4;
                g.strokeColor = new Color(255, 225, 119, 104);
                g.lineWidth = 5;
                g.moveTo(px - directionX * 5, py - directionY * 5);
                g.lineTo(px - directionX * tailLength, py - directionY * tailLength);
                g.stroke();
                g.strokeColor = new Color(102, 232, 222, 112);
                g.lineWidth = 2;
                g.moveTo(px - directionX * 7, py - directionY * 7);
                g.lineTo(px - directionX * (tailLength + 7), py - directionY * (tailLength + 7));
                g.stroke();
                g.fillColor = new Color(255, 240, 170, 74);
                g.circle(px, py, PROJECTILE_RADIUS + 7);
                g.fill();
                g.fillColor = C.projectile;
                g.circle(px, py, PROJECTILE_RADIUS);
                g.fill();
                this.drawStarGlyph(g, px, py, PROJECTILE_RADIUS + 2, new Color(255, 246, 206, 255), 220, 4, angle);
            }
        }
    }

    private drawFusionProjectile(
        g: Graphics,
        px: number,
        py: number,
        directionX: number,
        directionY: number,
        angle: number,
        fusionId: FusionId,
    ): void {
        const recipe = FUSION_RECIPES[fusionId];
        if (!recipe) return;
        const colorA = this.skillVisualColor(recipe.pair[0]);
        const colorB = this.skillVisualColor(recipe.pair[1]);
        const sideX = -directionY;
        const sideY = directionX;
        const back = (distance: number): [number, number] => [
            px - directionX * distance,
            py - directionY * distance,
        ];
        const sidePoint = (distance: number, offset: number): [number, number] => [
            px - directionX * distance + sideX * offset,
            py - directionY * distance + sideY * offset,
        ];
        const line = (from: [number, number], to: [number, number]): void => {
            g.moveTo(from[0], from[1]);
            g.lineTo(to[0], to[1]);
        };

        if (fusionId === 'starlight-orbit') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 150);
            g.lineWidth = 2;
            line(sidePoint(7, 5), sidePoint(39, 5));
            line(sidePoint(7, -5), sidePoint(39, -5));
            g.stroke();
            g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, 195);
            g.circle(px, py, 13);
            g.stroke();
            this.drawStarGlyph(g, px, py, 8, C.gold, 235, 6, angle + this.elapsedTotal * 3);
        } else if (fusionId === 'pulse-starlight') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 145);
            g.lineWidth = 3;
            line(back(5), back(45));
            g.stroke();
            g.fillColor = new Color(C.gold.r, C.gold.g, C.gold.b, 235);
            g.moveTo(px + directionX * 16, py + directionY * 16);
            g.lineTo(px - directionX * 8 + sideX * 7, py - directionY * 8 + sideY * 7);
            g.lineTo(px - directionX * 3, py - directionY * 3);
            g.lineTo(px - directionX * 8 - sideX * 7, py - directionY * 8 - sideY * 7);
            g.close();
            g.fill();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 185);
            g.lineWidth = 2;
            g.circle(px - directionX * 25, py - directionY * 25, 9);
            g.stroke();
        } else if (fusionId === 'starlight-swift') {
            this.drawTrailWing(g, px, py, directionX, directionY, 54, colorB, 150, 3);
            this.drawStarGlyph(g, px, py, 9, C.gold, 235, 5, angle);
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 125);
            g.lineWidth = 2;
            g.circle(px, py, 14);
            g.stroke();
        } else if (fusionId === 'magnet-starlight') {
            this.drawCurvedTether(g, px, py, ...back(50), 13, colorB, 138, 2.5);
            this.drawMagnetGlyph(g, px, py, 10, colorB, 210, angle + Math.PI / 2);
            this.drawStarGlyph(g, px + directionX * 5, py + directionY * 5, 7, C.gold, 225, 4, angle);
        } else if (fusionId === 'starlight-vitality') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 125);
            g.lineWidth = 3;
            line(back(4), back(34));
            g.stroke();
            this.drawHeartGlyph(g, px, py, 9, colorB, 220);
            this.drawStarGlyph(g, px + directionX * 12, py + directionY * 12, 5, C.gold, 220, 4, angle);
        } else if (fusionId === 'orbit-pulse') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 195);
            g.lineWidth = 2;
            g.circle(px, py, 13);
            g.stroke();
            for (let i = 0; i < 5; i++) {
                const petalAngle = this.elapsedTotal * 2 + i * Math.PI * 2 / 5;
                this.drawPetalGlyph(g, px + Math.cos(petalAngle) * 15, py + Math.sin(petalAngle) * 15, 8, petalAngle, colorB, 180);
            }
            this.drawStarGlyph(g, px, py, 7, C.gold, 230, 5, angle);
        } else if (fusionId === 'orbit-swift') {
            this.drawArcLine(g, px, py, 28, 12, angle + Math.PI * 0.35, angle + Math.PI * 1.65, colorA, 160, 2.5);
            this.drawTrailWing(g, px, py, directionX, directionY, 44, colorB, 150, 2.5);
            this.drawStarGlyph(g, px, py, 7, C.gold, 225, 5, angle);
        } else if (fusionId === 'magnet-orbit') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 165);
            g.lineWidth = 2;
            g.circle(px, py, 15);
            g.stroke();
            this.drawMagnetGlyph(g, px, py, 9, colorB, 205, angle);
            this.drawStarGlyph(g, px + directionX * 9, py + directionY * 9, 4, C.gold, 220, 4, angle);
        } else if (fusionId === 'orbit-vitality') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 175);
            g.lineWidth = 2;
            g.circle(px, py, 14);
            g.stroke();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 135);
            g.circle(px, py, 20);
            g.stroke();
            this.drawHeartGlyph(g, px, py, 7, colorB, 220);
        } else if (fusionId === 'pulse-swift') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 155);
            g.lineWidth = 2.5;
            line(back(4), back(44));
            g.stroke();
            this.drawTrailWing(g, px, py, directionX, directionY, 38, colorB, 145, 2.5);
            this.drawPetalGlyph(g, px, py, 11, angle, C.pulse, 230);
            this.drawStarGlyph(g, px, py, 5, C.gold, 225, 4, angle);
        } else if (fusionId === 'magnet-pulse') {
            g.strokeColor = new Color(colorA.r, colorA.g, colorA.b, 175);
            g.lineWidth = 2;
            g.circle(px, py, 14);
            g.stroke();
            g.strokeColor = new Color(colorB.r, colorB.g, colorB.b, 130);
            g.circle(px, py, 22);
            g.stroke();
            this.drawMagnetGlyph(g, px, py, 8, colorA, 220, angle);
        } else if (fusionId === 'pulse-vitality') {
            for (let i = 0; i < 5; i++) {
                const petalAngle = this.elapsedTotal * 1.7 + i * Math.PI * 2 / 5;
                this.drawPetalGlyph(g, px, py, 14, petalAngle, colorA, 175);
            }
            this.drawHeartGlyph(g, px, py, 6, colorB, 230);
        } else if (fusionId === 'magnet-swift') {
            this.drawTrailWing(g, px, py, directionX, directionY, 49, colorB, 155, 2.8);
            this.drawMagnetGlyph(g, px, py, 8, colorA, 205, angle + Math.PI / 2);
            this.drawStarGlyph(g, px, py, 5, C.gold, 220, 5, angle);
        } else if (fusionId === 'swift-vitality') {
            for (let i = 0; i < 3; i++) {
                this.drawArcLine(g, px - directionX * i * 5, py - directionY * i * 5, 17 + i * 4, 10 + i * 2, angle - Math.PI * 0.8, angle + Math.PI * 0.8, i === 0 ? colorB : colorA, 125 - i * 18, 2.2);
            }
            this.drawHeartGlyph(g, px, py, 7, colorB, 220);
        } else if (fusionId === 'magnet-vitality') {
            this.drawArcLine(g, px, py, 26, 15, angle - Math.PI, angle, colorA, 125, 2);
            this.drawMagnetGlyph(g, px - directionX * 4, py - directionY * 4, 7, colorA, 180, angle);
            this.drawHeartGlyph(g, px + directionX * 9, py + directionY * 9, 5, colorB, 225);
        } else {
            g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, 145);
            g.lineWidth = 2;
            line(back(5), back(42));
            g.stroke();
            this.drawCompositeFusionSigil(g, recipe, px, py, 14, 225, angle);
        }
    }

    private drawXpGems(g: Graphics): void {
        let magnetLines = 0;
        for (const gem of this.xpGems) {
            const gx = this.getCameraScreenX(gem.x);
            const gy = this.getCameraScreenY(gem.y);
            if (this.skillLevels.magnet > 0 && gem.magnetized && magnetLines < 18) {
                const px = this.getCameraScreenX(this.playerX);
                const py = this.getCameraScreenY(this.playerY);
                const magnetColor = new Color(158, 184, 255, 58);
                const bend = Math.sin(gx * 0.025 + magnetLines) * (6 + magnetLines % 3 * 2);
                this.drawCurvedTether(g, gx, gy, px, py, bend, magnetColor, magnetColor.a, 1.5);
                magnetLines++;
            }
            g.strokeColor = new Color(255, 242, 177, 210);
            g.lineWidth = 1.5;
            g.fillColor = C.xp;
            g.moveTo(gx, gy + 8);
            g.lineTo(gx + 7, gy);
            g.lineTo(gx, gy - 8);
            g.lineTo(gx - 7, gy);
            g.close();
            g.fill();
            g.stroke();
        }
    }

    private drawBossArena(g: Graphics): void {
        if (this.bossState === 'none') return;
        const cx = this.getCameraScreenX(this.bossArenaX);
        const cy = this.getCameraScreenY(this.bossArenaY);
        const warning = this.bossState === 'warning';
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * (warning ? 9 : 3.2));
        const color = warning ? C.danger : new Color(255, 181, 218, 255);
        g.strokeColor = new Color(color.r, color.g, color.b, Math.floor((warning ? 150 : 105) + pulse * 45));
        g.lineWidth = warning ? 5 : 3.5;
        g.circle(cx, cy, this.bossArenaRadius);
        g.stroke();
        g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, 125);
        g.lineWidth = 1.5;
        g.circle(cx, cy, this.bossArenaRadius - 7);
        g.stroke();
        for (let i = 0; i < 24; i++) {
            const angle = i * Math.PI * 2 / 24;
            const inner = this.bossArenaRadius - 3;
            const outer = this.bossArenaRadius + (i % 3 === 0 ? 12 : 7);
            g.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            g.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
        }
        g.stroke();
        if (warning) {
            const ratio = 1 - this.bossWarningTimer / BOSS_WARNING_TIME;
            g.fillColor = new Color(C.danger.r, C.danger.g, C.danger.b, 34);
            g.circle(cx, cy, this.bossArenaRadius * Math.max(0.08, ratio));
            g.fill();
        }
    }

    private drawBossChest(g: Graphics): void {
        if (this.bossState !== 'chest') return;
        const x = this.getCameraScreenX(this.bossChestX);
        const y = this.getCameraScreenY(this.bossChestY);
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * 5);
        g.fillColor = new Color(29, 13, 30, 150);
        g.ellipse(x, y - 18, 29, 9);
        g.fill();
        g.fillColor = new Color(111, 55, 42, 255);
        g.roundRect(x - 24, y - 20, 48, 28, 7);
        g.fill();
        g.strokeColor = C.gold;
        g.lineWidth = 3;
        g.roundRect(x - 24, y - 20, 48, 28, 7);
        g.stroke();
        g.fillColor = new Color(255, 210, 98, 255);
        g.roundRect(x - 4, y - 14, 8, 16, 3);
        g.fill();
        g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, 90 + pulse * 90);
        g.lineWidth = 2;
        g.circle(x, y - 5, 35 + pulse * 7);
        g.stroke();
    }

    private drawBossHud(g: Graphics): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        if (this.bossState === 'warning') {
            const width = 310;
            g.fillColor = new Color(49, 13, 37, 225);
            g.roundRect(-width * 0.5, halfH - 158, width, 44, 16);
            g.fill();
            g.strokeColor = new Color(C.danger.r, C.danger.g, C.danger.b, 190);
            g.lineWidth = 2;
            g.roundRect(-width * 0.5, halfH - 158, width, 44, 16);
            g.stroke();
            g.fillColor = C.danger;
            g.roundRect(-width * 0.5 + 8, halfH - 120, width - 16, 5, 2.5);
            g.fill();
            return;
        }
        if (this.bossState !== 'active') return;
        const boss = this.enemies.find((enemy) => enemy.boss);
        if (!boss) return;
        const width = Math.min(430, this.width * 0.48);
        const ratio = Math.max(0, boss.hp / Math.max(1, boss.maxHp));
        g.fillColor = new Color(29, 11, 32, 218);
        g.roundRect(-width * 0.5, halfH - 164, width, 34, 14);
        g.fill();
        g.strokeColor = new Color(C.gold.r, C.gold.g, C.gold.b, 160);
        g.lineWidth = 1.5;
        g.roundRect(-width * 0.5, halfH - 164, width, 34, 14);
        g.stroke();
        g.fillColor = new Color(49, 18, 40, 230);
        g.roundRect(-width * 0.5 + 54, halfH - 146, width - 68, 11, 5.5);
        g.fill();
        g.fillColor = C.danger;
        g.roundRect(-width * 0.5 + 55, halfH - 145, (width - 70) * ratio, 9, 4.5);
        g.fill();
        this.drawStarGlyph(g, -width * 0.5 + 28, halfH - 146, 12, C.gold, 230, 6);
        if (this.bossSlamTelegraph > 0) {
            g.strokeColor = new Color(C.danger.r, C.danger.g, C.danger.b, 180);
            g.lineWidth = 4;
            const bossScreenX = this.getCameraScreenX(boss.x);
            const bossScreenY = this.getCameraScreenY(boss.y);
            g.circle(bossScreenX, bossScreenY, this.bossSlamRadius);
            g.stroke();
        }
    }

    private drawRandomEventHud(g: Graphics): void {
        const halfH = this.height * 0.5;
        const width = 180;
        const ratio = this.clamp(this.astralGauge / ASTRAL_GAUGE_MAX, 0, 1);
        for (const hazard of this.eventHazards) {
            const x = this.getCameraScreenX(hazard.x);
            const y = this.getCameraScreenY(hazard.y);
            const progress = this.clamp(hazard.age / hazard.duration, 0, 1);
            g.strokeColor = new Color(C.danger.r, C.danger.g, C.danger.b, 150 + progress * 80);
            g.lineWidth = 3;
            g.circle(x, y, hazard.radius);
            g.stroke();
            g.fillColor = new Color(C.danger.r, C.danger.g, C.danger.b, Math.floor(22 + progress * 42));
            g.circle(x, y, hazard.radius * progress);
            g.fill();
            this.drawStarGlyph(g, x, y, 10 + progress * 8, C.gold, 130 + progress * 100, 5, progress * Math.PI);
        }
        g.fillColor = new Color(27, 13, 40, 190);
        g.roundRect(-width * 0.5, halfH - 108, width, 8, 4);
        g.fill();
        if (ratio > 0) {
            g.fillColor = new Color(174, 150, 255, 220);
            g.roundRect(-width * 0.5 + 1, halfH - 107, (width - 2) * ratio, 6, 3);
            g.fill();
        }
        if (this.randomEventId) {
            const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTotal * 4);
            g.strokeColor = new Color(174, 150, 255, 120 + pulse * 90);
            g.lineWidth = 2;
            g.roundRect(-width * 0.5 - 3, halfH - 111, width + 6, 14, 7);
            g.stroke();
            const px = this.getCameraScreenX(this.playerX);
            const py = this.getCameraScreenY(this.playerY);
            const eventColor = this.randomEventId === 'star-tide'
                ? new Color(112, 224, 255, 255)
                : this.randomEventId === 'bounty'
                    ? C.gold
                    : this.randomEventId === 'frost-storm'
                        ? C.frost
                        : this.randomEventId === 'meteor-rain'
                            ? C.fountain
                            : C.vitality;
            const eventAlpha = this.reduceFlash ? 72 : 126;
            this.drawArcLine(g, px, py, 58 + pulse * 8, 40 + pulse * 5, -0.5, Math.PI * 1.35, eventColor, eventAlpha, 3);
            this.drawArcLine(g, px, py, 68 + (1 - pulse) * 8, 49 + (1 - pulse) * 5, Math.PI * 0.5, Math.PI * 2.2, C.gold, eventAlpha * 0.55, 1.5);
        }
    }

    private drawCombatHud(g: Graphics): void {
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        const panelFill = new Color(35, 16, 42, 229);
        const panelBorder = new Color(255, 222, 239, 76);
        this.drawSoftPanel(g, -halfW + 20, halfH - 100, 326, 88, 22, panelFill, panelBorder, 78);
        this.drawSoftPanel(g, -150, halfH - 94, 300, 82, 24, panelFill, panelBorder, 78);
        this.drawSoftPanel(g, halfW - 272, halfH - 94, 252, 82, 22, panelFill, panelBorder, 78);
        g.fillColor = C.danger;
        g.roundRect(-halfW + 48, halfH - 98, 278, 3, 1.5);
        g.fill();
        g.fillColor = C.player;
        g.roundRect(-120, halfH - 92, 240, 3, 1.5);
        g.fill();
        g.fillColor = C.xp;
        g.roundRect(halfW - 242, halfH - 92, 212, 3, 1.5);
        g.fill();

        const hpRatio = this.maxHp > 0 ? this.hp / this.maxHp : 0;
        g.fillColor = new Color(17, 29, 34, 210);
        g.roundRect(-halfW + 38, halfH - 57, 278, 12, 6);
        g.fill();
        g.fillColor = C.danger;
        if (hpRatio > 0) {
            g.roundRect(-halfW + 40, halfH - 55, 274 * hpRatio, 8, 4);
            g.fill();
        }
        const xpRatio = this.xp / Math.max(1, this.xpToNext());
        g.fillColor = new Color(17, 29, 34, 210);
        g.roundRect(-halfW + 38, halfH - 95, 278, 7, 3.5);
        g.fill();
        g.fillColor = C.xp;
        if (xpRatio > 0) {
            g.roundRect(-halfW + 39, halfH - 94, 276 * Math.min(1, xpRatio), 5, 2.5);
            g.fill();
        }
        const stageRatio = (this.effectiveElapsed % THREAT_DURATION) / THREAT_DURATION;
        g.fillColor = new Color(17, 29, 34, 210);
        g.roundRect(-120, halfH - 95, 240, 7, 3.5);
        g.fill();
        g.fillColor = C.player;
        if (stageRatio > 0) {
            g.roundRect(-119, halfH - 94, 238 * stageRatio, 5, 2.5);
            g.fill();
        }
        g.fillColor = new Color(17, 7, 24, 88);
        g.circle(halfW - 50, halfH - 118, 25);
        g.fill();
        g.fillColor = new Color(62, 27, 64, 242);
        g.circle(halfW - 52, halfH - 116, 24);
        g.fill();
        g.strokeColor = new Color(255, 231, 241, 86);
        g.lineWidth = 1.5;
        g.circle(halfW - 52, halfH - 116, 24);
        g.stroke();
        g.fillColor = C.ink;
        g.rect(halfW - 60, halfH - 127, 5, 22);
        g.rect(halfW - 48, halfH - 127, 5, 22);
        g.fill();

        if (this.state !== 'running') {
            return;
        }

        const skillIds = this.visibleSkillBarIds();
        const maxSlots = Math.max(skillIds.length, this.fusionSlots.length, 1);
        const shelfWidth = Math.max(120, maxSlots * 58 + 36);
        this.drawSoftPanel(
            g,
            -shelfWidth * 0.5,
            -halfH + 8,
            shelfWidth,
            116,
            22,
            new Color(37, 16, 43, 196),
            new Color(255, 224, 239, 54),
            42,
        );
        const helpPillWidth = Math.min(560, Math.max(280, this.helpLabel.string.length * 17 + 42));
        g.fillColor = new Color(31, 13, 38, 198);
        g.roundRect(-helpPillWidth * 0.5, -halfH + 132, helpPillWidth, 30, 15);
        g.fill();
        g.strokeColor = new Color(255, 221, 237, 46);
        g.lineWidth = 1;
        g.roundRect(-helpPillWidth * 0.5, -halfH + 132, helpPillWidth, 30, 15);
        g.stroke();
        g.fillColor = new Color(39, 20, 49, 224);
        g.roundRect(halfW - 122, -halfH + 27, 104, 26, 13);
        g.fill();
        g.strokeColor = new Color(255, 221, 237, 52);
        g.lineWidth = 1;
        g.roundRect(halfW - 122, -halfH + 27, 104, 26, 13);
        g.stroke();

        const baseX = this.joystickActive ? this.joystickOriginX : -halfW + 92;
        const baseY = this.joystickActive ? this.joystickOriginY : -halfH + 92;
        g.strokeColor = new Color(237, 232, 204, 125);
        g.lineWidth = 3;
        g.circle(baseX, baseY, JOYSTICK_RADIUS + 18);
        g.circle(baseX, baseY, JOYSTICK_RADIUS);
        g.stroke();
        const knobX = this.joystickActive ? this.joystickKnobX : baseX + 20;
        const knobY = this.joystickActive ? this.joystickKnobY : baseY + 20;
        g.fillColor = new Color(80, 225, 210, 155);
        g.circle(knobX, knobY, 28);
        g.fill();

        if (this.state === 'running') {
            for (let i = 0; i < skillIds.length; i++) {
                const id = skillIds[i];
                const x = this.skillBarX(i, skillIds.length);
                const width = 42;
                const pulseDuration = this.skillPulseTimers[id as SkillId];
                if (pulseDuration > 0) {
                    const pulse = Math.sin((1 - Math.min(1, pulseDuration / 0.28)) * Math.PI);
                    g.fillColor = new Color(255, 232, 244, Math.floor(22 + pulse * 48));
                    g.roundRect(x - width * 0.5 - 3, -halfH + 64, width + 6, 44, 15);
                    g.fill();
                }
                g.fillColor = C.card;
                g.roundRect(x - width * 0.5, -halfH + 66, width, 40, 12);
                g.fill();
                g.strokeColor = C.cardBorder;
                g.lineWidth = 1;
                g.roundRect(x - width * 0.5, -halfH + 66, width, 40, 12);
                g.stroke();
            }
            for (let i = 0; i < this.fusionSlots.length; i++) {
                const fusion = this.fusionSlots[i];
                const x = this.skillBarX(i, this.fusionSlots.length);
                const recipe = FUSION_RECIPES[fusion.id];
                const pulseDuration = recipe
                    ? Math.max(this.skillPulseTimers[recipe.pair[0]], this.skillPulseTimers[recipe.pair[1]])
                    : 0;
                if (pulseDuration > 0) {
                    const pulse = Math.sin((1 - Math.min(1, pulseDuration / 0.28)) * Math.PI);
                    g.fillColor = new Color(C.gold.r, C.gold.g, C.gold.b, Math.floor(24 + pulse * 52));
                    g.roundRect(x - 19, -halfH + 17, 38, 42, 14);
                    g.fill();
                }
                g.fillColor = fusion.level >= MAX_FUSION_LEVEL ? new Color(82, 57, 36, 245) : new Color(73, 34, 66, 245);
                g.roundRect(x - 17, -halfH + 20, 34, 34, 11);
                g.fill();
                g.strokeColor = C.gold;
                g.lineWidth = 1.5;
                g.roundRect(x - 17, -halfH + 20, 34, 34, 11);
                g.stroke();
            }
        }
    }

    private drawOverlay(g: Graphics): void {
        if (this.state === 'running' || this.state === 'home') {
            return;
        }
        const halfW = this.width * 0.5;
        const halfH = this.height * 0.5;
        g.fillColor = this.state === 'levelup' ? new Color(25, 8, 29, 146) : C.overlay;
        g.rect(-halfW, -halfH, this.width, this.height);
        g.fill();

        if (this.state === 'difficulty') {
            for (let i = 0; i < 3; i++) {
                const x = (i - 1) * 340;
                const profile = DIFFICULTY_PROFILES[(['simple', 'hard', 'hell'] as DifficultyId[])[i]];
                const accent = i === 0 ? C.orbit : i === 1 ? C.pulse : C.danger;
                this.drawSoftPanel(
                    g,
                    x - 150,
                    -88,
                    300,
                    238,
                    22,
                    new Color(45, 18, 48, 246),
                    new Color(accent.r, accent.g, accent.b, 178),
                    96,
                );
                g.fillColor = new Color(accent.r, accent.g, accent.b, 205);
                g.roundRect(x - 138, 132, 276, 3, 1.5);
                g.fill();
                if (profile.id === this.difficulty) {
                    g.strokeColor = C.gold;
                    g.lineWidth = 3;
                    g.roundRect(x - 144, 139, 288, 6, 3);
                    g.stroke();
                }
            }
        } else if (this.state === 'levelup') {
            this.drawSoftPanel(
                g,
                -270,
                142,
                540,
                84,
                24,
                new Color(31, 13, 39, 218),
                new Color(255, 229, 242, 66),
                76,
            );
            for (let i = 0; i < 3; i++) {
                const x = (i - 1) * 340;
                const choice = this.upgradeChoices[i];
                const accent = choice ? this.getChoiceAccent(choice) : C.muted;
                this.drawSoftPanel(
                    g,
                    x - 150,
                    -95,
                    300,
                    232,
                    22,
                    new Color(45, 18, 48, 246),
                    new Color(255, 231, 243, 104),
                    94,
                );
                g.fillColor = new Color(19, 8, 27, 170);
                g.circle(x, 82, 43);
                g.fill();
                g.strokeColor = accent;
                g.lineWidth = 2;
                g.circle(x, 82, 43);
                g.stroke();
                g.fillColor = new Color(accent.r, accent.g, accent.b, 225);
                g.roundRect(x - 138, 116, 276, 3, 1.5);
                g.fill();
                g.fillColor = new Color(18, 8, 25, 128);
                g.roundRect(x - 106, -90, 212, 26, 12);
                g.fill();
                if (choice && this.isFusionChoice(choice)) {
                    const fusionId = choice.slice(choice.indexOf(':') + 1);
                    const recipe = FUSION_RECIPES[fusionId];
                    if (recipe) {
                        const colorA = this.skillVisualColor(recipe.pair[0]);
                        const colorB = this.skillVisualColor(recipe.pair[1]);
                        g.fillColor = new Color(colorA.r, colorA.g, colorA.b, 210);
                        g.circle(x - 49, 82, 11);
                        g.fill();
                        g.fillColor = new Color(colorB.r, colorB.g, colorB.b, 210);
                        g.circle(x + 49, 82, 11);
                        g.fill();
                        this.drawStarGlyph(g, x - 49, 82, 6, colorA, 220, 4, Math.PI / 4);
                        this.drawStarGlyph(g, x + 49, 82, 6, colorB, 220, 4, Math.PI / 4);
                    }
                }
            }
        } else if (this.state === 'shop') {
            const xs = [-340, 0, 340];
            for (const x of xs) {
                g.fillColor = C.card;
                g.roundRect(x - 150, 0, 300, 160, 18);
                g.fill();
                g.strokeColor = C.cardBorder;
                g.lineWidth = 2;
                g.roundRect(x - 150, 0, 300, 160, 18);
                g.stroke();
            }
            for (const x of [-170, 170]) {
                g.fillColor = new Color(31, 57, 54, 245);
                g.roundRect(x - 150, -165, 300, 130, 18);
                g.fill();
                g.strokeColor = C.button;
                g.lineWidth = 2;
                g.roundRect(x - 150, -165, 300, 130, 18);
                g.stroke();
            }
            g.fillColor = C.button;
            g.roundRect(-125, this.footerBottomY(64), 250, 64, 22);
            g.fill();
        } else if (this.state === 'fusion') {
            for (let i = 0; i < 6; i++) {
                const x = (i % 3 - 1) * 330;
                const y = i < 3 ? 95 : -25;
                g.fillColor = this.fusionSelection.indexOf(SKILL_ORDER[i]) >= 0 ? new Color(49, 91, 81, 245) : C.card;
                g.roundRect(x - 150, y - 46, 300, 92, 16);
                g.fill();
                g.strokeColor = this.fusionSelection.indexOf(SKILL_ORDER[i]) >= 0 ? C.xp : C.cardBorder;
                g.lineWidth = 2;
                g.roundRect(x - 150, y - 46, 300, 92, 16);
                g.stroke();
            }
            const footerY = this.footerBottomY(58);
            g.fillColor = this.fusionSelection.length === 2 ? C.button : C.disabled;
            g.roundRect(-150, footerY, 300, 58, 18);
            g.fill();
            g.fillColor = C.panelSoft;
            g.roundRect(-470, footerY, 180, 58, 18);
            g.fill();
        } else if (this.state === 'chest') {
            for (let i = 0; i < 3; i++) {
                const x = (i - 1) * 340;
                this.drawSoftPanel(
                    g,
                    x - 140,
                    -88,
                    280,
                    226,
                    22,
                    new Color(63, 31, 54, 248),
                    new Color(C.gold.r, C.gold.g, C.gold.b, 176),
                    92,
                );
            }
        } else if (this.state === 'paused') {
            const xs = [-360, 0, 360];
            for (const x of xs) {
                g.fillColor = C.card;
                g.roundRect(x - 135, -11, 270, 112, 18);
                g.fill();
            }
            for (const x of [-170, 170]) {
                g.fillColor = C.panelSoft;
                g.roundRect(x - 150, -141, 300, 72, 16);
                g.fill();
            }
            for (const x of [-300, 0, 300]) {
                g.fillColor = C.panelSoft;
                g.roundRect(x - 90, -204, 180, 46, 14);
                g.fill();
                g.strokeColor = new Color(255, 226, 239, 42);
                g.lineWidth = 1;
                g.roundRect(x - 90, -204, 180, 46, 14);
                g.stroke();
            }
        } else if (this.state === 'endingConfirm') {
            for (const x of [-190, 190]) {
                g.fillColor = x < 0 ? C.panelSoft : C.danger;
                g.roundRect(x - 150, -40, 300, 120, 20);
                g.fill();
            }
        } else if (this.state === 'leaderboard' || this.state === 'social') {
            g.fillColor = C.panelSoft;
            g.roundRect(-480, -190, 960, 390, 26);
            g.fill();
            g.strokeColor = C.cardBorder;
            g.lineWidth = 2;
            g.roundRect(-480, -190, 960, 390, 26);
            g.stroke();
            g.fillColor = C.button;
            g.roundRect(-150, this.footerBottomY(62), 300, 62, 20);
            g.fill();
        } else if (this.state === 'dead') {
            g.fillColor = C.button;
            g.roundRect(-420, -146, 250, 72, 22);
            g.fill();
            g.fillColor = C.panelSoft;
            g.roundRect(-90, -146, 180, 72, 22);
            g.fill();
            g.roundRect(140, -146, 250, 72, 22);
            g.fill();
            g.strokeColor = C.cardBorder;
            g.lineWidth = 2;
            g.roundRect(140, -146, 250, 72, 22);
            g.stroke();
        }
    }

    private updateLabels(): void {
        const showingHome = this.state === 'home';
        this.setHomeVisible(showingHome);
        const showCombatHud = this.state === 'running';
        this.hudHp.node.active = showCombatHud;
        this.hudLevel.node.active = showCombatHud;
        this.hudTimer.node.active = showCombatHud;
        this.hudClock.node.active = showCombatHud;
        this.hudStats.node.active = showCombatHud;
        this.dustLabel.node.active = showCombatHud;
        this.debugLabel.node.active = false;
        this.helpLabel.node.active = !showingHome && this.state === 'running';
        this.autoLabel.node.active = !showingHome && this.state === 'running';
        for (const label of this.skillLabels) label.node.active = !showingHome && this.state === 'running';
        if (showingHome) {
            this.updateHomeLabels();
            this.updateModalLabels();
            this.updateSkillIconVisuals();
            return;
        }
        this.hudHp.string = `生命  ${Math.ceil(this.hp)} / ${this.maxHp}${this.shield > 0 ? `  护盾 ${Math.ceil(this.shield)}` : ''}`;
        this.hudLevel.string = `${this.getDifficultyProfile().name} · LV ${this.level} · 技能 ${this.selectedSkillIds.length}/${MAX_SELECTED_BASE_SKILLS}${this.fullBuildUnlocked ? ` · 补给 ${this.supplyMeter}/5` : ''}`;
        const bossCountdown = Math.max(0, Math.ceil(this.nextBossAt - this.effectiveElapsed));
        this.hudTimer.string = `阶段 ${this.threatTier} · ${this.getThreatDisplayName()} · Boss ${this.bossState === 'active' ? '战' : this.formatTime(bossCountdown)}`;
        this.hudClock.string = this.formatTime(this.effectiveElapsed);
        this.hudStats.string = `击杀 ${this.kills}  ·  敌 ${this.enemies.length} · 融合 ${this.fusionSlots.length}/${MAX_FUSION_SLOTS}`;
        this.dustLabel.string = `星屑 ${this.dust}  ·  补给券 ${this.vouchers}`;
        this.debugLabel.string = `FPS ${Math.round(this.smoothedFps)}  ENEMY ${this.enemies.length}  SHOT ${this.projectiles.length}  XP ${this.xpGems.length}`;
        this.helpLabel.node.active = this.state === 'running';
        this.autoLabel.node.active = this.state === 'running';
        if (this.state === 'running') {
            const eventDef = this.randomEventId
                ? RANDOM_EVENT_DEFS.find((event) => event.id === this.randomEventId)
                : this.pendingRandomEvent
                    ? RANDOM_EVENT_DEFS.find((event) => event.id === this.pendingRandomEvent)
                    : null;
            if (this.bossState === 'warning') {
                this.helpLabel.string = `${this.getBossName()} 即将到来 · ${Math.ceil(this.bossWarningTimer)} 秒`;
            } else if (this.bossState === 'active') {
                const boss = this.enemies.find((enemy) => enemy.boss);
                this.helpLabel.string = `${this.getBossName()} · 第 ${boss?.bossPhase ?? 1} 阶段 · 注意红色范围预警`;
            } else if (this.bossState === 'chest') {
                this.helpLabel.string = '靠近宝箱打开三选一奖励';
            } else if (this.pendingRandomEvent && eventDef) {
                this.helpLabel.string = `星象预警 · ${eventDef.name} · ${Math.ceil(this.randomEventWarning)} 秒`;
            } else if (eventDef) {
                this.helpLabel.string = `${eventDef.name} · ${Math.ceil(this.randomEventTimer)} 秒`;
            } else {
                this.helpLabel.string = this.getTutorialText();
            }
        }
        const visibleSkills = this.visibleSkillBarIds();
        for (let i = 0; i < this.skillLabels.length; i++) {
            const item = visibleSkills[i];
            const label = this.skillLabels[i];
            label.node.setPosition(this.skillBarX(i, visibleSkills.length), -this.height * 0.5 + 64, 0);
            if (item && item !== 'fusion') {
                const level = this.skillLevels[item as SkillId];
                label.string = level >= MAX_SKILL_LEVEL ? 'MAX' : `Lv${level}`;
                label.color = C.ink;
            } else {
                label.string = '';
            }
        }
        for (let i = 0; i < this.fusionBarLabels.length; i++) {
            const fusion = this.fusionSlots[i];
            const label = this.fusionBarLabels[i];
            label.node.active = this.state === 'running' && Boolean(fusion);
            if (!fusion) continue;
            label.string = fusion.level >= MAX_FUSION_LEVEL ? 'MAX' : `Lv${fusion.level}`;
            label.node.setPosition(this.skillBarX(i, Math.max(1, this.fusionSlots.length)), -this.height * 0.5 + 17, 0);
        }
        this.updateModalLabels();
        this.updateSkillIconVisuals();
    }

    private visibleSkillBarIds(): SkillBarId[] {
        return [...this.selectedSkillIds];
    }

    private skillBarX(index: number, count: number): number {
        const spacing = 58;
        return (index - (count - 1) * 0.5) * spacing;
    }

    private updateSkillIconVisuals(): void {
        const halfH = this.height * 0.5;
        const ids = this.visibleSkillBarIds();
        for (let i = 0; i < this.skillBarIcons.length; i++) {
            const sprite = this.skillBarIcons[i];
            const id = ids[i];
            const visible = this.state === 'running' && Boolean(id);
            sprite.node.active = visible;
            if (!visible || !id) continue;
            const frame = id === 'fusion' ? null : this.skillIconFrames.get(id as SkillId);
            sprite.spriteFrame = frame ?? null;
            sprite.color = new Color(255, 255, 255, 255);
            const transform = sprite.node.getComponent(UITransform);
            const size = 36;
            transform?.setContentSize(size, size);
            sprite.node.setPosition(this.skillBarX(i, ids.length), -halfH + 84, 0);
            const pulseTime = id === 'fusion' ? 0 : this.skillPulseTimers[id as SkillId];
            const pulse = pulseTime > 0 ? Math.sin((1 - Math.min(1, pulseTime / 0.28)) * Math.PI) * 0.1 : 0;
            sprite.node.setScale(1 + Math.max(0, pulse), 1 + Math.max(0, pulse), 1);
        }

        for (let i = 0; i < this.fusionBarIcons.length; i++) {
            const sprite = this.fusionBarIcons[i];
            const fusion = this.fusionSlots[i];
            const visible = this.state === 'running' && Boolean(fusion);
            sprite.node.active = visible;
            if (!visible || !fusion) continue;
            sprite.spriteFrame = this.fusionIconFrames.get(fusion.id) ?? null;
            sprite.color = new Color(255, 255, 255, 255);
            sprite.node.getComponent(UITransform)?.setContentSize(30, 30);
            const count = Math.max(1, this.fusionSlots.length);
            sprite.node.setPosition(this.skillBarX(i, count), -halfH + 38, 0);
            const recipe = FUSION_RECIPES[fusion.id];
            const pulseTime = recipe
                ? Math.max(this.skillPulseTimers[recipe.pair[0]], this.skillPulseTimers[recipe.pair[1]])
                : 0;
            const pulse = pulseTime > 0 ? Math.sin((1 - Math.min(1, pulseTime / 0.28)) * Math.PI) * 0.1 : 0;
            sprite.node.setScale(1 + Math.max(0, pulse), 1 + Math.max(0, pulse), 1);
        }

        const showCards = this.state === 'levelup';
        const cardXs = [-340, 0, 340];
        for (let i = 0; i < this.cardSkillIcons.length; i++) {
            const sprite = this.cardSkillIcons[i];
            const choice = this.upgradeChoices[i];
            const skillId = choice && this.isSkillChoice(choice) ? choice : null;
            const fusionId = choice && this.isFusionChoice(choice)
                ? choice.slice(choice.indexOf(':') + 1)
                : null;
            const frame = skillId
                ? this.skillIconFrames.get(skillId)
                : fusionId ? this.fusionIconFrames.get(fusionId) : null;
            sprite.node.active = showCards && Boolean(frame);
            if (!sprite.node.active) continue;
            sprite.spriteFrame = frame ?? null;
            sprite.node.setPosition(cardXs[i], 82, 0);
        }

        const showFusion = this.state === 'fusion';
        for (let i = 0; i < this.fusionChoiceIcons.length; i++) {
            const sprite = this.fusionChoiceIcons[i];
            const id = SKILL_ORDER[i];
            const frame = this.skillIconFrames.get(id);
            sprite.node.active = showFusion && Boolean(frame);
            if (!sprite.node.active) continue;
            const x = (i % 3 - 1) * 330;
            const y = i < 3 ? 95 : -25;
            sprite.spriteFrame = frame ?? null;
            sprite.color = this.fusionSelection.indexOf(id) >= 0
                ? new Color(255, 255, 255, 255)
                : new Color(225, 215, 227, 255);
            sprite.node.setPosition(x, y + 20, 0);
            this.fusionLabels[i].node.setPosition(x, y - 21, 0);
            this.fusionLabels[i].node.getComponent(UITransform)?.setContentSize(270, 30);
            this.fusionLabels[i].fontSize = 16;
            this.fusionLabels[i].lineHeight = 21;
        }
    }

    private updateHomeLabels(): void {
        if (this.bestRecord.time > 0) {
            this.homeBest.string = `${this.getDifficultyProfile().name}最佳  ${this.formatTime(this.bestRecord.time)}\n击杀 ${this.bestRecord.kills} · 等级 ${this.bestRecord.level} · 阶段 ${this.bestRecord.threat}`;
        } else {
            this.homeBest.string = `${this.getDifficultyProfile().name}最佳  --:--\n开始你的第一局`;
        }
        this.homeStart.string = '开始游戏';
    }

    private setHomeVisible(visible: boolean): void {
        this.homeTitle.node.active = visible;
        this.homeSubtitle.node.active = visible;
        this.homeBest.node.active = visible;
        this.homeStart.node.active = visible;
        this.homeHints.node.active = visible;
        this.homeRank.node.active = visible;
        this.homeSocial.node.active = visible;
        this.homeFooter.node.active = false;
    }

    private updateModalLabels(): void {
        if (this.state === 'home') {
            this.setModalVisible(false, false);
            return;
        }
        const cardState = this.state === 'difficulty'
            || this.state === 'levelup'
            || this.state === 'shop'
            || this.state === 'paused'
            || this.state === 'chest'
            || this.state === 'endingConfirm'
            || this.state === 'leaderboard'
            || this.state === 'social'
            || this.state === 'dead';
        const showCards = cardState && !(this.state === 'social' && this.friendBoardVisible);
        const showExtras = this.state === 'shop' || this.state === 'paused';
        const showFusion = this.state === 'fusion' || this.state === 'paused';
        const showLevelUpDetails = this.state === 'levelup';
        const titleTransform = this.modalTitle.node.getComponent(UITransform);
        const subtitleTransform = this.modalSubtitle.node.getComponent(UITransform);
        const isResult = this.state === 'dead';
        this.modalTitle.node.setPosition(0, isResult ? 225 : 205, 0);
        this.modalSubtitle.node.setPosition(0, isResult ? 110 : 160, 0);
        if (titleTransform) titleTransform.setContentSize(980, isResult ? 62 : 52);
        if (subtitleTransform) subtitleTransform.setContentSize(isResult ? 920 : 980, isResult ? 100 : 56);
        this.modalTitle.node.active = this.state !== 'running';
        this.modalSubtitle.node.active = this.state !== 'running';
        this.modalFooter.node.active = this.state === 'shop'
            || this.state === 'dead'
            || this.state === 'paused'
            || this.state === 'difficulty'
            || this.state === 'fusion'
            || this.state === 'endingConfirm'
            || this.state === 'leaderboard'
            || this.state === 'social';
        for (const label of this.cardLabels) {
            label.node.active = showCards && !showLevelUpDetails;
        }
        for (const label of this.extraCardLabels) label.node.active = showExtras;
        for (const label of this.fusionLabels) label.node.active = showFusion;
        for (const label of this.levelUpNameLabels) label.node.active = showLevelUpDetails;
        for (const label of this.levelUpLevelLabels) label.node.active = showLevelUpDetails;
        for (const label of this.levelUpDescLabels) label.node.active = showLevelUpDetails;
        for (const label of this.levelUpActionLabels) label.node.active = showLevelUpDetails;
        for (const label of this.levelUpGlyphLabels) label.node.active = false;

        if (this.state === 'difficulty') {
            this.configureCards([-340, 0, 340], 18, 300, 230, 18);
            this.modalTitle.string = '选择本局难度';
            this.modalSubtitle.string = '难度确认后创建本局，局内不可切换';
            this.modalFooter.node.setPosition(0, this.footerCenterY(52), 0);
            this.modalFooter.string = '返回首页 [Esc]';
            const ids: DifficultyId[] = ['simple', 'hard', 'hell'];
            const descriptions = [
                '轻松体验完整系统\n生命更稳 · Boss 小怪 4\n适合首次游玩',
                '标准构筑压力\n敌人更强 · Boss 二阶段\n奖励 +20%',
                '极限挑战\n三阶段 Boss · 狂暴追击\n奖励 +40%',
            ];
            for (let i = 0; i < 3; i++) {
                this.cardLabels[i].string = `${DIFFICULTY_PROFILES[ids[i]].name}\n\n${descriptions[i]}\n\n点击选择 [${i + 1}]`;
                this.cardLabels[i].fontSize = 17;
            }
        } else if (this.state === 'levelup') {
            this.modalTitle.string = this.decisionKind === 'supply'
                ? `满级补给决断 · 计量 ${this.supplyMeter}/${FULL_BUILD_SUPPLY_INTERVAL}`
                : `升级 · LV ${this.level}`;
            this.modalSubtitle.string = this.decisionKind === 'supply'
                ? '选择一项高价值补给，继续无限生存'
                : this.queuedLevelUps > 1 ? `还有 ${this.queuedLevelUps} 次升级 · 三项只能选择一项` : '三项只能选择一项 · 选择后立即生效';
            this.modalFooter.node.active = false;
            for (let i = 0; i < 3; i++) {
                const choice = this.upgradeChoices[i];
                if (!choice) {
                    this.levelUpNameLabels[i].string = '配置错误';
                    this.levelUpLevelLabels[i].string = '';
                    this.levelUpDescLabels[i].string = '未生成有效选项';
                    this.levelUpActionLabels[i].string = '';
                    this.levelUpGlyphLabels[i].node.active = false;
                    continue;
                }
                const parts = this.getUpgradeCardParts(choice);
                const accent = this.getChoiceAccent(choice);
                this.levelUpNameLabels[i].string = parts.name;
                this.levelUpLevelLabels[i].string = parts.level;
                this.levelUpLevelLabels[i].color = accent;
                this.levelUpDescLabels[i].string = parts.description;
                this.levelUpActionLabels[i].string = parts.action;
                this.levelUpGlyphLabels[i].node.active = !this.isSkillChoice(choice) && !this.isFusionChoice(choice);
                this.levelUpGlyphLabels[i].string = this.isSkillChoice(choice) ? '' : parts.short;
                this.levelUpGlyphLabels[i].color = accent;
            }
        } else if (this.state === 'chest') {
            this.configureCards([-340, 0, 340], 18, 300, 226, 17);
            this.modalTitle.string = `${this.chestSource === 'boss' ? `Boss 宝箱 · 第 ${this.bossRound} 轮` : '星潮宝箱'}`;
            this.modalSubtitle.string = '选择一项后恢复正常怪潮';
            this.modalFooter.node.active = false;
            this.cardLabels[0].string = '融合洞察\n\n新融合或已有融合 +1 级\n构筑优先';
            this.cardLabels[1].string = '技能王冠\n\n本局已选基础技能 +1 级\n满级时转为融合奖励';
            this.cardLabels[2].string = `生存补给\n\n星屑 ${Math.round(60 * this.getDifficultyProfile().rewardMultiplier)}\n补给券与治疗护盾`;
            for (const label of this.cardLabels) label.fontSize = 17;
        } else if (this.state === 'shop') {
            this.configureCards([-340, 0, 340], 80, 300, 160, 16);
            this.configureExtras([-170, 170], -100, 300, 130, 16);
            this.modalFooter.node.setPosition(0, this.footerCenterY(64), 0);
            this.modalTitle.string = `周期补给站 · 星屑 ${this.dust} · 补给券 ${this.vouchers}`;
            this.modalSubtitle.string = '前三件使用星屑，后两件使用补给券；可随时继续';
            this.modalFooter.string = '继续  [0]';
            for (let i = 0; i < 3; i++) {
                this.cardLabels[i].string = this.getShopCardText(i);
            }
            this.extraCardLabels[0].string = this.getShopCardText(3);
            this.extraCardLabels[1].string = this.getShopCardText(4);
        } else if (this.state === 'fusion') {
            this.modalTitle.string = '技能融合';
            this.modalSubtitle.string = `选择两个 Lv6 技能合成新技能 · 已选 ${this.fusionSelection.length}/2`;
            this.modalFooter.node.active = true;
            this.modalFooter.node.setPosition(0, this.footerCenterY(58), 0);
            this.modalFooter.string = this.fusionSelection.length === 2 ? '确认融合 [Enter] · 稍后 [Esc]' : '暂不融合 [Esc]';
            for (let i = 0; i < SKILL_ORDER.length; i++) {
                const id = SKILL_ORDER[i];
                const selected = this.fusionSelection.indexOf(id) >= 0;
                this.fusionLabels[i].string = `${selected ? '◆ ' : ''}${SKILL_META[id].name}  Lv6`;
                this.fusionLabels[i].color = selected ? C.projectile : C.ink;
            }
        } else if (this.state === 'paused') {
            this.configureCards([-360, 0, 360], 45, 270, 112, 18);
            this.configureExtras([-170, 170], -105, 300, 72, 17);
            this.modalTitle.string = '游戏暂停';
            this.modalSubtitle.string = `存活 ${this.formatTime(this.effectiveElapsed)} · 阶段 ${this.threatTier} · LV ${this.level}`;
            this.cardLabels[0].string = '继续游戏';
            this.cardLabels[1].string = '重新开始';
            this.cardLabels[2].string = `融合 ${this.fusionSlots.length}/${MAX_FUSION_SLOTS}\n难度 ${this.getDifficultyProfile().name}`;
            this.extraCardLabels[0].string = '结束本局';
            this.extraCardLabels[1].string = '返回首页';
            const settingXs = [-300, 0, 300];
            for (let i = 0; i < this.fusionLabels.length; i++) this.fusionLabels[i].node.active = i < 3;
            for (let i = 0; i < 3; i++) {
                this.fusionLabels[i].node.setPosition(settingXs[i], -181, 0);
                this.fusionLabels[i].fontSize = 14;
                this.fusionLabels[i].lineHeight = 20;
            }
            this.fusionLabels[0].string = `音效 ${this.soundEnabled ? '✓' : '×'}`;
            this.fusionLabels[1].string = `减闪 ${this.reduceFlash ? '✓' : '×'}`;
            this.fusionLabels[2].string = `镜头 ${this.reduceCameraMotion ? '稳' : '动'}`;
            this.fusionLabels[0].color = C.ink;
            this.fusionLabels[1].color = C.ink;
            this.fusionLabels[2].color = C.ink;
            this.modalFooter.node.active = false;
        } else if (this.state === 'endingConfirm') {
            this.configureCards([-190, 190, 190], 20, 300, 120, 18);
            this.modalTitle.string = this.pendingConfirmAction === 'restart'
                ? '重新开始？'
                : this.pendingConfirmAction === 'home' ? '返回首页？' : '结束本局？';
            this.modalSubtitle.string = this.pendingConfirmAction === 'end'
                ? '当前成绩会保存到本机，主动结束默认不参与全服排行'
                : '当前局进度会被清空，本机记录与设置保留';
            this.cardLabels[0].string = '返回暂停';
            this.cardLabels[1].node.active = false;
            this.cardLabels[1].string = '';
            this.cardLabels[2].string = this.endingConfirmTimer > 0
                ? `确认  ${this.endingConfirmTimer.toFixed(1)}s`
                : '确认';
            this.modalFooter.node.active = false;
        } else if (this.state === 'leaderboard') {
            this.configureCards([0, 0, 0], 100, 920, 100, 18);
            this.cardLabels[0].node.setPosition(0, 95, 0);
            this.cardLabels[1].node.setPosition(0, -15, 0);
            this.cardLabels[2].node.setPosition(0, -125, 0);
            this.modalTitle.string = '本机排行榜';
            const scopedOnline = this.onlineEntries.filter((entry) => entry.payload.difficulty === this.difficulty);
            this.modalSubtitle.string = scopedOnline.length > 0
                ? `Ed25519 签名榜 · ${this.onlineStatus}`
                : `${this.getDifficultyProfile().name}本机榜 · ${this.onlineStatus}`;
            for (let i = 0; i < 3; i++) {
                const online = scopedOnline[i]?.payload;
                const local = this.localLeaderboard[i];
                this.cardLabels[i].string = online
                    ? `${i + 1}. ${online.difficulty ?? 'simple'} · ${this.formatTime(online.activeDurationMs / 1000)} · 击杀 ${online.kills} · LV ${online.level} · 阶段 ${online.threatTier}`
                    : local
                        ? `${i + 1}. 本机 ${this.getDifficultyProfile().name} · ${this.formatTime(local.time)} · 击杀 ${local.kills} · LV ${local.level}`
                        : i === 0 ? '暂无成绩' : '';
            }
            this.modalFooter.node.setPosition(0, this.footerCenterY(62), 0);
            this.modalFooter.string = '返回 [Enter]';
        } else if (this.state === 'social') {
            this.configureCards([0, 0, 0], 100, 920, 100, 17);
            this.cardLabels[0].node.setPosition(0, 95, 0);
            this.cardLabels[1].node.setPosition(0, -15, 0);
            this.cardLabels[2].node.setPosition(0, -125, 0);
            this.modalTitle.string = this.friendBoardVisible ? '好友排行榜' : '好友与隐私';
            this.modalSubtitle.string = this.friendBoardVisible ? this.socialStatus : this.getPlatformName();
            this.cardLabels[0].string = `${this.platformLoggedIn ? '撤销登录' : '登录 / 会话'}\n点击${this.platformLoggedIn ? '撤销' : '申请'} [1]\n不要求开局登录`;
            this.cardLabels[1].string = `公开资料\n点击申请 [2]\n仅用于排行榜展示`;
            this.cardLabels[2].string = `好友能力\n点击检测 [3]\n${this.socialStatus}\n${this.getSocialCapabilityText()}`;
            this.modalFooter.node.setPosition(0, this.footerCenterY(62), 0);
            this.modalFooter.string = '返回 [Enter]';
        } else if (this.state === 'dead') {
            this.configureCards([-295, 0, 265], -110, 250, 72, 19);
            this.cardLabels[0].string = '再来一局';
            this.cardLabels[1].string = '返回首页';
            this.cardLabels[2].string = '排行榜';
            this.modalFooter.node.active = false;
            this.modalTitle.string = this.newBestRecord
                ? '新纪录！'
                : this.endReason === 'active' ? '主动结束' : '挑战失败';
            this.modalSubtitle.string = this.getResultSummary();
        }
    }

    private configureCards(xs: number[], y: number, width: number, height: number, fontSize: number): void {
        for (let i = 0; i < this.cardLabels.length; i++) {
            const label = this.cardLabels[i];
            label.node.setPosition(xs[i] ?? 0, y, 0);
            label.fontSize = fontSize;
            label.lineHeight = fontSize + 7;
            const transform = label.node.getComponent(UITransform);
            if (transform) transform.setContentSize(width, height);
        }
    }

    private configureExtras(xs: number[], y: number, width: number, height: number, fontSize: number): void {
        for (let i = 0; i < this.extraCardLabels.length; i++) {
            const label = this.extraCardLabels[i];
            label.node.setPosition(xs[i] ?? 0, y, 0);
            label.fontSize = fontSize;
            label.lineHeight = fontSize + 7;
            const transform = label.node.getComponent(UITransform);
            if (transform) transform.setContentSize(width, height);
        }
    }

    private getUpgradeCardParts(
        choice: UpgradeChoice,
    ): { name: string; level: string; description: string; action: string; short: string } {
        const index = this.upgradeChoices.indexOf(choice) + 1;
        const action = `点击选择  ·  按 ${index}`;
        if (this.isFusionChoice(choice)) {
            const separator = choice.indexOf(':');
            const kind = choice.slice(0, separator);
            const fusionId = choice.slice(separator + 1);
            const recipe = FUSION_RECIPES[fusionId];
            const existing = this.fusionSlots.find((fusion) => fusion.id === fusionId);
            const current = existing?.level ?? 0;
            return {
                name: recipe?.name ?? '融合技能',
                level: kind === 'fusion-new' ? '新融合  ·  Lv 1' : `融合 Lv ${current}  →  Lv ${Math.min(MAX_FUSION_LEVEL, current + 1)}`,
                description: recipe
                    ? `${SKILL_META[recipe.pair[0]].name} × ${SKILL_META[recipe.pair[1]].name}\n融合后两个源技能消失`
                    : '融合技能',
                action,
                short: '融',
            };
        }
        if (!this.isSkillChoice(choice)) {
            const fullBuild = this.decisionKind === 'supply';
            const effects: Record<RewardId, string> = {
                dust: fullBuild ? `获得 ${Math.min(80, 40 + this.threatTier * 5)} 星屑` : '获得 20 星屑',
                voucher: fullBuild ? '获得 2 张补给券' : '获得 1 张补给券',
                heal: fullBuild ? '恢复 35% 生命\n并获得 15 护盾' : '恢复 15 生命\n并获得 10 护盾',
                shield: fullBuild ? '获得 15 临时护盾' : '获得 10 临时护盾',
                haste: fullBuild ? '60 秒内\n移速 +15%' : '20 秒内\n移速 +5%',
                damage: fullBuild ? '60 秒内\n伤害 +25%' : '20 秒内\n伤害 +5%',
            };
            return {
                name: REWARD_META[choice].name,
                level: fullBuild ? '高价值补给' : '升级兑换',
                description: effects[choice],
                action,
                short: REWARD_META[choice].short,
            };
        }

        const id = choice;
        const current = this.skillLevels[id];
        const next = current + 1;
        const description = id === 'starlight'
            ? '伤害 +20%\n攻击间隔 -10%'
            : id === 'orbit'
                ? current === 0 ? '获得星环\n1 颗环绕星，伤害 16' : `星环变为 ${next} 颗\n伤害提升至 ${[16, 20, 26, 32, 38, 46][next - 1]}`
                : id === 'pulse'
                    ? current === 0 ? '获得脉冲花\n每 4 秒范围伤害' : `脉冲范围与伤害提升\n间隔缩短至 ${[4, 3.5, 3, 2.8, 2.6, 2.4][next - 1]} 秒`
                    : id === 'swift'
                        ? '玩家移速 +8%'
                        : id === 'magnet'
                            ? '拾取半径 +25%'
                            : id === 'vitality'
                                ? '最大生命 +20\n立即恢复 20 生命'
                                : id === 'moonblade'
                                    ? '月牙回旋伤害与宽度提升'
                                    : id === 'thunder'
                                        ? '连锁目标与雷击伤害提升'
                                        : id === 'lantern'
                                            ? '灯柱持续、射速与伤害提升'
                                            : id === 'frost'
                                                ? '糖霜范围、伤害与减速提升'
                                                : id === 'fountain'
                                                    ? '星滴数量、喷泉范围与伤害提升'
                                                    : '泡泡护盾与破裂伤害提升';
        return {
            name: SKILL_META[id].name,
            level: current === 0 ? '新技能  ·  Lv 1' : `Lv ${current}  →  Lv ${next}`,
            description,
            action,
            short: SKILL_META[id].short,
        };
    }

    private getShopCardText(index: number): string {
        const offer = this.shopOffers[index];
        if (!offer) return '';
        if (offer.sold) return `${offer.name}\n\n已售罄`;
        const currencyName = offer.currency === 'voucher' ? '补给券' : '星屑';
        const balance = offer.currency === 'voucher' ? this.vouchers : this.dust;
        if (offer.fullHealBlocked) return `${offer.name}\n${offer.cost} ${currencyName}\n\n生命已满`;
        const affordable = balance >= offer.cost;
        return `${offer.name}\n${offer.cost} ${currencyName}\n\n${offer.description}\n\n${affordable ? `购买 [${index + 1}]` : `还差 ${offer.cost - balance} ${currencyName}`}`;
    }

    private getResultSummary(): string {
        const skills = this.selectedSkillIds
            .map((id) => `${SKILL_META[id].name} ${this.skillLevels[id]}`)
            .join(' · ');
        const fusion = this.fusionSlots.length > 0
            ? this.fusionSlots.map((fusionSlot) => `${FUSION_RECIPES[fusionSlot.id]?.name ?? fusionSlot.id} Lv${fusionSlot.level}`).join(' · ')
            : '';
        return `${this.getDifficultyProfile().name} · 存活 ${this.formatTime(this.effectiveElapsed)} · 阶段 ${this.threatTier} · 等级 ${this.level}\n击杀 ${this.kills} · 星屑 ${this.dust} · 补给券 ${this.vouchers}\n${skills || '无技能'}${fusion ? `\n融合 ${fusion}` : ''}`;
    }

    private setModalVisible(title: boolean, cards: boolean): void {
        this.modalTitle.node.active = title;
        this.modalSubtitle.node.active = title;
        this.modalFooter.node.active = false;
        for (const label of this.cardLabels) label.node.active = cards;
        for (const label of this.levelUpNameLabels) label.node.active = false;
        for (const label of this.levelUpLevelLabels) label.node.active = false;
        for (const label of this.levelUpDescLabels) label.node.active = false;
        for (const label of this.levelUpActionLabels) label.node.active = false;
        for (const label of this.levelUpGlyphLabels) label.node.active = false;
        for (const label of this.extraCardLabels) label.node.active = false;
        for (const label of this.fusionLabels) label.node.active = false;
    }

    private cardIndexAt(x: number, y: number): number {
        if (y < -95 || y > 137) return -1;
        if (x >= -490 && x <= -190) return 0;
        if (x >= -150 && x <= 150) return 1;
        if (x >= 190 && x <= 490) return 2;
        return -1;
    }

    private extraCardIndexAt(x: number, y: number): number {
        if (y < -142 || y > -68) return -1;
        if (x >= -320 && x <= -20) return 0;
        if (x >= 20 && x <= 320) return 1;
        return -1;
    }

    private shopCardIndexAt(x: number, y: number): number {
        if (y >= 0 && y <= 160) {
            if (x >= -490 && x <= -190) return 0;
            if (x >= -150 && x <= 150) return 1;
            if (x >= 190 && x <= 490) return 2;
        }
        if (y >= -165 && y <= -35) {
            if (x >= -320 && x <= -20) return 3;
            if (x >= 20 && x <= 320) return 4;
        }
        return -1;
    }

    private fusionSkillIndexAt(x: number, y: number): number {
        const row = y >= 49 ? 0 : y >= -71 ? 1 : -1;
        if (row < 0) return -1;
        if (x >= -480 && x <= -180) return row * 3;
        if (x >= -150 && x <= 150) return row * 3 + 1;
        if (x >= 180 && x <= 480) return row * 3 + 2;
        return -1;
    }

    private menuRowIndexAt(x: number, y: number): number {
        if (x < -460 || x > 460) return -1;
        if (y >= 45 && y <= 145) return 0;
        if (y >= -65 && y <= 35) return 1;
        if (y >= -175 && y <= -75) return 2;
        return -1;
    }

    private inside(x: number, y: number, left: number, bottom: number, width: number, height: number): boolean {
        return x >= left && x <= left + width && y >= bottom && y <= bottom + height;
    }

    private footerBottomY(height: number): number {
        return -this.height * 0.5 + Math.max(8, (64 - height) * 0.5);
    }

    private footerCenterY(height: number): number {
        return this.footerBottomY(height) + height * 0.5;
    }

    private shuffle<T>(items: T[]): void {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(this.random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
    }

    private random(): number {
        this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
        return this.rngState / 4294967296;
    }

    private playSound(event: SoundEvent): void {
        if (!this.soundEnabled) return;
        const clips = this.audioClips[event];
        if (this.sfxSource && clips && clips.length > 0) {
            const clip = clips[Math.floor(Math.random() * clips.length)];
            const volumes: Record<SoundEvent, number> = {
                hit: 0.22,
                kill: 0.32,
                hurt: 0.46,
                upgrade: 0.42,
                select: 0.2,
            };
            this.sfxSource.playOneShot(clip, volumes[event]);
            return;
        }
        try {
            const root = globalThis as unknown as {
                AudioContext?: typeof AudioContext;
                webkitAudioContext?: typeof AudioContext;
            };
            const Context = root.AudioContext ?? root.webkitAudioContext;
            if (!Context) return;
            this.audioContext ??= new Context();
            if (this.audioContext.state === 'suspended') void this.audioContext.resume();
            const oscillator = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            const profile: Record<SoundEvent, [number, number, OscillatorType, number]> = {
                hit: [520, 190, 'triangle', 0.035],
                kill: [760, 340, 'sine', 0.07],
                hurt: [140, 80, 'sawtooth', 0.12],
                upgrade: [360, 860, 'sine', 0.16],
                select: [620, 700, 'triangle', 0.05],
            };
            const [startFrequency, endFrequency, type, duration] = profile[event];
            oscillator.type = type;
            const now = this.audioContext.currentTime;
            oscillator.frequency.setValueAtTime(startFrequency, now);
            oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(event === 'hit' ? 0.035 : 0.08, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            oscillator.connect(gain);
            gain.connect(this.audioContext.destination);
            oscillator.start(now);
            oscillator.stop(now + duration + 0.01);
        } catch (error) {
            console.warn('[V12] sfx unavailable', error);
        }
    }

    private setupAudio(): void {
        this.sfxSource = this.node.addComponent(AudioSource);
        const load = (event: SoundEvent, names: string[]): void => {
            const found: AudioClip[] = [];
            for (const name of names) {
                resources.load(`audio/${name}`, AudioClip, (error, clip) => {
                    if (error) {
                        console.warn(`[V12] audio load failed: ${name}`, error);
                        return;
                    }
                    found.push(clip);
                    this.audioClips[event] = [...found];
                });
            }
        };
        load('hit', ['hit1', 'hit2', 'hit3']);
        load('kill', ['kill']);
        load('hurt', ['hurt']);
        load('upgrade', ['upgrade']);
        load('select', ['select']);
    }

    private toggleSound(): void {
        this.soundEnabled = !this.soundEnabled;
        try {
            sys.localStorage.setItem(SOUND_KEY, this.soundEnabled ? '1' : '0');
        } catch {
            // Audio preference is optional.
        }
    }

    private toggleReduceFlash(): void {
        this.reduceFlash = !this.reduceFlash;
        try {
            sys.localStorage.setItem(REDUCE_FLASH_KEY, this.reduceFlash ? '1' : '0');
        } catch {
            // Visual preference is optional.
        }
    }

    private toggleReduceCameraMotion(): void {
        this.reduceCameraMotion = !this.reduceCameraMotion;
        if (this.reduceCameraMotion) {
            this.trauma = 0;
            this.shakeOffsetX = 0;
            this.shakeOffsetY = 0;
        }
        try {
            sys.localStorage.setItem(REDUCE_CAMERA_MOTION_KEY, this.reduceCameraMotion ? '1' : '0');
        } catch {
            // Visual preference is optional.
        }
    }

    private formatTime(seconds: number): string {
        const total = Math.max(0, Math.ceil(seconds));
        const minutes = Math.floor(total / 60);
        const remaining = total % 60;
        return `${minutes < 10 ? '0' : ''}${minutes}:${remaining < 10 ? '0' : ''}${remaining}`;
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(max, value));
    }
}
