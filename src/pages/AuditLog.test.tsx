import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import AuditLog from "./AuditLog";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockLogs = [
  {
    id: "log-1",
    actor: "admin@koperasi.id",
    action: "approve_loan",
    entity: "loans",
    entity_id: "loan-12345678-abcd",
    before: { status: "Menunggu" },
    after: { status: "Disetujui" },
    ip: "127.0.0.1",
    created_at: "2026-10-15T10:00:00.000Z",
  },
];

describe("AuditLog Page", () => {
  let apiQuerySpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    cleanup();
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockImplementation((url: string) => {
      if (url.includes("/api/audit-logs/actions")) {
        return { data: [{ action: "approve_loan", count: 1 }], isLoading: false, error: null, refetch: () => {} } as never;
      }
      return { data: mockLogs, isLoading: false, error: null, refetch: () => {} } as never;
    });
  });

  afterEach(() => {
    cleanup();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders audit log heading and entries", () => {
    render(<AuditLog />);
    expect(screen.getByText("Log Audit")).toBeDefined();
    expect(screen.getAllByText("admin@koperasi.id").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Setujui Pinjaman").length).toBeGreaterThan(0);
  });

  it("renders error state when query fails", () => {
    apiQuerySpy.mockImplementation(() => ({
      data: undefined,
      isLoading: false,
      error: "Gagal memuat log audit",
      refetch: () => {},
    }) as never);

    render(<AuditLog />);
    expect(screen.getByText(/Gagal memuat log audit/)).toBeDefined();
  });
});
