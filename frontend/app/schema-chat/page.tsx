import { redirect } from "next/navigation";

import { legacySchemaChatHref } from "@/lib/schemas/studio-url";

interface LegacySchemaChatPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * `/schema-chat` was the Schema Studio's own route. The studio is now a panel
 * of the schema pages; this keeps old links (bookmarks, docs, the landing
 * page of older builds) working by sending them to the matching view:
 * `?schemaId=<id>` -> `/schemas/<id>?view=studio`, no ID -> `/schemas/new`,
 * with `duplicate` and `mode` carried over. A temporary (307) redirect on
 * purpose: browsers do not cache it, so the route can come back if needed.
 */
export default async function LegacySchemaChatPage({
  searchParams,
}: LegacySchemaChatPageProps): Promise<never> {
  redirect(legacySchemaChatHref(await searchParams));
}
