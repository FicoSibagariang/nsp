import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class ServiceError extends HTTPException {
  readonly status: ContentfulStatusCode;

  constructor(message: string, status = 400) {
    const validStatus = (status || 400) as ContentfulStatusCode;
    super(validStatus, { message });
    this.name = "ServiceError";
    this.status = validStatus;
  }

  get statusCode(): number {
    return this.status;
  }
}

export function isForeignKeyError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("FOREIGN KEY constraint failed") || message.includes("foreign key");
}

export function getErrorMessage(err: unknown, fallback = "Terjadi kesalahan"): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

export function getErrorStatus(
  err: unknown,
  fallback: ContentfulStatusCode = 400
): ContentfulStatusCode {
  if (err instanceof ServiceError) return err.status;
  if (typeof err === "object" && err !== null && "statusCode" in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    if (typeof code === "number" && code >= 200 && code <= 599) {
      return code as ContentfulStatusCode;
    }
  }
  return fallback;
}