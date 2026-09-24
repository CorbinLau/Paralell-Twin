import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";

export const metadata = {
  title: "Parallel Twin — Creator relationships that stay present",
  description: "A human + AI creator relationship platform where the connection continues when creators go offline."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><ClerkProvider publishableKey={process.env.CLERK_PUBLISHABLE_KEY} signInUrl="/sign-in">{children}</ClerkProvider></body></html>;
}
