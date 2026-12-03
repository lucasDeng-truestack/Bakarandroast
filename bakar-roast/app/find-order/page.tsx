import type { Metadata } from "next";
import { Band, Container } from "@/components/ui/band";
import { FindOrder } from "@/components/shop/find-order";

export const metadata: Metadata = {
  title: "Find my order | Bakar & Roast",
  robots: { index: false, follow: false },
};

/** Open an order without its link or an account: the order reference plus the phone number on it. */
export default function FindOrderPage() {
  return (
    <Band className="pt-[calc(120px+env(safe-area-inset-top))]">
      <Container>
        <FindOrder />
      </Container>
    </Band>
  );
}
