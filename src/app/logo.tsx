import Image from "next/image";
// Statically imported: Next.js serves an optimized copy from /_next/static.
// Only this PNG is bundled; nothing else under data/ is published.
import logo from "../../data/logo-nucleus.png";

/** The school logo, shown in its original colours. */
export function Logo({ className, priority = false }: { className?: string; priority?: boolean }) {
  return <Image src={logo} alt="Nucleus" priority={priority} sizes="320px" className={className} />;
}
