import { SignIn } from "@clerk/nextjs";
import { jumeAuthAppearance } from "@/components/jumeAuthAppearance";

export default function SignInPage() {
  return (
    <main className="authPage" style={{ minHeight: "calc(100dvh - 90px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "32px 16px" }}>
      <SignIn
        routing="path"
        path="/sign-in"
        appearance={{
          ...jumeAuthAppearance,
          elements: {
            footerAction: { display: "none" },
            socialButtons: { display: "none" },
          },
        }}
      />
    </main>
  );
}