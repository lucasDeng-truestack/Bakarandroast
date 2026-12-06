/**
 * A starting privacy notice for the owner to read, correct and save (Settings, Privacy notice).
 * It describes what the Bakar & Roast and The Bun Theory sites really collect. Parts in
 * [square brackets] are for the owner to fill in. It is a draft, not legal advice.
 */
export function privacyDraft(businessName: string): string {
  const who = businessName.trim() || "Bakar & Roast";
  return `Who we are
${who} runs the Bakar & Roast and The Bun Theory websites. This notice explains what personal information we collect when you order from us, and what we do with it, in line with Malaysia's Personal Data Protection Act 2010.

What we collect
When you place an order we ask for your name, phone number and email address. For delivery we also ask for the delivery address and any delivery notes.
We keep the details of your order: what you ordered, the date and time, the amount, and whether payment was made.
If you sign in, we keep your email address so you can see your past orders.
We do not collect or store your bank or card details. Payment is made in your own banking app.

Why we collect it
To prepare and hand over your order.
To contact you about your order by WhatsApp, phone or email.
To check your payment and send you order emails.
To keep the business records the law requires.

Who we share it with
Our own staff, to prepare your order.
Partner kitchens and delivery riders, only as far as needed to prepare and deliver your order.
Companies that run our website, database and email for us. They handle the information only on our behalf.
We do not sell your information, and we do not use it for anyone else's marketing.

How long we keep it
We keep order records for [7 years], as business and tax records, and then delete them.

On your device
If you switch on "Remember my details on this device", your contact details are saved in your own browser, not with us. Switching it off removes them.

Your choices
You can ask to see the information we hold about you, ask us to correct it, or ask us to stop using it. If you ask us to stop using information we need for an order, we may not be able to complete that order.
The information marked as required at checkout is needed to take your order. Without it we cannot accept the order.

How to reach us
Message us on WhatsApp using the number at the bottom of this page, or email [your email address].

Changes to this notice
If we change this notice, the new version will be on this page with the date it was updated.`;
}
