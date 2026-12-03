/**
 * Details shown on the privacy notice, terms and refund policy (DECISIONS.md P43).
 * The founder fills these in before launch (NEXT_STEPS.md 2.6); until then the pages say so.
 */
export const LEGAL = {
  /** The registered business name, once the business is registered (NEXT_STEPS.md 2.1). */
  businessName: null as string | null,
  /** Grievance officer (DPDP Act): a real person's name and an email that gets answered. */
  grievanceName: null as string | null,
  grievanceEmail: null as string | null,
  /** When the texts last changed. */
  updated: "4 December 2026",
};

export const WHO = LEGAL.businessName ?? "Nikl";
