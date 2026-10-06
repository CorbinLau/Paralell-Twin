import { SignUp } from "@clerk/nextjs";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default function DevOperatorSignUpPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main
      className="authPage"
      style={{
        minHeight: "calc(100dvh - 90px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 16px",
      }}
    >
      <SignUp
        routing="path"
        path="/dev/operator-sign-up"
        signInUrl="/sign-in"
        forceRedirectUrl="/"
      />
    </main>
  );
}
