import { Mark } from "@/components/site/Mark";

/* Inner-page hero: the home hero's language at half height (black, centered mark, light headline). */
export function PageHero({ eyebrow, title, lead, children }: { eyebrow: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="cs-dark relative overflow-hidden pb-16 pt-[136px]">
      <div className="pointer-events-none absolute inset-x-0 -top-1/2 mx-auto h-[600px] max-w-[900px] rounded-full bg-white/[0.05] blur-[120px]" />
      <div className="cs-wrap relative text-center" data-reveal>
        <Mark size={36} className="mx-auto text-white" />
        <p className="cs-eyebrow mt-6">{eyebrow}</p>
        <h1 className="cs-h2xl mx-auto mt-4 max-w-[980px]">{title}</h1>
        {lead ? <p className="mx-auto mt-5 max-w-[760px] text-[18px] font-light leading-7 text-white/80 md:text-[20px]">{lead}</p> : null}
        {children}
      </div>
    </section>
  );
}
