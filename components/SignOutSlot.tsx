import { coopaiSignInOn } from "@/lib/signin-config";
import { currentViewer } from "@/lib/viewer";

export async function SignOutSlot() {
  if (!coopaiSignInOn()) return null;
  const viewer = await currentViewer();
  if (!viewer) return null;
  return (
    <form method="post" action="/api/sign-out" style={{ position: "fixed", right: 16, bottom: 16 }}>
      <button className="ghost" type="submit">
        Sign out
      </button>
    </form>
  );
}
