"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  shopAdminGetContactSettings,
  shopAdminUpdateSettings,
  type ShopContactSettings,
} from "@/lib/shop-api";
import { imageSrc } from "@/lib/catering-api";
import { localUploadPath } from "@/lib/bun-theory";
import { isSessionGone } from "@/lib/admin-session";
import { cn } from "@/lib/utils";
import { privacyDraft } from "@/lib/privacy-draft";
import { SITE_URL } from "@/components/admin/nav";
import { Banner, ErrorMark } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, TextareaField } from "@/components/ui/field";
import { PhoneField, isValidPhoneNumber } from "@/components/ui/phone-field";
import { useAdmin } from "@/components/admin/admin-context";
import { describeError } from "@/components/admin/admin-page";
import { PhotoPicker, useUpload } from "@/components/admin/list-tools";
import { railRow, SettingsRail } from "@/components/admin/settings-rail";
import { Block, type Notice } from "@/components/admin/bun-theory/order-parts";

/** The form as typed. */
type Draft = {
  bankName: string;
  accountName: string;
  accountNumber: string;
  qrUrl: string;
  whatsapp: string;
  pickupAddress: string;
  terms: string;
  businessName: string;
  businessRegNo: string;
  businessAddress: string;
  privacy: string;
  notifyEmail: string;
};

/** "601175126433" or "+601175126433" -> "+60 11-7512 6433", as the customer site shows it. */
function showPhone(stored: string | null): string {
  const digits = (stored ?? "").replace(/\D/g, "");
  if (!digits) return "";
  const m = /^60(\d{2})(\d{3,4})(\d{4})$/.exec(digits);
  return m ? `+60 ${m[1]}-${m[2]} ${m[3]}` : `+${digits}`;
}

const toDraft = (s: ShopContactSettings): Draft => ({
  bankName: s.cateringBankName ?? "",
  accountName: s.cateringBankAccountName ?? "",
  accountNumber: s.cateringBankAccountNumber ?? "",
  qrUrl: s.cateringPaymentQrUrl ?? "",
  whatsapp: s.shopWhatsappNumber ? `+${s.shopWhatsappNumber}` : "",
  pickupAddress: s.shopPickupAddress ?? "",
  terms: s.shopTerms ?? "",
  businessName: s.shopBusinessName ?? "",
  businessRegNo: s.shopBusinessRegNo ?? "",
  businessAddress: s.shopBusinessAddress ?? "",
  privacy: s.shopPrivacyNotice ?? "",
  notifyEmail: s.cateringNotifyEmail ?? "",
});

const same = (a: Draft, b: Draft) =>
  (Object.keys(a) as (keyof Draft)[]).every((k) => a[k].trim() === b[k].trim());

/**
 * A notice as sections: blocks split by blank lines; a block of more than one line whose first
 * line is short and has no full stop reads as a heading. The website's /privacy page does the same.
 */
export function noticeSections(text: string): { heading: string | null; lines: string[] }[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map((lines) =>
      lines.length > 1 && lines[0].length <= 60 && !/[.:;,]$/.test(lines[0])
        ? { heading: lines[0], lines: lines.slice(1) }
        : { heading: null, lines },
    );
}

export type ShopSettingsSection = "payment" | "contact" | "terms" | "business" | "privacy";

/** What the Settings tabs show for this brand: edits waiting, and no saved way to pay. */
export type ShopSettingsStatus = { dirty: boolean; noPay: boolean };

/**
 * Where Bakar & Roast customers pay and how they reach the business: bank details and the
 * payment QR shown on every unpaid order (Payment), and the WhatsApp number behind every
 * "message us" link (Contact), and the terms customers agree to before paying (Terms). One
 * draft covers every section and both stay mounted, so
 * switching between them keeps what was typed. Nothing saves until Save is pressed.
 */
