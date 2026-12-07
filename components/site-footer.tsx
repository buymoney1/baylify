import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";

const ENAMED_CODE = "S73GwSYd3qTUM7ANy1rGX1FhGwP9YPfB";

const LINK_GROUPS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "ورزام",
    links: [
      { href: "/", label: "خانه" },
      { href: "/about", label: "درباره ما" },
      { href: "/contact", label: "تماس با ما" },
    ],
  },
  {
    title: "دسترسی سریع",
    links: [
      { href: "/pricing", label: "اشتراک" },
      { href: "/support", label: "پشتیبانی" },
      { href: "/partners", label: "همکاری با ما" },
      { href: "/login", label: "ورود" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6 lg:px-8">
      <div className="overflow-hidden rounded-3xl border border-line bg-surface/70">
        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_auto] lg:gap-10">
          {/* Brand */}
          <div className="min-w-0 md:col-span-2 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <BrandLogo size={36} rounded="rounded-xl" />
              <span className="text-lg font-extrabold tracking-tight text-ink">
                ورزام
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-6 text-muted">
              همراه تمرین تو — برنامهٔ هوشمند، ثبت جلسات و پیگیری پیشرفت، در
              باشگاه و با وزن بدن.
            </p>
          </div>

          {/* Link groups */}
          {LINK_GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="min-w-0">
              <h3 className="text-[11px] font-bold tracking-wide text-muted">
                {group.title}
              </h3>
              <ul className="mt-3 space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm font-semibold text-ink/80 transition-colors hover:text-brand"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          {/* Trust seal */}
          <div className="flex min-w-0 flex-col items-start gap-2 md:col-span-2 lg:col-span-1">
            <h3 className="text-[11px] font-bold tracking-wide text-muted">
              نماد اعتماد
            </h3>
            <a
              referrerPolicy="origin"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://trustseal.enamad.ir/?id=9090833&Code=${ENAMED_CODE}`}
              className="inline-flex rounded-xl border border-line bg-surface p-2 transition-colors hover:bg-surface-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                referrerPolicy="origin"
                src={`https://trustseal.enamad.ir/logo.aspx?id=9090833&Code=${ENAMED_CODE}`}
                alt="نماد اعتماد الکترونیکی"
                style={{ cursor: "pointer" }}
                {...{ code: ENAMED_CODE }}
                width={90}
                height={90}
                className="h-20 w-auto"
              />
            </a>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="flex flex-col items-center justify-between gap-2 border-t border-line px-6 py-4 text-center text-xs text-muted sm:flex-row sm:px-8 sm:text-start">
          <p>© {new Date().getFullYear()} ورزام — Varzam. تمامی حقوق محفوظ است.</p>
          <p className="text-[11px]">ساخته‌شده برای ورزشکارانِ جدی</p>
        </div>
      </div>
    </footer>
  );
}
