import Dexie, { Table } from 'dexie';

export type PrizeTier = 'GRAND' | 'MAJOR' | 'REGULAR';

export interface Event {
    id: string;
    name: string;
    description?: string;
    date?: string;
    location?: string;
    logoUrl?: string; // base64 stored in IndexedDB
    backgroundUrl?: string;
    theme: string;
    settings: {
        preventPreviousWinners: boolean;
        animationDuration: number;
        soundEnabled: boolean;
        operatorLock: boolean;
    };
    createdAt: string;
    updatedAt: string;
}

export interface Prize {
    id: string;
    eventId: string;
    name: string;
    image?: string; // base64 data
    description?: string; // Detail reward / sponsor / spesifikasi
    category?: PrizeTier | string; // 'GRAND' | 'MAJOR' | 'REGULAR'
    winnerCount: number; // Total kuota pemenang
    batchSize?: number; // Jumlah penarikan sekali putar (default = winnerCount)
    order: number;
    active: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface Participant {
    id: string;
    eventId: string;
    name: string;
    participantCode?: string; // Nomor kupon / ID / NIK
    department?: string; // Divisi / Instansi / Kategori
    metadata?: Record<string, string>;
    createdAt: string;
}

export interface DrawSession {
    id: string;
    eventId: string;
    prizeId: string;
    type: 'INITIAL' | 'REDRAW';
    requestedCount: number;
    startedAt: string;
    completedAt?: string;
    status: 'IDLE' | 'PREPARING' | 'ROLLING' | 'REVEALING' | 'VERIFICATION' | 'COMPLETED' | 'CANCELLED';
}

export interface DrawResult {
    id: string;
    drawSessionId: string;
    participantId: string;
    drawOrder: number;
    verificationStatus: 'PENDING' | 'PRESENT' | 'ABSENT' | 'CONFIRMED_WINNER';
    createdAt: string;
    updatedAt: string;
}

export class LuckyDrawDB extends Dexie {
    events!: Table<Event, string>;
    prizes!: Table<Prize, string>;
    participants!: Table<Participant, string>;
    drawSessions!: Table<DrawSession, string>;
    drawResults!: Table<DrawResult, string>;

    constructor() {
        super('LuckyDrawDB');

        this.version(1).stores({
            events: 'id, createdAt',
            prizes: 'id, eventId, order, active',
            participants: 'id, eventId, participantCode, name',
            drawSessions: 'id, eventId, prizeId, status, startedAt',
            drawResults: 'id, drawSessionId, participantId, verificationStatus'
        });

        this.version(2).stores({
            events: 'id, createdAt',
            prizes: 'id, eventId, category, order, active',
            participants: 'id, eventId, participantCode, department, name',
            drawSessions: 'id, eventId, prizeId, status, startedAt',
            drawResults: 'id, drawSessionId, participantId, verificationStatus, createdAt'
        });
    }
}

export const db = new LuckyDrawDB();
