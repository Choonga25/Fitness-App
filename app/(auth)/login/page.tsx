import type { Metadata } from "next";
import { Suspense } from "react";
import { FormSkeleton } from "@/components/auth/form-skeleton";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

const notices: Record<string, string> = {
  deleted: "Your account and all its data have been deleted.",
  "signed-out": "You've been signed out.",
  "link-expired": "That link has expired or was already used. Request a new one.",
  "password-changed": "Password updated. Sign in with your new password.",
};

async function SignIn({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const key = ["deleted", "signed-out", "link-expired", "password-changed"].find((k) => params[k] !== undefined);
  return <SignInForm next={next} notice={key ? notices[key] : undefined} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<FormSkeleton fields={2} />}>
      <SignIn {...props} />
    </Suspense>
  );
}
