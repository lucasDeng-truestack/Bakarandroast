"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { ApiError } from "@/lib/api";
import {
  changeShopOrderTime,
  getShopAvailability,
  keepShopSlot,
  type ShopAvailability,
  type ShopOrderPage,
} from "@/lib/shop-api";
import { formatDateLabel, slotLabel } from "@/lib/shop";
import { WhenPicker } from "@/components/shop/when-picker";

/** The codes that mean "this date and time can no longer be had": pick another. */
export const SLOT_GONE_CODES = new Set(["SLOT_TAKEN", "SLOT_UNAVAILABLE", "DATE_CLOSED", "DATE_OUT_OF_RANGE"]);

/**
 * Seconds left on the hold, ticking every second; 0 when there is none or it has run out. Null
 * until mounted, so the server render never guesses at the visitor's clock.
 */
function useSecondsLeft(holdUntil: string | null): number | null {
  const left = () => (holdUntil ? Math.max(0, Math.ceil((Date.parse(holdUntil) - Date.now()) / 1000)) : 0);
  const [secs, setSecs] = useState<number | null>(null);
  useEffect(() => {
    setSecs(left());
    if (!holdUntil) return;
    const id = window.setInterval(() => setSecs(left()), 1000);
    return () => window.clearInterval(id);
    // left() reads holdUntil only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdUntil]);
  return secs;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The time slot on the pay page. Checkout keeps the slot for 15 minutes: a countdown says so.
 * Once it runs out the slot is open to others again; the customer can keep it for another 15
 * minutes if it is still free. When it has gone (here, or when "Payment made" finds it taken),
 * `taken` is set and the customer picks another date and time for the same order.
 */
export function SlotHold({
  order,
  onOrder,
  taken,
  onTaken,
  onMoved,
}: {
  order: ShopOrderPage;
  onOrder: (o: ShopOrderPage) => void;
  taken: string | null;
  onTaken: (message: string | null) => void;
  /** After a new time is saved: the pay page finishes a "Payment made" that was refused. */
  onMoved: () => void;
}) {
  const secs = useSecondsLeft(order.holdUntil);
  const when = `${formatDateLabel(order.fulfilmentDate)} · ${slotLabel(order.timeSlot)}`;

  const [keeping, setKeeping] = useState(false);
  const [keepError, setKeepError] = useState<string | null>(null);
  async function keep() {
    setKeeping(true);
    setKeepError(null);
    try {
      onOrder(await keepShopSlot(order.accessToken));
    } catch (err) {
      if (err instanceof ApiError && err.code && SLOT_GONE_CODES.has(err.code)) onTaken(err.message);
      else setKeepError(err instanceof Error ? err.message : "Could not do that just now. Please try again.");
    } finally {
      setKeeping(false);
    }
  }

  if (taken) {
    return (
      <PickAnother
        order={order}
        message={taken}
        onOrder={onOrder}
        onDone={() => {
          onTaken(null);
          onMoved();
        }}
        onCancel={() => onTaken(null)}
      />
    );
  }

  if (secs === null) return null;
  if (secs > 0) {
    return (
      <p className="m-0 flex items-start gap-2 rounded-card-sm border border-ember/40 bg-ember/10 px-4 py-3 text-cream">
        <Clock aria-hidden size={18} className="mt-0.5 flex-none text-ember" />
        <span>
          <b className="font-semibold">{when}</b> is kept for you for{" "}
          <b className="font-semibold tabular-nums" aria-live="off">
            {mmss(secs)}
          </b>
          . Pay and tap &ldquo;Payment made&rdquo; before then.
        </span>
      </p>
    );
  }

  return (
    <div className="grid gap-3 rounded-card-sm border border-cream-faint p-4">
      <p className="m-0 flex items-start gap-2 text-cream">
        <Clock aria-hidden size={18} className="mt-0.5 flex-none text-ember" />
        <span>
          <b className="font-semibold">{when} is not kept for you right now.</b> Someone else can take it. Paid
          already? Tap &ldquo;Payment made&rdquo;: if the time is still free, it is yours.
        </span>
      </p>
      <Button variant="ghost" size="sm" onClick={() => void keep()} loading={keeping} loadingLabel="Checking" className="w-fit">
        Keep my time for 15 more minutes
      </Button>
      {keepError && <Banner tone="error" title={keepError} />}
    </div>
  );
}

/** The slot has gone: pick another date and time for the same order (items and price stay). */
function PickAnother({
  order,
  message,
  onOrder,
  onDone,
  onCancel,
}: {
  order: ShopOrderPage;
  message: string;
  onOrder: (o: ShopOrderPage) => void;
  onDone: () => void;
  /** The time turned out to be still theirs: close the picker. */
  onCancel: () => void;
}) {
  const [avail, setAvail] = useState<ShopAvailability | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [errors, setErrors] = useState<{ date?: string; slot?: string }>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function load() {
    setLoadFailed(false);
    try {
      setAvail(await getShopAvailability());
    } catch {
      setLoadFailed(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function save() {
    const next: typeof errors = {};
    if (!date) next.date = "Pick a date.";
    if (!slot) next.slot = "Pick a time.";
    setErrors(next);
    if (next.date || next.slot) return;
    setSaving(true);
    setSaveError(null);
    try {
      onOrder(await changeShopOrderTime(order.accessToken, date, slot));
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === "HOLD_RUNNING") {
        onCancel();
      } else if (err instanceof ApiError && err.code && SLOT_GONE_CODES.has(err.code)) {
        // Taken in the meantime too: refresh the choices and ask again.
        setSlot("");
        setErrors({ slot: err.message });
        void load();
      } else {
        setSaveError(err instanceof Error ? err.message : "Could not change the time just now. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="pick-another-time" className="grid gap-4 rounded-card-md border border-ember p-5 sm:p-6">
      <div className="grid gap-1">
        <h2 className="m-0 text-lg font-semibold text-cream">Pick another time</h2>
        <p className="m-0 text-cream-muted">{message}</p>
      </div>
      {loadFailed ? (
        <Banner tone="error" title="We could not load the open times">
          <button type="button" onClick={() => void load()} className="font-semibold text-cream underline">
            Try again
          </button>
        </Banner>
      ) : !avail ? (
        <p className="m-0 text-cream-muted">Loading open times</p>
      ) : avail.days.length === 0 ? (
        <Banner tone="error" title="No times are open right now">
          Message us and we will sort out a time with you.
        </Banner>
      ) : (
        <>
          <WhenPicker
            avail={avail}
            date={date}
            slot={slot}
            onDate={(d) => {
              setDate(d);
              setSlot("");
              setErrors({});
            }}
            onSlot={(s) => {
              setSlot(s);
              setErrors(({ slot: _s, ...rest }) => rest);
            }}
            dateError={errors.date}
            slotError={errors.slot}
          />
          {saveError && <Banner tone="error" title={saveError} />}
          <Button onClick={() => void save()} loading={saving} loadingLabel="Saving" className="w-fit">
            Use this time
          </Button>
        </>
      )}
    </section>
  );
}
