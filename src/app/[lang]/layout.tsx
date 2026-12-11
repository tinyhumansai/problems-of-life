import type { Metadata, Viewport } from "next";
import { directionOf, locales } from "@/shared/i18n";
import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { themeScript } from "@/shared/theme";
import { fontVariables } from "@/shared/design-system/fonts";
import { SiteHeader } from "@/shared/layout/SiteHeader";
import { SiteFooter } from "@/shared/layout/SiteFooter";
import { siteUrl } from "@/shared/site";
import "../globals.css";


export function generateStaticParams(): { lang: string }[] {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const { title, description } = dict.meta;
  return {
    metadataBase: siteUrl,
    title: { default: title, template: `%s | ${title}` },
    description,
    applicationName: title,
    alternates: {
      canonical: `/${locale}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])),
    },
    openGraph: { type: "website", siteName: title, title, description, locale, url: `/${locale}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

// Browser chrome colour per OS scheme: --paper in tokens.css for the Paper and Ink designs.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#15131b" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      dir={directionOf(locale)}
      suppressHydrationWarning
      className={`${fontVariables} h-full antialiased`}
    >
      {/* Sets data-theme before first paint (Next's "preventing flash" guide). On a 404 React re-renders
          this layout in the browser and logs a dev-only "script tag" warning; the script already ran. */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 sm:px-6">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
