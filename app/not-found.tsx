import Link from "next/link";

export default function NotFound() {
  return (
    <main className="missing">
      <h1>That project is not here.</h1>
      <p>
        <Link href="/">Portfolio</Link>
      </p>
    </main>
  );
}
