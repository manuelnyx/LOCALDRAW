import { db, Participant, DrawSession, DrawResult, Prize } from './db';

export interface VerifiedWinnerItem {
    resultId: string;
    drawSessionId: string;
    prizeId: string;
    prizeName: string;
    prizeCategory?: string;
    participant: Participant;
    verificationStatus: DrawResult['verificationStatus'];
    confirmedAt: string;
}

// --------------------------------------------------------
// 1. ELIGIBILITY ALGORITHM
// --------------------------------------------------------
export async function getEligibleParticipants(eventId: string, prizeId: string): Promise<Participant[]> {
    const event = await db.events.get(eventId);
    if (!event) throw new Error('Event not found');

    const allParticipants = await db.participants.where({ eventId }).toArray();
    const excludedIds = new Set<string>();

    if (event.settings.preventPreviousWinners) {
        const allSessions = await db.drawSessions.where({ eventId }).toArray();
        const sessionIds = allSessions.map((s: DrawSession) => s.id);

        if (sessionIds.length > 0) {
            const allResults = await db.drawResults
                .where('drawSessionId').anyOf(sessionIds)
                .and((r: DrawResult) => r.verificationStatus === 'CONFIRMED_WINNER')
                .toArray();

            allResults.forEach((r: DrawResult) => excludedIds.add(r.participantId));
        }
    } else {
        const prizeSessions = await db.drawSessions.where({ prizeId }).toArray();
        const sessionIds = prizeSessions.map((s: DrawSession) => s.id);

        if (sessionIds.length > 0) {
            const prizeResults = await db.drawResults
                .where('drawSessionId').anyOf(sessionIds)
                .and((r: DrawResult) => r.verificationStatus === 'CONFIRMED_WINNER')
                .toArray();

            prizeResults.forEach((r: DrawResult) => excludedIds.add(r.participantId));
        }
    }

    // Exclude participants who are currently PENDING in an active draw session for this prize
    const activeSessions = await db.drawSessions.where({ prizeId }).toArray();
    const activeSessionIds = activeSessions
        .filter((s: DrawSession) => ['VERIFICATION', 'ROLLING', 'REVEALING'].includes(s.status))
        .map((s: DrawSession) => s.id);

    if (activeSessionIds.length > 0) {
        const pendingResults = await db.drawResults
            .where('drawSessionId').anyOf(activeSessionIds)
            .and((r: DrawResult) => r.verificationStatus === 'PENDING')
            .toArray();
        pendingResults.forEach((r: DrawResult) => excludedIds.add(r.participantId));
    }

    return allParticipants.filter((p: Participant) => !excludedIds.has(p.id));
}

