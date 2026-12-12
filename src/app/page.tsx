"use client";

import { useState } from "react";
import { TopNav } from "@/components/layout/TopNav";
import { MuscleSidebar } from "@/components/layout/MuscleSidebar";
import { CenterViewport } from "@/components/layout/CenterViewport";
import { InfoPanel } from "@/components/layout/InfoPanel";

export default function Home() {
  const [selectedSubdivisionId, setSelectedSubdivisionId] = useState<
    string | null
  >(null);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#09090b] text-zinc-100">
      <TopNav />
      <main className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden">
        <MuscleSidebar
          selectedSubdivisionId={selectedSubdivisionId}
          onSelectSubdivision={setSelectedSubdivisionId}
        />
        <CenterViewport
          selectedSubdivisionId={selectedSubdivisionId}
          onSelectSubdivision={setSelectedSubdivisionId}
        />
        <InfoPanel
          selectedSubdivisionId={selectedSubdivisionId}
          onClearSelection={() => setSelectedSubdivisionId(null)}
        />
      </main>
    </div>
  );
}
