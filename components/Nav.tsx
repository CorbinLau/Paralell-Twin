import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { PRODUCT_BRAND } from "@/lib/productBrand";

export default function Nav({ variant = "standard" }: { variant?: "standard" | "discover" }) {
  const discoverMode = variant === "discover";

  return (
    <div className={`container nav${discoverMode ? " navDiscover" : ""}`}>
      <Link href="/" className="brand">{PRODUCT_BRAND}</Link>
      <div className="navActions">
        <Link
          href="/discover"
          className={discoverMode ? "navDiscoverCurrent" : "pill"}
          aria-current={discoverMode ? "page" : undefined}
        >
          Discover
        </Link>
        <Link
          href="/creator/apply"
          className={discoverMode ? "navDiscoverCreators" : "pill"}
        >
          {discoverMode ? "For Creators" : "Founding creators"}
        </Link>
        <Show when="signed-out">
          <SignInButton mode="redirect" forceRedirectUrl="/">
            <button type="button" className={discoverMode ? "navDiscoverAuth" : "pill"}>Sign in</button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <UserButton />
          <Link href="/account" className={discoverMode ? "navDiscoverAuth" : "pill"}>Account</Link>
        </Show>
      </div>
    </div>
  );
}
