import { ConfirmSignIn } from "@/components/ConfirmSignIn";
import { coopaiSignInOn } from "@/lib/signin-config";
import { redirect } from "next/navigation";

export default async function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (!coopaiSignInOn()) redirect("/");
  const params = await searchParams;
  const next = safeNext(params.next ?? "/");
  return <ConfirmSignIn next={next} />;
}

function safeNext(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
