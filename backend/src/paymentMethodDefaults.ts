/** Built-in payment methods, used until a Master edits the list in the settings. */
export type PaymentMethod = { value: string; label: string };

export const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
  { value: "cash", label: "كاش" },
  { value: "bank_transfer", label: "تحويل بنكي" },
  { value: "instapay", label: "انستا باي" },
  { value: "wallet", label: "محفظة" },
  { value: "deferred", label: "آجل" },
  { value: "other", label: "أخرى" },
];
