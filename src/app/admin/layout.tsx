"use client";

import { useState, useEffect } from "react";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { purgeOrphanedData } from "@/lib/drawEngine";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    purgeOrphanedData()
      .catch(() => {})
      .finally(() => setMounted(true));
  }, []);

  if (!mounted) {
    return (
      <div className="h-screen w-full bg-[#09090B] flex items-center justify-center text-zinc-500 text-xs font-mono tracking-wider uppercase">
        Initializing Local Cache Engine...
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#09090B] text-zinc-100 overflow-hidden font-sans">
      <AdminSidebar />
      <main className="flex-1 h-full overflow-y-auto w-full relative bg-[#0C0C0F]">
        {children}
      </main>
    </div>
  );
}
