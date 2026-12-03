"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { Field } from "@/components/ui/field";
import { PhoneField } from "@/components/ui/phone-field";
import { Eyebrow } from "@/components/ui/headline";
import { findShopOrder } from "@/lib/shop-api";

/**
 * "Find my order": the reference from the order (or its email) plus the phone number given at
 * checkout opens the order page, which shows the pay page or the thank-you page as it stands.
 */
export function FindOrder() {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ reference?: string; phone?: string }>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (reference.replace(/[^a-z0-9]/gi, "").length < 6) next.reference = "Enter the reference, like BR-7K2M9Q.";
    if (phone.replace(/\D/g, "").length < 8) next.phone = "Enter the phone number you ordered with.";
    setErrors(next);
    setFailed(null);
    if (next.reference || next.phone) return;
    setBusy(true);
    try {
      const { accessToken } = await findShopOrder(reference, phone);
      router.push(`/order/${encodeURIComponent(accessToken)}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setFailed(
        /too many/i.test(message)
          ? "Too many tries. Wait a while, then try again."
          : message || "We could not look that up just now. Try again in a moment.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-[560px] gap-6 pb-24">
      <div className="grid gap-3">
        <Eyebrow>Find my order</Eyebrow>
        <h1 className="display-md m-0 text-cream">Find your order</h1>
        <p className="m-0 text-cream-muted">
          Enter the order reference from your order email or WhatsApp, and the phone number you ordered with.
        </p>
      </div>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <Field
          label="Order reference"
          placeholder="BR-7K2M9Q"
          value={reference}
          onChange={(e) => {
            setReference(e.target.value.toUpperCase());
            setErrors(({ reference: _r, ...rest }) => rest);
          }}
          error={errors.reference}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <PhoneField
          label="Phone"
          value={phone}
          onChange={(value) => {
            setPhone(value);
            setErrors(({ phone: _p, ...rest }) => rest);
          }}
          error={errors.phone}
        />
        {failed && <Banner tone="error" title={failed} />}
        <Button type="submit" loading={busy} loadingLabel="Looking" className="w-fit">
          <span className="inline-flex items-center gap-2">
            <Search aria-hidden size={18} />
            Find my order
          </span>
        </Button>
      </form>
    </div>
  );
}
