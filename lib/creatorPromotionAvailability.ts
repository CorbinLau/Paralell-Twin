export type CreatorTreatAvailability = {
  monthlyPriceCents: number;
  currency: string;
  active: boolean;
};

export type PromotionAvailability =
  | {
      available: true;
      normalMonthlyPriceCents: number;
      currency: string;
    }
  | {
      available: false;
      status: 400 | 409;
      error: string;
    };

export type PromotionCreationPreparation =
  | {
      available: true;
      normalMonthlyPriceCents: number;
      currency: string;
      status: "ACTIVE" | "DISABLED";
      eligibilityRule: "NEVER_PAID" | "PREVIOUSLY_PAID_INACTIVE";
    }
  | {
      available: false;
      status: 400 | 409;
      error: string;
    };

export function mapCreatorTreatAvailability(row: Record<string, unknown>): CreatorTreatAvailability {
  return {
    monthlyPriceCents: Number(row.monthly_price_cents),
    currency: String(row.currency),
    active: row.active === true,
  };
}

export function evaluatePromotionAvailability(
  treat: CreatorTreatAvailability | null | undefined,
  promotionalPriceCents: number,
): PromotionAvailability {
  if (!treat || !treat.active) {
    return {
      available: false,
      status: 409,
      error: "Save and enable your regular Creator Treat before adding an offer.",
    };
  }
  if (promotionalPriceCents >= treat.monthlyPriceCents) {
    return {
      available: false,
      status: 400,
      error: "The offer price must be lower than your regular monthly price.",
    };
  }
  return {
    available: true,
    normalMonthlyPriceCents: treat.monthlyPriceCents,
    currency: treat.currency,
  };
}

export function prepareCreatorPromotion(
  treat: CreatorTreatAvailability | null | undefined,
  input: {
    type: "FIRST_MONTH" | "COME_BACK";
    promotionalPriceCents: number;
    active: boolean;
  },
): PromotionCreationPreparation {
  const availability = evaluatePromotionAvailability(treat, input.promotionalPriceCents);
  if (!availability.available) return availability;
  return {
    ...availability,
    status: input.active ? "ACTIVE" : "DISABLED",
    eligibilityRule: input.type === "FIRST_MONTH" ? "NEVER_PAID" : "PREVIOUSLY_PAID_INACTIVE",
  };
}