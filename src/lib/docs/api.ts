import type { z } from "zod";
import { createLogger } from "../logger";
import {
  dataSyncGuidance,
  GetBestPracticesSchema,
  GetChatSdkDocumentationSchemaRefined,
  GetGeneralMigrationGuideSchemaRefined,
  GetSdkDocumentationSchemaRefined,
  GetSdkMigrationGuideSchemaRefined,
  HowToSchema,
  sdkLanguageToFeatures,
} from "./schemas";
import type {
  DocumentationApiResponse,
  GetBestPracticesSchemaType,
  GetChatSdkDocumentationSchemaType,
  GetGeneralMigrationGuideSchemaType,
  GetSdkDocumentationSchemaType,
  GetSdkMigrationGuideSchemaType,
  HowToSchemaType,
} from "./types";

const log = createLogger("docs:api");

const baseUrl = process.env.SDK_DOCS_API_URL ?? "https://docs.pubnubtools.com/api/v1";

type MakeDocsRequestProps<T> = {
  path: string;
  schema: z.ZodSchema<T>;
  args: T;
  options?: RequestInit;
};

async function makeDocsRequest<T>({
  path,
  schema,
  args,
  options = {},
}: MakeDocsRequestProps<T>): Promise<DocumentationApiResponse> {
  const { success: isValid, error } = schema.safeParse(args);
  if (!isValid) {
    const errors = error?.issues.map(e => e.message).join(", ");
    log.warn({ errors, path }, "Documentation request validation failed");
    throw new Error(errors);
  }

  log.debug({ path }, "Documentation API request");

  const response = await fetch(baseUrl + path, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });

  if (!response.ok) {
    log.error({ status: response.status, path }, "Documentation API request failed");
    throw new Error(`Failed to fetch SDK documentation: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as DocumentationApiResponse;
}

const pythonEcosystemHints: Partial<Record<GetSdkDocumentationSchemaType["language"], string>> = {
  "python-sync":
    "IMPORTANT: This is the SYNCHRONOUS Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!",
  "python-asyncio":
    "IMPORTANT: This is the ASYNCHRONOUS (asyncio) Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!",
};

const sdkLanguageApiAliases: Partial<Record<GetSdkDocumentationSchemaType["language"], string>> = {
  "python-sync": "python",
  "python-asyncio": "asyncio",
};

function withDataSyncHint({ hint, ...docs }: DocumentationApiResponse) {
  return { hint: [dataSyncGuidance, hint].filter(Boolean).join("\n"), ...docs };
}

function selectDataSyncSection(docs: DocumentationApiResponse, section: string) {
  const headings: { title: string; start: number }[] = [];
  let fence: string | undefined;
  for (const match of docs.content.matchAll(/^ {0,3}(`{3,}|~{3,}|##[ \t]+)(.*)$/gm)) {
    const [, marker, text] = match;
    if (fence) {
      if (marker?.startsWith(fence) && !text?.trim()) fence = undefined;
    } else if (marker?.startsWith("##")) {
      if (text?.trim()) headings.push({ title: text.trim(), start: match.index });
    } else {
      fence = marker;
    }
  }

  const first = headings[0];
  if (!first) {
    throw new Error("No DataSync sections found. Omit section to read the full document.");
  }
  const name = section.trim().toLowerCase();
  if (name === "index") {
    return {
      ...docs,
      content: docs.content.slice(0, first.start).trimEnd(),
      sections: headings.map(heading => heading.title),
    };
  }

  const index = headings.findIndex(heading => heading.title.toLowerCase() === name);
  const heading = headings[index];
  if (!heading) {
    throw new Error('Unknown DataSync section. Use section "index" to list available headings.');
  }
  const content = docs.content.slice(heading.start, headings[index + 1]?.start).trimEnd();
  return { ...docs, content };
}

export async function getSdkDocumentation(
  language: GetSdkDocumentationSchemaType["language"],
  feature: GetSdkDocumentationSchemaType["feature"],
  section?: string
) {
  const apiLanguage = sdkLanguageApiAliases[language] ?? language;
  const path = `/sdk?feature=${feature}&language=${apiLanguage}`;

  const response = await makeDocsRequest<GetSdkDocumentationSchemaType>({
    path,
    schema: GetSdkDocumentationSchemaRefined,
    args: {
      language,
      feature,
      section,
    },
  });

  if (section !== undefined) return selectDataSyncSection(response, section);

  const features: readonly string[] = sdkLanguageToFeatures[language];
  if (feature.startsWith("appcontext-") && features.includes("data-sync")) {
    return withDataSyncHint(response);
  }

  const hint = pythonEcosystemHints[language];
  if (hint) {
    return { ...response, hint };
  }

  return response;
}

export async function getChatSdkDocumentation(
  language: GetChatSdkDocumentationSchemaType["language"],
  feature: GetChatSdkDocumentationSchemaType["feature"]
) {
  const path = `/chat-sdk?feature=${feature}&language=${language}`;

  return await makeDocsRequest<GetChatSdkDocumentationSchemaType>({
    path,
    schema: GetChatSdkDocumentationSchemaRefined,
    args: {
      language,
      feature,
    },
  });
}

export async function getHowTo(slug: HowToSchemaType["slug"]) {
  const path = `/how-to?slug=${slug}`;

  return await makeDocsRequest<HowToSchemaType>({
    path,
    schema: HowToSchema,
    args: {
      slug,
    },
  });
}

export async function getBestPractices() {
  const path = "/best-practice";

  const docs = await makeDocsRequest<GetBestPracticesSchemaType>({
    path,
    schema: GetBestPracticesSchema,
    args: {},
  });
  return docs.content.includes("App Context") && !docs.content.includes("DataSync")
    ? withDataSyncHint(docs)
    : docs;
}

export async function getSdkMigrationGuide(
  language: GetSdkMigrationGuideSchemaType["language"],
  version: GetSdkMigrationGuideSchemaType["version"]
) {
  const path = `/migration-guide?language=${language}&version=${version}`;

  return await makeDocsRequest<GetSdkMigrationGuideSchemaType>({
    path,
    schema: GetSdkMigrationGuideSchemaRefined,
    args: { language, version },
  });
}

export async function getGeneralMigrationGuide(slug: GetGeneralMigrationGuideSchemaType["slug"]) {
  const path = `/general-migration-guide?slug=${slug}`;

  return await makeDocsRequest<GetGeneralMigrationGuideSchemaType>({
    path,
    schema: GetGeneralMigrationGuideSchemaRefined,
    args: { slug },
  });
}
