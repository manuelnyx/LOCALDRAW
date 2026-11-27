"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { db, Event as AppEvent } from "@/lib/db";
import { purgeOrphanedData } from "@/lib/drawEngine";
import { soundEngine } from "@/lib/sound";
import { useAppStore } from "@/lib/store";
import { BrandLogo } from "@/components/BrandLogo";
import {
  WifiOff,
  Gift,
  RefreshCw,
  MonitorPlay,
  Plus,
  RotateCw,
  FileSpreadsheet,
  ShieldCheck,
  ArrowRight,
  Sliders,
} from "lucide-react";

const DEMO_POOL = [
  { prefix: "A", digits: ["0", "4", "9", "2"], name: "ANDI PRATAMA", dept: "ENGINEERING" },
  { prefix: "B", digits: ["1", "0", "8", "4"], name: "CITRA LESTARI", dept: "PRODUCT & DESIGN" },
  { prefix: "C", digits: ["0", "7", "3", "9"], name: "BUDI SANTOSO", dept: "OPERATIONS" },
  { prefix: "V", digits: ["0", "0", "1", "8"], name: "NADIA PUTRI", dept: "EXECUTIVE VIP" },
  { prefix: "G", digits: ["2", "9", "5", "1"], name: "REZA RAHADIAN", dept: "FINANCE" },
  { prefix: "K", digits: ["0", "6", "2", "7"], name: "DINA MARIANA", dept: "MARKETING" },
];

