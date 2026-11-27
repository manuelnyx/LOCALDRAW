"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/lib/store";
import { db, Event as AppEvent, Prize } from "@/lib/db";
import { getEventDrawResultsDetailed, VerifiedWinnerItem } from "@/lib/drawEngine";
import {
  Users,
  Gift,
  Ticket,
  Trophy,
  AlertCircle,
  MonitorPlay,
  PlaySquare,
  CheckCircle2,
  Circle,
  ArrowRight,
  Calendar,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

interface PrizeSummary {
  prize: Prize;
  confirmedCount: number;
}

export default function AdminDashboard() {
  const { activeEventId } = useAppStore();
  const [event, setEvent] = useState<AppEvent | null>(null);
  const [stats, setStats] = useState({
    participants: 0,
    eligible: 0,
    prizesCount: 0,
    totalPrizeQuota: 0,
    confirmedWinners: 0,
    totalDraws: 0,
  });
  const [prizeSummaries, setPrizeSummaries] = useState<PrizeSummary[]>([]);
  const [recentWinners, setRecentWinners] = useState<VerifiedWinnerItem[]>([]);

  useEffect(() => {
    async function loadDashboard() {
      if (!activeEventId) return;
      try {
        const ev = await db.events.get(activeEventId);
        if (!ev) {
          setEvent(null);
          return;
        }
        setEvent(ev);

        const [participantsCount, prizes, sessions, detailedResults] = await Promise.all([
          db.participants.where({ eventId: activeEventId }).count(),
          db.prizes.where({ eventId: activeEventId }).sortBy("order"),
          db.drawSessions.where({ eventId: activeEventId }).toArray(),
          getEventDrawResultsDetailed(activeEventId),
        ]);

        const confirmedList = detailedResults.filter(
          (r) => r.verificationStatus === "CONFIRMED_WINNER"
        );

        const uniqueConfirmedParticipants = new Set(
          confirmedList.map((r) => r.participant.id)
        );

        const eligible = ev.settings.preventPreviousWinners
          ? Math.max(0, participantsCount - uniqueConfirmedParticipants.size)
          : participantsCount;

        const totalPrizeQuota = prizes.reduce((acc, p) => acc + (p.winnerCount || 0), 0);

        const summaries: PrizeSummary[] = prizes.map((p) => ({
          prize: p,
          confirmedCount: confirmedList.filter((r) => r.prizeId === p.id).length,
        }));

        setStats({
          participants: participantsCount,
          eligible,
          prizesCount: prizes.length,
          totalPrizeQuota,
          confirmedWinners: confirmedList.length,
          totalDraws: sessions.length,
        });
        setPrizeSummaries(summaries);
        setRecentWinners(confirmedList.slice(0, 6));
      } catch (err) {
        console.error("Failed to load dashboard stats:", err);
      }
    }

    loadDashboard();
  }, [activeEventId]);

  if (!activeEventId || !event) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <div className="bg-[#121216] border border-orange-500/35 copper-glow rounded-2xl p-10 max-w-md w-full space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-[#EA580C] flex items-center justify-center mx-auto">
            <AlertCircle size={24} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white">
              Belum Ada Event yang Aktif
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Buat atau pilih sebuah event terlebih dahulu untuk mulai mengelola daftar peserta, konfigurasi reward, dan layar undian.
            </p>
          </div>
          <Link
            href="/admin/events"
            className="w-full py-3 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl font-bold text-xs transition flex items-center justify-center gap-2 shadow-sm"
          >
            <span>Buka Manajemen Event</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    );
  }

  const checklist = [
    {
      label: "Event Aktif Terpilih",
      done: Boolean(event),
      href: "/admin/events",
      detail: event.name,
    },
    {
      label: "Daftar Peserta Terinput",
      done: stats.participants > 0,
      href: "/admin/participants",
      detail: `${stats.participants.toLocaleString()} peserta terdaftar`,
    },
    {
      label: "Reward & Hadiah Dikonfigurasi",
      done: stats.prizesCount > 0,
      href: "/admin/prizes",
      detail: `${stats.prizesCount} hadiah (${stats.totalPrizeQuota} kuota pemenang)`,
    },
    {
      label: "Siap Melakukan Undian",
      done: stats.participants > 0 && stats.prizesCount > 0,
      href: "/admin/draw",
      detail:
        stats.participants > 0 && stats.prizesCount > 0
          ? "Buka Draw Control atau Layar Publik"
          : "Lengkapi peserta & reward dahulu",
    },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Top Event Header */}
      <header className="bg-[#121216] p-6 rounded-2xl border border-orange-500/30 copper-glow flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-semibold">
              ACTIVE EVENT • LOCAL CACHE
            </span>
            {event.date && (
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400 font-mono">
                <Calendar size={13} className="text-[#EA580C]" />
                {event.date}
              </span>
            )}
            {event.location && (
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <MapPin size={13} className="text-[#EA580C]" />
                {event.location}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {event.name}
          </h1>
          {event.description && (
            <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
              {event.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/admin/draw"
            className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl font-semibold text-xs transition flex items-center gap-2"
          >
            <PlaySquare size={16} className="text-[#EA580C]" />
            <span>Remote Draw Control</span>
          </Link>
          <Link
            href={`/draw/${activeEventId}`}
            target="_blank"
            className="px-5 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl font-bold text-xs transition flex items-center gap-2 shadow-sm"
          >
            <MonitorPlay size={16} className="text-[#EA580C]" />
            <span>Launch Layar Publik</span>
          </Link>
        </div>
      </header>

      {/* Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-[#121216] p-5 rounded-2xl border border-white/[0.08] flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Total Peserta
            </p>
            <h3 className="text-3xl font-bold font-mono tabular-nums text-white">
              {stats.participants.toLocaleString()}
            </h3>
            <p className="text-[11px] text-zinc-500">Tersimpan di cache lokal</p>
          </div>
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
            <Users size={20} />
          </div>
        </div>

        <div className="bg-[#121216] p-5 rounded-2xl border border-white/[0.08] flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Pool Eligible
            </p>
            <h3 className="text-3xl font-bold font-mono tabular-nums text-emerald-400">
              {stats.eligible.toLocaleString()}
            </h3>
            <p className="text-[11px] text-zinc-500">
              {event.settings.preventPreviousWinners
                ? "1x menang per peserta"
                : "Boleh menang berulang"}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            <Ticket size={20} />
          </div>
        </div>

        <div className="bg-[#121216] p-5 rounded-2xl border border-white/[0.08] flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Item Reward
            </p>
            <h3 className="text-3xl font-bold font-mono tabular-nums text-amber-400">
              {stats.prizesCount}
            </h3>
            <p className="text-[11px] text-zinc-500 font-mono">
              Total kuota: {stats.totalPrizeQuota} pemenang
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <Gift size={20} />
          </div>
        </div>

        <div className="bg-[#121216] p-5 rounded-2xl border border-white/[0.08] flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Pemenang Sah
            </p>
            <h3 className="text-3xl font-bold font-mono tabular-nums text-[#EA580C]">
              {stats.confirmedWinners}
            </h3>
            <p className="text-[11px] text-zinc-500 font-mono">
              Dari {stats.totalDraws} sesi putaran
            </p>
          </div>
          <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-[#EA580C]">
            <Trophy size={20} />
          </div>
        </div>
      </div>

      {/* Checklist & Reward Fulfillment */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Readiness Checklist */}
        <div className="bg-[#121216] rounded-2xl border border-white/[0.08] p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
            <div>
              <h2 className="text-sm font-bold text-white">
                Kesiapan Sistem (Flow Check)
              </h2>
              <p className="text-xs text-zinc-500">
                Pastikan seluruh tahap siap sebelum undian dimulai
              </p>
            </div>
            <ShieldCheck size={18} className="text-[#EA580C]" />
          </div>

          <div className="space-y-3">
            {checklist.map((item, idx) => (
              <Link
                key={idx}
                href={item.href}
                className="flex items-start gap-3 p-3 rounded-xl border border-white/[0.06] bg-[#16161B]/60 hover:border-orange-500/30 transition"
              >
                {item.done ? (
                  <CheckCircle2
                    size={17}
                    className="text-emerald-400 shrink-0 mt-0.5"
                  />
                ) : (
                  <Circle size={17} className="text-zinc-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs font-semibold ${
                      item.done ? "text-zinc-100" : "text-zinc-400"
                    }`}
                  >
                    {item.label}
                  </p>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {item.detail}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Center/Right: Reward Fulfillment Progress */}
        <div className="lg:col-span-2 bg-[#121216] rounded-2xl border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
            <div>
              <h2 className="text-sm font-bold text-white">
                Status Kuota Reward & Hadiah
              </h2>
              <p className="text-xs text-zinc-500">
                Progres keterisian pemenang untuk setiap hadiah
              </p>
            </div>
            <Link
              href="/admin/prizes"
              className="text-xs font-semibold text-[#EA580C] hover:underline flex items-center gap-1"
            >
              <span>Kelola Reward</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {prizeSummaries.length === 0 ? (
            <div className="py-10 text-center text-zinc-500 text-xs">
              Belum ada hadiah yang ditambahkan.{" "}
              <Link
                href="/admin/prizes"
                className="text-[#EA580C] font-semibold underline"
              >
                Tambah Reward Sekarang
              </Link>
            </div>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {prizeSummaries.map(({ prize, confirmedCount }) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    (confirmedCount / Math.max(1, prize.winnerCount)) * 100
                  )
                );
                const isDone = confirmedCount >= prize.winnerCount;
                const tierBadge =
                  prize.category === "GRAND"
                    ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
                    : prize.category === "MAJOR"
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                    : "bg-teal-500/15 text-teal-300 border-teal-500/30";

                return (
                  <div
                    key={prize.id}
                    className="p-3.5 rounded-xl border border-white/[0.06] bg-[#16161B] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${tierBadge}`}
                        >
                          {prize.category || "REGULAR"}
                        </span>
                        <span className="font-bold text-xs sm:text-sm text-zinc-100 truncate">
                          {prize.name}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded ${
                          isDone
                            ? "bg-emerald-950 text-emerald-300 border border-emerald-500/30"
                            : "bg-zinc-900 text-zinc-300 border border-zinc-800"
                        }`}
                      >
                        {confirmedCount} / {prize.winnerCount} Pemenang
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone ? "bg-emerald-400" : "bg-[#EA580C]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {recentWinners.length > 0 && (
            <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs text-zinc-400">
              <span>
                Pemenang terbaru:{" "}
                <strong className="text-white">
                  {recentWinners[0].participant.name}
                </strong>{" "}
                ({recentWinners[0].prizeName})
              </span>
              <Link
                href="/admin/history"
                className="font-semibold text-[#EA580C] hover:underline"
              >
                Lihat Semua Pemenang →
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
