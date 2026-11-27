"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useParams } from "next/navigation";
import { db, Event as AppEvent, Prize, Participant } from "@/lib/db";
import {
  getEligibleParticipants,
  selectUniqueParticipants,
  calculateRemainingWinners,
  getConfirmedWinnersForPrize,
  createDrawSession,
  confirmWinner,
  markAbsent,
} from "@/lib/drawEngine";
import {
  sendSyncCommand,
  subscribeSyncCommands,
  SyncMessage,
} from "@/lib/sync";
import { soundEngine } from "@/lib/sound";
import { BrandLogo } from "@/components/BrandLogo";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trophy,
  CheckCircle2,
  XCircle,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Gift,
  Users,
  RotateCw,
  RotateCcw,
  CheckCheck,
} from "lucide-react";

type DrawState =
  | "IDLE"
  | "PREPARING"
  | "ROLLING"
  | "REVEALING"
  | "VERIFICATION"
  | "COMPLETED";

interface ActiveDrawItem {
  participant: Participant;
  resultId: string;
  status: "PENDING" | "PRESENT" | "ABSENT" | "CONFIRMED_WINNER";
}

function parseMechanicalCode(rawCode?: string, fallbackIndex = 0) {
  const code = (
    rawCode?.trim() || `A-${String(fallbackIndex + 1).padStart(4, "0")}`
  ).toUpperCase();

  if (code.includes("-")) {
    const [left, right] = code.split("-");
    return {
      prefix: (left || "A").slice(0, 3),
      digits: (right || "0000").slice(0, 6).split(""),
    };
  }

  const match = code.match(/^([A-Z]+)(\d+)$/);
  if (match) {
    return {
      prefix: match[1].slice(0, 3),
      digits: match[2].slice(0, 6).split(""),
    };
  }

  return {
    prefix: code.slice(0, 1) || "A",
    digits: code.slice(1, 6).padStart(4, "0").split(""),
  };
}