export default function LandingPage() {
  const { activeEventId, setActiveEventId } = useAppStore();
  const [activeEvent, setActiveEvent] = useState<AppEvent | null>(null);

  // Interactive Demo Spin Widget State
  const [isSpinning, setIsSpinning] = useState(false);
  const [demoSlot, setDemoSlot] = useState(DEMO_POOL[0]);
  const [spinCount, setSpinCount] = useState(0);
  const animRef = useRef<number>();
  const lastTickRef = useRef<number>(0);

  useEffect(() => {
    async function initCleanCache() {
      try {
        await purgeOrphanedData();
        if (activeEventId) {
          const ev = await db.events.get(activeEventId);
          if (ev) {
            setActiveEvent(ev);
          } else {
            setActiveEventId(null);
          }
        }
      } catch {
        // Ignore initial DB read error
      }
    }

    initCleanCache();
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [activeEventId, setActiveEventId]);

  function handleTestSpin() {
    if (isSpinning) return;
    setIsSpinning(true);

    const startTime = performance.now();
    const duration = 1400;
    const letters = ["A", "B", "C", "G", "K", "V"];
    const target = DEMO_POOL[(spinCount + 1) % DEMO_POOL.length];

    const step = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed < duration) {
        if (now - lastTickRef.current > 75) {
          soundEngine.playTick(true);
          lastTickRef.current = now;
        }
        setDemoSlot({
          prefix: letters[Math.floor(Math.random() * letters.length)],
          digits: [
            String(Math.floor(Math.random() * 10)),
            String(Math.floor(Math.random() * 10)),
            String(Math.floor(Math.random() * 10)),
            String(Math.floor(Math.random() * 10)),
          ],
          name: "ROLLING POOL...",
          dept: "VERIFYING ELIGIBILITY",
        });
        animRef.current = requestAnimationFrame(step);
      } else {
        setDemoSlot(target);
        setSpinCount((c) => c + 1);
        setIsSpinning(false);
        soundEngine.playRevealFanfare(true);
      }
    };

    animRef.current = requestAnimationFrame(step);
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col justify-between relative overflow-hidden">
      {/* Subtle Top Ambient Terracotta Glow */}
      <div
        className="pointer-events-none absolute top-[-180px] left-1/2 -translate-x-1/2 w-[760px] h-[420px] rounded-full opacity-20 blur-[130px]"
        style={{
          background:
            "radial-gradient(circle, rgba(234,88,12,0.8) 0%, rgba(217,78,40,0.2) 60%, transparent 100%)",
        }}
      />

      {/* Top Navigation — Horizontal Lockup (2D Logo + Full Title & Subtitle) */}
      <header className="border-b border-white/[0.07] bg-[#09090B]/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="group">
            <BrandLogo variant="horizontal" size="md" showSubtitle={true} />
          </Link>

          <div className="flex items-center gap-6">
            <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-zinc-400">
              <a href="#fitur" className="hover:text-white transition">
                Fitur Sistem
              </a>
              <Link href="/admin/events" className="hover:text-white transition">
                Manajemen Event
              </Link>
              <Link href="/admin/prizes" className="hover:text-white transition">
                Konfigurasi Reward
              </Link>
              <Link href="/admin" className="hover:text-white transition">
                Control Panel
              </Link>
            </nav>

            <Link
              href="/admin/events"
              className="px-4 py-2 rounded-lg bg-[#D94E28] hover:bg-[#C2411E] text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus size={14} />
              <span>Buat Event Baru</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-14 md:py-20 space-y-24 relative z-10">
        {/* Hero Split Grid: Headline + Bento on Left, Interactive Split-Flap Machine on Right */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Column (7 Cols) */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-white leading-[1.08]">
                Precision Raffle Engine.{" "}
                <span className="block text-zinc-100 mt-1">100% Local.</span>
              </h1>

              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
                Sistem undian acara modern yang berjalan sepenuhnya di atas{" "}
                <strong className="text-zinc-200 font-semibold">
                  infrastruktur cache lokal browser
                </strong>
                . Tanpa server database eksternal. Semua data{" "}
                <strong className="text-zinc-200 font-semibold">peserta</strong>,
                konfigurasi reward, dan riwayat pemenang tersimpan langsung di
                perangkat Anda—100% bekerja lancar walau tanpa internet.
              </p>
            </div>

            {/* Feature Bento Matrix (2x3) */}
            <div id="fitur" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <WifiOff size={15} className="text-[#EA580C] shrink-0" />
                  <span>100% Offline-First</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Database IndexedDB hidup di cache lokal browser, bebas lag & tahan putus jaringan.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <Gift size={15} className="text-amber-400 shrink-0" />
                  <span>Manajemen Reward</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Atur tier hadiah (Grand, Major, Regular), kuota total, serta jumlah tarik per putaran.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <RefreshCw size={15} className="text-emerald-400 shrink-0" />
                  <span>Smart Attendance Redraw</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Verifikasi Hadir/Absent secara langsung. Hanya mengundi ulang sejumlah slot yang gugur.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <MonitorPlay size={15} className="text-sky-400 shrink-0" />
                  <span>Dual-Screen & Fullscreen</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Sinkronisasi real-time antara panel operator dan layar panggung proyektor mode Fullscreen.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <FileSpreadsheet size={15} className="text-teal-400 shrink-0" />
                  <span>Import & Export Excel</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Import ribuan peserta dari Excel/CSV dan unduh laporan pemenang sah dengan 1 klik.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#121216] border border-white/[0.08] hover:border-orange-500/30 transition space-y-2">
                <div className="flex items-center gap-2 text-zinc-200 font-semibold text-xs">
                  <ShieldCheck size={15} className="text-rose-400 shrink-0" />
                  <span>Strict Winner Rules</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Pengacakan Web Crypto Fisher-Yates dengan proteksi otomatis pencegah pemenang ganda.
                </p>
              </div>
            </div>
          </div>

          {/* Right Column (5 Cols): Interactive Mechanical Split-Flap Raffle Demo */}
          <div className="lg:col-span-5 flex flex-col items-center lg:items-end">
            <div className="w-full max-w-md space-y-3">
              {/* Top Right Status Pill */}
              <div className="flex justify-end">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-semibold tracking-wider">
                  <span>INDEXEDDB • OFFLINE-READY</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                </div>
              </div>

              {/* Mechanical Ticker Frame */}
              <div className="rounded-2xl bg-[#111115] border border-orange-500/35 copper-glow p-6 sm:p-7 space-y-6 relative overflow-hidden">
                {/* Subtle top bar inside machine */}
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                  <span className="uppercase tracking-wider text-zinc-500">
                    SIMULASI ENGINE
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C]" />
                    <span>CRYPTO SHUFFLE</span>
                  </span>
                </div>

                {/* Split-Flap Keycap Digits Row */}
                <div className="py-3 flex flex-col items-center justify-center space-y-4">
                  <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                    {/* Prefix Letter Keycap */}
                    <div className="w-12 h-14 sm:w-14 sm:h-16 rounded-xl keycap-tile border border-zinc-700/80 flex items-center justify-center font-mono text-3xl sm:text-4xl font-bold text-[#EA580C] tabular-nums">
                      {demoSlot.prefix}
                    </div>

                    <span className="font-mono text-2xl font-bold text-zinc-600">
                      -
                    </span>

                    {/* 4 Number Keycaps */}
                    {demoSlot.digits.map((digit, idx) => (
                      <div
                        key={idx}
                        className="w-11 h-14 sm:w-13 sm:h-16 rounded-xl keycap-tile border border-zinc-800 flex items-center justify-center font-mono text-3xl sm:text-4xl font-bold text-white tabular-nums"
                      >
                        {digit}
                      </div>
                    ))}
                  </div>

                  {/* Simulated Participant Reveal Info */}
                  <div className="w-full pt-2 flex items-center justify-between px-2 text-xs font-mono border-t border-white/[0.06]">
                    <span className="text-zinc-300 font-bold truncate">
                      {demoSlot.name}
                    </span>
                    <span className="text-zinc-500 text-[11px]">
                      {demoSlot.dept}
                    </span>
                  </div>
                </div>

                {/* Trigger Button */}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleTestSpin}
                    disabled={isSpinning}
                    className="px-6 py-2.5 rounded-full bg-white hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-60 text-zinc-950 font-bold text-xs flex items-center gap-2 transition shadow-md"
                  >
                    <span>{isSpinning ? "Mengacak..." : "Mulai Test Spin"}</span>
                    <RotateCw
                      size={14}
                      className={isSpinning ? "animate-spin" : ""}
                    />
                  </button>
                </div>

                {/* Machine Footer Links */}
                <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="font-mono text-zinc-500">
                    Zero Setup, Browser-Powered
                  </span>
                  <Link
                    href="/admin"
                    className="text-zinc-200 hover:text-[#EA580C] font-semibold flex items-center gap-1 transition"
                  >
                    <span>Buka Control Panel</span>
                    <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Focal Callout Frame */}
        <section className="max-w-3xl mx-auto text-center space-y-8">
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-200 tracking-tight">
            Empowering event organizers with pro-grade local control.
          </h2>

          <div className="rounded-2xl bg-[#111115] border border-orange-500/35 copper-glow p-8 sm:p-10 space-y-6">
            <div className="space-y-2">
              <h3 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Ready to Start Your Offline Event?
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto">
                Kelola daftar peserta, atur kuota reward, dan luncurkan layar panggung Fullscreen langsung dari browser Anda.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href="/admin"
                className="px-6 py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-sm"
              >
                <Sliders size={15} />
                <span>Masuk Control Panel Admin</span>
              </Link>

              {activeEvent ? (
                <Link
                  href={`/draw/${activeEvent.id}`}
                  target="_blank"
                  className="px-5 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-semibold text-xs sm:text-sm transition flex items-center gap-2"
                >
                  <MonitorPlay size={15} className="text-[#EA580C]" />
                  <span>Layar Publik: {activeEvent.name}</span>
                </Link>
              ) : (
                <Link
                  href="/admin/events"
                  className="px-5 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-semibold text-xs sm:text-sm transition flex items-center gap-2"
                >
                  <Plus size={15} className="text-[#EA580C]" />
                  <span>Buat Event Baru</span>
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Centered Stacked Emblem Lockup (Full 2D Mark + LOCALDRAW + PRECISION RAFFLE & LUCKY DRAW ENGINE) */}
        <section className="pt-4 flex justify-center">
          <BrandLogo variant="stacked" size="xl" showSubtitle={true} />
        </section>
      </main>

      {/* Footer — Compact 2D Mark Only + System Name */}
      <footer className="border-t border-white/[0.07] bg-[#070709] py-8 mt-8">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <BrandLogo variant="mark" size="sm" />
            <span className="text-zinc-400 font-medium">
              LOCALDRAW • Lucky Draw Modern System
            </span>
          </div>
          <div className="flex items-center gap-5 text-zinc-500">
            <Link href="/admin" className="hover:text-zinc-300 transition">
              Dashboard
            </Link>
            <Link href="/admin/events" className="hover:text-zinc-300 transition">
              Events
            </Link>
            <Link href="/admin/participants" className="hover:text-zinc-300 transition">
              Participants
            </Link>
            <Link href="/admin/prizes" className="hover:text-zinc-300 transition">
              Rewards
            </Link>
            <Link href="/admin/settings" className="hover:text-zinc-300 transition">
              Backup
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
