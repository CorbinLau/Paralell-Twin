import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { PRODUCT_BRAND } from "@/lib/productBrand";

export default function Nav() {
  return (
    <div className="container nav">
      <Link href="/" className="brand">{PRODUCT_BRAND}</Link>
      <div className="navActions">
        <Link href="/discover" className="pill">Discover</Link>
        <Link href="/creator/apply" className="pill">Founding creators</Link>
        <Show when="signed-out">
          <SignInButton mode="redirect" forceRedirectUrl="/">
            <button type="button" className="pill">Sign in</button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <UserButton />
          <Link href="/account" className="pill">Account</Link>
        </Show>
      </div>
    </div>
  );
}
