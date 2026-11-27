"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Calendar,
  Users,
  Gift,
  PlaySquare,
  History,
  Settings,
  Lock,
  Unlock,
  Home,
  Database,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { db, Event as AppEvent } from "@/lib/db";
import { BrandLogo } from "@/components/BrandLogo";

const menuItems = [
  { name: "Dashboard", href: "/admin", icon: LayoutDashboard, accent: "text-[#EA580C]" },
  { name: "Events", href: "/admin/events", icon: Calendar, accent: "text-sky-400" },
  { name: "Participants", href: "/admin/participants", icon: Users, accent: "text-emerald-400" },
  { name: "Rewards & Prizes", href: "/admin/prizes", icon: Gift, accent: "text-amber-400" },
  { name: "Draw Control", href: "/admin/draw", icon: PlaySquare, accent: "text-rose-400" },
  { name: "Winners & History", href: "/admin/history", icon: History, accent: "text-teal-400" },
  { name: "Settings & Backup", href: "/admin/settings", icon: Settings, accent: "text-zinc-400" },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const { activeEventId, operatorLock, setOperatorLock } = useAppStore();
  const [activeEvent, setActiveEvent] = useState<AppEvent | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadActive() {
      if (!activeEventId) {
        if (mounted) setActiveEvent(null);
        return;
      }
      const ev = await db.events.get(activeEventId);
      if (mounted) setActiveEvent(ev || null);
    }
    loadActive();
    const interval = setInterval(loadActive, 2500);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [activeEventId]);

  return (
    <aside className="w-64 h-screen bg-[#09090B] border-r border-white/[0.08] flex flex-col shrink-0 select-none">
      {/* Brand Header — Compact Horizontal Lockup */}
      <div className="p-5 border-b border-white/[0.07]">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="group min-w-0">
            <BrandLogo variant="horizontal" size="sm" showSubtitle={true} />
          </Link>
          <Link
            href="/"
            title="Kembali ke Landing Page"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition"
          >
            <Home size={16} />
          </Link>
        </div>

        {/* Active Event Indicator */}
        <div className="mt-4 p-3 rounded-xl bg-[#121216] border border-white/[0.08]">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1">
            <span>Active Event</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                activeEvent ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
          </div>
          {activeEvent ? (
            <Link
              href="/admin/events"
              className="block text-xs font-bold text-zinc-100 truncate hover:text-[#EA580C] transition"
              title={activeEvent.name}
            >
              {activeEvent.name}
            </Link>
          ) : (
            <Link
              href="/admin/events"
              className="block text-xs font-semibold text-[#EA580C] hover:underline"
            >
              + Pilih / Buat Event
            </Link>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                isActive
                  ? "bg-[#16161B] text-white font-semibold border border-orange-500/40 shadow-sm"
                  : "text-zinc-400 hover:bg-[#121216] hover:text-zinc-200 font-medium border border-transparent"
              }`}
            >
              <Icon
                size={17}
                className={isActive ? "text-[#EA580C]" : item.accent}
              />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer Controls */}
      <div className="p-3.5 border-t border-white/[0.07] space-y-2.5 bg-[#09090B]">
        <button
          onClick={() => setOperatorLock(!operatorLock)}
          title="Kunci aksi hapus & edit krusial selama acara berlangsung"
          className={`flex items-center justify-between w-full px-3.5 py-2.5 border rounded-xl transition text-xs font-semibold ${
            operatorLock
              ? "bg-rose-950/50 border-rose-500/30 text-rose-300 hover:bg-rose-950/80"
              : "bg-[#121216] border-white/[0.08] text-zinc-400 hover:bg-[#16161B] hover:text-zinc-200"
          }`}
        >
          <span className="flex items-center gap-2">
            {operatorLock ? <Lock size={14} /> : <Unlock size={14} />}
            <span>{operatorLock ? "Mode Terkunci" : "Mode Edit Terbuka"}</span>
          </span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              operatorLock
                ? "bg-rose-500/20 text-rose-300"
                : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {operatorLock ? "LOCKED" : "OPEN"}
          </span>
        </button>

        <div className="flex items-center justify-between px-2 text-[10px] text-zinc-500 font-mono">
          <span className="flex items-center gap-1.5">
            <Database size={11} className="text-emerald-400" />
            <span>INDEXEDDB</span>
          </span>
          <span className="text-emerald-400 font-semibold">OFFLINE-READY</span>
        </div>
      </div>
    </aside>
  );
}
