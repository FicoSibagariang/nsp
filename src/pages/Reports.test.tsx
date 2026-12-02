import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import Reports from "./Reports";
import { DemoModeContext } from "../contexts/DemoModeContextDef";
import * as authModule from "../hooks/useAuth";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockSummary = {
  totalMembers: 42,
  activeMembers: 40,
  totalSavings: 120000000,
  totalLoanPortfolio: 80000000,
  totalActiveLoans: 15,
  totalInterestCollected: 6000000,
  monthlyInterest: [],
};

describe("Reports Page", () => {
  let authSpy: ReturnType<typeof spyOn>;
  let apiQuerySpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    cleanup();
    authSpy = spyOn(authModule, "useAuth").mockReturnValue({
      isAuthenticated: true,
      role: "superadmin",
      isAdmin: true,
      isSuperAdmin: true,
      hasPermission: () => true,
    } as never);

    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockImplementation((url: string) => {
      if (url.includes("/api/reports/summary")) {
        return { data: mockSummary, isLoading: false, error: null, refetch: () => {} } as never;
      }
      if (url.includes("/api/reports/ar")) {
        return {
          data: [{ id: "loan-1", name: "Hendra Wijaya", amount: 5000000, paid: 1000000, remaining: 4000000, status: "Disetujui" }],
          isLoading: false,
          error: null,
          refetch: () => {},
        } as never;
      }
      return { data: undefined, isLoading: false, error: null, refetch: () => {} } as never;
    });
  });

  afterEach(() => {
    cleanup();
    authSpy?.mockRestore?.();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders Reports heading and export controls when permitted", () => {
    render(
      <DemoModeContext.Provider value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}>
        <Reports />
      </DemoModeContext.Provider>
    );

    expect(screen.getByText("Laporan Koperasi")).toBeDefined();
    expect(screen.getByRole("button", { name: "🖨️ Cetak Laporan" })).toBeDefined();
  });

  it("renders error state when summary query fails", () => {
    apiQuerySpy.mockImplementation((url: string) => {
      if (url.includes("/api/reports/summary")) {
        return { data: undefined, isLoading: false, error: "Gagal memuat laporan", refetch: () => {} } as never;
      }
      return { data: undefined, isLoading: false, error: null, refetch: () => {} } as never;
    });

    render(<Reports />);
    expect(screen.getByText(/Gagal memuat laporan/)).toBeDefined();
  });
});
