/**
 * 数据分析服务。
 * 统一事件采集与采样，失败不阻塞游戏流程。
 * 不上传敏感个人数据。
 */

export interface AnalyticsEvent {
    eventType: string;
    params?: Record<string, unknown>;
    timestamp?: number;
}

export interface AnalyticsConfig {
    enabled: boolean;
    sampleRate: number;
    batchSize: number;
}

export class AnalyticsService {
    private queue: AnalyticsEvent[] = [];
    private config: AnalyticsConfig;

    constructor(config: Partial<AnalyticsConfig> = {}) {
        this.config = {
            enabled: true,
            sampleRate: 1,
            batchSize: 20,
            ...config,
        };
    }

    log(event: AnalyticsEvent): void {
        if (!this.config.enabled) return;
        if (Math.random() > this.config.sampleRate) return;
        this.queue.push({
            ...event,
            timestamp: event.timestamp ?? Date.now(),
        });
        if (this.queue.length >= this.config.batchSize) {
            void this.flush();
        }
    }

    async flush(): Promise<void> {
        if (this.queue.length === 0) return;
        const batch = this.queue.splice(0, this.queue.length);
        try {
            // 后续可接入平台埋点或自定义上报
            console.log('[Analytics]', JSON.stringify(batch));
        } catch (err) {
            console.warn('[Analytics] flush failed:', err);
        }
    }

    setEnabled(enabled: boolean): void {
        this.config.enabled = enabled;
    }

    getQueueSize(): number {
        return this.queue.length;
    }
}
