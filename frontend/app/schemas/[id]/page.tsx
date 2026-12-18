import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import {
  SCHEMA_SNAPSHOT_HEADER,
  SCHEMA_SNAPSHOT_SIGNATURE_HEADER,
  SCHEMA_SNAPSHOT_USER_HEADER,
  SCHEMA_FAILURE_STATUS_HEADER,
  decodeSchemaSnapshot,
  isCanonicalSchemaId,
  verifySchemaSnapshot,
} from "@/lib/schemas/detail-transport";

import { SchemaStudio } from "@/components/schema-studio/SchemaStudio";
import {
  SCHEMA_STUDIO_VIEW,
  SCHEMA_STUDIO_VIEW_PARAM,
} from "@/lib/schemas/studio-url";

import SchemaDetailLoader from "./loader";
import SchemaDetailFailure from "@/components/schemas/SchemaDetailFailure";

interface SchemaDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function SchemaDetailPage({
  params,
  searchParams,
}: SchemaDetailPageProps): Promise<React.JSX.Element> {
  const { id } = await params;
  if (!isCanonicalSchemaId(id)) notFound();

  const requestHeaders = await headers();
  const failureStatus = Number(requestHeaders.get(SCHEMA_FAILURE_STATUS_HEADER));
  if ([401, 403, 500, 502, 503, 504].includes(failureStatus)) {
    return <SchemaDetailFailure status={failureStatus} />;
  }
  const encoded = requestHeaders.get(SCHEMA_SNAPSHOT_HEADER);
  const signature = requestHeaders.get(SCHEMA_SNAPSHOT_SIGNATURE_HEADER);
  const userId = requestHeaders.get(SCHEMA_SNAPSHOT_USER_HEADER);
  const path = `/schemas/${id}`;

  if (
    !encoded ||
    !signature ||
    !userId ||
    !(await verifySchemaSnapshot(
      encoded,
      signature,
      userId,
      path,
      process.env.BACKEND_API_KEY ?? ""
    ))
  ) {
    throw new Error("Missing or invalid verified schema snapshot");
  }

  decodeSchemaSnapshot(encoded, id);

  // `?view=studio` opens the editor panel (formerly `/schema-chat`). It sits
  // behind the same verified snapshot as the overview, so a schema the viewer
  // cannot read fails here exactly as the overview would.
  const view = (await searchParams)?.[SCHEMA_STUDIO_VIEW_PARAM];
  if (view === SCHEMA_STUDIO_VIEW) {
    return (
      <Suspense fallback={<div className="flex-1" />}>
        <SchemaStudio />
      </Suspense>
    );
  }
  return <SchemaDetailLoader key={id} schemaId={id} />;
}
