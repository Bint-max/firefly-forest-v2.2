import { EventBus } from '../../framework/EventBus';
import { ModalRequest } from '../../framework/types';
import { ModalController } from './ModalController';

/**
 * 02_UI_UX交互规格.md 定义的全部页面 ID。
 */
export type UIPageId =
    | 'UI-HOME'
    | 'UI-DIFF'
    | 'UI-RUN'
    | 'UI-GROWTH'
    | 'UI-TASK'
    | 'UI-DEX'
    | 'UI-SETTING';

export type UIModalPageId =
    | 'UI-LEVEL'
    | 'UI-FUSION'
    | 'UI-STAGE'
    | 'UI-EVENT'
    | 'UI-SHOP'
    | 'UI-PAUSE'
    | 'UI-RESULT';

export interface UINavigationState {
    /** 当前主页面 */
    currentPage: UIPageId;
    /** 页面返回栈（确保所有子页返回路径闭合） */
    history: UIPageId[];
    /** 当前由 ModalController 管理的阻断弹窗 */
    activeModal: ModalRequest | null;
    /** 战斗输入是否被锁定（弹窗/暂停/死亡/非战斗页） */
    battleInputLocked: boolean;
    /** 是否正在启动一局（用于“开始生存”防连点防抖） */
    startingRun: boolean;
    /** 是否处于死亡/结算锁定态 */
    deadLocked: boolean;
    /** Boss 战斗叠层是否可见（UI-BOSS 不阻塞输入） */
    bossOverlayVisible: boolean;
}

export type UINavigationListener = (state: UINavigationState) => void;

/**
 * V2.2 全局 UI 导航与输入锁控制器。
 *
 * 职责：
 * 1. 管理主界面路由栈（UI-HOME / UI-DIFF / UI-RUN / UI-GROWTH / UI-TASK / UI-DEX / UI-SETTING）。
 * 2. 桥接 ModalController，禁止 UI 自行叠窗，所有弹窗走统一模态队列。
 * 3. 管理“开始生存”防抖锁，防止连续点击创建多个 RunContext。
 * 4. 统一计算 battleInputLocked：弹窗打开、暂停、死亡或非战斗页时严格禁用战斗移动输入。
 * 5. 死亡/结算优先级最高：自动清理所有低优先级弹窗并锁定战斗输入。
 */
export class UINavigationController {
    private currentPage: UIPageId = 'UI-HOME';
    private history: UIPageId[] = [];
    private startingRun = false;
    private deadLocked = false;
    private paused = false;
    private bossOverlayVisible = false;
    private listeners = new Set<UINavigationListener>();
    private unsubscribers: Array<() => void> = [];

    constructor(
        private readonly bus: EventBus,
        private readonly modals: ModalController
    ) {
        this.bindEvents();
    }

    /**
     * 获取当前只读导航状态快照。
     */
    getState(): UINavigationState {
        const activeModal = this.modals.getCurrent();
        return {
            currentPage: this.currentPage,
            history: this.history.slice(),
            activeModal,
            battleInputLocked: this.computeBattleInputLocked(activeModal),
            startingRun: this.startingRun,
            deadLocked: this.deadLocked,
            bossOverlayVisible: this.bossOverlayVisible && this.currentPage === 'UI-RUN',
        };
    }

    /**
     * 订阅导航状态变化。
     */
    subscribe(listener: UINavigationListener): () => void {
        this.listeners.add(listener);
        listener(this.getState());
        return () => {
            this.listeners.delete(listener);
        };
    }

    /**
     * 进入指定主页面（自动维护返回栈）。
     */
    navigateTo(page: UIPageId): boolean {
        if (this.currentPage === page) return false;
        // 死亡结算未关闭前禁止跳离战斗页（除返回首页或重新开始）
        if (this.deadLocked && page !== 'UI-HOME' && page !== 'UI-DIFF' && page !== 'UI-RUN') {
            return false;
        }
        this.history.push(this.currentPage);
        this.currentPage = page;
        if (page === 'UI-HOME') {
            this.history = [];
            this.startingRun = false;
            this.deadLocked = false;
            this.paused = false;
            this.bossOverlayVisible = false;
        }
        this.notify();
        return true;
    }

