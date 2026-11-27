"use client";

import { useState, useEffect, useMemo } from "react";
import { db, Participant } from "@/lib/db";
import { getEventDrawResultsDetailed } from "@/lib/drawEngine";
import { useAppStore } from "@/lib/store";
import {
  Upload,
  Plus,
  Trash2,
  Search,
  Edit2,
  Download,
  UserPlus,
  X,
  CheckCircle2,
  XCircle,
  Clock,
} from "lucide-react";
import * as XLSX from "xlsx";
import Papa from "papaparse";

type ParticipantStatusFilter = "ALL" | "ELIGIBLE" | "WINNER" | "ABSENT";

export default function ParticipantsPage() {
  const { activeEventId, operatorLock } = useAppStore();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [winnerIds, setWinnerIds] = useState<Set<string>>(new Set());
  const [absentIds, setAbsentIds] = useState<Set<string>>(new Set());

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<ParticipantStatusFilter>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");

  const [isImporting, setIsImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Bulk Manual Paste
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState("");

  // Single Add / Edit Modal
  const [showSingleModal, setShowSingleModal] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [singleName, setSingleName] = useState("");
  const [singleCode, setSingleCode] = useState("");
  const [singleDept, setSingleDept] = useState("");

  useEffect(() => {
    if (activeEventId) loadParticipants();
  }, [activeEventId]);

  async function loadParticipants() {
    if (!activeEventId) return;
    const [data, results] = await Promise.all([
      db.participants.where({ eventId: activeEventId }).toArray(),
      getEventDrawResultsDetailed(activeEventId),
    ]);

    data.sort((a, b) => a.name.localeCompare(b.name));
    setParticipants(data);

    const wSet = new Set<string>();
    const aSet = new Set<string>();
    for (const r of results) {
      if (r.verificationStatus === "CONFIRMED_WINNER") {
        wSet.add(r.participant.id);
      } else if (r.verificationStatus === "ABSENT") {
        aSet.add(r.participant.id);
      }
    }
    setWinnerIds(wSet);
    setAbsentIds(aSet);
  }

  const departments = useMemo(() => {
    const set = new Set<string>();
    participants.forEach((p) => {
      if (p.department) set.add(p.department);
    });
    return Array.from(set).sort();
  }, [participants]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeEventId) return;

    setIsImporting(true);
    setImportFeedback(null);
    const fileExt = file.name.split(".").pop()?.toLowerCase();

    try {
      if (fileExt === "csv") {
        Papa.parse(file, {
          complete: async (results) => {
            await processParsedData(results.data as Record<string, unknown>[]);
          },
          header: true,
          skipEmptyLines: true,
        });
      } else if (fileExt === "xlsx" || fileExt === "xls") {
        const arrayBuffer = await file.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer);
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(firstSheet) as Record<string, unknown>[];
        await processParsedData(data);
      }
    } catch (err) {
      console.error("Failed to parse file", err);
      setIsImporting(false);
    }
    e.target.value = "";
  }

  async function processParsedData(data: Record<string, unknown>[]) {
    if (!activeEventId) return;

    const existingCodes = new Set(
      participants
        .map((p) => p.participantCode?.toLowerCase())
        .filter(Boolean)
    );

    const newParticipants: Participant[] = [];
    let skippedCount = 0;

    for (const row of Object.values(data)) {
      const keys = Object.keys(row);
      if (keys.length === 0) continue;

      let nameKey = keys.find((k) =>
        /name|nama|peserta|karyawan|member|fullname/i.test(k)
      );
      const codeKey = keys.find((k) =>
        /code|kode|kupon|ticket|tiket|nik|nip|id|nomor/i.test(k)
      );
      const deptKey = keys.find((k) =>
        /dept|department|divisi|instansi|unit|kategori|category|cabang|company/i.test(
          k
        )
      );

      if (!nameKey) {
        nameKey = keys.find(
          (k) => typeof row[k] === "string" && isNaN(Number(row[k]))
        );
      }
      if (!nameKey) {
        if (keys.length > 1 && !isNaN(Number(row[keys[0]]))) {
          nameKey = keys[1];
        } else {
          nameKey = keys[0];
        }
      }

      const rawName = nameKey ? row[nameKey] : row[keys[0]];
      const rawCode = codeKey && codeKey !== nameKey ? row[codeKey] : undefined;
      const rawDept = deptKey && deptKey !== nameKey ? row[deptKey] : undefined;

      const cleanName = rawName ? String(rawName).trim() : "";
      const cleanCode =
        rawCode !== undefined && String(rawCode).trim() !== ""
          ? String(rawCode).trim()
          : undefined;
      const cleanDept =
        rawDept !== undefined && String(rawDept).trim() !== ""
          ? String(rawDept).trim()
          : undefined;

      if (!cleanName || !isNaN(Number(cleanName))) {
        continue;
      }

      if (cleanCode && existingCodes.has(cleanCode.toLowerCase())) {
        skippedCount++;
        continue;
      }

      if (cleanCode) existingCodes.add(cleanCode.toLowerCase());

      newParticipants.push({
        id: crypto.randomUUID(),
        eventId: activeEventId,
        name: cleanName,
        participantCode: cleanCode,
        department: cleanDept,
        createdAt: new Date().toISOString(),
      });
    }

    if (newParticipants.length > 0) {
      await db.participants.bulkAdd(newParticipants);
      await loadParticipants();
    }

    setImportFeedback(
      `Berhasil mengimpor ${newParticipants.length} peserta baru${
        skippedCount > 0 ? ` (${skippedCount} kode duplikat dilewati)` : ""
      }.`
    );
    setIsImporting(false);
  }

  function handleDownloadTemplate() {
    const sampleCsv =
      "Nama Peserta,Kode Kupon,Divisi / Instansi\nAndi Pratama,A-0492,Engineering\nBudi Santoso,B-1084,Product & Design\nCitra Lestari,C-0739,Finance & Operations\n";
    const blob = new Blob([sampleCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Template_Peserta_Lucky_Draw.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function openSingleModal(p?: Participant) {
    if (p) {
      setEditingParticipant(p);
      setSingleName(p.name);
      setSingleCode(p.participantCode || "");
      setSingleDept(p.department || "");
    } else {
      setEditingParticipant(null);
      setSingleName("");
      const nextNum = String(participants.length + 1).padStart(4, "0");
      setSingleCode(`A-${nextNum}`);
      setSingleDept("");
    }
    setShowSingleModal(true);
  }

  async function handleSaveSingle(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId || !singleName.trim()) return;

    if (editingParticipant) {
      await db.participants.update(editingParticipant.id, {
        name: singleName.trim(),
        participantCode: singleCode.trim() || undefined,
        department: singleDept.trim() || undefined,
      });
    } else {
      await db.participants.add({
        id: crypto.randomUUID(),
        eventId: activeEventId,
        name: singleName.trim(),
        participantCode: singleCode.trim() || undefined,
        department: singleDept.trim() || undefined,
        createdAt: new Date().toISOString(),
      });
    }

    setShowSingleModal(false);
    loadParticipants();
  }

  async function handleBulkSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId || !bulkText.trim()) return;

    const lines = bulkText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const newParticipants: Participant[] = lines.map((line, idx) => {
      const parts = line.includes("|")
        ? line.split("|").map((s) => s.trim())
        : line.includes("\t")
        ? line.split("\t").map((s) => s.trim())
        : [line];

      return {
        id: crypto.randomUUID(),
        eventId: activeEventId,
        name: parts[0],
        participantCode:
          parts[1] ||
          `A-${String(participants.length + idx + 1).padStart(4, "0")}`,
        department: parts[2] || undefined,
        createdAt: new Date().toISOString(),
      };
    });

    if (newParticipants.length > 0) {
      await db.participants.bulkAdd(newParticipants);
      loadParticipants();
    }

    setBulkText("");
    setShowBulkModal(false);
  }

  async function handleClearAll() {
    if (!activeEventId) return;
    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di sidebar terlebih dahulu.");
      return;
    }
    if (
      confirm(
        "PERINGATAN: Hapus SEMUA peserta dari event ini? Riwayat pemenang yang terkait dengan peserta ini juga akan terdampak."
      )
    ) {
      const keys = participants.map((p) => p.id);
      await db.participants.bulkDelete(keys);
      loadParticipants();
    }
  }

  async function handleDeleteSingle(id: string) {
    if (operatorLock) {
      alert("Operator Lock sedang aktif.");
      return;
    }
    if (confirm("Hapus peserta ini?")) {
      await db.participants.delete(id);
      loadParticipants();
    }
  }

  if (!activeEventId) {
    return (
      <div className="p-8 text-xs text-zinc-500">
        Silakan pilih atau buat event terlebih dahulu di menu Events.
      </div>
    );
  }

  const filtered = participants.filter((p) => {
    const matchSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.participantCode &&
        p.participantCode.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.department &&
        p.department.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchSearch) return false;

    if (departmentFilter !== "ALL" && p.department !== departmentFilter) {
      return false;
    }

    const isWinner = winnerIds.has(p.id);
    const isAbsent = absentIds.has(p.id);

    if (statusFilter === "ELIGIBLE") return !isWinner;
    if (statusFilter === "WINNER") return isWinner;
    if (statusFilter === "ABSENT") return isAbsent && !isWinner;

    return true;
  });

  return (
    <div className="p-8 max-w-7xl mx-auto h-full flex flex-col space-y-6">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Database Peserta
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Total terdaftar:{" "}
            <strong className="font-mono text-white">
              {participants.length.toLocaleString()}
            </strong>{" "}
            peserta •{" "}
            <span className="text-emerald-400 font-medium">
              {Math.max(0, participants.length - winnerIds.size).toLocaleString()} eligible
            </span>{" "}
            •{" "}
            <span className="text-[#EA580C] font-medium">
              {winnerIds.size} sudah menang
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2.5 bg-[#121216] hover:bg-[#16161B] text-zinc-300 border border-white/[0.08] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Download size={14} className="text-zinc-400" />
            <span>Template CSV</span>
          </button>

          <button
            onClick={() => openSingleModal()}
            className="px-4 py-2.5 bg-[#121216] hover:bg-[#16161B] text-zinc-200 border border-white/[0.08] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <UserPlus size={14} className="text-[#EA580C]" />
            <span>Tambah Satuan</span>
          </button>

          <button
            onClick={() => setShowBulkModal(!showBulkModal)}
            className="px-4 py-2.5 bg-[#121216] hover:bg-[#16161B] text-zinc-200 border border-white/[0.08] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Plus size={14} className="text-amber-400" />
            <span>Paste Massal</span>
          </button>

          <label className="px-4 py-2.5 bg-[#D94E28] hover:bg-[#C2411E] text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow-sm">
            <Upload size={14} />
            <span>{isImporting ? "Mengimpor..." : "Import Excel / CSV"}</span>
            <input
              type="file"
              accept=".csv, .xlsx, .xls"
              className="hidden"
              onChange={handleFileUpload}
              disabled={isImporting}
            />
          </label>
        </div>
      </div>

      {/* Feedback Banner */}
      {importFeedback && (
        <div className="px-4 py-3 rounded-xl bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center justify-between shrink-0">
          <span>{importFeedback}</span>
          <button
            onClick={() => setImportFeedback(null)}
            className="text-emerald-400 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Single Add / Edit Modal */}
      {showSingleModal && (
        <form
          onSubmit={handleSaveSingle}
          className="bg-[#121216] p-6 rounded-2xl border border-orange-500/35 copper-glow space-y-4 shrink-0"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
            <h3 className="font-bold text-white text-sm">
              {editingParticipant ? "Edit Data Peserta" : "Tambah Peserta Baru"}
            </h3>
            <button
              type="button"
              onClick={() => setShowSingleModal(false)}
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Nama Lengkap *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full px-3.5 py-2 bg-[#16161B] border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Kode Kupon / ID / NIK
              </label>
              <input
                type="text"
                value={singleCode}
                onChange={(e) => setSingleCode(e.target.value)}
                placeholder="Contoh: A-0492"
                className="w-full px-3.5 py-2 bg-[#16161B] border border-zinc-800 rounded-xl text-sm font-mono text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Divisi / Instansi / Kategori
              </label>
              <input
                type="text"
                value={singleDept}
                onChange={(e) => setSingleDept(e.target.value)}
                placeholder="Contoh: Engineering / VIP"
                className="w-full px-3.5 py-2 bg-[#16161B] border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowSingleModal(false)}
              className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:bg-zinc-900 rounded-xl"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold rounded-xl shadow-sm"
            >
              Simpan Peserta
            </button>
          </div>
        </form>
      )}

      {/* Bulk Paste Form */}
      {showBulkModal && (
        <form
          onSubmit={handleBulkSubmit}
          className="bg-[#121216] p-6 rounded-2xl border border-orange-500/35 copper-glow space-y-4 shrink-0"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-white text-sm">
                Paste Daftar Peserta (Satu Baris per Orang)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Format: <code>Nama</code> saja, atau gunakan tanda pemisah{" "}
                <code>Nama | Kode Kupon | Divisi</code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X size={18} />
            </button>
          </div>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={
              "Andi Pratama | A-0492 | Marketing\nBudi Santoso | B-1084 | Engineering\nCitra Lestari | C-0739 | Finance"
            }
            className="w-full bg-[#16161B] border border-zinc-800 rounded-xl p-3.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-[#EA580C]"
          />
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:bg-zinc-900 rounded-xl"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-xs font-bold shadow-sm"
            >
              Tambahkan Semua
            </button>
          </div>
        </form>
      )}

      {/* Table Container */}
      <div className="bg-[#121216] rounded-2xl border border-white/[0.08] flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3 bg-[#16161B]/60">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative max-w-xs w-full">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                size={15}
              />
              <input
                type="text"
                placeholder="Cari nama, kode kupon, divisi..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 bg-[#09090B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-xs text-zinc-200 placeholder:text-zinc-600"
              />
            </div>

            {/* Status Tabs */}
            <div className="flex items-center bg-[#09090B] border border-zinc-800 rounded-xl p-1 text-xs font-semibold">
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "ELIGIBLE", label: "Eligible" },
                  { id: "WINNER", label: "Sudah Menang" },
                  { id: "ABSENT", label: "Gugur (Absent)" },
                ] as { id: ParticipantStatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 rounded-lg transition ${
                    statusFilter === tab.id
                      ? "bg-[#16161B] text-white border border-orange-500/40"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {departments.length > 0 && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-3 py-2 bg-[#09090B] border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 focus:outline-none focus:border-[#EA580C]"
              >
                <option value="ALL">Semua Divisi ({departments.length})</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </div>

          {participants.length > 0 && (
            <button
              onClick={handleClearAll}
              className="text-rose-400 hover:bg-rose-950/60 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition"
            >
              <Trash2 size={14} />
              <span>Hapus Semua</span>
            </button>
          )}
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0E0E12] sticky top-0 border-b border-white/[0.07] z-10">
              <tr>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 w-16">
                  No
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Nama Peserta
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Kode Kupon / ID
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Divisi / Instansi
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Status Undian
                </th>
                <th className="py-3 px-5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 text-right">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((p, index) => {
                const isWinner = winnerIds.has(p.id);
                const isAbsent = absentIds.has(p.id);

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-5 text-xs text-zinc-500 font-mono tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-3 px-5 text-sm font-bold text-zinc-100">
                      {p.name}
                    </td>
                    <td className="py-3 px-5 text-xs font-mono tabular-nums">
                      {p.participantCode ? (
                        <span className="px-2.5 py-1 rounded-md keycap-tile border border-zinc-800 text-[#EA580C] font-bold">
                          {p.participantCode}
                        </span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-xs text-zinc-400">
                      {p.department || <span className="text-zinc-600">-</span>}
                    </td>
                    <td className="py-3 px-5 text-xs">
                      {isWinner ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 font-semibold">
                          <CheckCircle2 size={12} />
                          Pemenang Sah
                        </span>
                      ) : isAbsent ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-950/80 border border-rose-500/30 text-rose-300 font-semibold">
                          <XCircle size={12} />
                          Pernah Absent
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium">
                          <Clock size={12} className="text-sky-400" />
                          Eligible
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openSingleModal(p)}
                          title="Edit Peserta"
                          className="text-zinc-500 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteSingle(p.id)}
                          title="Hapus Peserta"
                          className="text-zinc-500 hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-950/50 transition"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-xs text-zinc-500"
                  >
                    Tidak ada data peserta yang sesuai filter. Import file Excel/CSV atau tambahkan peserta manual.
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
