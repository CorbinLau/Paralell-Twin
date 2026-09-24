import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import Nav from "@/components/Nav";
import SubscriberALinkOperatorFlow from "@/components/SubscriberALinkOperatorFlow";

export default async function AccountPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return (
    <>
      <Nav />
      <main className="container" style={{ padding: "5rem 0" }}>
        <h1>Account access</h1>
        <p>Only an operator can link your account to a Creator or Subscriber record.</p>
        <p>Your account ID: <code>{userId}</code></p>
        {process.env.NODE_ENV === "development" && <SubscriberALinkOperatorFlow />}
        <p><Link href="/">Back to Parallel Twin</Link></p>
      </main>
    </>
  );
}