// --------------------------------------------------------
// 2. RANDOM SELECTION ALGORITHM (CRYPTO FISHER-YATES)
// --------------------------------------------------------
export function selectUniqueParticipants(candidates: Participant[], count: number): Participant[] {
    if (candidates.length < count) {
        throw new Error(`Not enough eligible participants. Required: ${count}, Available: ${candidates.length}`);
    }

    const pool = [...candidates];

    for (let i = pool.length - 1; i > 0; i--) {
        const array = new Uint32Array(1);
        self.crypto.getRandomValues(array);
        const j = array[0] % (i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    return pool.slice(0, count);
}

// --------------------------------------------------------
// 3. REMAINING & CONFIRMED WINNERS CALCULATION
// --------------------------------------------------------
export async function calculateRemainingWinners(prizeId: string): Promise<number> {
    const prize = await db.prizes.get(prizeId);
    if (!prize) throw new Error('Prize not found');

    const sessions = await db.drawSessions.where({ prizeId }).toArray();
    const sessionIds = sessions.map((s: DrawSession) => s.id);

    let confirmedCount = 0;
    if (sessionIds.length > 0) {
        confirmedCount = await db.drawResults
            .where('drawSessionId').anyOf(sessionIds)
            .and((r: DrawResult) => r.verificationStatus === 'CONFIRMED_WINNER')
            .count();
    }

    const remaining = prize.winnerCount - confirmedCount;
    return Math.max(0, remaining);
}

export async function getConfirmedWinnersForPrize(prizeId: string): Promise<Participant[]> {
    const sessions = await db.drawSessions.where({ prizeId }).toArray();
    const sessionIds = sessions.map((s) => s.id);
    if (sessionIds.length === 0) return [];

    const results = await db.drawResults
        .where('drawSessionId')
        .anyOf(sessionIds)
        .and((r) => r.verificationStatus === 'CONFIRMED_WINNER')
        .toArray();

    results.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const participants: Participant[] = [];
    for (const r of results) {
        const p = await db.participants.get(r.participantId);
        if (p) participants.push(p);
    }
    return participants;
}

export async function getEventDrawResultsDetailed(eventId: string): Promise<VerifiedWinnerItem[]> {
    const prizes = await db.prizes.where({ eventId }).toArray();
    const prizeMap = new Map<string, Prize>(prizes.map(p => [p.id, p]));

    const sessions = await db.drawSessions.where({ eventId }).toArray();
    const sessionMap = new Map<string, DrawSession>(sessions.map(s => [s.id, s]));
    const sessionIds = sessions.map(s => s.id);

    if (sessionIds.length === 0) return [];

    const results = await db.drawResults.where('drawSessionId').anyOf(sessionIds).toArray();
    const participants = await db.participants.where({ eventId }).toArray();
    const participantMap = new Map<string, Participant>(participants.map(p => [p.id, p]));

    const items: VerifiedWinnerItem[] = [];
    for (const r of results) {
        const session = sessionMap.get(r.drawSessionId);
        if (!session) continue;
        const prize = prizeMap.get(session.prizeId);
        const participant = participantMap.get(r.participantId);
        if (!participant) continue;

        items.push({
            resultId: r.id,
            drawSessionId: r.drawSessionId,
            prizeId: session.prizeId,
            prizeName: prize?.name || 'Deleted Prize',
            prizeCategory: prize?.category || 'REGULAR',
            participant,
            verificationStatus: r.verificationStatus,
            confirmedAt: r.updatedAt || r.createdAt,
        });
    }

    return items.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
}

// --------------------------------------------------------
// 4. DRAW SESSION MANAGEMENT
// --------------------------------------------------------
export async function createDrawSession(eventId: string, prizeId: string, count: number, type: 'INITIAL' | 'REDRAW'): Promise<string> {
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.drawSessions.add({
        id: sessionId,
        eventId,
        prizeId,
        type,
        requestedCount: count,
        startedAt: now,
        status: 'IDLE'
    });

    return sessionId;
}

// --------------------------------------------------------
// 5. WINNER VERIFICATION OPERATIONS
// --------------------------------------------------------
export async function confirmWinner(resultId: string): Promise<void> {
    await db.drawResults.update(resultId, {
        verificationStatus: 'CONFIRMED_WINNER',
        updatedAt: new Date().toISOString()
    });
}

export async function markAbsent(resultId: string): Promise<void> {
    await db.drawResults.update(resultId, {
        verificationStatus: 'ABSENT',
        updatedAt: new Date().toISOString()
    });
}

// --------------------------------------------------------
// 6. CASCADE DELETE & RESET UTILITIES
// --------------------------------------------------------
export async function deleteEventCascade(eventId: string): Promise<void> {
    await db.transaction('rw', [db.events, db.prizes, db.participants, db.drawSessions, db.drawResults], async () => {
        const sessions = await db.drawSessions.where({ eventId }).toArray();
        const sessionIds = sessions.map(s => s.id);
        if (sessionIds.length > 0) {
            await db.drawResults.where('drawSessionId').anyOf(sessionIds).delete();
        }
        await db.drawSessions.where({ eventId }).delete();
        await db.prizes.where({ eventId }).delete();
        await db.participants.where({ eventId }).delete();
        await db.events.delete(eventId);
    });
}

export async function resetEventDrawHistory(eventId: string): Promise<void> {
    await db.transaction('rw', [db.drawSessions, db.drawResults], async () => {
        const sessions = await db.drawSessions.where({ eventId }).toArray();
        const sessionIds = sessions.map(s => s.id);
        if (sessionIds.length > 0) {
            await db.drawResults.where('drawSessionId').anyOf(sessionIds).delete();
        }
        await db.drawSessions.where({ eventId }).delete();
    });
}

export async function resetPrizeDrawHistory(prizeId: string): Promise<void> {
    await db.transaction('rw', [db.drawSessions, db.drawResults], async () => {
        const sessions = await db.drawSessions.where({ prizeId }).toArray();
        const sessionIds = sessions.map(s => s.id);
        if (sessionIds.length > 0) {
            await db.drawResults.where('drawSessionId').anyOf(sessionIds).delete();
        }
        await db.drawSessions.where({ prizeId }).delete();
    });
}

export async function purgeOrphanedData(): Promise<void> {
    await db.transaction('rw', [db.events, db.prizes, db.participants, db.drawSessions, db.drawResults], async () => {
        const events = await db.events.toArray();
        const validEventIds = new Set(events.map(e => e.id));

        const allParticipants = await db.participants.toArray();
        const orphanParticipantIds = allParticipants.filter(p => !validEventIds.has(p.eventId)).map(p => p.id);
        if (orphanParticipantIds.length > 0) {
            await db.participants.bulkDelete(orphanParticipantIds);
        }

        const allPrizes = await db.prizes.toArray();
        const orphanPrizeIds = allPrizes.filter(p => !validEventIds.has(p.eventId)).map(p => p.id);
        if (orphanPrizeIds.length > 0) {
            await db.prizes.bulkDelete(orphanPrizeIds);
        }

        const allSessions = await db.drawSessions.toArray();
        const orphanSessionIds = allSessions.filter(s => !validEventIds.has(s.eventId)).map(s => s.id);
        if (orphanSessionIds.length > 0) {
            await db.drawSessions.bulkDelete(orphanSessionIds);
        }

        const validSessionIds = new Set(allSessions.filter(s => validEventIds.has(s.eventId)).map(s => s.id));
        const allResults = await db.drawResults.toArray();
        const orphanResultIds = allResults.filter(r => !validSessionIds.has(r.drawSessionId)).map(r => r.id);
        if (orphanResultIds.length > 0) {
            await db.drawResults.bulkDelete(orphanResultIds);
        }
    });
}

