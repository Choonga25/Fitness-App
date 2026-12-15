import type { Metadata } from "next";
import { Suspense } from "react";
import { FormSkeleton } from "@/components/auth/form-skeleton";
import { MfaForm } from "@/components/auth/mfa-form";

export const metadata: Metadata = { title: "Two-factor sign-in" };

async function Mfa({ searchParams }: PageProps<"/login/mfa">) {
  const { next } = await searchParams;
  return <MfaForm next={typeof next === "string" ? next : undefined} />;
}

export default function MfaPage(props: PageProps<"/login/mfa">) {
  return (
    <Suspense fallback={<FormSkeleton fields={1} />}>
      <Mfa {...props} />
    </Suspense>
  );
}
