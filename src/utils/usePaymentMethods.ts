import { useEffect, useState } from "react";
import { DEFAULT_PAYMENT_METHODS, type PaymentMethod } from "../../shared/paymentMethods";

/** The payment methods saved in the settings; the built-in list until (or if) they cannot be read. */
export function usePaymentMethods() {
  const [methods, setMethods] = useState<PaymentMethod[]>(DEFAULT_PAYMENT_METHODS);
  useEffect(() => {
    let alive = true;
    fetch("/api/payment-methods", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { methods?: PaymentMethod[] } | null) => { if (alive && payload?.methods?.length) setMethods(payload.methods); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return [methods, setMethods] as const;
}
