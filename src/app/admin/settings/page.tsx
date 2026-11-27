"use client";

import { useState, useEffect } from "react";
import { db, Event as AppEvent } from "@/lib/db";
import { resetEventDrawHistory } from "@/lib/drawEngine";
import { soundEngine } from "@/lib/sound";
import { useAppStore } from "@/lib/store";
import {
  Download,
  Upload,
  Volume2,
  RotateCcw,
  Trash2,
  Save,
  CheckCircle2,
  HardDrive,
} from "lucide-react";

export default function SettingsPage() {
  const { activeEventId, setActiveEventId, operatorLock } = useAppStore();
  const [event, setEvent] = useState<AppEvent | null>(null);
  const [preventPreviousWinners, setPreventPreviousWinners] = useState(true);
  const [animationDuration, setAnimationDuration] = useState(4);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [savedBanner, setSavedBanner] = useState(false);

  const [dbStats, setDbStats] = useState({
    events: 0,
    participants: 0,
    prizes: 0,
    sessions: 0,
    results: 0,
  });

  useEffect(() => {
    loadSettingsData();
  }, [activeEventId]);

  async function loadSettingsData() {
    const [eCount, pCount, prCount, sCount, rCount] = await Promise.all([
      db.events.count(),
      db.participants.count(),
      db.prizes.count(),
      db.drawSessions.count(),
      db.drawResults.count(),
    ]);
    setDbStats({
      events: eCount,
      participants: pCount,
      prizes: prCount,
      sessions: sCount,
      results: rCount,
    });

    if (activeEventId) {
      const ev = await db.events.get(activeEventId);
      if (ev) {
        setEvent(ev);
        setPreventPreviousWinners(ev.settings.preventPreviousWinners);
        setAnimationDuration(ev.settings.animationDuration || 4);
        setSoundEnabled(ev.settings.soundEnabled ?? true);
      }
    }
  }

  async function handleSaveEventSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!event) return;

    await db.events.update(event.id, {
      settings: {
        ...event.settings,
        preventPreviousWinners,
        animationDuration: Math.max(1, Number(animationDuration) || 4),
        soundEnabled,
      },
      updatedAt: new Date().toISOString(),
    });

    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
    loadSettingsData();
  }

  async function handleExportFullBackup() {
    const [events, prizes, participants, drawSessions, drawResults] =
      await Promise.all([
        db.events.toArray(),
        db.prizes.toArray(),
        db.participants.toArray(),
        db.drawSessions.toArray(),
        db.drawResults.toArray(),
      ]);

    const payload = {
      app: "Lucky Draw Modern System",
      version: 2,
      exportedAt: new Date().toISOString(),
      data: { events, prizes, participants, drawSessions, drawResults },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LuckyDraw_LocalCache_Backup_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di sidebar terlebih dahulu.");
      e.target.value = "";
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed?.data?.events) {
        alert("Format file backup JSON tidak valid.");
        return;
      }

      if (
        confirm(
          "Impor file backup ini ke penyimpanan lokal (IndexedDB)? Data dengan ID yang sama akan diperbarui."
        )
      ) {
        await db.transaction(
          "rw",
          [
            db.events,
            db.prizes,
            db.participants,
            db.drawSessions,
            db.drawResults,
          ],
          async () => {
            if (parsed.data.events?.length)
              await db.events.bulkPut(parsed.data.events);
            if (parsed.data.prizes?.length)
              await db.prizes.bulkPut(parsed.data.prizes);
            if (parsed.data.participants?.length)
              await db.participants.bulkPut(parsed.data.participants);
            if (parsed.data.drawSessions?.length)
              await db.drawSessions.bulkPut(parsed.data.drawSessions);
            if (parsed.data.drawResults?.length)
              await db.drawResults.bulkPut(parsed.data.drawResults);
          }
        );

        if (!activeEventId && parsed.data.events[0]?.id) {
          setActiveEventId(parsed.data.events[0].id);
        }
        await loadSettingsData();
        alert("Backup berhasil dipulihkan ke cache lokal!");
      }
    } catch (err) {
      console.error(err);
      alert("Gagal membaca file backup.");
    }
    e.target.value = "";
  }

  async function handleFactoryReset() {
    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di sidebar terlebih dahulu.");
      return;
    }
    if (
      confirm(
        "PERINGATAN KERAS: Tindakan ini akan menghapus SELURUH event, peserta, reward, dan riwayat dari cache lokal browser ini. Lanjutkan?"
      )
    ) {
      await db.transaction(
        "rw",
        [db.events, db.prizes, db.participants, db.drawSessions, db.drawResults],
        async () => {
          await db.drawResults.clear();
          await db.drawSessions.clear();
          await db.prizes.clear();
          await db.participants.clear();
          await db.events.clear();
        }
      );
      setActiveEventId(null);
      setEvent(null);
      await loadSettingsData();
    }
  }

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Pengaturan & Infrastruktur Cache Lokal
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 mt-1">
          Kelola parameter undian, uji efek suara offline, serta cadangkan (backup) database IndexedDB lokal Anda
        </p>
      </div>

      {/* Active Event Settings */}
      {event && (
        <form
          onSubmit={handleSaveEventSettings}
          className="bg-[#121216] p-6 rounded-2xl border border-white/[0.08] space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Parameter Undian — {event.name}
              </h2>
              <p className="text-xs text-zinc-400">
                Pengaturan ini langsung berlaku pada putaran undian berikutnya
              </p>
            </div>
            {savedBanner && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                <CheckCircle2 size={14} />
                Tersimpan
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-start gap-3 p-4 rounded-xl border border-white/[0.08] bg-[#16161B] cursor-pointer">
              <input
                type="checkbox"
                checked={preventPreviousWinners}
                onChange={(e) => setPreventPreviousWinners(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-[#EA580C]"
              />
              <div>
                <span className="block text-xs font-bold text-white">
                  Cegah Pemenang Ganda (Strict Winner Rule)
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Peserta yang sudah menang di satu hadiah otomatis dikecualikan dari hadiah lainnya.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-white/[0.08] bg-[#16161B] cursor-pointer">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-[#EA580C]"
              />
              <div>
                <span className="block text-xs font-bold text-white">
                  Efek Suara Web Audio Synthesizer
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Bunyi putaran dan fanfare pemenang dihasilkan secara lokal tanpa file MP3 internet.
                </span>
              </div>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
            <div className="max-w-xs w-full">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Durasi Putaran Rolling (Detik)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={animationDuration}
                onChange={(e) =>
                  setAnimationDuration(Math.max(1, parseInt(e.target.value) || 4))
                }
                className="w-full px-3.5 py-2 bg-[#16161B] border border-zinc-800 rounded-xl text-sm font-mono font-bold text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => soundEngine.playRevealFanfare(true)}
                className="px-4 py-2.5 bg-[#16161B] hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Volume2 size={15} className="text-[#EA580C]" />
                <span>Tes Suara Fanfare</span>
              </button>

              <button
                type="submit"
                className="px-5 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
              >
                <Save size={15} />
                <span>Simpan Pengaturan</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Local Cache Infrastructure & Backup */}
      <div className="bg-[#121216] p-6 rounded-2xl border border-orange-500/35 copper-glow space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-orange-500/15 border border-orange-500/30 text-[#EA580C]">
              <HardDrive size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Infrastruktur Penyimpanan Lokal (IndexedDB Cache)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 max-w-xl">
                Seluruh data di bawah ini tersimpan secara persisten di browser perangkat Anda. Anda dapat mengekspor salinan JSON untuk dipindahkan ke laptop operator lain.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300">
            100% OFFLINE
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "Events", value: dbStats.events },
            { label: "Peserta", value: dbStats.participants },
            { label: "Reward", value: dbStats.prizes },
            { label: "Sesi Putaran", value: dbStats.sessions },
            { label: "Log Hasil", value: dbStats.results },
          ].map((s) => (
            <div
              key={s.label}
              className="p-3.5 rounded-xl border border-white/[0.08] bg-[#16161B] text-center"
            >
              <div className="text-2xl font-bold font-mono tabular-nums text-white">
                {s.value.toLocaleString()}
              </div>
              <div className="text-xs text-zinc-400 font-medium mt-0.5">
                {s.label}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleExportFullBackup}
            className="px-4 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-sm"
          >
            <Download size={15} />
            <span>Backup Seluruh Cache Lokal (.json)</span>
          </button>

          <label className="px-4 py-2.5 bg-[#16161B] hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer">
            <Upload size={15} className="text-[#EA580C]" />
            <span>Restore dari File Backup (.json)</span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportBackup}
            />
          </label>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-[#121216] p-6 rounded-2xl border border-rose-500/30 space-y-4">
        <div>
          <h3 className="text-xs font-bold text-rose-400 uppercase tracking-wider">
            Zona Reset & Pembersihan Cache
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Gunakan tombol di bawah setelah selesai simulasi/gladi resik atau jika ingin mengosongkan seluruh aplikasi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeEventId && (
            <button
              type="button"
              onClick={async () => {
                if (operatorLock) {
                  alert("Operator Lock sedang aktif.");
                  return;
                }
                if (
                  confirm(
                    "Reset seluruh riwayat undian pada event aktif saat ini? Data peserta dan hadiah tidak akan terhapus."
                  )
                ) {
                  await resetEventDrawHistory(activeEventId);
                  await loadSettingsData();
                  alert("Riwayat undian berhasil direset.");
                }
              }}
              className="px-4 py-2.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold flex items-center gap-2 transition"
            >
              <RotateCcw size={15} />
              <span>Reset Riwayat Undian Event Aktif</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleFactoryReset}
            className="px-4 py-2.5 bg-rose-950/60 hover:bg-rose-950 text-rose-300 border border-rose-500/30 rounded-xl text-xs font-bold flex items-center gap-2 transition"
          >
            <Trash2 size={15} />
            <span>Kosongkan Seluruh Cache Lokal (Factory Reset)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
