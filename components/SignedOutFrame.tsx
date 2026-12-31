export function SignedOutFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="signed-out">
      <section className="card signin-card">{children}</section>
    </main>
  );
}
