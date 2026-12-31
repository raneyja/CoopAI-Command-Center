import { ResetPassword } from "@/components/ResetPassword";
import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const params = await searchParams;
  return <ResetPassword error={Boolean(params.error)} />;
}