export default function PublicDrawScreen() {
  const params = useParams();
  const eventId = params.eventId as string;

  // Event & Prizes
  const [event, setEvent] = useState<AppEvent | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [currentPrize, setCurrentPrize] = useState<Prize | null>(null);

  // Stage Controls
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);

  // Draw State
  const [drawState, setDrawState] = useState<DrawState>("IDLE");
  const [remainingCount, setRemainingCount] = useState(0);
  const [confirmedWinners, setConfirmedWinners] = useState<Participant[]>([]);
  const [eligibleParticipants, setEligibleParticipants] = useState<Participant[]>([]);
  const [currentResult, setCurrentResult] = useState<ActiveDrawItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Rolling Animation Display
  const [displaySlots, setDisplaySlots] = useState<
    { name: string; code?: string; dept?: string }[]
  >([]);
  const animationRef = useRef<number>();
  const lastTickTimeRef = useRef<number>(0);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.error("Fullscreen toggle error:", err);
    }
  }

  const loadEventData = useCallback(async () => {
    const ev = await db.events.get(eventId);
    setEvent(ev || null);
    if (ev && !ev.settings.soundEnabled) {
      setSoundMuted(true);
    }

    const pr = await db.prizes.where({ eventId }).sortBy("order");
    setPrizes(pr);

    const savedPrizeId = localStorage.getItem("lucky_draw_active_prize");
    const initial = pr.find((p) => p.id === savedPrizeId) || pr[0] || null;
    if (initial) setCurrentPrize(initial);
  }, [eventId]);

  useEffect(() => {
    loadEventData();
  }, [loadEventData]);

  const refreshSync = useCallback(
    async (prizeObj?: Prize | null) => {
      const targetPrize = prizeObj || currentPrize;
      if (!targetPrize) return;

      const [remaining, confirmed, eligible] = await Promise.all([
        calculateRemainingWinners(targetPrize.id),
        getConfirmedWinnersForPrize(targetPrize.id),
        getEligibleParticipants(eventId, targetPrize.id),
      ]);

      setRemainingCount(remaining);
      setConfirmedWinners(confirmed);
      setEligibleParticipants(eligible);

      const pendingSessions = await db.drawSessions
        .where({ prizeId: targetPrize.id })
        .filter((s) => s.status === "VERIFICATION")
        .toArray();

      if (pendingSessions.length > 0) {
        const sess = pendingSessions[pendingSessions.length - 1];
        setActiveSessionId(sess.id);

        const results = await db.drawResults
          .where({ drawSessionId: sess.id })
          .toArray();
        results.sort((a, b) => a.drawOrder - b.drawOrder);

        const mapped: ActiveDrawItem[] = [];
        for (const r of results) {
          const p = await db.participants.get(r.participantId);
          if (p) {
            mapped.push({
              participant: p,
              resultId: r.id,
              status: r.verificationStatus,
            });
          }
        }

        setCurrentResult(mapped);
        setDrawState("VERIFICATION");
      }
    },
    [currentPrize, eventId]
  );

  useEffect(() => {
    if (currentPrize) {
      refreshSync(currentPrize);
    }
  }, [currentPrize, refreshSync]);

  const startDraw = useCallback(
    async (overrideBatchCount?: number) => {
      if (!currentPrize || !event) return;

      const [freshRemaining, freshEligible] = await Promise.all([
        calculateRemainingWinners(currentPrize.id),
        getEligibleParticipants(eventId, currentPrize.id),
      ]);

      if (freshRemaining === 0 || freshEligible.length === 0) return;

      const defaultBatch = currentPrize.batchSize || currentPrize.winnerCount;
      const requestedBatch = overrideBatchCount || defaultBatch;
      const countToDraw = Math.min(
        freshRemaining,
        freshEligible.length,
        Math.max(1, requestedBatch)
      );

      setDrawState("PREPARING");

      try {
        const selected = selectUniqueParticipants(freshEligible, countToDraw);
        const type =
          freshRemaining === currentPrize.winnerCount ? "INITIAL" : "REDRAW";
        const sessionId = await createDrawSession(
          eventId,
          currentPrize.id,
          countToDraw,
          type
        );
        setActiveSessionId(sessionId);

        const newResults: ActiveDrawItem[] = [];
        for (let i = 0; i < selected.length; i++) {
          const rId = crypto.randomUUID();
          await db.drawResults.add({
            id: rId,
            drawSessionId: sessionId,
            participantId: selected[i].id,
            drawOrder: i,
            verificationStatus: "PENDING",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });

          newResults.push({
            participant: selected[i],
            resultId: rId,
            status: "PENDING",
          });
        }

        setCurrentResult(newResults);
        await db.drawSessions.update(sessionId, { status: "ROLLING" });
        sendSyncCommand({
          type: "STATE_UPDATED",
          eventId,
          prizeId: currentPrize.id,
        });

        setDrawState("ROLLING");

        const startTime = performance.now();
        const durationMs = (event.settings.animationDuration || 4) * 1000;
        const canPlaySound = event.settings.soundEnabled && !soundMuted;

        const updateFrame = (time: number) => {
          const elapsed = time - startTime;

          if (elapsed < durationMs) {
            if (time - lastTickTimeRef.current > 85) {
              soundEngine.playTick(canPlaySound);
              lastTickTimeRef.current = time;
            }

            const currentSpin = Array.from({ length: countToDraw }).map(() => {
              const rand =
                freshEligible[Math.floor(Math.random() * freshEligible.length)];
              const randomDigits = `${Math.floor(1000 + Math.random() * 9000)}`;
              return {
                name: rand?.name || "---",
                code: rand?.participantCode || `A-${randomDigits}`,
                dept: rand?.department,
              };
            });
            setDisplaySlots(currentSpin);
            animationRef.current = requestAnimationFrame(updateFrame);
          } else {
            setDisplaySlots(
              newResults.map((r, idx) => ({
                name: r.participant.name,
                code:
                  r.participant.participantCode ||
                  `A-${String(idx + 1).padStart(4, "0")}`,
                dept: r.participant.department,
              }))
            );
            soundEngine.playRevealFanfare(canPlaySound);
            setDrawState("REVEALING");

            setTimeout(async () => {
              await db.drawSessions.update(sessionId, {
                status: "VERIFICATION",
              });
              setDrawState("VERIFICATION");
              sendSyncCommand({
                type: "STATE_UPDATED",
                eventId,
                prizeId: currentPrize.id,
              });
            }, 1800);
          }
        };

        animationRef.current = requestAnimationFrame(updateFrame);
      } catch (error) {
        console.error(error);
        setDrawState("IDLE");
      }
    },
    [currentPrize, event, eventId, soundMuted]
  );

  useEffect(() => {
    const unsubscribe = subscribeSyncCommands(async (msg: SyncMessage) => {
      if (msg.eventId !== eventId) return;

      if (msg.type === "SELECT_PRIZE" && msg.prizeId) {
        const found = prizes.find((p) => p.id === msg.prizeId);
        if (found) {
          setCurrentPrize(found);
          setDrawState("IDLE");
          await refreshSync(found);
        }
      } else if (msg.type === "TRIGGER_START_DRAW") {
        if (drawState === "IDLE" || drawState === "COMPLETED") {
          startDraw(msg.batchCount);
        }
      } else if (
        msg.type === "VERIFY_SINGLE" ||
        msg.type === "VERIFY_ALL_PRESENT"
      ) {
        const canPlaySound = Boolean(event?.settings.soundEnabled && !soundMuted);
        if (msg.status === "ABSENT") {
          soundEngine.playAbsent(canPlaySound);
        } else {
          soundEngine.playConfirm(canPlaySound);
        }
        await refreshSync();
      } else if (msg.type === "FINISH_VERIFICATION") {
        await refreshSync();
        setDrawState("COMPLETED");
      } else if (msg.type === "RESET_TO_IDLE") {
        setDrawState("IDLE");
        await refreshSync();
      }
    });

    return () => unsubscribe();
  }, [eventId, prizes, drawState, startDraw, refreshSync, event, soundMuted]);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (
        e.code === "Space" &&
        (drawState === "IDLE" || drawState === "COMPLETED") &&
        remainingCount > 0
      ) {
        e.preventDefault();
        startDraw();
      }
    };
    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [drawState, remainingCount, startDraw]);

  async function markStatus(index: number, status: "PRESENT" | "ABSENT") {
    const item = currentResult[index];
    const canPlaySound = Boolean(event?.settings.soundEnabled && !soundMuted);

    if (status === "PRESENT") {
      await confirmWinner(item.resultId);
      soundEngine.playConfirm(canPlaySound);
    } else {
      await markAbsent(item.resultId);
      soundEngine.playAbsent(canPlaySound);
    }

    const updated = [...currentResult];
    updated[index].status =
      status === "PRESENT" ? "CONFIRMED_WINNER" : "ABSENT";
    setCurrentResult(updated);

    sendSyncCommand({
      type: "STATE_UPDATED",
      eventId,
      prizeId: currentPrize?.id,
    });
  }

  async function markAllPresentStage() {
    const canPlaySound = Boolean(event?.settings.soundEnabled && !soundMuted);
    for (const item of currentResult) {
      await confirmWinner(item.resultId);
    }
    soundEngine.playConfirm(canPlaySound);
    setCurrentResult(
      currentResult.map((r) => ({ ...r, status: "CONFIRMED_WINNER" }))
    );
    sendSyncCommand({
      type: "STATE_UPDATED",
      eventId,
      prizeId: currentPrize?.id,
    });
  }

  async function finishVerificationRound() {
    if (activeSessionId) {
      await db.drawSessions.update(activeSessionId, {
        status: "COMPLETED",
        completedAt: new Date().toISOString(),
      });
    }
    await refreshSync();
    setDrawState("COMPLETED");
    sendSyncCommand({
      type: "STATE_UPDATED",
      eventId,
      prizeId: currentPrize?.id,
    });
  }

  if (!event || !currentPrize) {
    return (
      <div className="min-h-screen bg-[#09090B] flex flex-col items-center justify-center text-zinc-500 gap-4 font-mono text-xs uppercase tracking-wider">
        <BrandLogo variant="stacked" size="lg" showSubtitle={true} />
        <span className="animate-pulse text-zinc-500 mt-2">
          Initializing Stage Environment...
        </span>
      </div>
    );
  }

  const tier = currentPrize.category || "REGULAR";
  const tierStyle =
    tier === "GRAND"
      ? {
          badge: "bg-orange-500/15 text-orange-300 border-orange-500/35",
          cardWinner: "bg-[#121216] border-[#EA580C] copper-glow",
          label: "GRAND PRIZE",
        }
      : tier === "MAJOR"
      ? {
          badge: "bg-sky-500/15 text-sky-300 border-sky-500/35",
          cardWinner: "bg-[#121216] border-sky-400/70",
          label: "MAJOR PRIZE",
        }
      : {
          badge: "bg-teal-500/15 text-teal-300 border-teal-500/35",
          cardWinner: "bg-[#121216] border-emerald-400/70",
          label: "REGULAR / DOORPRIZE",
        };

  const nextBatchCount = Math.min(
    remainingCount,
    eligibleParticipants.length,
    currentPrize.batchSize || currentPrize.winnerCount
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col justify-between font-sans select-none overflow-x-hidden relative">
      {/* Subtle Top Ambient Terracotta Spotlight */}
      <div
        className="pointer-events-none absolute top-[-180px] left-1/2 -translate-x-1/2 w-[820px] h-[440px] rounded-full opacity-20 blur-[140px]"
        style={{
          background:
            "radial-gradient(circle, rgba(234,88,12,0.85) 0%, rgba(217,78,40,0.2) 60%, transparent 100%)",
        }}
      />

      {/* Top Stage Bar */}
      <header className="bg-[#09090B]/85 backdrop-blur-md border-b border-white/[0.07] px-6 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3.5">
          {event.logoUrl ? (
            <img
              src={event.logoUrl}
              className="h-10 w-10 rounded-xl border border-zinc-800 object-contain p-1 bg-[#16161B]"
              alt="Logo"
            />
          ) : (
            <BrandLogo variant="mark" size="md" />
          )}
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                {event.name}
              </h1>
              <span className="hidden md:inline-flex items-center gap-1.5 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/30 text-emerald-300">
                <span>INDEXEDDB • OFFLINE-READY</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              </span>
            </div>
            <p className="text-[11px] font-mono tracking-wider text-zinc-400 uppercase">
              {event.description || "LOCALDRAW • PRECISION RAFFLE & LUCKY DRAW ENGINE"}
            </p>
          </div>
        </div>

        {/* Stage Control Bar */}
        <div className="flex items-center gap-2.5">
          <select
            className="bg-[#121216] hover:bg-[#16161B] border border-zinc-800 text-zinc-200 py-2 px-3.5 rounded-xl outline-none transition cursor-pointer text-xs font-semibold"
            value={currentPrize.id}
            onChange={(e) => {
              const p = prizes.find((pr) => pr.id === e.target.value);
              if (p) {
                setCurrentPrize(p);
                setDrawState("IDLE");
                localStorage.setItem("lucky_draw_active_prize", p.id);
                sendSyncCommand({
                  type: "SELECT_PRIZE",
                  eventId,
                  prizeId: p.id,
                });
              }
            }}
            disabled={drawState === "ROLLING" || drawState === "REVEALING"}
          >
            {prizes.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.category || "REGULAR"}] {p.name} ({p.winnerCount})
              </option>
            ))}
          </select>

          <button
            onClick={() => setSoundMuted(!soundMuted)}
            title={soundMuted ? "Aktifkan Suara" : "Bisukan Suara"}
            className="p-2.5 rounded-xl border border-zinc-800 bg-[#121216] hover:bg-[#16161B] text-zinc-300 transition"
          >
            {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button
            onClick={toggleFullscreen}
            className="px-4 py-2.5 rounded-xl bg-[#D94E28] hover:bg-[#C2411E] text-white text-xs font-semibold flex items-center gap-2 transition shadow-sm"
          >
            {isFullscreen ? (
              <>
                <Minimize2 size={15} />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 size={15} />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Presentation Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 lg:px-12 py-8 w-full max-w-7xl mx-auto relative z-10">
        {/* 1. IDLE STATE (Mechanical Raffle Engine Frame) */}
        {drawState === "IDLE" && (
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="w-full max-w-4xl bg-[#111115] rounded-3xl border border-orange-500/35 copper-glow p-8 sm:p-12 text-center space-y-8"
          >
            {/* Top Meta Row */}
            <div className="flex items-center justify-between text-xs font-mono text-zinc-500 border-b border-white/[0.06] pb-4">
              <span>PRECISION RAFFLE ENGINE</span>
              <span
                className={`px-2.5 py-0.5 rounded border text-[11px] font-bold uppercase ${tierStyle.badge}`}
              >
                {tierStyle.label}
              </span>
            </div>

            {/* Reward Visual & Title */}
            <div className="flex flex-col items-center justify-center space-y-5">
              {currentPrize.image ? (
                <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl bg-[#16161B] border border-zinc-800 p-4 flex items-center justify-center">
                  <img
                    src={currentPrize.image}
                    className="max-h-full max-w-full object-contain"
                    alt={currentPrize.name}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 sm:gap-3 py-2">
                  {["L", "U", "C", "K", "Y"].map((ch, idx) => (
                    <div
                      key={idx}
                      className={`w-12 h-14 sm:w-14 sm:h-16 rounded-xl keycap-tile border border-zinc-800 flex items-center justify-center font-mono text-2xl sm:text-3xl font-bold ${
                        idx === 0 ? "text-[#EA580C]" : "text-white"
                      }`}
                    >
                      {ch}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 max-w-2xl">
                <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
                  {currentPrize.name}
                </h2>
                {currentPrize.description && (
                  <p className="text-sm sm:text-base text-zinc-400">
                    {currentPrize.description}
                  </p>
                )}
              </div>
            </div>

            {/* Quota Metric Pills */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <div className="px-4 py-2 rounded-xl bg-[#16161B] border border-zinc-800 text-xs font-mono text-zinc-400">
                Total Kuota:{" "}
                <strong className="text-white font-bold">
                  {currentPrize.winnerCount} Pemenang
                </strong>
              </div>
              <div className="px-4 py-2 rounded-xl bg-emerald-950/70 border border-emerald-500/30 text-xs font-mono text-emerald-300">
                Terkonfirmasi:{" "}
                <strong className="font-bold">{confirmedWinners.length}</strong>
              </div>
              <div className="px-4 py-2 rounded-xl bg-orange-500/10 border border-orange-500/30 text-xs font-mono text-orange-300">
                Sisa Slot:{" "}
                <strong className="font-bold text-[#EA580C]">
                  {remainingCount}
                </strong>
              </div>
              <div className="px-4 py-2 rounded-xl bg-[#16161B] border border-zinc-800 text-xs font-mono text-zinc-300">
                Pool Eligible:{" "}
                <strong className="font-bold text-white">
                  {eligibleParticipants.length.toLocaleString()}
                </strong>
              </div>
            </div>

            {/* Action Area */}
            {remainingCount > 0 ? (
              <div className="pt-2 space-y-3">
                <button
                  onClick={() => startDraw()}
                  disabled={eligibleParticipants.length === 0}
                  className="px-10 py-4 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-500 active:scale-[0.99] text-zinc-950 rounded-full font-bold text-base sm:text-lg tracking-wide transition shadow-lg inline-flex items-center gap-3"
                >
                  <span>
                    {confirmedWinners.length > 0
                      ? `Undi Putaran Berikutnya (${nextBatchCount} Slot)`
                      : `Mulai Putaran Undian (${nextBatchCount} Pemenang)`}
                  </span>
                  <RotateCw size={18} />
                </button>
                <p className="text-xs text-zinc-500 font-mono">
                  Tekan <strong>SPASI</strong> di keyboard atau trigger dari Remote Draw Control
                </p>
              </div>
            ) : (
              <div className="p-6 border border-emerald-500/35 bg-emerald-950/30 rounded-2xl space-y-4">
                <div className="flex items-center justify-center gap-2 text-emerald-300 font-bold text-base">
                  <CheckCircle2 size={20} />
                  <span>Seluruh Kuota Pemenang Telah Terpenuhi</span>
                </div>
                {confirmedWinners.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2 text-left">
                    {confirmedWinners.map((w, i) => (
                      <div
                        key={w.id}
                        className="p-3 rounded-xl bg-[#121216] border border-emerald-500/30 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-emerald-400 font-bold">
                            Pemenang #{i + 1}
                          </p>
                          <p className="text-sm font-bold text-white truncate">
                            {w.name}
                          </p>
                          {w.department && (
                            <p className="text-[11px] text-zinc-400 truncate">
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
            )}
          </motion.div>
        )}

        {/* 2. ROLLING & REVEALING STATE (Mechanical Split-Flap Cards) */}
        {(drawState === "ROLLING" || drawState === "REVEALING") && (
          <div className="w-full space-y-8">
            <div className="text-center space-y-2">
              <span
                className={`inline-block text-xs font-mono font-bold px-3 py-1 rounded-md border ${tierStyle.badge}`}
              >
                {drawState === "ROLLING"
                  ? "ROLLING CRYPTO SHUFFLE..."
                  : "WINNER LOCKED!"}
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold text-white">
                {currentPrize.name}
              </h2>
            </div>

            <div
              className={`grid gap-5 w-full ${
                displaySlots.length > 8
                  ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                  : displaySlots.length > 3
                  ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                  : displaySlots.length === 2
                  ? "grid-cols-1 sm:grid-cols-2 max-w-4xl mx-auto"
                  : "grid-cols-1 max-w-2xl mx-auto"
              }`}
            >
              <AnimatePresence>
                {displaySlots.map((slot, i) => {
                  const parsed = parseMechanicalCode(slot.code, i);
                  const isSingle = displaySlots.length === 1;

                  return (
                    <motion.div
                      key={i}
                      initial={{ scale: 0.96, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className={`rounded-2xl border p-6 flex flex-col items-center justify-center text-center transition-all space-y-4 ${
                        drawState === "REVEALING"
                          ? tierStyle.cardWinner
                          : "bg-[#111115] border-orange-500/30 copper-glow"
                      }`}
                      style={{
                        minHeight: isSingle ? "260px" : "180px",
                      }}
                    >
                      <div className="w-full flex items-center justify-between text-[11px] font-mono text-zinc-500">
                        <span>SLOT #{i + 1}</span>
                        <span className="text-emerald-400">
                          {drawState === "REVEALING" ? "● REVEALED" : "● SPINNING"}
                        </span>
                      </div>

                      {/* Mechanical Split-Flap Keycaps */}
                      <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                        <div
                          className={`${
                            isSingle
                              ? "w-12 h-14 sm:w-14 sm:h-16 text-3xl sm:text-4xl"
                              : "w-9 h-11 text-lg sm:text-xl"
                          } rounded-xl keycap-tile border border-zinc-700/80 flex items-center justify-center font-mono font-bold text-[#EA580C] tabular-nums`}
                        >
                          {parsed.prefix}
                        </div>
                        <span className="font-mono text-xl font-bold text-zinc-600">
                          -
                        </span>
                        {parsed.digits.map((d, dIdx) => (
                          <div
                            key={dIdx}
                            className={`${
                              isSingle
                                ? "w-11 h-14 sm:w-13 sm:h-16 text-3xl sm:text-4xl"
                                : "w-8 h-11 text-lg sm:text-xl"
                            } rounded-xl keycap-tile border border-zinc-800 flex items-center justify-center font-mono font-bold text-white tabular-nums`}
                          >
                            {d}
                          </div>
                        ))}
                      </div>

                      {/* Winner Name & Department */}
                      <div className="space-y-1 pt-2 border-t border-white/[0.06] w-full">
                        <div
                          className={`font-bold tracking-tight text-white break-words ${
                            isSingle
                              ? "text-3xl sm:text-4xl"
                              : displaySlots.length <= 4
                              ? "text-xl sm:text-2xl"
                              : "text-lg sm:text-xl"
                          }`}
                        >
                          {slot.name}
                        </div>
                        {slot.dept && (
                          <div className="text-xs font-mono text-zinc-400 uppercase">
                            {slot.dept}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        )}

        {/* 3. VERIFICATION STATE */}
        {drawState === "VERIFICATION" && (
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="w-full max-w-6xl space-y-6"
          >
            <div className="bg-[#121216] rounded-2xl border border-orange-500/35 copper-glow p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span
                    className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${tierStyle.badge}`}
                  >
                    VERIFIKASI KEHADIRAN
                  </span>
                  <h3 className="text-xl font-bold text-white">
                    {currentPrize.name}
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  Tandai <strong className="text-emerald-300">HADIR</strong> untuk mengunci pemenang, atau{" "}
                  <strong className="text-rose-300">ABSENT</strong> jika peserta tidak hadir agar slotnya diundi ulang.
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={markAllPresentStage}
                  className="px-4 py-2.5 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <CheckCheck size={15} />
                  <span>Semua Hadir</span>
                </button>

                <button
                  type="button"
                  onClick={finishVerificationRound}
                  disabled={currentResult.some((r) => r.status === "PENDING")}
                  className="px-5 py-2.5 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 rounded-xl text-xs font-bold transition shadow-sm"
                >
                  Simpan & Lanjutkan
                </button>
              </div>
            </div>

            {/* Cards Grid */}
            <div
              className={`grid gap-4 ${
                currentResult.length === 1
                  ? "grid-cols-1 max-w-2xl mx-auto"
                  : currentResult.length === 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {currentResult.map((res, i) => {
                const isConfirmed =
                  res.status === "CONFIRMED_WINNER" || res.status === "PRESENT";
                const isAbsent = res.status === "ABSENT";
                const parsed = parseMechanicalCode(
                  res.participant.participantCode,
                  i
                );

                return (
                  <div
                    key={res.resultId}
                    className={`rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-all ${
                      isConfirmed
                        ? "bg-emerald-950/30 border-emerald-500/50"
                        : isAbsent
                        ? "bg-rose-950/30 border-rose-500/40 opacity-75"
                        : "bg-[#121216] border-white/[0.08]"
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-zinc-500">
                          PEMENANG #{i + 1}
                        </span>
                        {isConfirmed && (
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/30 text-emerald-300">
                            SAH / HADIR
                          </span>
                        )}
                        {isAbsent && (
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-rose-950 border border-rose-500/30 text-rose-300">
                            GUGUR / ABSENT
                          </span>
                        )}
                      </div>

                      {/* Mini Mechanical Keycap Code */}
                      <div className="flex items-center gap-1.5">
                        <div className="w-8 h-9 rounded-lg keycap-tile border border-zinc-700 flex items-center justify-center font-mono text-sm font-bold text-[#EA580C]">
                          {parsed.prefix}
                        </div>
                        <span className="font-mono text-zinc-600 font-bold">
                          -
                        </span>
                        {parsed.digits.map((d, dIdx) => (
                          <div
                            key={dIdx}
                            className="w-7 h-9 rounded-lg keycap-tile border border-zinc-800 flex items-center justify-center font-mono text-sm font-bold text-white"
                          >
                            {d}
                          </div>
                        ))}
                      </div>

                      <div>
                        <h4
                          className={`font-bold text-white ${
                            currentResult.length === 1 ? "text-3xl" : "text-xl"
                          }`}
                        >
                          {res.participant.name}
                        </h4>
                        {res.participant.department && (
                          <p className="text-xs font-mono text-zinc-400 mt-1">
                            {res.participant.department}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => markStatus(i, "PRESENT")}
                        className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                          isConfirmed
                            ? "bg-emerald-600 text-white shadow-sm"
                            : "bg-zinc-900 hover:bg-emerald-950 text-zinc-300 hover:text-emerald-300 border border-zinc-800"
                        }`}
                      >
                        <CheckCircle2 size={15} />
                        <span>HADIR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => markStatus(i, "ABSENT")}
                        className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                          isAbsent
                            ? "bg-rose-600 text-white shadow-sm"
                            : "bg-zinc-900 hover:bg-rose-950 text-zinc-300 hover:text-rose-300 border border-zinc-800"
                        }`}
                      >
                        <XCircle size={15} />
                        <span>ABSENT</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* 4. COMPLETED ROUND STATE */}
        {drawState === "COMPLETED" && (
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-4xl bg-[#111115] rounded-3xl border border-orange-500/35 copper-glow p-8 sm:p-12 text-center space-y-8"
          >
            {remainingCount > 0 ? (
              <div className="space-y-6">
                <div className="w-16 h-16 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-[#EA580C] flex items-center justify-center mx-auto">
                  <RotateCcw size={30} />
                </div>
                <div className="space-y-2">
                  <h3 className="text-3xl font-bold text-white">
                    Masih Tersisa{" "}
                    <span className="font-mono text-[#EA580C]">
                      {remainingCount}
                    </span>{" "}
                    Slot Pemenang
                  </h3>
                  <p className="text-sm text-zinc-400 max-w-md mx-auto">
                    Putaran sebelumnya telah diverifikasi. Lanjutkan putaran berikutnya atau undi ulang (Redraw) untuk mengisi sisa kuota{" "}
                    <strong className="text-white">{currentPrize.name}</strong>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => startDraw()}
                    className="px-8 py-4 bg-white hover:bg-zinc-200 text-zinc-950 rounded-full font-bold text-sm sm:text-base tracking-wide transition shadow-md flex items-center gap-2"
                  >
                    <span>UNDI {nextBatchCount} SLOT SEKARANG</span>
                    <RotateCw size={17} />
                  </button>
                  <button
                    onClick={() => setDrawState("IDLE")}
                    className="px-5 py-4 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-full font-semibold text-xs sm:text-sm transition"
                  >
                    Kembali ke Tampilan Hadiah
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="w-20 h-20 rounded-3xl bg-emerald-950 border border-emerald-500/35 text-emerald-400 flex items-center justify-center mx-auto">
                  <Trophy size={40} />
                </div>
                <div className="space-y-1.5">
                  <span className="text-xs font-mono font-bold px-3 py-1 rounded-md bg-emerald-950 border border-emerald-500/30 text-emerald-300">
                    KUOTA TERPENUHI • {currentPrize.winnerCount} PEMENANG
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-bold text-white pt-2">
                    Selamat Kepada Para Pemenang {currentPrize.name}!
                  </h2>
                </div>

                {/* Confirmed Winners Showcase Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-left pt-2 max-h-80 overflow-y-auto pr-1">
                  {confirmedWinners.map((w, idx) => (
                    <div
                      key={w.id}
                      className="p-3.5 rounded-xl bg-[#16161B] border border-emerald-500/30 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono font-bold text-emerald-400">
                          #{idx + 1}
                        </span>
                        <p className="text-sm font-bold text-white truncate">
                          {w.name}
                        </p>
                        {w.department && (
                          <p className="text-[11px] text-zinc-400 truncate">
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

                <div className="pt-2">
                  <button
                    onClick={() => setDrawState("IDLE")}
                    className="px-6 py-3 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs sm:text-sm font-bold transition"
                  >
                    Selesai & Kembali ke Layar Utama
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </main>

      {/* Bottom Stage Status Strip */}
      <footer className="bg-[#09090B] border-t border-white/[0.07] px-6 lg:px-10 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500 relative z-10">
        <div className="flex items-center gap-2.5">
          <BrandLogo variant="mark" size="sm" className="w-5 h-5" />
          <span className="font-bold tracking-wider text-zinc-300 uppercase">
            LOCAL<span className="text-[#EA580C]">DRAW</span>
          </span>
          <span className="hidden sm:inline text-zinc-700">•</span>
          <span className="hidden sm:inline font-mono text-[11px] text-zinc-500">
            PRECISION RAFFLE &amp; LUCKY DRAW ENGINE
          </span>
        </div>
        <div className="flex items-center gap-4 font-mono">
          <span className="flex items-center gap-1.5 text-zinc-300">
            <Gift size={13} className="text-[#EA580C]" />
            <span>{currentPrize.name}</span>
          </span>
          <span className="flex items-center gap-1.5 text-zinc-300">
            <Users size={13} className="text-emerald-400" />
            <span>{eligibleParticipants.length.toLocaleString()} Eligible</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
