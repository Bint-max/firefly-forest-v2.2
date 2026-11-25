import { EventBus } from '../../framework/EventBus';
import { ModalController } from '../ui/ModalController';
import { SkillSystem } from '../skill/SkillSystem';
import { SkillCard } from '../skill/SkillCardPool';
import { XpCurveConfig } from '../../framework/config/ConfigLoader';

export interface XpSystemConfig {
    curve: XpCurveConfig;
    maxLevel?: number;
}

export interface XpSnapshot {
    level: number;
    totalXp: number;
    xpIntoLevel: number;
    xpToNextLevel: number;
    pendingLevelUps: number;
}

/** XP 累计、跨级排队和升级三选一的纯逻辑适配层。 */
export class XpSystem {
    private level = 1;
    private totalXp = 0;
    private pendingLevelUps = 0;
    private nextModalIndex = 0;
    private unsubscribe: (() => void) | null = null;
    private readonly processedXpKeys = new Set<string>();

    constructor(
        private readonly bus: EventBus,
        private readonly modal: ModalController,
        private readonly skills: SkillSystem,
        private readonly config: XpSystemConfig
    ) {}

    start(): void {
        this.stop();
        this.unsubscribe = this.bus.on('*', (event) => {
            if (event.type === 'xp_gem_collected' || event.type === 'xp_requested') {
                const payload = event.payload as { amount?: number; uid?: number | string; idempotencyKey?: string } | undefined;
                const idempotencyKey = payload?.idempotencyKey
                    ?? (event.type === 'xp_gem_collected' && payload?.uid !== undefined ? `xp-gem-${payload.uid}` : event.eventId);
                if (this.processedXpKeys.has(idempotencyKey)) return;
                this.processedXpKeys.add(idempotencyKey);
                this.addXp(payload?.amount ?? 0, event.type);
            }
        });
    }

    stop(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
    }

    reset(): void {
        this.level = 1;
        this.totalXp = 0;
        this.pendingLevelUps = 0;
        this.nextModalIndex = 0;
        this.processedXpKeys.clear();
        this.modal.clearBelowPriority(81, 0);
    }

    addXp(amount: number, source = 'unknown'): number {
        if (!Number.isFinite(amount) || amount <= 0 || this.level >= (this.config.maxLevel ?? Number.MAX_SAFE_INTEGER)) return 0;
        const before = this.level;
        this.totalXp += amount;
        while (this.level < (this.config.maxLevel ?? Number.MAX_SAFE_INTEGER) && this.totalXp >= this.cumulativeThresholdForLevel(this.level + 1)) {
            this.level++;
            this.pendingLevelUps++;
            this.bus.emit({
                eventId: `player-level-up-${this.level}-${this.totalXp}`,
                runId: '',
                effectiveTimeMs: 0,
                sourceId: 'XpSystem',
                type: 'player_leveled_up',
                payload: { level: this.level, totalXp: this.totalXp, source },
            });
        }
        if (this.level > before) this.showNextLevelUp();
        return this.level - before;
    }

    getSnapshot(): XpSnapshot {
        const currentThreshold = this.cumulativeThresholdForLevel(this.level);
        const maxLevel = this.config.maxLevel ?? Number.MAX_SAFE_INTEGER;
        const nextThreshold = this.level >= maxLevel ? currentThreshold : this.cumulativeThresholdForLevel(this.level + 1);
        return {
            level: this.level,
            totalXp: this.totalXp,
            xpIntoLevel: Math.max(0, this.totalXp - currentThreshold),
            xpToNextLevel: Math.max(0, nextThreshold - this.totalXp),
            pendingLevelUps: this.pendingLevelUps,
        };
    }

    submitLevelUp(card: SkillCard, eventId?: string): boolean {
        if (this.pendingLevelUps <= 0) return false;
        const current = this.modal.getCurrent();
        if (!current || (eventId && current.eventId !== eventId)) return false;
        const offeredCards = (current.payload as { cards?: SkillCard[] } | undefined)?.cards ?? [];
        const offeredCard = offeredCards.find((offered) => offered.id === card.id);
        if (!offeredCard || !this.matchesOfferedCard(card, offeredCard)) return false;
        if (!this.skills.submitCard(offeredCard)) return false;
        this.pendingLevelUps--;
        this.modal.closeModal(current.eventId, 0);
        this.showNextLevelUp();
        return true;
    }

    handleDeath(): void {
        this.modal.clearBelowPriority(81, 0);
        this.pendingLevelUps = 0;
    }

    private showNextLevelUp(): void {
        if (this.pendingLevelUps <= 0 || this.modal.has(`levelup-${this.nextModalIndex + 1}`)) return;
        const cards = this.skills.drawCards();
        if (cards.length === 0) return;
        const eventId = `levelup-${++this.nextModalIndex}`;
        this.modal.requestModal({
            eventId,
            modalType: 'levelup',
            priority: 80,
            createdAtEffectiveMs: 0,
            payload: { level: this.level, cards, pendingLevelUps: this.pendingLevelUps },
        }, 0);
    }

    private matchesOfferedCard(candidate: SkillCard, offered: SkillCard): boolean {
        return candidate.id === offered.id
            && candidate.type === offered.type
            && candidate.skillId === offered.skillId
            && candidate.fusionId === offered.fusionId
            && candidate.name === offered.name
            && candidate.description === offered.description
            && candidate.iconPath === offered.iconPath
            && candidate.levelAfter === offered.levelAfter;
    }

    private cumulativeThresholdForLevel(level: number): number {
        let total = 0;
        for (let currentLevel = 1; currentLevel < level; currentLevel++) {
            total += this.xpRequiredForNextLevel(currentLevel);
        }
        return total;
    }

    private xpRequiredForNextLevel(currentLevel: number): number {
        const nextLevel = currentLevel + 1;
        const explicit = this.config.curve.explicitLevels.find((entry) => entry.level === nextLevel);
        if (explicit) return explicit.xpRequired;
        const formula = this.config.curve.formula;
        if (formula.type === 'v22') {
            const offset = Math.max(0, currentLevel - 1);
            return Math.max(formula.minimum, Math.ceil(formula.base + formula.linear * offset + formula.coefficient * Math.pow(offset, formula.power)));
        }
        return Math.floor(formula.coefficient * Math.pow(nextLevel, formula.power) + formula.offset);
    }
}
