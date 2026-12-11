import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { hasLocale } from "@/shared/i18n/config";
import { loadDictionary } from "@/shared/i18n/dictionaries";
import en from "@/shared/i18n/dictionaries/en.json";

// ponytail: alt is English for every locale; the root params needed to localise it are not
// available where image metadata is built. Move to generateImageMetadata({ params }) with a 2nd language.
export const alt = en.meta.shareAlt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Colours of the Paper design, from src/shared/design-system/tokens.css (an image cannot read CSS).
const paper = "#ffffff", ink = "#1f1a2b", muted = "#625a72", line = "#e2dde9";
const strips = [
  { bg: "#efe7f7", fill: "#7a4ea8", height: "40%" },
  { bg: "#2457cf", fill: "#2457cf", height: "100%" },
  { bg: "#cc2f3a", fill: "#cc2f3a", height: "100%" },
];

export default async function ShareImage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await loadDictionary(lang);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: paper, padding: 80, alignItems: "center", gap: 72 }}>
        <div style={{ display: "flex", gap: 28, height: 380 }}>
          {strips.map((s, i) => (
            <div key={i} style={{ display: "flex", alignItems: "flex-end", width: 64, height: "100%", background: s.bg, borderRadius: 6, border: `2px solid ${line}` }}>
              <div style={{ width: "100%", height: s.height, background: s.fill, borderRadius: 4 }} />
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 88, fontWeight: 800, color: ink, lineHeight: 1 }}>{dict.meta.title}</div>
          <div style={{ fontSize: 40, color: muted }}>{dict.meta.shareLine}</div>
        </div>
      </div>
    ),
    size,
  );
}
