"use client";

import { ShoppingBag, Zap } from "lucide-react";

interface TrustCloudProps {
  title: string;
  subtitle: string;
  badge: string;
  moreLabel: string;
  modalTitle: string;
}

export function TrustCloud({ title, subtitle, badge }: TrustCloudProps) {
  return (
    <section className="py-32 md:py-40 px-6 bg-white">
      <div className="max-w-3xl mx-auto text-center animate-on-scroll">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-medium mb-6">
          <Zap size={12} className="text-holo-500" /> {badge}
        </div>
        <h3 className="text-lg font-semibold text-zinc-800 mb-2">{title}</h3>
        <p className="text-sm text-zinc-500 mb-12">{subtitle}</p>

        <div className="flex items-center justify-center">
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-100 px-5 py-3 bg-emerald-50">
            <div className="text-emerald-600"><ShoppingBag size={22} strokeWidth={1.5} /></div>
            <span className="text-sm font-semibold text-zinc-700">Shopify</span>
          </div>
        </div>
      </div>
    </section>
  );
}
