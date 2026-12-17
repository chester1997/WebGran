"use client";

import { useState } from "react";
import AdminPageHeader from "../../AdminPageHeader";
import type { PlansAdminData } from "@/lib/plans/plan-admin-shared";
import CouponsTab from "./CouponsTab";
import PlansTab from "./PlansTab";
import RevenueTab from "./RevenueTab";
import SubscribersTab from "./SubscribersTab";

const TABS = [["subs", "Assinantes"], ["plans", "Planos"], ["coupons", "Cupons"], ["revenue", "Faturamento"]] as const;

export default function PlansAdminClient({ data }: { data: PlansAdminData }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("subs");
  return (
    <div className="w-full flex-1 space-y-5 p-4 sm:p-6 lg:p-8">
      <AdminPageHeader title="Planos" subtitle="Recursos, preços, cupons e quem assina o WebGran." />
      <div role="tablist" aria-label="Seções" className="-mx-4 flex gap-1 overflow-x-auto border-b border-white/[0.08] px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {TABS.map(([id, name]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="tab-panel" onClick={() => setTab(id)}
            className={`h-11 shrink-0 border-b-2 px-3 text-[14.5px] font-medium transition-colors sm:px-4 ${tab === id ? "border-[#3b82f6] text-white" : "border-transparent text-zinc-400 hover:text-white"}`}>{name}</button>
        ))}
      </div>
      <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
        {tab === "subs" && <SubscribersTab data={data} />}
        {tab === "plans" && <PlansTab plans={data.plans} freeFeatures={data.freeFeatures} />}
        {tab === "coupons" && <CouponsTab coupons={data.coupons} plans={data.plans} now={data.now} />}
        {tab === "revenue" && <RevenueTab payments={data.payments} now={data.now} />}
      </div>
    </div>
  );
}
