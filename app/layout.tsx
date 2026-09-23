import "./globals.css";

export const metadata = {
  title: "Parallel Twin — Creator relationships that stay present",
  description: "A human + AI creator relationship platform where the connection continues when creators go offline."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
