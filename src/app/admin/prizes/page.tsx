"use client";

import { useState, useEffect } from "react";
import { db, Prize, PrizeTier } from "@/lib/db";
import { getConfirmedWinnersForPrize, resetPrizeDrawHistory } from "@/lib/drawEngine";
import { useAppStore } from "@/lib/store";
import {
  Plus,
  Trash2,
  Edit2,
  Image as ImageIcon,
  Save,
  X,
  Gift,
  Users,
  ArrowUp,
  ArrowDown,
  Layers,
  RotateCcw,
  Trophy,
  Award,
} from "lucide-react";

const TIER_OPTIONS: {
  value: PrizeTier;
  label: string;
  desc: string;
  badge: string;
}[] = [
  {
    value: "GRAND",
    label: "Grand Prize",
    desc: "Hadiah Utama / Puncak Acara",
    badge: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
  {
    value: "MAJOR",
    label: "Major Prize",
    desc: "Hadiah Menengah / Unggulan",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  {
    value: "REGULAR",
    label: "Regular / Doorprize",
    desc: "Hadiah Hiburan / Kuota Banyak",
    badge: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  },
];

export default function PrizesPage() {
  const { activeEventId, operatorLock } = useAppStore();
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [confirmedMap, setConfirmedMap] = useState<Record<string, number>>({});
  const [tierFilter, setTierFilter] = useState<string>("ALL");

  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [category, setCategory] = useState<PrizeTier>("REGULAR");
  const [winnerCount, setWinnerCount] = useState(1);
  const [batchSize, setBatchSize] = useState(1);
  const [description, setDescription] = useState("");
  const [image, setImage] = useState("");

  useEffect(() => {
    if (activeEventId) loadPrizes();
  }, [activeEventId]);

  async function loadPrizes() {
    if (!activeEventId) return;
    const data = await db.prizes.where({ eventId: activeEventId }).sortBy("order");
    setPrizes(data);

    const map: Record<string, number> = {};
    for (const p of data) {
      const confirmed = await getConfirmedWinnersForPrize(p.id);
      map[p.id] = confirmed.length;
    }
    setConfirmedMap(map);
  }

  function resetForm() {
    setName("");
    setCategory("REGULAR");
    setWinnerCount(1);
    setBatchSize(1);
    setDescription("");
    setImage("");
    setIsCreating(false);
    setEditingId(null);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      setImage(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId || !name.trim()) return;

    const totalQuota = Math.max(1, Number(winnerCount) || 1);
    const validBatch = Math.min(totalQuota, Math.max(1, Number(batchSize) || totalQuota));
    const now = new Date().toISOString();

    if (editingId) {
      await db.prizes.update(editingId, {
        name: name.trim(),
        category,
        winnerCount: totalQuota,
        batchSize: validBatch,
        description: description.trim() || undefined,
        image: image || undefined,
        updatedAt: now,
      });
    } else {
      await db.prizes.add({
        id: crypto.randomUUID(),
        eventId: activeEventId,
        name: name.trim(),
        category,
        winnerCount: totalQuota,
        batchSize: validBatch,
        description: description.trim() || undefined,
        image: image || undefined,
        order: prizes.length,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    resetForm();
    loadPrizes();
  }

  async function handleDelete(id: string, prizeName: string) {
    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di sidebar terlebih dahulu.");
      return;
    }
    if (confirm(`Hapus hadiah "${prizeName}" beserta log sesi undiannya?`)) {
      await resetPrizeDrawHistory(id);
      await db.prizes.delete(id);
      loadPrizes();
    }
  }

  async function handleResetPrizeWinners(p: Prize) {
    if (operatorLock) {
      alert("Operator Lock sedang aktif.");
      return;
    }
    if (
      confirm(
        `Reset seluruh pemenang untuk hadiah "${p.name}" kembali ke 0? Peserta yang tadinya menang hadiah ini akan kembali eligible.`
      )
    ) {
      await resetPrizeDrawHistory(p.id);
      loadPrizes();
    }
  }

  async function handleMoveOrder(index: number, direction: "UP" | "DOWN") {
    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= prizes.length) return;

    const current = prizes[index];
    const target = prizes[targetIndex];

    await Promise.all([
      db.prizes.update(current.id, { order: targetIndex }),
      db.prizes.update(target.id, { order: index }),
    ]);
    loadPrizes();
  }

  function startEdit(p: Prize) {
    setEditingId(p.id);
    setName(p.name);
    setCategory((p.category as PrizeTier) || "REGULAR");
    setWinnerCount(p.winnerCount);
    setBatchSize(p.batchSize || p.winnerCount);
    setDescription(p.description || "");
    setImage(p.image || "");
    setIsCreating(true);
  }

  if (!activeEventId) {
    return (
      <div className="p-8 text-xs text-zinc-500">
        Silakan pilih atau buat event terlebih dahulu.
      </div>
    );
  }

  const filteredPrizes = prizes.filter((p) =>
    tierFilter === "ALL" ? true : (p.category || "REGULAR") === tierFilter
  );

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col h-full space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Konfigurasi Reward & Hadiah
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Atur kategori tier, jumlah kuota pemenang, ukuran penarikan per kloter (batch), serta urutan undian
          </p>
        </div>
        {!isCreating && (
          <button
            onClick={() => setIsCreating(true)}
            className="px-5 py-2.5 bg-[#D94E28] hover:bg-[#C2411E] text-white rounded-xl font-semibold text-xs flex items-center gap-2 transition shadow-sm self-start sm:self-auto"
          >
            <Plus size={16} />
            <span>Tambah Reward</span>
          </button>
        )}
      </div>

      {/* Create / Edit Form */}
      {isCreating && (
        <form
          onSubmit={handleSave}
          className="bg-[#121216] p-6 rounded-2xl border border-orange-500/35 copper-glow space-y-6 shrink-0"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
            <h2 className="text-base font-bold text-white">
              {editingId ? "Edit Detail Reward" : "Tambah Reward / Hadiah Baru"}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X size={18} />
            </button>
          </div>

          {/* Tier Selection */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Kategori / Tier Reward
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TIER_OPTIONS.map((t) => {
                const selected = category === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      setCategory(t.value);
                      if (t.value === "GRAND") {
                        setBatchSize(1);
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition ${
                      selected
                        ? "border-[#EA580C] bg-orange-500/10"
                        : "border-white/[0.08] bg-[#16161B] hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${t.badge}`}
                      >
                        {t.value}
                      </span>
                      {t.value === "GRAND" && (
                        <Trophy size={14} className="text-amber-400" />
                      )}
                      {t.value === "MAJOR" && (
                        <Award size={14} className="text-sky-400" />
                      )}
                    </div>
                    <p className="font-bold text-xs sm:text-sm text-white">
                      {t.label}
                    </p>
                    <p className="text-[11px] text-zinc-400">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Nama Hadiah / Reward *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Smart TV 55 Inch 4K / Logam Mulia 10g"
                className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Deskripsi / Sponsor / Spesifikasi (Opsional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Disponsori oleh Partner Utama • Garansi Resmi"
                className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Total Kuota Pemenang (Winner Quota) *
              </label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={winnerCount}
                onChange={(e) => {
                  const val = Math.max(1, parseInt(e.target.value) || 1);
                  setWinnerCount(val);
                  if (batchSize > val) setBatchSize(val);
                }}
                className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#EA580C]"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Jumlah total pemenang yang berhak mendapatkan hadiah ini.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Jumlah Tarik per Putaran (Batch Draw Size) *
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={winnerCount}
                  required
                  value={batchSize}
                  onChange={(e) =>
                    setBatchSize(
                      Math.min(
                        winnerCount,
                        Math.max(1, parseInt(e.target.value) || 1)
                      )
                    )
                  }
                  className="w-full bg-[#16161B] border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#EA580C]"
                />
                <button
                  type="button"
                  onClick={() => setBatchSize(1)}
                  className="px-3 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-mono font-semibold shrink-0"
                >
                  1 per 1
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSize(winnerCount)}
                  className="px-3 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-mono font-semibold shrink-0"
                >
                  Sekaligus ({winnerCount})
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 mt-1">
                Jika kuota {winnerCount} dan batch {batchSize}, maka sekali klik Start Draw akan mengundi {batchSize} nama.
              </p>
            </div>
          </div>

          {/* Image Upload */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Foto / Gambar Reward (Opsional)
            </label>
            <div className="flex items-center gap-4">
              {image ? (
                <div className="relative w-20 h-20 rounded-xl border border-zinc-700 bg-[#16161B] overflow-hidden shrink-0 p-1">
                  <img
                    src={image}
                    alt="Preview"
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setImage("")}
                    className="absolute top-1 right-1 bg-zinc-900 border border-zinc-700 rounded-full p-1 text-rose-400 shadow-sm"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <label className="w-20 h-20 rounded-xl border border-dashed border-zinc-700 bg-[#16161B] flex flex-col items-center justify-center text-zinc-500 cursor-pointer hover:bg-zinc-900 hover:border-[#EA580C] transition shrink-0">
                  <ImageIcon size={20} className="mb-1 text-[#EA580C]" />
                  <span className="text-[10px] uppercase font-bold">Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </label>
              )}
              <div className="text-xs text-zinc-400 space-y-1">
                <p className="font-medium text-zinc-200">
                  Disimpan langsung di cache lokal IndexedDB
                </p>
                <p>Gunakan gambar PNG transparan atau foto produk beresolusi jelas.</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={resetForm}
              className="px-5 py-2.5 text-zinc-400 text-xs font-semibold hover:bg-zinc-900 rounded-xl transition"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-sm"
            >
              <Save size={15} />
              <span>{editingId ? "Perbarui Reward" : "Simpan Reward"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tier Filter Tabs */}
      {prizes.length > 0 && (
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 bg-[#121216] border border-white/[0.08] rounded-xl p-1 text-xs font-semibold">
            {[
              { id: "ALL", label: `Semua (${prizes.length})` },
              { id: "GRAND", label: "Grand Prize" },
              { id: "MAJOR", label: "Major Prize" },
              { id: "REGULAR", label: "Regular / Doorprize" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTierFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg transition ${
                  tierFilter === t.id
                    ? "bg-[#16161B] text-white border border-orange-500/40"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Prizes Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 overflow-y-auto pb-8">
        {filteredPrizes.map((p, idx) => {
          const confirmed = confirmedMap[p.id] || 0;
          const isFulfilled = confirmed >= p.winnerCount;
          const tier = (p.category as PrizeTier) || "REGULAR";
          const tierBadge =
            tier === "GRAND"
              ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
              : tier === "MAJOR"
              ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
              : "bg-teal-500/15 text-teal-300 border-teal-500/30";

          return (
            <div
              key={p.id}
              className={`bg-[#121216] rounded-2xl border overflow-hidden transition-all flex flex-col justify-between ${
                isFulfilled
                  ? "border-emerald-500/35"
                  : tier === "GRAND"
                  ? "border-orange-500/35"
                  : "border-white/[0.08] hover:border-zinc-700"
              }`}
            >
              <div>
                {/* Image / Preview Area */}
                <div className="aspect-[16/10] bg-[#16161B] border-b border-white/[0.06] relative p-5 flex items-center justify-center">
                  {p.image ? (
                    <img
                      src={p.image}
                      alt={p.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Gift size={44} className="text-zinc-700" />
                  )}

                  {/* Top Left Tier Badge */}
                  <div
                    className={`absolute top-3 left-3 px-2.5 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${tierBadge}`}
                  >
                    {tier === "GRAND"
                      ? "GRAND PRIZE"
                      : tier === "MAJOR"
                      ? "MAJOR PRIZE"
                      : "REGULAR"}
                  </div>

                  {/* Top Right Quota Badge */}
                  <div className="absolute top-3 right-3 bg-[#09090B]/90 border border-zinc-800 px-2.5 py-1 rounded-lg text-xs font-mono font-bold text-white flex items-center gap-1 shadow-sm">
                    <Users size={12} className="text-[#EA580C]" />
                    <span>
                      {confirmed}/{p.winnerCount}
                    </span>
                  </div>
                </div>

                {/* Details */}
                <div className="p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-white leading-snug">
                      {p.name}
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                      #{idx + 1}
                    </span>
                  </div>

                  {p.description && (
                    <p className="text-xs text-zinc-400 line-clamp-2">
                      {p.description}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#16161B] border border-zinc-800 text-zinc-300">
                      <Layers size={11} className="text-[#EA580C]" />
                      Batch: {p.batchSize || p.winnerCount} / putaran
                    </span>
                    {isFulfilled && (
                      <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/30 text-emerald-300 font-bold">
                        COMPLETED
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="px-5 py-3 bg-[#0E0E12] border-t border-white/[0.06] flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleMoveOrder(idx, "UP")}
                    disabled={idx === 0}
                    title="Geser Urutan Naik"
                    className="p-1.5 text-zinc-500 hover:text-white disabled:opacity-30 rounded-lg hover:bg-zinc-800 transition"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    onClick={() => handleMoveOrder(idx, "DOWN")}
                    disabled={idx === filteredPrizes.length - 1}
                    title="Geser Urutan Turun"
                    className="p-1.5 text-zinc-500 hover:text-white disabled:opacity-30 rounded-lg hover:bg-zinc-800 transition"
                  >
                    <ArrowDown size={15} />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {confirmed > 0 && (
                    <button
                      onClick={() => handleResetPrizeWinners(p)}
                      title="Reset Pemenang Hadiah Ini"
                      className="p-1.5 text-zinc-500 hover:text-amber-400 hover:bg-zinc-800 rounded-lg transition"
                    >
                      <RotateCcw size={15} />
                    </button>
                  )}
                  <button
                    onClick={() => startEdit(p)}
                    title="Edit Reward"
                    className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    onClick={() => handleDelete(p.id, p.name)}
                    title="Hapus Reward"
                    className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-950/50 rounded-lg transition"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {prizes.length === 0 && !isCreating && (
          <div className="col-span-full bg-[#121216] border border-dashed border-zinc-800 rounded-2xl p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/30 text-[#EA580C] flex items-center justify-center mx-auto">
              <Gift size={22} />
            </div>
            <h3 className="text-base font-bold text-white">
              Belum Ada Reward Dikonfigurasi
            </h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Tambahkan daftar hadiah beserta kategori tier, kuota pemenang, dan ukuran penarikan per putaran.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
