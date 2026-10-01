import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { PRODUCT_BRAND } from "@/lib/productBrand";
import { jumeAuthAppearance } from "@/components/jumeAuthAppearance";

export const metadata = {
  title: `${PRODUCT_BRAND} — Creator relationships that stay present`,
  description: "A human + AI creator relationship platform where the connection continues when creators go offline."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><ClerkProvider publishableKey={process.env.CLERK_PUBLISHABLE_KEY} signInUrl="/sign-in" appearance={jumeAuthAppearance}>{children}</ClerkProvider></body></html>;
}
