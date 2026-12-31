import { continueChat, refreshSavedChart } from "@/lib/chat/serve";
import { writeAllowed } from "@/lib/fetch-site";
import { inRequest } from "@/lib/request-scope";
import { coopaiSignInOn } from "@/lib/signin-config";
import { currentViewer } from "@/lib/viewer";

const LIMIT = 8 * 1024 * 1024;

/** Runs model work outside the server action queue, so navigation stays usable meanwhile. */
export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const allowed = coopaiSignInOn() ? writeAllowed(request) : !site || site === "same-origin" || site === "none";
  if (!allowed || !request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ ok: false }, { status: 403 });
  }
  return inRequest(async () => {
    const viewer = await currentViewer();
    if (!viewer) return Response.json({ ok: false }, { status: 401 });
    const body = await request.text();
    if (body.length > LIMIT) return Response.json({ ok: false }, { status: 413 });
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(body);
    } catch {
      return Response.json({ ok: false }, { status: 400 });
    }
    if (!input || typeof input !== "object") return Response.json({ ok: false }, { status: 400 });
    return Response.json(input.chartId ? await refreshSavedChart(viewer, input) : await continueChat(viewer, input));
  });
}
