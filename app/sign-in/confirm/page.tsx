import { ConfirmSignIn } from "@/components/ConfirmSignIn";
import { safeReturnPath } from "@/lib/return-path";
import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";

export default async function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const params = await searchParams;
  const next = safeReturnPath(params.next ?? "/");
  return <ConfirmSignIn next={next} />;
}
