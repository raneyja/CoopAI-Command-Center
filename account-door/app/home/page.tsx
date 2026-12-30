import { redirect } from "next/navigation";
import { INVENTED_ACCOUNT } from "@/lib/invented";
import { sql } from "@/lib/db";
import { currentSession } from "@/lib/session";

export default async function HomePage() {
  const session = await currentSession();
  if (!session) redirect("/");
  const notes = await sql<{ body: string }>("select body from saved_note where id = 1");
  const note = notes[0]?.body ?? "";

  return (
    <main>
      <h1>Protected page</h1>
      <p className="muted">Signed in as {session.user.email}</p>
      <div className="card">
        <p>Customer: {INVENTED_ACCOUNT.customer}</p>
        <p>Project: {INVENTED_ACCOUNT.project}</p>
        <p>Person: {INVENTED_ACCOUNT.person}</p>
      </div>
      <div className="card">
        <form method="post" action="/api/save-note">
          <label htmlFor="note">Note</label>
          <textarea id="note" name="note" rows={3} defaultValue={note} />
          <button type="submit">Save</button>
        </form>
        {note ? <p>Saved note: {note}</p> : <p className="muted">No note saved yet.</p>}
      </div>
      <div className="card">
        <form method="post" action="/api/sign-out">
          <button className="secondary" type="submit">Sign out</button>
        </form>
      </div>
    </main>
  );
}
