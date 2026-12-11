import { joinText } from "@/modules/join";
import { locales } from "@/shared/i18n/config";
import { loadDictionary } from "@/shared/i18n/dictionaries";

// For agents: the join page as plain text, built at build time from the same steps and problems.
export async function GET() {
  const locale = locales[0];
  return new Response(joinText(await loadDictionary(locale), locale), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
