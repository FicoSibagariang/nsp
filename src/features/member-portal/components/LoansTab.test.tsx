import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { LoansTab } from "./LoansTab";
import type { PortalLoan } from "../types";

const activeLoan: PortalLoan = {
  id: "loan-active-1",
  purpose: "Modal Usaha",
  amount: 10000000,
  status: "Disetujui",
  createdAt: "2026-01-01T00:00:00.000Z",
  totalAmount: 11000000,
  monthlyPayment: 1100000,
};

const earlySettledLoan: PortalLoan = {
  id: "loan-settled-1",
  purpose: "Renovasi Rumah",
  amount: 5000000,
  status: "Lunas",
  createdAt: "2026-01-01T00:00:00.000Z",
  totalAmount: 5500000,
  earlySettledAt: "2026-06-15T10:00:00.000Z",
  waivedInterestAmount: 250000,
  earlySettlementPenalty: 50000,
};

describe("LoansTab Component", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mock(async (url: any) => {
      if (String(url).includes("/early-settlement-quote")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              settlementDate: "2026-11-05",
              remainingPrincipal: 5000000,
              payableInterest: 50000,
              lateFeeAmount: 0,
              penaltyPercent: 0,
              penaltyAmount: 0,
              waivedInterestAmount: 200000,
              totalPayoffAmount: 5050000,
            },
          }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
  });

  it("renders early settlement simulation card for active approved loan", async () => {
    render(
      <LoansTab
        loans={[activeLoan]}
        selectedLoan={activeLoan}
        setSelectedLoan={() => {}}
        schedule={[]}
        scheduleLoading={false}
        payments={[]}
        paymentsLoading={false}
        loadSchedule={() => {}}
        setSchedule={() => {}}
        portalToken="test-token"
      />
    );

    expect(screen.getByText("Simulasi Pelunasan Dipercepat")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText("Total Estimasi Pelunasan")).toBeTruthy();
    });

    expect(screen.getByText("Rp 5.050.000")).toBeTruthy();
    expect(screen.getByText("- Rp 200.000")).toBeTruthy();
  });

  it("renders early settled notice when loan has earlySettledAt", () => {
    render(
      <LoansTab
        loans={[earlySettledLoan]}
        selectedLoan={earlySettledLoan}
        setSelectedLoan={() => {}}
        schedule={[]}
        scheduleLoading={false}
        payments={[]}
        paymentsLoading={false}
        loadSchedule={() => {}}
        setSchedule={() => {}}
        portalToken="test-token"
      />
    );

    expect(screen.getByText("Pinjaman Telah Dilunasi Dipercepat")).toBeTruthy();
    expect(screen.getByText("Bunga Dihapuskan")).toBeTruthy();
    expect(screen.getByText("Rp 250.000")).toBeTruthy();
    expect(screen.queryByText("Simulasi Pelunasan Dipercepat")).toBeNull();
  });
});
