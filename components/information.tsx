import Link from "next/link";
import { PublicNav, SiteFooter } from "./layout";
import { getSessionSafe } from "./server-data";
export async function Information({
  title,
  sections,
}: {
  title: string;
  sections: string[][];
}) {
  return (
    <>
      <PublicNav user={await getSessionSafe()} />
      <main className="mx-auto max-w-3xl px-6 pt-32 pb-20">
        <h1 className="mb-10 text-4xl font-bold tracking-tight">{title}</h1>
        {sections.map(([heading, body]) => (
          <section key={heading} className="mb-8">
            <h2 className="text-xl font-semibold">{heading}</h2>
            <p className="mt-2 leading-7 text-[var(--muted)]">{body}</p>
          </section>
        ))}
        <Link href="/contact" className="btn btn-primary">
          Contact us
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
