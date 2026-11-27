"use client";

import { useEffect, useState } from "react";
import { db, Event as AppEvent } from "@/lib/db";
import { deleteEventCascade } from "@/lib/drawEngine";
import { useAppStore } from "@/lib/store";
import {
  Plus,
  Trash2,
  CheckCircle2,
  ChevronRight,
  Edit2,
  Calendar,
  MapPin,
  Clock,
  ShieldAlert,
  Image as ImageIcon,
  X,
  Users,
  Gift,
} from "lucide-react";

interface EventCounts {
  participants: number;
  prizes: number;
}

export default function EventsPage() {
  const { activeEventId, setActiveEventId, operatorLock } = useAppStore();
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [counts, setCounts] = useState<Record<string, EventCounts>>({});
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState("");
  const [location, setLocation] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [preventPreviousWinners, setPreventPreviousWinners] = useState(true);
  const [animationDuration, setAnimationDuration] = useState(4);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    loadEvents();
  }, []);

  async function loadEvents() {
    const data = await db.events.orderBy("createdAt").reverse().toArray();
    setEvents(data);

    const map: Record<string, EventCounts> = {};
    for (const ev of data) {
      const [pCount, prCount] = await Promise.all([
        db.participants.where({ eventId: ev.id }).count(),
        db.prizes.where({ eventId: ev.id }).count(),
      ]);
      map[ev.id] = { participants: pCount, prizes: prCount };
    }
    setCounts(map);
  }

  function resetForm() {
    setName("");
    setDescription("");
    setDate("");
    setLocation("");
    setLogoUrl("");
    setPreventPreviousWinners(true);
    setAnimationDuration(4);
    setSoundEnabled(true);
    setEditingId(null);
    setShowForm(false);
  }

  function handleStartEdit(ev: AppEvent) {
    setEditingId(ev.id);
    setName(ev.name);
    setDescription(ev.description || "");
    setDate(ev.date || "");
    setLocation(ev.location || "");
    setLogoUrl(ev.logoUrl || "");
    setPreventPreviousWinners(ev.settings.preventPreviousWinners);
    setAnimationDuration(ev.settings.animationDuration || 4);
    setSoundEnabled(ev.settings.soundEnabled ?? true);
    setShowForm(true);
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setLogoUrl(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const now = new Date().toISOString();

    if (editingId) {
      await db.events.update(editingId, {
        name: name.trim(),
        description: description.trim() || undefined,
        date: date.trim() || undefined,
        location: location.trim() || undefined,
        logoUrl: logoUrl || undefined,
        settings: {
          preventPreviousWinners,
          animationDuration: Number(animationDuration) || 4,
          soundEnabled,
          operatorLock: false,
        },
        updatedAt: now,
      });
    } else {
      const newEvent: AppEvent = {
        id: crypto.randomUUID(),
        name: name.trim(),
        description: description.trim() || undefined,
        date: date.trim() || undefined,
        location: location.trim() || undefined,
        logoUrl: logoUrl || undefined,
        theme: "dark",
        settings: {
          preventPreviousWinners,
          animationDuration: Number(animationDuration) || 4,
          soundEnabled,
          operatorLock: false,
        },
        createdAt: now,
        updatedAt: now,
      };

      await db.events.add(newEvent);
      if (events.length === 0 || !activeEventId) {
        setActiveEventId(newEvent.id);
      }
    }

    resetForm();
    loadEvents();
  }

  async function handleDelete(id: string, evName: string) {
    if (operatorLock) {
      alert("Operator Lock sedang aktif. Buka kunci di bagian bawah sidebar terlebih dahulu.");
      return;
    }
    if (
      confirm(
        `Hapus event "${evName}" beserta seluruh peserta, reward, dan riwayat undiannya dari cache lokal?`
      )
    ) {
      await deleteEventCascade(id);
      if (activeEventId === id) {
        const remaining = await db.events.toArray();
        setActiveEventId(remaining[0]?.id || null);
      }
      loadEvents();
    }
  }

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Manajemen Event
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Buat dan atur parameter acara undian yang tersimpan di cache lokal perangkat
          </p>
        </div>
        {!showForm && (
          <button
            onClick={() => setShowForm(true)}
            className="bg-[#D94E28] hover:bg-[#C2411E] text-white px-5 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-2 transition shadow-sm self-start sm:self-auto"
          >
            <Plus size={16} />
            <span>Buat Event Baru</span>
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSaveEvent}
          className="bg-[#121216] p-6 rounded-2xl border border-orange-500/35 copper-glow space-y-6"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
            <h2 className="text-base font-bold text-white">
              {editingId ? "Edit Konfigurasi Event" : "Buat Event Undian Baru"}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded-lg"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Nama Event / Acara *
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="Contoh: Annual Gathering & Appreciation Night 2026"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#16161B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-sm font-medium text-white placeholder:text-zinc-600"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Deskripsi / Subjudul Layar Publik (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: Malam Penganugerahan & Doorprize Tahunan"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#16161B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-sm text-zinc-200 placeholder:text-zinc-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Tanggal Acara (Opsional)
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#16161B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-sm font-mono text-zinc-200"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Lokasi / Venue (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: Grand Ballroom Hotel / Main Hall"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#16161B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-sm text-zinc-200 placeholder:text-zinc-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Durasi Animasi Putaran (Detik)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={animationDuration}
                onChange={(e) => setAnimationDuration(Number(e.target.value) || 4)}
                className="w-full px-4 py-2.5 bg-[#16161B] border border-zinc-800 rounded-xl focus:outline-none focus:border-[#EA580C] text-sm font-mono tabular-nums text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Logo Acara (Opsional)
              </label>
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  <div className="relative w-11 h-11 rounded-xl border border-zinc-700 bg-[#16161B] p-1 flex items-center justify-center">
                    <img
                      src={logoUrl}
                      alt="Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setLogoUrl("")}
                      className="absolute -top-1.5 -right-1.5 bg-zinc-900 border border-zinc-700 rounded-full p-0.5 text-rose-400 shadow-sm"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <label className="px-3.5 py-2 bg-[#16161B] hover:bg-zinc-800 border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-300 cursor-pointer flex items-center gap-2 transition">
                    <ImageIcon size={15} className="text-[#EA580C]" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                  </label>
                )}
                <span className="text-xs text-zinc-500">
                  PNG/JPG transparan disarankan
                </span>
              </div>
            </div>
          </div>

          {/* Rule Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <label className="flex items-start gap-3 p-4 rounded-xl border border-white/[0.08] bg-[#16161B] cursor-pointer">
              <input
                type="checkbox"
                checked={preventPreviousWinners}
                onChange={(e) => setPreventPreviousWinners(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-[#EA580C]"
              />
              <div>
                <span className="block text-xs font-bold text-white">
                  Cegah Pemenang Ganda (Strict 1x Menang)
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Peserta yang sudah terkonfirmasi menang tidak akan diikutkan lagi pada undian hadiah berikutnya.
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
                  Efek Suara Undian (Offline Synthesizer)
                </span>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Mainkan bunyi putaran ticker dan fanfare kemenangan secara otomatis tanpa butuh file audio eksternal.
                </span>
              </div>
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={resetForm}
              className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-semibold transition"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold transition shadow-sm"
            >
              {editingId ? "Simpan Perubahan" : "Simpan & Buat Event"}
            </button>
          </div>
        </form>
      )}

      {/* Event Cards List */}
      <div className="space-y-4">
        {events.length === 0 && !showForm && (
          <div className="bg-[#121216] border border-dashed border-zinc-800 rounded-2xl p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/30 text-[#EA580C] flex items-center justify-center mx-auto">
              <Calendar size={22} />
            </div>
            <h3 className="text-base font-bold text-white">
              Belum Ada Event Tersimpan
            </h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Klik tombol <strong>Buat Event Baru</strong> di kanan atas untuk menyiapkan ruang kerja acara undian Anda.
            </p>
          </div>
        )}

        {events.map((event) => {
          const isActive = activeEventId === event.id;
          const evCount = counts[event.id] || { participants: 0, prizes: 0 };

          return (
            <div
              key={event.id}
              className={`bg-[#121216] rounded-2xl border transition-all p-6 flex flex-col md:flex-row gap-5 items-start md:items-center justify-between ${
                isActive
                  ? "border-orange-500/45 copper-glow"
                  : "border-white/[0.08] hover:border-zinc-700"
              }`}
            >
              <div className="flex items-start gap-4 flex-1 min-w-0">
                {event.logoUrl ? (
                  <img
                    src={event.logoUrl}
                    alt={event.name}
                    className="w-12 h-12 rounded-xl border border-zinc-800 object-contain p-1 bg-[#16161B] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl keycap-tile border border-zinc-800 text-[#EA580C] font-mono font-bold text-base flex items-center justify-center shrink-0">
                    {event.name.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base sm:text-lg font-bold text-white truncate">
                      {event.name}
                    </h3>
                    {isActive && (
                      <span className="bg-emerald-950/90 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono px-2.5 py-0.5 rounded-md font-bold tracking-wider">
                        ACTIVE EVENT
                      </span>
                    )}
                  </div>

                  {event.description && (
                    <p className="text-xs text-zinc-400 line-clamp-1">
                      {event.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400 pt-1">
                    <span className="inline-flex items-center gap-1 font-mono text-zinc-300 bg-[#16161B] border border-zinc-800 px-2 py-0.5 rounded-md">
                      <Users size={12} className="text-sky-400" />
                      {evCount.participants.toLocaleString()} Peserta
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-zinc-300 bg-[#16161B] border border-zinc-800 px-2 py-0.5 rounded-md">
                      <Gift size={12} className="text-amber-400" />
                      {evCount.prizes} Reward
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock size={12} />
                      {event.settings.animationDuration}s roll
                    </span>
                    {event.date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} />
                        {event.date}
                      </span>
                    )}
                    {event.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} />
                        {event.location}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert size={12} />
                      {event.settings.preventPreviousWinners
                        ? "1x Menang Global"
                        : "Multi-Win Allowed"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
                {!isActive ? (
                  <button
                    onClick={() => setActiveEventId(event.id)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-xs font-bold transition"
                  >
                    <span>Pilih Event</span>
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-950/80 border border-emerald-500/30 text-emerald-300 rounded-xl text-xs font-semibold">
                    <CheckCircle2 size={14} />
                    <span>Terpilih</span>
                  </div>
                )}

                <button
                  onClick={() => handleStartEdit(event)}
                  title="Edit Event"
                  className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 border border-zinc-800 rounded-xl transition"
                >
                  <Edit2 size={15} />
                </button>

                <button
                  onClick={() => handleDelete(event.id, event.name)}
                  title="Hapus Event"
                  className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-950/50 border border-zinc-800 hover:border-rose-500/30 rounded-xl transition"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
