import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";
import { SmoothScroll } from "@/components/smooth-scroll";
import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";
import { brand } from "@/lib/content";
import { safe } from "@/lib/safe";
import { getShopContact } from "@/lib/shop-api";
import { GrainOverlay } from "@/components/grain-overlay";
import { Preloader } from "@/components/preloader";
import { Cursor } from "@/components/cursor";

// Display face. The wdth axis is required for the condensed width 80 cut; opsz keeps big
// headlines on the display optical size.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
  variable: "--font-display",
  display: "swap",
});

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bakar & Roast | Real Smoke, Bold Flavours",
  description:
    "Wood-fire kitchen in Petaling Jaya, Kuala Lumpur. Real smoke, bold flavours. Order online from Bakar & Roast.",
  openGraph: {
    title: "Bakar & Roast | Real Smoke, Bold Flavours",
    description: "Wood-fire kitchen in Petaling Jaya, Kuala Lumpur. Real smoke, bold flavours.",
    type: "website",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The business number the owner saved in the admin, for the footer. Falls back to the built-in one.
  const contact = await safe(getShopContact(), null);

  return (
    // suppressHydrationWarning: the theme and preloader inline scripts set data-theme and
    // data-preload on <html> before hydration.
    <html lang="en" data-theme="light" className={`${bricolage.variable} ${figtree.variable}`} suppressHydrationWarning>
      <body className="min-h-screen bg-ink font-sans text-cream antialiased">
        <Preloader />
        <SmoothScroll>
          <GrainOverlay />
          <Header />
          <main>{children}</main>
          <Footer whatsappDisplay={contact?.whatsappDisplay ?? brand.whatsappDisplay} business={contact?.business ?? null} privacy={contact?.hasPrivacyNotice ?? false} />
          <Cursor />
        </SmoothScroll>
      </body>
    </html>
  );
}
