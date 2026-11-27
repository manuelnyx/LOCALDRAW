"use client";

import { useState, useEffect } from "react";
import { db, Prize, Event as AppEvent } from "@/lib/db";
import {
  getEventDrawResultsDetailed,
  resetEventDrawHistory,
  VerifiedWinnerItem,
} from "@/lib/drawEngine";
import { useAppStore } from "@/lib/store";
import {
  Trophy,
  Download,
  Search,
  RotateCcw,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
} from "lucide-react";
import * as XLSX from "xlsx";

export default function WinnersHistoryPage() {
  const { activeEventId, operatorLock } = useAppStore();
  const [event, setEvent] = useState<AppEvent | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [results, setResults] = useState<VerifiedWinnerItem[]>([]);

  const [searchTerm, setSearchTerm] = useState("");
  const [prizeFilter, setPrizeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "CONFIRMED_WINNER" | "ABSENT"
  >("CONFIRMED_WINNER");

  useEffect(() => {
    if (activeEventId) {
      loadHistory();
    }
  }, [activeEventId]);

  async function loadHistory() {
    if (!activeEventId) return;
    const [ev, przs, detailed] = await Promise.all([
      db.events.get(activeEventId),
      db.prizes.where({ eventId: activeEventId }).sortBy("order"),
      getEventDrawResultsDetailed(activeEventId),
    ]);
    setEvent(ev || null);
    setPrizes(przs);
    setResults(detailed);
  }

  function handleExportExcel() {
    if (filtered.length === 0) return;

    const rows = filtered.map((item, idx) => ({
      No: idx + 1,
      "Nama Pemenang": item.participant.name,
      "Kode Kupon / ID": item.participant.participantCode || "-",
      "Divisi / Instansi": item.participant.department || "-",
      "Nama Hadiah": item.prizeName,
      "Kategori Tier": item.prizeCategory || "REGULAR",
      Status:
        item.verificationStatus === "CONFIRMED_WINNER"
          ? "SAH (PRESENT)"
          : item.verificationStatus === "ABSENT"
          ? "GUGUR (ABSENT)"
          : "PENDING",
      "Waktu Verifikasi": new Date(item.confirmedAt).toLocaleString("id-ID"),
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Daftar Pemenang");

    const safeEventName = (event?.name || "Lucky_Draw")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 30);
    XLSX.writeFile(workbook, `Laporan_Pemenang_${safeEventName}.xlsx`);
  }

  function handleExportCSV() {
    if (filtered.length === 0) return;

    const header = [
      "No",
      "Nama Pemenang",
      "Kode Kupon",
      "Divisi",
      "Hadiah",
      "Kategori",
      "Status",
      "Waktu",
    ];
    const lines = filtered.map((item, idx) =>
      [
        idx + 1,
        `"${item.participant.name.replace(/"/g, '""')}"`,
        `"${(item.participant.participantCode || "-").replace(/"/g, '""')}"`,
        `"${(item.participant.department || "-").replace(/"/g, '""')}"`,
        `"${item.prizeName.replace(/"/g, '""')}"`,
        item.prizeCategory || "REGULAR",
        item.verificationStatus,
        new Date(item.confirmedAt).toISOString(),
      ].join(",")
    );

    const csvContent = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Pemenang_${event?.name || "Event"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleResetAllHistory() {
    if (!activeEventId) return;
    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di sidebar terlebih dahulu.");
      return;
    }
    if (
      confirm(
        "Reset SELURUH riwayat undian dan pemenang pada event ini? Daftar peserta dan konfigurasi hadiah tetap aman."
      )
    ) {
      await resetEventDrawHistory(activeEventId);
      loadHistory();
    }
  }

  if (!activeEventId) {
    return (
      <div className="p-8 text-xs text-zinc-500">
        Silakan pilih event terlebih dahulu di menu Events.
      </div>
    );
  }

  const confirmedTotal = results.filter(
    (r) => r.verificationStatus === "CONFIRMED_WINNER"
  ).length;
  const absentTotal = results.filter(
    (r) => r.verificationStatus === "ABSENT"
  ).length;

  const filtered = results.filter((item) => {
    if (statusFilter !== "ALL" && item.verificationStatus !== statusFilter) {
      return false;
    }
    if (prizeFilter !== "ALL" && item.prizeId !== prizeFilter) {
      return false;
    }
    if (searchTerm.trim() !== "") {
      const q = searchTerm.toLowerCase();
      const matchName = item.participant.name.toLowerCase().includes(q);
      const matchCode = item.participant.participantCode
        ?.toLowerCase()
        .includes(q);
      const matchDept = item.participant.department?.toLowerCase().includes(q);
      const matchPrize = item.prizeName.toLowerCase().includes(q);
      return matchName || matchCode || matchDept || matchPrize;
    }
    return true;
  });

  return (
    <div className="p-8 max-w-7xl mx-auto h-full flex flex-col space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Riwayat & Laporan Pemenang
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Total{" "}
            <strong className="text-emerald-400 font-mono">
              {confirmedTotal} pemenang sah
            </strong>{" "}
            •{" "}
            <span className="text-rose-400 font-mono">
              {absentTotal} gugur (absent)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {results.length > 0 && (
            <button
              onClick={handleResetAllHistory}
              className="px-3.5 py-2.5 bg-[#121216] hover:bg-rose-950/60 text-zinc-400 hover:text-rose-300 border border-white/[0.08] hover:border-rose-500/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RotateCcw size={14} />
              <span>Reset Riwayat Undian</span>
            </button>
          )}

          <button
            onClick={handleExportCSV}
            disabled={filtered.length === 0}
            className="px-4 py-2.5 bg-[#121216] hover:bg-[#16161B] disabled:opacity-40 text-zinc-200 border border-white/[0.08] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleExportExcel}
            disabled={filtered.length === 0}
            className="px-4 py-2.5 bg-white hover:bg-zinc-200 disabled:opacity-40 text-zinc-950 rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-sm"
          >
            <FileSpreadsheet size={15} className="text-[#EA580C]" />
            <span>Export Laporan Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Table Box */}
      <div className="bg-[#121216] rounded-2xl border border-white/[0.08] flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 border-b border-white/[0.07] bg-[#16161B]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative max-w-xs w-full">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                size={15}
              />
              <input
                type="text"
                placeholder="Cari pemenang, kupon, hadiah..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 bg-[#09090B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-xs text-zinc-200 placeholder:text-zinc-600"
              />
            </div>

            <div className="flex items-center bg-[#09090B] border border-zinc-800 rounded-xl p-1 text-xs font-semibold">
              {[
                {
                  id: "CONFIRMED_WINNER",
                  label: `Pemenang Sah (${confirmedTotal})`,
                },
                { id: "ABSENT", label: `Gugur / Absent (${absentTotal})` },
                { id: "ALL", label: "Semua Log" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() =>
                    setStatusFilter(
                      t.id as "ALL" | "CONFIRMED_WINNER" | "ABSENT"
                    )
                  }
                  className={`px-3 py-1 rounded-lg transition ${
                    statusFilter === t.id
                      ? "bg-[#16161B] text-white border border-orange-500/40"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select
              value={prizeFilter}
              onChange={(e) => setPrizeFilter(e.target.value)}
              className="px-3 py-2 bg-[#09090B] border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 focus:outline-none focus:border-[#EA580C]"
            >
              <option value="ALL">Semua Hadiah ({prizes.length})</option>
              {prizes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0E0E12] sticky top-0 border-b border-white/[0.07] z-10">
              <tr>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 w-14">
                  No
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Nama Peserta
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Kode Kupon
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Divisi / Instansi
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Reward / Hadiah
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Status
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 text-right">
                  Waktu
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((item, idx) => {
                const isWinner =
                  item.verificationStatus === "CONFIRMED_WINNER";
                const tierBadge =
                  item.prizeCategory === "GRAND"
                    ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
                    : item.prizeCategory === "MAJOR"
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                    : "bg-teal-500/15 text-teal-300 border-teal-500/30";

                return (
                  <tr
                    key={item.resultId}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-5 text-xs font-mono text-zinc-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-5 text-sm font-bold text-white">
                      {item.participant.name}
                    </td>
                    <td className="py-3 px-5 text-xs font-mono tabular-nums">
                      {item.participant.participantCode ? (
                        <span className="px-2.5 py-1 rounded-md keycap-tile border border-zinc-800 text-[#EA580C] font-bold">
                          {item.participant.participantCode}
                        </span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-xs text-zinc-400">
                      {item.participant.department || "-"}
                    </td>
                    <td className="py-3 px-5 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${tierBadge}`}
                        >
                          {item.prizeCategory || "REGULAR"}
                        </span>
                        <span className="font-semibold text-zinc-100">
                          {item.prizeName}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-5 text-xs">
                      {isWinner ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 font-semibold">
                          <CheckCircle2 size={12} />
                          Pemenang Sah
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-950/80 border border-rose-500/30 text-rose-300 font-semibold">
                          <XCircle size={12} />
                          Absent / Gugur
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-xs font-mono text-zinc-500 text-right tabular-nums">
                      {new Date(item.confirmedAt).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-16 text-center text-xs text-zinc-500 space-y-2"
                  >
                    <Trophy size={32} className="mx-auto text-zinc-700 mb-2" />
                    <p>Belum ada data pemenang atau log undian pada filter ini.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
