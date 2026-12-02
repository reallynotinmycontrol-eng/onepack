import { jsonLdString } from "@/lib/seo";

/** schema.org structured data for search engines. */
export function JsonLd({ data }: { data: unknown }) {
  // Escaped by jsonLdString, so page content can't break out of the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
