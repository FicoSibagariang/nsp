import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import LoansTx from "./LoansTx";
import { DemoModeContext } from "../contexts/DemoModeContextDef";
import * as authModule from "../hooks/useAuth";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockPaymentsResponse = {
  data: [
    {
      id: "pay-1",
      loanId: "loan-1",
      memberId: "mem-1",
      borrowerName: "Ahmad Fauzi",
      type: "angsuran",
      amount: 550000,
      paymentDate: "2026-10-15",
      method: "Transfer",
      note: "Angsuran ke-1",
    },
  ],
  total: 1,
  page: 1,
  limit: 20,
};

describe("LoansTx Page", () => {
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

    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockReturnValue({
      data: mockPaymentsResponse,
      isLoading: false,
      error: null,
      refetch: () => {},
    } as never);
  });

  afterEach(() => {
    cleanup();
    authSpy?.mockRestore?.();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders loan transactions table and action buttons when Demo Mode is OFF", async () => {
    render(
      <DemoModeContext.Provider value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}>
        <LoansTx />
      </DemoModeContext.Provider>
    );

    expect(screen.getByText("Riwayat Transaksi Pinjaman")).toBeDefined();
    expect(await screen.findByText("Ahmad Fauzi")).toBeDefined();
    expect(screen.getByRole("button", { name: "Ekspor Potong Gaji (HRIS)" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Import Angsuran (CSV)" })).toBeDefined();
  });

  it("masks borrower name when Demo Mode is ACTIVE", () => {
    render(
      <DemoModeContext.Provider value={{ isDemoMode: true, toggleDemoMode: () => {}, setDemoMode: () => {} }}>
        <LoansTx />
      </DemoModeContext.Provider>
    );

    expect(screen.queryByText("Ahmad Fauzi")).toBeNull();
  });

  it("renders error state when query fails", () => {
    apiQuerySpy.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: "Gagal memuat mutasi pinjaman",
      refetch: () => {},
    } as never);

    render(<LoansTx />);
    expect(screen.getByText(/Gagal memuat mutasi pinjaman/)).toBeDefined();
  });
});
