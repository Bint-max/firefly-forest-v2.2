import { AudioClip, AudioSource, Node, resources } from 'cc';

export type V22SfxId = 'hit1' | 'hit2' | 'hit3' | 'hurt' | 'kill' | 'select' | 'upgrade';

const ALL_SFX: V22SfxId[] = ['hit1', 'hit2', 'hit3', 'hurt', 'kill', 'select', 'upgrade'];

/**
 * 《萤火软糖森林 V2.2》音效管理器。
 * - 预加载 assets/resources/audio/ 下的 7 个正式 WAV 音效。
 * - 严格遵守 SaveSettings.soundEnabled 开关与高频播放节流。
 */
export class V22AudioManager {
    private readonly source: AudioSource;
    private readonly clips = new Map<V22SfxId, AudioClip>();
    private readonly lastPlayedAt = new Map<V22SfxId, number>();
    private soundEnabled = true;

    constructor(hostNode: Node) {
        this.source = hostNode.getComponent(AudioSource) ?? hostNode.addComponent(AudioSource);
        this.preload();
    }

    setSoundEnabled(enabled: boolean): void {
        this.soundEnabled = enabled;
    }

    play(sfx: V22SfxId, volume = 0.75): void {
        if (!this.soundEnabled) return;
        const now = Date.now();
        const minGap = sfx.startsWith('hit') ? 70 : 40;
        if (now - (this.lastPlayedAt.get(sfx) ?? 0) < minGap) return;
        this.lastPlayedAt.set(sfx, now);

        const clip = this.clips.get(sfx);
        if (clip && this.source.isValid) {
            this.source.playOneShot(clip, volume);
        }
    }

    playRandomHit(): void {
        const pool: V22SfxId[] = ['hit1', 'hit2', 'hit3'];
        this.play(pool[Math.floor(Math.random() * pool.length)], 0.45);
    }

    private preload(): void {
        for (const id of ALL_SFX) {
            resources.load(`audio/${id}`, AudioClip, (err, clip) => {
                if (!err && clip) {
                    this.clips.set(id, clip);
                }
            });
        }
    }
}
