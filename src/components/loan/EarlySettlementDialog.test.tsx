import { describe, it, expect, mock, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { EarlySettlementDialog } from "./EarlySettlementDialog";
import * as apiQueryModule from "../../hooks/useApiQuery";
import * as apiModule from "../../services/api";

const mockQuote = {
  settlementDate: "2026-11-05",
  remainingPrincipal: 5000000,
  payableInterest: 75000,
  lateFeeAmount: 25000,
  penaltyPercent: 2,
  penaltyAmount: 100000,
  waivedInterestAmount: 225000,
  totalPayoffAmount: 5200000,
  schedulesCount: 6,
  overdueInstallmentsCount: 1,
  futureInstallmentsCount: 4,
  details: [],
};

describe("EarlySettlementDialog Component", () => {
  let apiQuerySpy: any;
  let apiPostSpy: any;

  beforeEach(() => {
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockImplementation((url: string) => {
      if (url === "/api/loans/payment-sources") {
        return {
          data: [
            { id: "acc-bank", code: "11102", name: "Bank Mandiri", type: "Asset" },
          ],
          isLoading: false,
        } as any;
      }
      if (url.includes("/early-settlement-quote")) {
        return {
          data: mockQuote,
          isLoading: false,
          error: null,
          refetch: mock(() => {}),
        } as any;
      }
      return { data: null, isLoading: false } as any;
    });

    apiPostSpy = spyOn(apiModule.api, "post").mockImplementation(async () => {
      return { success: true } as any;
    });
  });

  afterEach(() => {
    cleanup();
    apiQuerySpy?.mockRestore?.();
    apiPostSpy?.mockRestore?.();
  });

  it("renders calculation breakdown and triggers early settlement submission", async () => {
    const onCloseMock = mock(() => {});
    const onSuccessMock = mock(() => {});

    render(
      <EarlySettlementDialog
        loanId="loan-123"
        onClose={onCloseMock}
        onSuccess={onSuccessMock}
      />
    );

    // Title and description
    expect(screen.getByText("Pelunasan Pinjaman Dipercepat")).toBeTruthy();
    expect(screen.getByText(/Pelunasan sisa pokok sekaligus/)).toBeTruthy();

    // Check financial breakdown
    expect(screen.getByText("Rp 5.000.000")).toBeTruthy(); // Sisa pokok
    expect(screen.getByText("Rp 75.000")).toBeTruthy(); // Bunga berjalan
    expect(screen.getByText("Rp 25.000")).toBeTruthy(); // Denda
    expect(screen.getByText("Rp 100.000")).toBeTruthy(); // Penalti
    expect(screen.getByText("- Rp 225.000")).toBeTruthy(); // Waived interest
    expect(screen.getByText("Rp 5.200.000")).toBeTruthy(); // Total Payoff

    // Submit early settlement
    const confirmBtn = screen.getByRole("button", { name: "Konfirmasi Pelunasan Dipercepat" });
    expect(confirmBtn).toBeTruthy();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledTimes(1);
    });

    const [postUrl, postPayload] = (apiPostSpy.mock.calls as any)[0];
    expect(postUrl).toBe("/api/v1/loans/loan-123/early-settlement");
    expect(postPayload.method).toBe("Transfer Bank");
    expect(postPayload.accountId).toBe("acc-bank");
    expect(postPayload.paymentSourceAccountId).toBe("acc-bank");
    expect(postPayload.waiveCurrentInterest).toBe(false);
    expect(onSuccessMock).toHaveBeenCalledTimes(1);
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });

  it("toggles waiveCurrentInterest, refreshes quote URL, and submits flag (Issue #371)", async () => {
    render(
      <EarlySettlementDialog
        loanId="loan-123"
        onClose={mock(() => {})}
        onSuccess={mock(() => {})}
      />
    );

    const checkbox = screen.getByRole("checkbox", {
      name: /Bebaskan bunga periode berjalan/i,
    });
    fireEvent.click(checkbox);

    await waitFor(() => {
      const queriedUrls = (apiQuerySpy.mock.calls as any[]).map((c) => c[0]);
      expect(
        queriedUrls.some((u: string) => u.includes("/early-settlement-quote") && u.includes("waiveCurrentInterest=true"))
      ).toBe(true);
    });

    const confirmBtn = screen.getByRole("button", { name: "Konfirmasi Pelunasan Dipercepat" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(apiPostSpy).toHaveBeenCalledTimes(1);
    });

    const [, postPayload] = (apiPostSpy.mock.calls as any)[0];
    expect(postPayload.waiveCurrentInterest).toBe(true);
  });

  it("unwraps { success, data } envelope from real useApiQuery + api.get response", async () => {
    apiQuerySpy.mockRestore();
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (input: any) => {
      const url = String(input);
      if (url.includes("/payment-sources")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "acc-bank", code: "11102", name: "Bank Mandiri", type: "Asset" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ success: true, data: mockQuote }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as any);

    try {
      render(
        <EarlySettlementDialog
          loanId="loan-123"
          onClose={mock(() => {})}
          onSuccess={mock(() => {})}
        />
      );

      await waitFor(() => {
        expect(screen.getByText("Rp 5.200.000")).toBeTruthy();
      });

      const confirmBtn = screen.getByRole("button", { name: "Konfirmasi Pelunasan Dipercepat" });
      expect(confirmBtn.hasAttribute("disabled")).toBe(false);
      expect(screen.getByText("Rekening Penerimaan (Kas / Bank)")).toBeTruthy();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
