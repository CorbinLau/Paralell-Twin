import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import Nav from "@/components/Nav";
import SubscriberALinkOperatorFlow from "@/components/SubscriberALinkOperatorFlow";
import SubscriberBLinkOperatorFlow from "@/components/SubscriberBLinkOperatorFlow";
import SubscriberReviewOperatorFlow from "@/components/SubscriberReviewOperatorFlow";
import ProtectedMediaReviewOperatorFlow from "@/components/ProtectedMediaReviewOperatorFlow";
import DevCookieTransportProbe from "@/components/DevCookieTransportProbe";
import { CREATOR_B_FINGERPRINT, identityFingerprint } from "@/lib/subscriberALinkPreflight";
import { PRODUCT_BRAND } from "@/lib/productBrand";

export default async function AccountPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return (
    <>
      <Nav />
      <main className="container" style={{ padding: "5rem 0" }}>
        <h1>Account access</h1>
        <p>Only an operator can link your account to a Creator or Subscriber record.</p>
        <p>Authenticated identity fingerprint: <code>{identityFingerprint(userId)}</code></p>
        {process.env.NODE_ENV === "development" && (
          <>
            <DevCookieTransportProbe />
            <SubscriberALinkOperatorFlow />
            <SubscriberBLinkOperatorFlow />
            {identityFingerprint(userId) === CREATOR_B_FINGERPRINT && (
              <>
                <SubscriberReviewOperatorFlow />
                <ProtectedMediaReviewOperatorFlow />
              </>
            )}
          </>
        )}
        <p><Link href="/">Back to {PRODUCT_BRAND}</Link></p>
      </main>
    </>
  );
}