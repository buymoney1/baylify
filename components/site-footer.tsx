import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";

const ENAMED_CODE = "S73GwSYd3qTUM7ANy1rGX1FhGwP9YPfB";

const LINKS: { href: string; label: string }[] = [
  { href: "/", label: "خانه" },
  { href: "/about", label: "درباره ما" },
  { href: "/contact", label: "تماس با ما" },
  { href: "/support", label: "پشتیبانی" },
  { href: "/pricing", label: "اشتراک" },
  { href: "/partners", label: "همکاری با ما" },
  { href: "/login", label: "ورود" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface/60">
      <div className="mx-auto w-full max-w-6xl min-w-0 px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 max-w-sm">
            <Link href="/" className="flex items-center gap-2.5">
              <BrandLogo />
              <span className="text-lg font-extrabold tracking-tight text-ink">
                ورزام
              </span>
            </Link>
            <p className="mt-3 text-sm leading-6 text-muted">
              همراه تمرین تو — برنامهٔ هوشمند، ثبت جلسات و پیگیری پیشرفت، در
              باشگاه و با وزن بدن.
            </p>
          </div>

          <nav
            aria-label="پیوندهای پاورقی"
            className="flex min-w-0 flex-wrap gap-x-6 gap-y-3"
          >
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm font-semibold text-muted transition-colors hover:text-brand"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="shrink-0">
            <a
              referrerPolicy="origin"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://trustseal.enamad.ir/?id=9090833&Code=${ENAMED_CODE}`}
              className="inline-flex"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                referrerPolicy="origin"
                src={`https://trustseal.enamad.ir/logo.aspx?id=9090833&Code=${ENAMED_CODE}`}
                alt="نماد اعتماد الکترونیکی"
                style={{ cursor: "pointer" }}
                {...{ code: ENAMED_CODE }}
                width={100}
                height={100}
                className="h-24 w-auto"
              />
            </a>
          </div>
        </div>

        <div className="mt-8 border-t border-line pt-6 text-center">
          <p className="text-xs text-muted">
            © {new Date().getFullYear()} ورزام — Varzam. تمامی حقوق محفوظ است.
          </p>
        </div>
      </div>
    </footer>
  );
}