export function ShopSettingsForm({
  initial,
  section,
  onSection,
  onStatus,
}: {
  initial: ShopContactSettings;
  section: ShopSettingsSection;
  /** Asked for when a field in the other section needs the owner (a WhatsApp number that will not save). */
  onSection: (section: ShopSettingsSection) => void;
  onStatus: (status: ShopSettingsStatus) => void;
}) {
  const { run } = useAdmin();
  const { upload, uploading } = useUpload();
  const [base, setBase] = useState(() => toDraft(initial));
  const [d, setD] = useState(base);
  const [notice, setNotice] = useState<Notice>(null);
  const [phoneError, setPhoneError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = !same(d, base);
  const savedNoPay = !base.accountNumber.trim() && !base.qrUrl.trim();

  useEffect(() => onStatus({ dirty, noPay: savedNoPay }), [dirty, savedNoPay, onStatus]);

  const set = (patch: Partial<Draft>) => {
    setD((cur) => ({ ...cur, ...patch }));
    setNotice(null);
    if ("whatsapp" in patch) setPhoneError("");
    if ("notifyEmail" in patch) setEmailError("");
  };

  const onQr = async (file: File) => {
    setUploadError("");
    const res = await upload(file);
    if ("error" in res) setUploadError(res.error);
    else set({ qrUrl: res.url });
  };

  const save = async () => {
    if (uploading) {
      setNotice({ tone: "error", title: "The QR is still uploading.", help: "Save again when it shows." });
      return;
    }
    // Only a number the owner changed is checked, so an older saved one never blocks other edits.
    if (d.whatsapp !== base.whatsapp && d.whatsapp.trim() && !isValidPhoneNumber(d.whatsapp)) {
      setPhoneError("Enter the number in full.");
      onSection("contact");
      // The field is in the Contact section: focus it once that section shows.
      requestAnimationFrame(() => document.getElementById("pay-whatsapp")?.focus());
      return;
    }
    if (d.notifyEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.notifyEmail.trim())) {
      setEmailError("Enter a full email address, like name@gmail.com.");
      onSection("contact");
      requestAnimationFrame(() => document.getElementById("pay-notify-email")?.focus());
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await run((t) =>
        shopAdminUpdateSettings(t, {
          shopBankName: d.bankName.trim(),
          shopBankAccountName: d.accountName.trim(),
          shopBankAccountNumber: d.accountNumber.trim(),
          shopPaymentQrUrl: d.qrUrl.trim(),
          shopWhatsappNumber: d.whatsapp.trim(),
          shopPickupAddress: d.pickupAddress.trim(),
          shopTerms: d.terms.trim(),
          shopBusinessName: d.businessName.trim(),
          shopBusinessRegNo: d.businessRegNo.trim(),
          shopBusinessAddress: d.businessAddress.trim(),
          shopPrivacyNotice: d.privacy.trim(),
          shopNotifyEmail: d.notifyEmail.trim(),
        }),
      );
      // Read back what was stored, so the number shows in its saved form.
      const fresh = toDraft(await run((t) => shopAdminGetContactSettings(t)));
      setBase(fresh);
      setD(fresh);
      setNotice({ tone: "ok", title: "Saved.", help: "Unpaid orders show the new payment details and terms right away. WhatsApp links on the site follow within a minute." });
    } catch (err) {
      if (!isSessionGone(err)) setNotice({ tone: "error", ...describeError(err) });
    } finally {
      setSaving(false);
    }
  };

  const qr = imageSrc(localUploadPath(d.qrUrl));
  const termsParas = d.terms
    .split(/\n\s*\n/)
    .map((para) => para.trim())
    .filter(Boolean);
  const privacySections = noticeSections(d.privacy);
  const draftGaps = (d.privacy.match(/\[[^\]\n]+\]/g) ?? []).length;
  const nothingToPayWith = !d.accountNumber.trim() && !d.qrUrl.trim();

  return (
    <>
      {notice && (
        <Banner tone={notice.tone} title={notice.title}>
          {notice.help}
        </Banner>
      )}
      {section === "payment" && nothingToPayWith && (
        <Banner tone="error" title="Customers have nowhere to pay yet.">
          Add an account number or a QR. Until then, the order page asks them to message you for payment details.
        </Banner>
      )}

      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className={cn("grid min-w-0 content-start gap-4", section !== "payment" && "hidden")}>
          <Block title="Bank transfer">
            <Field
              size="sm"
              label="Bank"
              optional
              placeholder="Maybank"
              autoComplete="off"
              maxLength={80}
              value={d.bankName}
              onChange={(e) => set({ bankName: e.target.value })}
            />
            <Field
              size="sm"
              label="Account name"
              optional
              placeholder="Bakar & Roast Enterprise"
              autoComplete="off"
              maxLength={120}
              help="The name customers see in their banking app when they transfer."
              value={d.accountName}
              onChange={(e) => set({ accountName: e.target.value })}
            />
            <Field
              size="sm"
              label="Account number"
              optional
              inputMode="numeric"
              autoComplete="off"
              maxLength={40}
              value={d.accountNumber}
              onChange={(e) => set({ accountNumber: e.target.value })}
              className="max-w-[320px]"
            />
          </Block>

          <Block title="Payment QR">
            {qr ? (
              <div className="grid justify-items-start gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- an owner upload, from any storage host */}
                <img
                  src={qr}
                  alt="The payment QR customers scan"
                  className="h-56 w-56 rounded-card-sm bg-cream object-contain p-2"
                />
                <button
                  type="button"
                  onClick={() => set({ qrUrl: "" })}
                  className="inline-flex min-h-11 items-center gap-2 font-semibold text-cream-muted underline hover:text-cream"
                >
                  <X aria-hidden size={16} strokeWidth={1.75} />
                  Remove the QR
                </button>
              </div>
            ) : (
              <p className="m-0 rounded-card-sm border border-dashed border-cream-faint p-5 text-cream-muted">
                No QR yet. Customers see only the bank details.
              </p>
            )}
            <div>
              <PhotoPicker onFile={(f) => void onQr(f)} uploading={uploading} describedBy="pay-qr-help">
                {d.qrUrl ? "Replace the QR" : "Upload a QR"}
              </PhotoPicker>
            </div>
            {uploadError ? (
              <p id="pay-qr-help" className="type-small m-0 flex items-center gap-2 text-cream">
                <ErrorMark />
                {uploadError}
              </p>
            ) : (
              <p id="pay-qr-help" className="type-small m-0 text-cream-muted">
                Your DuitNow or bank QR as a JPG, PNG or WebP, up to 5 MB. A screenshot from your banking app works. Saves
                with the rest.
              </p>
            )}
          </Block>
        </div>

        <div className={cn("grid min-w-0 content-start gap-4", section !== "contact" && "hidden")}>
          <Block title="WhatsApp">
            <PhoneField
              id="pay-whatsapp"
              size="sm"
              label="Business WhatsApp number"
              autoComplete="off"
              help={'Every "message us" link on the site opens a chat with this number.'}
              value={d.whatsapp}
              error={phoneError}
              onChange={(whatsapp) => set({ whatsapp })}
              className="max-w-[320px]"
            />
          </Block>

          <Block title="Order emails">
            <Field
              id="pay-notify-email"
              size="sm"
              type="email"
              label="Email new orders to"
              optional
              placeholder="you@gmail.com"
              autoComplete="email"
              maxLength={160}
              help="Any inbox, your personal one too. It gets an email when an order comes in, and another when the customer taps Payment made so you can check your bank and confirm it."
              value={d.notifyEmail}
              error={emailError}
              onChange={(e) => set({ notifyEmail: e.target.value })}
              className="max-w-[420px]"
            />
          </Block>

          <Block title="Pickup address">
            <TextareaField
              size="sm"
              label="Where customers collect pickup orders"
              optional
              rows={3}
              maxLength={300}
              placeholder={"12, Jalan SS 2/3\nTaman SEA, 47300 Petaling Jaya, Selangor"}
              help="Shown in full on the thank-you page once a pickup customer has paid, with a Google Maps link. Until then they only see the area."
              value={d.pickupAddress}
              onChange={(e) => set({ pickupAddress: e.target.value })}
            />
          </Block>
        </div>

        <div className={cn("grid min-w-0 content-start gap-4", section !== "terms" && "hidden")}>
          <Block title="Terms and conditions">
            <TextareaField
              size="sm"
              label="What customers agree to at checkout"
              optional
              rows={12}
              maxLength={20000}
              placeholder={"Deposit\nA 50% deposit confirms your order. The balance is due on the day.\n\nCancellations\nOrders cannot be cancelled within 2 days of the date."}
              help="Leave a blank line between paragraphs. Leave it empty to show no terms."
              value={d.terms}
              onChange={(e) => set({ terms: e.target.value })}
            />
            <p className="type-small m-0 text-cream-faint">{d.terms.length.toLocaleString()} of 20,000 characters</p>
          </Block>

          <Block title="How customers see it">
            {termsParas.length > 0 ? (
              <>
                <p className="type-small m-0 text-cream-muted">
                  This pop-up opens every time they tap &ldquo;Checkout&rdquo; on the menu. They go on only after
                  they agree.
                </p>
                {/* A picture of the pop-up, not the real one: nothing in it can be pressed. */}
                <div
                  aria-label="Preview of the terms pop-up"
                  className="grid max-w-[520px] gap-4 rounded-card-md border border-cream-faint bg-ink p-5"
                >
                  <div className="grid gap-1">
                    <span className="type-admin-meta text-cream-faint">Before you check out</span>
                    <b className="text-xl font-semibold text-cream">Terms and conditions</b>
                  </div>
                  <div className="grid max-h-[320px] gap-3 overflow-y-auto pr-1">
                    {termsParas.map((para, i) => (
                      <p key={i} className="m-0 whitespace-pre-line text-cream-muted [overflow-wrap:anywhere]">
                        {para}
                      </p>
                    ))}
                  </div>
                  <div aria-hidden className="flex flex-wrap items-center justify-end gap-3 border-t border-ink-line pt-4">
                    <span className="font-semibold text-cream-muted">Back to the menu</span>
                    <span className="inline-flex min-h-10 items-center rounded-full bg-ember px-4 font-semibold text-ink">
                      I agree, continue
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <p className="m-0 rounded-card-sm border border-dashed border-cream-faint p-5 text-cream-muted">
                No terms yet. Customers go straight from checkout to payment, with no pop-up.
              </p>
            )}
          </Block>
        </div>

        <div className={cn("grid min-w-0 content-start gap-4", section !== "business" && "hidden")}>
          <Block title="Registered business">
            <p className="type-small m-0 text-cream-muted">
              Copy these from your SSM certificate. They show at the bottom of every page of the website.
            </p>
            <Field
              size="sm"
              label="Registered business name"
              optional
              placeholder="BAKAR & ROAST RESOURCES"
              autoComplete="off"
              maxLength={160}
              help="The full name exactly as on the certificate, not the shop name."
              value={d.businessName}
              onChange={(e) => set({ businessName: e.target.value })}
            />
            <Field
              size="sm"
              label="Business registration number"
              optional
              placeholder="202403299702 (003667782-W)"
              autoComplete="off"
              maxLength={60}
              help="As printed on the certificate, old and new number together if it shows both."
              value={d.businessRegNo}
              onChange={(e) => set({ businessRegNo: e.target.value })}
              className="max-w-[420px]"
            />
            <TextareaField
              size="sm"
              label="Registered address"
              optional
              rows={3}
              maxLength={300}
              placeholder={"12, Jalan SS 2/3\n47300 Petaling Jaya, Selangor"}
              help="Leave it empty to keep the address off the website."
              value={d.businessAddress}
              onChange={(e) => set({ businessAddress: e.target.value })}
            />
          </Block>

          <Block title="How it looks in the footer">
            {d.businessName.trim() || d.businessRegNo.trim() ? (
              <div
                aria-label="Preview of the footer line"
                className="flex flex-col gap-x-6 gap-y-1 rounded-card-sm border border-cream-faint bg-ink px-4 py-3.5 text-[13px] text-cream-muted sm:flex-row sm:justify-between"
              >
                <span>
                  © {new Date().getFullYear()} {d.businessName.trim() || "Bakar & Roast"}
                  {d.businessRegNo.trim() && <> · Reg. No. {d.businessRegNo.trim()}</>}
                </span>
                <span>{d.businessAddress.trim() ? d.businessAddress.trim().split(/\s*\n\s*/).join(", ") : "Petaling Jaya, Kuala Lumpur"}</span>
              </div>
            ) : (
              <p className="m-0 rounded-card-sm border border-dashed border-cream-faint p-5 text-cream-muted">
                The footer shows only the shop name. Add the registered name and the registration number.
              </p>
            )}
            {(d.businessName.trim() === "") !== (d.businessRegNo.trim() === "") && (
              <p className="type-small m-0 flex items-center gap-2 text-cream">
                <ErrorMark />
                Add both the name and the number. One without the other is not enough.
              </p>
            )}
          </Block>
        </div>

        <div className={cn("grid min-w-0 content-start gap-4", section !== "privacy" && "hidden")}>
          <Block title="Privacy notice">
            <p className="type-small m-0 text-cream-muted">
              Tells customers what details you collect and why. It shows on its own page of the website, linked at the
              bottom of every page.
            </p>
            <TextareaField
              size="sm"
              label="Your privacy notice"
              optional
              rows={16}
              maxLength={30000}
              placeholder={"Who we are\nBakar & Roast runs this website…\n\nWhat we collect\n…"}
              help={'Leave a blank line between sections. A short first line becomes that section\'s heading. For a Bahasa Malaysia version, add it below under a heading that starts with "Notis Privasi": the page then shows an English and Bahasa Malaysia switch. Leave the box empty to show no privacy page.'}
              value={d.privacy}
              onChange={(e) => set({ privacy: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {!d.privacy.trim() && (
                <Button size="sm" variant="cream" onClick={() => set({ privacy: privacyDraft(d.businessName) })}>
                  Start from a draft
                </Button>
              )}
              <span className="type-small text-cream-faint">{d.privacy.length.toLocaleString()} of 30,000 characters</span>
            </div>
            {draftGaps > 0 && (
              <p className="type-small m-0 flex items-center gap-2 text-cream">
                <ErrorMark />
                {draftGaps === 1 ? "1 part" : `${draftGaps} parts`} in [square brackets] still to fill in before you save.
              </p>
            )}
          </Block>

          <Block title="How customers see it">
            {privacySections.length > 0 ? (
              <>
                <p className="type-small m-0 text-cream-muted">
                  {base.privacy.trim() ? (
                    <>
                      The saved notice is live at{" "}
                      <a href={`${SITE_URL}/privacy`} target="_blank" rel="noreferrer" className="font-semibold text-cream underline underline-offset-4">
                        the privacy page
                      </a>
                      .
                    </>
                  ) : (
                    "The page appears on the website once you save."
                  )}
                </p>
                <div aria-label="Preview of the privacy page" className="grid max-h-[460px] max-w-[640px] gap-5 overflow-y-auto rounded-card-md border border-cream-faint bg-ink p-5">
                  <b className="text-2xl font-bold text-cream">Privacy notice</b>
                  {privacySections.map((sec, i) => (
                    <section key={i} className="grid gap-1.5">
                      {sec.heading && <h3 className="m-0 text-lg font-semibold text-cream">{sec.heading}</h3>}
                      {sec.lines.map((line, j) => (
                        <p key={j} className="m-0 text-cream-muted [overflow-wrap:anywhere]">
                          {line}
                        </p>
                      ))}
                    </section>
                  ))}
                </div>
              </>
            ) : (
              <p className="m-0 rounded-card-sm border border-dashed border-cream-faint p-5 text-cream-muted">
                No privacy notice yet. Tap &ldquo;Start from a draft&rdquo;, read it through, change what does not fit, then
                save.
              </p>
            )}
          </Block>
        </div>

        <SettingsRail
          title="On the order page"
          rows={[
            railRow("Bank", base.bankName, "Not set"),
            railRow("Account name", base.accountName, "Not set"),
            railRow("Account number", base.accountNumber, "Not set"),
            railRow("QR", base.qrUrl.trim() ? "Uploaded" : "", "None"),
            railRow("WhatsApp", showPhone(base.whatsapp), "Built-in number"),
            railRow("Pickup address", base.pickupAddress, "Area only"),
            railRow("Business name", base.businessName, "Not shown"),
            railRow("SSM number", base.businessRegNo, "Not shown"),
            railRow("Privacy notice", base.privacy.trim() ? "On the website" : "", "None"),
            railRow("Terms", base.terms.trim() ? "Shown at checkout" : "", "None"),
            railRow("Order emails", base.notifyEmail, "Not sent"),
          ]}
          note="What customers see now. It updates after you save."
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ember"
          loading={saving}
          loadingLabel="Saving"
          disabled={!dirty && !saving}
          onClick={() => {
            if (!saving) void save();
          }}
        >
          Save changes
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!dirty || saving}
          onClick={() => {
            setD(base);
            setNotice(null);
            setPhoneError("");
            setEmailError("");
            setUploadError("");
          }}
        >
          Discard changes
        </Button>
        <span className="type-small text-cream-muted">
          {dirty ? "You have changes that are not saved. They cover every Bakar & Roast section." : "Nothing changes on the site until you save."}
        </span>
      </div>
    </>
  );
}
