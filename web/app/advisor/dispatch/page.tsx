"use client";

import { useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import OperationsPage from "@/components/OperationsPage";
import InspectorsContent from "../inspectors/InspectorsContent";

type DispatchTab = "mechanics" | "inspectors";

export default function AdvisorDispatchPage() {
  const [tab, setTab] = useState<DispatchTab>("mechanics");

  return (
    <StaffFrame role="advisor" active="Workshop dispatch">
      <div className="border-b border-slate-200 bg-white px-5 pt-4 lg:px-8 xl:px-10">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("mechanics")}
            className={`border-b-2 px-3 pb-3 text-xs font-bold transition-colors ${
              tab === "mechanics"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Mechanics
          </button>
          <button
            type="button"
            onClick={() => setTab("inspectors")}
            className={`border-b-2 px-3 pb-3 text-xs font-bold transition-colors ${
              tab === "inspectors"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Vehicle inspectors
          </button>
        </div>
      </div>

      {tab === "mechanics" ? (
        <OperationsPage
          embedded
          role="advisor"
          active="Workshop dispatch"
          kind="mechanics"
          title="Mechanic workload"
          description="Review repair assignments and choose a mechanic for approved work. QC and pickup are counted separately."
        />
      ) : (
        <InspectorsContent embedded />
      )}
    </StaffFrame>
  );
}