    /**
     * 返回上一页面（保证路径闭合，无历史时回到 UI-HOME）。
     */
    goBack(): UIPageId {
        if (this.history.length === 0) {
            if (this.currentPage !== 'UI-HOME') {
                this.currentPage = 'UI-HOME';
                this.notify();
            }
            return this.currentPage;
        }
        const prev = this.history.pop()!;
        this.currentPage = prev;
        this.notify();
        return this.currentPage;
    }

    /**
     * 直接返回首页并清空非持久化局内状态。
     */
    goHome(): void {
        this.modals.reset();
        this.history = [];
        this.currentPage = 'UI-HOME';
        this.startingRun = false;
        this.deadLocked = false;
        this.paused = false;
        this.bossOverlayVisible = false;
        this.notify();
    }

    /**
     * 防抖发起开局请求。
     * 连续点击时仅第一次返回 true，直到 enterBattle 或 cancelStartingRun 释放锁。
     */
    beginStartRun(): boolean {
        if (this.startingRun) return false;
        this.startingRun = true;
        this.notify();
        return true;
    }

    /**
     * 取消开局防抖锁（例如初始化失败时恢复按钮可用）。
     */
    cancelStartRun(): void {
        if (!this.startingRun) return;
        this.startingRun = false;
        this.notify();
    }

    /**
     * 正式进入战斗 HUD（UI-RUN），重置局内 UI 状态并释放开局防抖锁。
     */
    enterBattle(): void {
        this.modals.reset();
        this.history = [];
        this.currentPage = 'UI-RUN';
        this.startingRun = false;
        this.deadLocked = false;
        this.paused = false;
        this.bossOverlayVisible = false;
        this.notify();
    }

    /**
     * 触发死亡/结算最高优先级切换：
     * 立即锁定战斗输入、清理低优先级弹窗并请求结算弹窗。
     */
    handleDeathAndShowResult(
        resultEventId: string,
        payload: Record<string, unknown>,
        nowEffectiveMs: number
    ): void {
        this.deadLocked = true;
        this.bossOverlayVisible = false;
        // 清理所有优先级低于 100（死亡/结算最高优先级）的弹窗
        this.modals.clearBelowPriority(100, nowEffectiveMs);
        this.modals.requestModal(
            {
                eventId: resultEventId,
                modalType: 'death_result',
                priority: 100,
                createdAtEffectiveMs: nowEffectiveMs,
                payload,
            },
            nowEffectiveMs
        );
        this.notify();
    }

    /**
     * 判断战斗移动输入当前是否可用。
     */
    isBattleInputAllowed(): boolean {
        return !this.computeBattleInputLocked(this.modals.getCurrent());
    }

    /**
     * 销毁所有事件监听。
     */
    destroy(): void {
        for (const unsub of this.unsubscribers) {
            unsub();
        }
        this.unsubscribers = [];
        this.listeners.clear();
    }

    private computeBattleInputLocked(activeModal: ModalRequest | null): boolean {
        if (this.currentPage !== 'UI-RUN') return true;
        if (this.deadLocked) return true;
        if (this.paused) return true;
        if (activeModal !== null) return true;
        return false;
    }

    private bindEvents(): void {
        this.unsubscribers.push(
            this.bus.on('modal_opened', () => this.notify()),
            this.bus.on('modal_closed', () => this.notify()),
            this.bus.on('run_state_changed', (event) => {
                const payload = event.payload as { current?: string } | undefined;
                if (!payload?.current) return;
                this.paused = payload.current === 'paused';
                if (payload.current === 'dead' || payload.current === 'ended') {
                    this.deadLocked = true;
                } else if (payload.current === 'running') {
                    this.deadLocked = false;
                }
                this.notify();
            }),
            this.bus.on('boss_spawned', () => {
                this.bossOverlayVisible = true;
                this.notify();
            }),
            this.bus.on('boss_completed', () => {
                this.bossOverlayVisible = false;
                this.notify();
            }),
            this.bus.on('modal_enqueue', (event) => {
                const req = event.payload as ModalRequest | undefined;
                if (req && req.eventId && req.modalType) {
                    this.modals.requestModal(req, event.effectiveTimeMs);
                    this.notify();
                }
            })
        );
    }

    private notify(): void {
        const snapshot = this.getState();
        for (const listener of this.listeners) {
            listener(snapshot);
        }
    }
}
