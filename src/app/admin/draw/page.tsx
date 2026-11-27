"use client";

import { useState, useEffect, useCallback } from "react";
import { db, Prize, Event as AppEvent, Participant, DrawSession } from "@/lib/db";
import {
  getConfirmedWinnersForPrize,
  confirmWinner,
  markAbsent,
  resetPrizeDrawHistory,
} from "@/lib/drawEngine";
import { sendSyncCommand, subscribeSyncCommands } from "@/lib/sync";
import { useAppStore } from "@/lib/store";
import {
  AlertTriangle,
  MonitorPlay,
  Activity,
  Gift,
  Play,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trophy,
  CheckCheck,
} from "lucide-react";
import Link from "next/link";

interface PendingVerificationItem {
  resultId: string;
  participant: Participant;
  status: "PENDING" | "PRESENT" | "ABSENT" | "CONFIRMED_WINNER";
}

export default function DrawControlPage() {
  const { activeEventId, operatorLock } = useAppStore();
  const [, setEvent] = useState<AppEvent | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [selectedPrizeId, setSelectedPrizeId] = useState<string>("");
  const [customBatchCount, setCustomBatchCount] = useState<number>(1);

  const [eligibleCount, setEligibleCount] = useState(0);
  const [confirmedWinners, setConfirmedWinners] = useState<Participant[]>([]);
  const [remainingCount, setRemainingCount] = useState(0);

  const [activeSession, setActiveSession] = useState<DrawSession | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingVerificationItem[]>([]);

  useEffect(() => {
    if (activeEventId) {
      loadInitialData();
    }
  }, [activeEventId]);

  async function loadInitialData() {
    if (!activeEventId) return;
    const evt = await db.events.get(activeEventId);
    if (evt) setEvent(evt);

    const przs = await db.prizes.where({ eventId: activeEventId }).sortBy("order");
    setPrizes(przs);

    const savedPrizeId = localStorage.getItem("lucky_draw_active_prize");
    const initialPrize =
      przs.find((p) => p.id === savedPrizeId) || przs[0] || null;

    if (initialPrize) {
      setSelectedPrizeId(initialPrize.id);
      setCustomBatchCount(initialPrize.batchSize || initialPrize.winnerCount);
    }
  }

  const updatePrizeStats = useCallback(
    async (prizeId: string) => {
      if (!activeEventId || !prizeId) return;

      const prize = await db.prizes.get(prizeId);
      if (!prize) return;

      const confirmed = await getConfirmedWinnersForPrize(prizeId);
      setConfirmedWinners(confirmed);

      const remaining = Math.max(0, prize.winnerCount - confirmed.length);
      setRemainingCount(remaining);

      setCustomBatchCount((prev) => {
        const defaultBatch = prize.batchSize || prize.winnerCount;
        if (remaining === 0) return defaultBatch;
        return Math.min(remaining, Math.max(1, prev || defaultBatch));
      });

      const sessions = await db.drawSessions.where({ prizeId }).toArray();
      const running = sessions.find((s) =>
        ["ROLLING", "REVEALING", "VERIFICATION"].includes(s.status)
      );
      setActiveSession(running || null);

      if (running) {
        const results = await db.drawResults
          .where({ drawSessionId: running.id })
          .toArray();
        results.sort((a, b) => a.drawOrder - b.drawOrder);

        const items: PendingVerificationItem[] = [];
        for (const r of results) {
          const p = await db.participants.get(r.participantId);
          if (p) {
            items.push({
              resultId: r.id,
              participant: p,
              status: r.verificationStatus,
            });
          }
        }
        setPendingItems(items);
      } else {
        setPendingItems([]);
      }

      const allParticipants = await db.participants
        .where({ eventId: activeEventId })
        .count();

      let excludedCount = confirmed.length;
      const evt = await db.events.get(activeEventId);
      if (evt?.settings.preventPreviousWinners) {
        const allEvtSessions = await db.drawSessions
          .where({ eventId: activeEventId })
          .toArray();
        const allEvtSessionIds = allEvtSessions.map((s) => s.id);
        if (allEvtSessionIds.length > 0) {
          const allEvtResults = await db.drawResults
            .where("drawSessionId")
            .anyOf(allEvtSessionIds)
            .toArray();
          const uniqueWinners = new Set(
            allEvtResults
              .filter((r) => r.verificationStatus === "CONFIRMED_WINNER")
              .map((r) => r.participantId)
          );
          excludedCount = uniqueWinners.size;
        }
      }
      setEligibleCount(Math.max(0, allParticipants - excludedCount));
    },
    [activeEventId]
  );

  useEffect(() => {
    if (selectedPrizeId) {
      const p = prizes.find((pr) => pr.id === selectedPrizeId);
      if (p) {
        setCustomBatchCount(p.batchSize || p.winnerCount);
      }
      updatePrizeStats(selectedPrizeId);
    }
  }, [selectedPrizeId, prizes, updatePrizeStats]);

  useEffect(() => {
    if (!selectedPrizeId) return;

    const unsubscribe = subscribeSyncCommands((msg) => {
      if (msg.eventId === activeEventId) {
        if (msg.type === "SELECT_PRIZE" && msg.prizeId) {
          setSelectedPrizeId(msg.prizeId);
        } else {
          updatePrizeStats(selectedPrizeId);
        }
      }
    });

    const interval = setInterval(() => {
      updatePrizeStats(selectedPrizeId);
    }, 1500);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [selectedPrizeId, activeEventId, updatePrizeStats]);

  function handlePrizeChange(prizeId: string) {
    setSelectedPrizeId(prizeId);
    const found = prizes.find((p) => p.id === prizeId);
    if (found) {
      setCustomBatchCount(found.batchSize || found.winnerCount);
    }
    if (activeEventId) {
      sendSyncCommand({
        type: "SELECT_PRIZE",
        eventId: activeEventId,
        prizeId,
      });
    }
  }

  function handleRemoteTriggerDraw() {
    if (!activeEventId || !selectedPrizeId) return;
    const countToDraw = Math.min(
      remainingCount,
      Math.max(1, customBatchCount || 1)
    );
    sendSyncCommand({
      type: "TRIGGER_START_DRAW",
      eventId: activeEventId,
      prizeId: selectedPrizeId,
      batchCount: countToDraw,
    });
  }

  async function handleRemoteVerifySingle(
    resultId: string,
    status: "PRESENT" | "ABSENT"
  ) {
    if (!activeEventId) return;
    if (status === "PRESENT") {
      await confirmWinner(resultId);
    } else {
      await markAbsent(resultId);
    }

    sendSyncCommand({
      type: "VERIFY_SINGLE",
      eventId: activeEventId,
      prizeId: selectedPrizeId,
      resultId,
      status,
    });

    await updatePrizeStats(selectedPrizeId);
  }

  async function handleRemoteVerifyAllPresent() {
    if (!activeEventId) return;
    for (const item of pendingItems) {
      await confirmWinner(item.resultId);
    }
    sendSyncCommand({
      type: "VERIFY_ALL_PRESENT",
      eventId: activeEventId,
      prizeId: selectedPrizeId,
    });
    await updatePrizeStats(selectedPrizeId);
  }

  async function handleRemoteFinishVerification() {
    if (!activeEventId || !activeSession) return;
    await db.drawSessions.update(activeSession.id, {
      status: "COMPLETED",
      completedAt: new Date().toISOString(),
    });
    sendSyncCommand({
      type: "FINISH_VERIFICATION",
      eventId: activeEventId,
      prizeId: selectedPrizeId,
    });
    await updatePrizeStats(selectedPrizeId);
  }

  async function handleResetCurrentPrize() {
    if (!currentPrize || !activeEventId) return;
    if (operatorLock) {
      alert("Operator Lock sedang aktif.");
      return;
    }
    if (
      confirm(
        `Reset seluruh pemenang untuk reward "${currentPrize.name}"? Kuota akan kembali penuh.`
      )
    ) {
      await resetPrizeDrawHistory(currentPrize.id);
      sendSyncCommand({
        type: "RESET_TO_IDLE",
        eventId: activeEventId,
        prizeId: currentPrize.id,
      });
      await updatePrizeStats(currentPrize.id);
    }
  }

  if (!activeEventId) {
    return (
      <div className="p-8 text-xs text-zinc-500">
        Silakan pilih event terlebih dahulu di menu Events.
      </div>
    );
  }

  const currentPrize = prizes.find((p) => p.id === selectedPrizeId);
  const isComplete = remainingCount === 0 && !activeSession;
  const isInsufficient = eligibleCount === 0 && remainingCount > 0;
  const allPendingVerified =
    pendingItems.length > 0 &&
    pendingItems.every((i) => i.status !== "PENDING");

  return (
    <div className="p-8 max-w-6xl mx-auto h-full flex flex-col space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Remote Draw Control Center
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Kendalikan pemilihan reward, putaran undian, dan verifikasi kehadiran secara real-time ke Layar Publik
          </p>
        </div>

        <Link
          href={`/draw/${activeEventId}`}
          target="_blank"
          onClick={() => {
            if (selectedPrizeId) {
              localStorage.setItem("lucky_draw_active_prize", selectedPrizeId);
            }
          }}
          className="px-5 py-3 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl font-bold text-xs flex items-center gap-2.5 transition shadow-sm self-start sm:self-auto"
        >
          <MonitorPlay size={16} className="text-[#EA580C]" />
          <span>Buka Layar Publik (Stage Screen)</span>
        </Link>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column - Selector & Batch Settings */}
        <div className="lg:col-span-1 space-y-5">
          <div className="bg-[#121216] p-5 rounded-2xl border border-white/[0.08] space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              1. Pilih Reward Aktif
            </h3>
            <select
              value={selectedPrizeId}
              onChange={(e) => handlePrizeChange(e.target.value)}
              disabled={Boolean(activeSession)}
              className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-[#EA580C] text-xs font-semibold text-white disabled:opacity-50"
            >
              {prizes.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.category || "REGULAR"}] {p.name} (Kuota: {p.winnerCount})
                </option>
              ))}
              {prizes.length === 0 && (
                <option value="">Belum ada reward tersedia</option>
              )}
            </select>

            {currentPrize && (
              <div className="pt-3 border-t border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400 font-medium">
                    Jumlah Tarik Putaran Ini:
                  </span>
                  <span className="font-mono font-bold text-[#EA580C]">
                    Maks {Math.min(remainingCount, eligibleCount)} slot
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, remainingCount)}
                    disabled={remainingCount === 0 || Boolean(activeSession)}
                    value={customBatchCount}
                    onChange={(e) =>
                      setCustomBatchCount(
                        Math.min(
                          Math.max(1, remainingCount),
                          Math.max(1, parseInt(e.target.value) || 1)
                        )
                      )
                    }
                    className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-white focus:outline-none focus:border-[#EA580C] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={remainingCount === 0 || Boolean(activeSession)}
                    onClick={() => setCustomBatchCount(1)}
                    className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-mono font-semibold disabled:opacity-40"
                  >
                    1x
                  </button>
                  <button
                    type="button"
                    disabled={remainingCount === 0 || Boolean(activeSession)}
                    onClick={() => setCustomBatchCount(remainingCount)}
                    className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-mono font-semibold disabled:opacity-40"
                  >
                    Semua ({remainingCount})
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Remote Trigger Card */}
          {currentPrize && (
            <div className="bg-[#121216] p-5 rounded-2xl border border-orange-500/35 copper-glow space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                2. Remote Trigger Panggung
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Pastikan tab <strong>Layar Publik</strong> sudah terbuka di proyektor. Tombol di bawah akan memicu putaran langsung di layar publik.
              </p>

              <button
                type="button"
                disabled={
                  remainingCount === 0 ||
                  eligibleCount === 0 ||
                  Boolean(activeSession)
                }
                onClick={handleRemoteTriggerDraw}
                className="w-full py-3.5 px-5 bg-[#D94E28] hover:bg-[#C2411E] disabled:bg-zinc-800 disabled:text-zinc-500 text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                <Play size={16} />
                <span>
                  {confirmedWinners.length > 0 && remainingCount > 0
                    ? `Trigger Putaran (${Math.min(remainingCount, customBatchCount)} Slot)`
                    : `Start Draw (${Math.min(remainingCount, customBatchCount)} Pemenang)`}
                </span>
              </button>

              {confirmedWinners.length > 0 && !activeSession && (
                <button
                  type="button"
                  onClick={handleResetCurrentPrize}
                  className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-rose-950/60 text-zinc-400 hover:text-rose-300 border border-zinc-800 hover:border-rose-500/30 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <RotateCcw size={14} />
                  <span>Reset Pemenang Hadiah Ini</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Column - Live Status, Verification & Winners */}
        <div className="lg:col-span-2 space-y-6">
          {currentPrize ? (
            <>
              <div
                className={`bg-[#121216] p-6 rounded-2xl border transition-all ${
                  isComplete
                    ? "border-emerald-500/40"
                    : "border-white/[0.08]"
                }`}
              >
                {/* Prize Header */}
                <div className="flex items-start justify-between gap-4 mb-6">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                          currentPrize.category === "GRAND"
                            ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
                            : currentPrize.category === "MAJOR"
                            ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                            : "bg-teal-500/15 text-teal-300 border-teal-500/30"
                        }`}
                      >
                        {currentPrize.category || "REGULAR"} PRIZE
                      </span>
                      <span className="bg-[#16161B] border border-zinc-800 text-zinc-300 px-2.5 py-0.5 rounded text-xs font-mono font-semibold">
                        Target Kuota: {currentPrize.winnerCount}
                      </span>
                      {isComplete && (
                        <span className="bg-emerald-950 border border-emerald-500/30 text-emerald-300 px-2.5 py-0.5 rounded text-xs font-bold flex items-center gap-1">
                          <CheckCircle2 size={13} />
                          Kuota Terpenuhi
                        </span>
                      )}
                    </div>
                    <h2 className="text-2xl font-bold text-white">
                      {currentPrize.name}
                    </h2>
                    {currentPrize.description && (
                      <p className="text-xs text-zinc-400">
                        {currentPrize.description}
                      </p>
                    )}
                  </div>

                  {currentPrize.image && (
                    <div className="w-16 h-16 bg-[#16161B] rounded-xl border border-zinc-800 p-1.5 shrink-0">
                      <img
                        src={currentPrize.image}
                        className="w-full h-full object-contain"
                        alt={currentPrize.name}
                      />
                    </div>
                  )}
                </div>

                {/* Counters */}
                <div className="grid grid-cols-3 gap-4 mb-6">
                  <div className="bg-emerald-950/40 border border-emerald-500/25 p-4 rounded-xl text-center">
                    <p className="text-xs font-semibold text-emerald-400 mb-1">
                      Terkonfirmasi Sah
                    </p>
                    <p className="text-3xl font-bold font-mono tabular-nums text-white">
                      {confirmedWinners.length}
                    </p>
                  </div>
                  <div className="bg-orange-500/10 border border-orange-500/25 p-4 rounded-xl text-center">
                    <p className="text-xs font-semibold text-orange-300 mb-1">
                      Sisa Slot
                    </p>
                    <p className="text-3xl font-bold font-mono tabular-nums text-[#EA580C]">
                      {remainingCount}
                    </p>
                  </div>
                  <div className="bg-[#16161B] border border-zinc-800 p-4 rounded-xl text-center">
                    <p className="text-xs font-semibold text-zinc-400 mb-1">
                      Pool Eligible
                    </p>
                    <p className="text-3xl font-bold font-mono tabular-nums text-white">
                      {eligibleCount.toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Active Session / Verification Box */}
                {activeSession ? (
                  <div className="rounded-2xl border border-orange-500/40 bg-[#16161B] p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                      <div className="flex items-center gap-2.5">
                        <Activity
                          size={18}
                          className="text-[#EA580C] animate-pulse"
                        />
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-white">
                            {activeSession.status === "ROLLING"
                              ? "Sedang Mengacak Nama di Layar Publik..."
                              : "Verifikasi Kehadiran Pemenang"}
                          </h4>
                          <p className="text-[11px] text-zinc-400">
                            Konfirmasi kehadiran peserta di bawah ini. Peserta yang Absent akan digantikan pada putaran Redraw.
                          </p>
                        </div>
                      </div>

                      {pendingItems.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRemoteVerifyAllPresent}
                          className="px-3 py-1.5 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shrink-0 self-start sm:self-auto"
                        >
                          <CheckCheck size={14} />
                          <span>Tandai Semua Hadir</span>
                        </button>
                      )}
                    </div>

                    {/* Verification List */}
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {pendingItems.map((item, idx) => {
                        const isPresent =
                          item.status === "CONFIRMED_WINNER" ||
                          item.status === "PRESENT";
                        const isAbsent = item.status === "ABSENT";

                        return (
                          <div
                            key={item.resultId}
                            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
                              isPresent
                                ? "bg-emerald-950/50 border-emerald-500/40"
                                : isAbsent
                                ? "bg-rose-950/40 border-rose-500/40"
                                : "bg-[#121216] border-zinc-800"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono text-zinc-500">
                                  #{idx + 1}
                                </span>
                                <span className="font-bold text-sm text-white truncate">
                                  {item.participant.name}
                                </span>
                                {item.participant.participantCode && (
                                  <span className="text-xs font-mono px-2 py-0.5 rounded keycap-tile border border-zinc-700 text-[#EA580C] font-bold">
                                    {item.participant.participantCode}
                                  </span>
                                )}
                              </div>
                              {item.participant.department && (
                                <p className="text-xs text-zinc-400 mt-0.5 pl-6">
                                  {item.participant.department}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoteVerifySingle(
                                    item.resultId,
                                    "PRESENT"
                                  )
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                                  isPresent
                                    ? "bg-emerald-600 text-white shadow-sm"
                                    : "bg-zinc-900 hover:bg-emerald-950 text-zinc-300 hover:text-emerald-300 border border-zinc-800"
                                }`}
                              >
                                <CheckCircle2 size={14} />
                                <span>HADIR</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoteVerifySingle(
                                    item.resultId,
                                    "ABSENT"
                                  )
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                                  isAbsent
                                    ? "bg-rose-600 text-white shadow-sm"
                                    : "bg-zinc-900 hover:bg-rose-950 text-zinc-300 hover:text-rose-300 border border-zinc-800"
                                }`}
                              >
                                <XCircle size={14} />
                                <span>ABSENT</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.07]">
                      <span className="text-xs text-zinc-400 font-mono">
                        Belum diverifikasi:{" "}
                        <strong className="text-white">
                          {
                            pendingItems.filter((i) => i.status === "PENDING")
                              .length
                          }
                        </strong>
                      </span>
                      <button
                        type="button"
                        disabled={!allPendingVerified}
                        onClick={handleRemoteFinishVerification}
                        className="px-5 py-2 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 rounded-xl text-xs font-bold transition"
                      >
                        Simpan & Selesaikan Putaran
                      </button>
                    </div>
                  </div>
                ) : isInsufficient ? (
                  <div className="bg-rose-950/50 border border-rose-500/30 rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle
                      size={20}
                      className="text-rose-400 shrink-0 mt-0.5"
                    />
                    <div>
                      <h4 className="text-sm font-bold text-rose-200">
                        Peserta Eligible Habis
                      </h4>
                      <p className="text-rose-300/80 text-xs mt-0.5">
                        Masih dibutuhkan {remainingCount} pemenang lagi, namun tidak ada peserta eligible yang tersisa di kolam undian.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Confirmed Winners List for this Prize */}
              <div className="bg-[#121216] p-6 rounded-2xl border border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
                  <div className="flex items-center gap-2">
                    <Trophy size={17} className="text-[#EA580C]" />
                    <h3 className="text-sm font-bold text-white">
                      Daftar Pemenang Sah — {currentPrize.name}
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">
                    {confirmedWinners.length} / {currentPrize.winnerCount} Terisi
                  </span>
                </div>

                {confirmedWinners.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-6 text-center">
                    Belum ada pemenang yang dikonfirmasi untuk reward ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                    {confirmedWinners.map((w, idx) => (
                      <div
                        key={w.id}
                        className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-mono font-bold text-emerald-400">
                              #{idx + 1}
                            </span>
                            <span className="text-sm font-bold text-white truncate">
                              {w.name}
                            </span>
                          </div>
                          {w.department && (
                            <p className="text-[11px] text-zinc-400 truncate pl-5">
                              {w.department}
                            </p>
                          )}
                        </div>
                        {w.participantCode && (
                          <span className="text-xs font-mono px-2 py-0.5 rounded keycap-tile border border-zinc-700 text-[#EA580C] font-bold shrink-0">
                            {w.participantCode}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-[#121216] p-12 rounded-2xl border border-dashed border-zinc-800 text-center space-y-3">
              <Gift size={36} className="text-zinc-600 mx-auto" />
              <p className="text-xs text-zinc-400">
                Belum ada reward yang dikonfigurasi pada event ini.
              </p>
              <Link
                href="/admin/prizes"
                className="inline-block px-4 py-2 bg-white text-zinc-950 rounded-xl text-xs font-bold"
              >
                Tambah Reward Sekarang
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
