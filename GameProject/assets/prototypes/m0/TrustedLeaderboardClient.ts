export interface RuntimePlatformConfig {
    leaderboardUrl: string;
    leaderboardPublicKey: string;
    configVersion: string;
}

export interface SignedLeaderboardPayload {
    entryId: string;
    playerId: string;
    difficulty: string;
    activeDurationMs: number;
    kills: number;
    level: number;
    threatTier: number;
    skillLevels: number[];
    submittedAt: number;
    leaderboardPeriod: string;
}

export interface SignedLeaderboardEntry {
    payload: SignedLeaderboardPayload;
    signature: string;
    verified?: boolean;
}

interface RunTicket {
    runId: string;
    playerId: string;
    issuedAt: number;
    expiresAt: number;
    nonce: string;
    configVersion: string;
    ticketSignature: string;
}

interface SubmitPayload {
    difficulty: string;
    activeDurationMs: number;
    kills: number;
    level: number;
    threatTier: number;
    skillLevels: number[];
    stardust: number;
    endReason: 'death' | 'active';
    clientVersion: string;
    configVersion: string;
}

export class TrustedLeaderboardClient {
    private config: RuntimePlatformConfig = {
        leaderboardUrl: '',
        leaderboardPublicKey: '',
        configVersion: 'v1.4.0',
    };
    private playerId = '';
    private loginCode = '';
    private ticket: RunTicket | null = null;

    configure(config: Partial<RuntimePlatformConfig>, playerId: string): void {
        this.config = { ...this.config, ...config };
        this.config.leaderboardUrl = this.config.leaderboardUrl.trim().replace(/\/+$/, '');
        this.playerId = playerId;
    }

    setLoginCode(code: string): void {
        this.loginCode = code;
    }

    isOnlineConfigured(): boolean {
        return Boolean(this.config.leaderboardUrl && this.playerId);
    }

    async startRun(): Promise<boolean> {
        if (!this.isOnlineConfigured() || !this.loginCode) return false;
        try {
            const ticket = await this.request<RunTicket>(`${this.config.leaderboardUrl}/v1/runs/start`, 'POST', {
                'x-player-id': this.playerId,
                'x-login-code': this.loginCode,
            });
            if (!ticket?.runId) return false;
            this.ticket = ticket;
            return true;
        } catch {
            this.ticket = null;
            return false;
        }
    }

    async submit(payload: Omit<SubmitPayload, 'configVersion' | 'clientVersion'>): Promise<{
        status: string;
        entry?: SignedLeaderboardEntry;
        error?: string;
    }> {
        if (!this.ticket || payload.endReason !== 'death') {
            return { status: 'local-only', error: payload.endReason === 'active' ? 'active_end_not_ranked' : 'online_run_not_started' };
        }
        const ticket = this.ticket;
        this.ticket = null;
        try {
            const result = await this.request<{ status: string; entry?: SignedLeaderboardEntry; error?: string }>(
                `${this.config.leaderboardUrl}/v1/runs/${encodeURIComponent(ticket.runId)}/submit`,
                'POST',
                {
                    'x-player-id': this.playerId,
                    'content-type': 'application/json',
                    'idempotency-key': `${ticket.runId}-final`,
                },
                {
                    ...payload,
                    clientVersion: '1.4.0',
                    configVersion: this.config.configVersion,
                },
            );
            if (result.entry) result.entry.verified = await this.verifyEntry(result.entry);
            return result;
        } catch (error) {
            return { status: 'retryable', error: error instanceof Error ? error.message : 'leaderboard_submit_failed' };
        }
    }

    async fetchLeaderboard(limit = 20): Promise<SignedLeaderboardEntry[]> {
        if (!this.isOnlineConfigured()) return [];
        const response = await this.request<{ entries: SignedLeaderboardEntry[] }>(
            `${this.config.leaderboardUrl}/v1/leaderboard?limit=${Math.max(1, Math.min(50, limit))}`,
            'GET',
            { 'x-player-id': this.playerId },
        );
        const verified: SignedLeaderboardEntry[] = [];
        for (const entry of response.entries || []) {
            entry.verified = await this.verifyEntry(entry);
            if (entry.verified) verified.push(entry);
        }
        return verified;
    }

    private async verifyEntry(entry: SignedLeaderboardEntry): Promise<boolean> {
        if (!entry?.payload || !entry.signature || !this.config.leaderboardPublicKey) return false;
        try {
            const root = globalThis as unknown as { crypto?: Crypto };
            if (!root.crypto?.subtle) return false;
            const pem = this.config.leaderboardPublicKey
                .replace(/-----BEGIN PUBLIC KEY-----/g, '')
                .replace(/-----END PUBLIC KEY-----/g, '')
                .replace(/\s+/g, '');
            const der = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
            const key = await root.crypto.subtle.importKey('spki', der, { name: 'Ed25519' }, false, ['verify']);
            const signature = Uint8Array.from(atob(entry.signature), (char) => char.charCodeAt(0));
            const data = new TextEncoder().encode(JSON.stringify(entry.payload));
            return root.crypto.subtle.verify('Ed25519', key, signature, data);
        } catch {
            return false;
        }
    }

    private async request<T>(
        url: string,
        method: 'GET' | 'POST',
        headers: Record<string, string>,
        data?: unknown,
    ): Promise<T> {
        const platform = (globalThis as unknown as Record<string, any>).tt;
        if (platform && typeof platform.request === 'function') {
            return new Promise<T>((resolveRequest, rejectRequest) => {
                platform.request({
                    url,
                    method,
                    header: headers,
                    data,
                    timeout: 8000,
                    success: (response: any) => {
                        if (response.statusCode >= 200 && response.statusCode < 300) resolveRequest(response.data as T);
                        else rejectRequest(new Error(`http_${response.statusCode}`));
                    },
                    fail: (error: unknown) => rejectRequest(error instanceof Error ? error : new Error('request_failed')),
                });
            });
        }
        const response = await fetch(url, {
            method,
            headers,
            body: data === undefined ? undefined : JSON.stringify(data),
        });
        if (!response.ok) throw new Error(`http_${response.status}`);
        return response.json() as Promise<T>;
    }
}
