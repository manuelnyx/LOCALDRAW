// Real-time Cross-Tab Synchronization between Admin Control Panel and Public Stage Screen

export type SyncCommandType =
    | 'SELECT_PRIZE'
    | 'TRIGGER_START_DRAW'
    | 'VERIFY_SINGLE'
    | 'VERIFY_ALL_PRESENT'
    | 'FINISH_VERIFICATION'
    | 'RESET_TO_IDLE'
    | 'STATE_UPDATED';

export interface SyncMessage {
    type: SyncCommandType;
    eventId: string;
    prizeId?: string;
    batchCount?: number;
    resultId?: string;
    status?: 'PRESENT' | 'ABSENT';
    timestamp: number;
}

const CHANNEL_NAME = 'lucky_draw_modern_sync_v1';
const STORAGE_KEY = 'lucky_draw_modern_sync_msg';

export function sendSyncCommand(msg: Omit<SyncMessage, 'timestamp'>) {
    if (typeof window === 'undefined') return;
    const payload: SyncMessage = { ...msg, timestamp: Date.now() };

    if (msg.type === 'SELECT_PRIZE' && msg.prizeId) {
        localStorage.setItem('lucky_draw_active_prize', msg.prizeId);
    }

    try {
        const bc = new BroadcastChannel(CHANNEL_NAME);
        bc.postMessage(payload);
        bc.close();
    } catch {
        // Fallback if BroadcastChannel is not supported
    }

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore quota errors
    }
}

export function subscribeSyncCommands(callback: (msg: SyncMessage) => void): () => void {
    if (typeof window === 'undefined') return () => {};

    let bc: BroadcastChannel | null = null;
    let lastTimestamp = 0;

    const handlePayload = (data: SyncMessage) => {
        if (!data || data.timestamp <= lastTimestamp) return;
        lastTimestamp = data.timestamp;
        callback(data);
    };

    try {
        bc = new BroadcastChannel(CHANNEL_NAME);
        bc.onmessage = (ev) => {
            if (ev.data) handlePayload(ev.data as SyncMessage);
        };
    } catch {
        // Fallback to storage event only
    }

    const handleStorage = (ev: StorageEvent) => {
        if (ev.key === STORAGE_KEY && ev.newValue) {
            try {
                const parsed = JSON.parse(ev.newValue) as SyncMessage;
                handlePayload(parsed);
            } catch {
                // Ignore parse error
            }
        }
    };

    window.addEventListener('storage', handleStorage);

    return () => {
        if (bc) bc.close();
        window.removeEventListener('storage', handleStorage);
    };
}
