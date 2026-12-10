export const createResponse = (arg: string, isError: boolean = false) => {
  return {
    content: [
      {
        type: "text" as const,
        text: arg,
      },
    ],
    isError,
  };
};

const UNSAFE_PATH_CHARS = /[/\\?#%]/;

/**
 * Validates and encodes a value interpolated into an Admin API URL path.
 * `fetch()` resolves `.`/`..` segments (including `%2e` forms, and `\` as `/`),
 * so an unchecked value can retarget an authenticated request to another endpoint.
 * `allowReserved` is for free-form names (e.g. KV keys) whose reserved characters
 * are made inert by encoding; only bare dot segments are rejected for those.
 */
export function pathSegment(
  value: string,
  name = "id",
  { allowReserved = false }: { allowReserved?: boolean } = {}
): string {
  if (
    typeof value !== "string" ||
    value === "" ||
    value === "." ||
    value === ".." ||
    (!allowReserved && UNSAFE_PATH_CHARS.test(value))
  ) {
    throw new Error(
      allowReserved
        ? `Invalid ${name}: must not be empty, "." or "..".`
        : `Invalid ${name}: must be a single path segment and must not be empty, "." or "..", or contain "/", "\\", "?", "#" or "%".`
    );
  }
  return encodeURIComponent(value);
}

export const parseError = (e: unknown) => {
  if (e === null || e === undefined) {
    throw new TypeError("parseError expects a non-null value");
  }

  if (
    e &&
    typeof e === "object" &&
    "status" in e &&
    e.status &&
    typeof e.status === "object" &&
    "errorData" in e.status
  ) {
    return {
      name: "PubNubError",
      message: e.status?.errorData,
    };
  }

  if (e instanceof Error) {
    return {
      message: e.message,
      name: e.name,
    };
  }

  let message: string;

  if (typeof e === "object") {
    try {
      message = JSON.stringify(e);
    } catch {
      message = String(e);
    }
  } else {
    message = String(e);
  }

  return {
    message,
    name: "Unknown",
  };
};
