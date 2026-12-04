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

  it("locks submit button and displays pending banner when Menunggu request exists", async () => {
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
      if (String(url).includes("/early-settlement-requests")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: [
              {
                id: "esr-1",
                loanId: activeLoan.id,
                memberId: "mem-1",
                transferDate: "2026-11-05",
                quotedAmount: 5050000,
                status: "Menunggu",
              },
            ],
          }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;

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

    await waitFor(() => {
      expect(
        screen.getByText(/Pengajuan Pelunasan Dipercepat Menunggu Verifikasi Bendahara/)
      ).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "Ajukan Pelunasan Dipercepat" })).toBeNull();
  });

  it("shows rejection reason and allows re-submit when latest request was Ditolak", async () => {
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
      if (String(url).includes("/early-settlement-requests")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: [
              {
                id: "esr-2",
                loanId: activeLoan.id,
                memberId: "mem-1",
                transferDate: "2026-11-05",
                quotedAmount: 5050000,
                status: "Ditolak",
                rejectionReason: "Bukti transfer buram",
              },
            ],
          }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    }) as any;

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

    await waitFor(() => {
      expect(screen.getByText(/Bukti transfer buram/)).toBeTruthy();
    });
    expect(
      screen.getByRole("button", { name: "Ajukan Ulang Pelunasan Dipercepat" })
    ).toBeTruthy();
  });

  it("displays informative pre-approval message for Menunggu Pencairan loans (#393)", () => {
    const preApprovedLoan: PortalLoan = {
      id: "loan-pre-1",
      purpose: "Renovasi Rumah",
      amount: 4000000,
      status: "Menunggu Pencairan",
      createdAt: "2026-12-01T00:00:00.000Z",
      approvalNotes: "Menunggu tanda tangan kontrak",
    };

    render(
      <LoansTab
        loans={[preApprovedLoan]}
        selectedLoan={null}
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

    expect(screen.getByText("Menunggu Pencairan")).toBeTruthy();
    expect(
      screen.getByText(/Pengajuan pinjaman Anda telah disetujui dan sedang dalam proses tanda tangan dokumen/i)
    ).toBeTruthy();
    expect(screen.getByText(/Catatan: Menunggu tanda tangan kontrak/)).toBeTruthy();
  });
});
