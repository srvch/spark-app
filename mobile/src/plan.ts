import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export interface PlanLimits {
  capacity: number;
  leadMs: number;
  createdPerDay: number;
  repeatingSeries: number;
  interestsPerDay: number;
  featuredPerMonth: number;
  insights: boolean;
}

export interface PlanInfo {
  plan: 'free' | 'pro';
  planUntil: string | null;
  trialAvailable: boolean;
  /** Razorpay is set up on the server, so people can pay for Host Pro. */
  paymentsReady?: boolean;
  priceRupees?: number;
  periodDays?: number;
  limits: PlanLimits;
  proLimits: PlanLimits;
  freeLimits: PlanLimits;
}

/** Until the plan loads, use the free limits. They are the stricter ones, so nothing is allowed by mistake. */
export const FREE_FALLBACK: PlanLimits = {
  capacity: 5,
  leadMs: 24 * 3_600_000,
  createdPerDay: 1,
  repeatingSeries: 0,
  interestsPerDay: 3,
  featuredPerMonth: 0,
  insights: false,
};

/** The signed-in person's plan and its limits. Reload it with refresh after a change, such as a trial. */
export function usePlan(): { info: PlanInfo | null; limits: PlanLimits; isPro: boolean; refresh: () => Promise<void> } {
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const refresh = useCallback(async () => {
    try {
      setInfo(await api<PlanInfo>('/me/plan'));
    } catch {
      // Keep the last known plan; the free limits apply until one loads.
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { info, limits: info?.limits ?? FREE_FALLBACK, isPro: info?.plan === 'pro', refresh };
}
