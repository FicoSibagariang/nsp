import { describe, it, expect, mock, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import {
  ApproveEarlySettlementRequestDialogContent,
  RejectEarlySettlementRequestDialogContent,
} from "./VerifyEarlySettlementRequestDialog";
import * as apiQueryModule from "../../hooks/useApiQuery";
import type { EarlySettlementRequestRow } from "@shared/types";

const sampleRequest: EarlySettlementRequestRow = {
  id: "esr-123",
  loanId: "loan-456",
  memberId: "mem-789",
  memberName: "Budi Santoso",
  loanPurpose: "Modal Usaha",
  transferDate: "2026-11-05",
  quotedAmount: 5200000,
  remainingPrincipal: 5000000,
  payableInterest: 100000,
  lateFeeAmount: 0,
  penaltyAmount: 100000,
  waivedInterestAmount: 250000,
  senderBank: "BCA",
  senderAccount: "1234567890",
  senderName: "Budi Santoso",
  proofUrl: "/uploads/savings/proof.png",
  proofName: "proof.png",
  status: "Menunggu",
  createdAt: "2026-11-05T08:00:00.000Z",
};

describe("VerifyEarlySettlementRequestDialog Components", () => {
  let apiQuerySpy: any;

  beforeEach(() => {
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockImplementation((url: string) => {
      if (url === "/api/loans/payment-sources") {
        return {
          data: {
            success: true,
            data: [{ id: "acc-mandiri", code: "11102", name: "Bank Mandiri", type: "Asset" }],
          },
          isLoading: false,
        } as any;
      }
      if (url.includes("/early-settlement-quote")) {
        return {
          data: {
            success: true,
            data: {
              settlementDate: "2026-11-05",
              remainingPrincipal: 5000000,
              payableInterest: 100000,
              lateFeeAmount: 0,
              penaltyPercent: 2,
              penaltyAmount: 100000,
              waivedInterestAmount: 250000,
              totalPayoffAmount: 5200000,
            },
          },
          isLoading: false,
        } as any;
      }
      return { data: null, isLoading: false } as any;
    });
  });

  afterEach(() => {
    cleanup();
    apiQuerySpy?.mockRestore?.();
  });

  it("ApproveEarlySettlementRequestDialogContent renders quote comparison and submits", async () => {
    const onClose = mock(() => {});
    const onConfirm = mock(async () => {});

    render(
      <ApproveEarlySettlementRequestDialogContent
        request={sampleRequest}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText("Verifikasi Pelunasan Dipercepat")).toBeTruthy();
    expect(screen.getByText("Budi Santoso")).toBeTruthy();
    expect(screen.getAllByText("Rp 5.200.000").length).toBeGreaterThanOrEqual(2);

    const submitBtn = screen.getByRole("button", { name: "Setujui & Bukukan" });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    const payload = (onConfirm.mock.calls as any)[0][0];
    expect(payload.paymentTargetAccountId).toBe("acc-mandiri");
    expect(payload.paymentDate).toBe("2026-11-05");
    expect(payload.waiveCurrentInterest).toBe(false);
  });

  it("ApproveEarlySettlementRequestDialogContent toggles waiveCurrentInterest and submits flag with notes (Issue #371)", async () => {
    const onClose = mock(() => {});
    const onConfirm = mock(async () => {});

    render(
      <ApproveEarlySettlementRequestDialogContent
        request={sampleRequest}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    const checkbox = screen.getByRole("checkbox", {
      name: /Bebaskan bunga periode berjalan/i,
    });
    fireEvent.click(checkbox);

    const notesInput = screen.getByLabelText(/Catatan Admin/i) as HTMLInputElement;
    fireEvent.change(notesInput, { target: { value: "Toleransi telat 1 hari" } });

    await waitFor(() => {
      const queriedUrls = (apiQuerySpy.mock.calls as any[]).map((c) => c[0]);
      expect(
        queriedUrls.some((u: string) => u.includes("/early-settlement-quote") && u.includes("waiveCurrentInterest=true"))
      ).toBe(true);
    });

    const submitBtn = screen.getByRole("button", { name: "Setujui & Bukukan" });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    const payload = (onConfirm.mock.calls as any)[0][0];
    expect(payload.waiveCurrentInterest).toBe(true);
    expect(payload.notes).toBe("Toleransi telat 1 hari");
  });

  it("RejectEarlySettlementRequestDialogContent requires reason and submits", async () => {
    const onClose = mock(() => {});
    const onConfirm = mock(async () => {});

    render(
      <RejectEarlySettlementRequestDialogContent
        request={sampleRequest}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    const rejectBtn = screen.getByRole("button", { name: "Tolak Pengajuan" });
    expect(rejectBtn.hasAttribute("disabled")).toBe(true);

    const reasonInput = screen.getByLabelText(/Alasan Penolakan/) as HTMLInputElement;
    fireEvent.change(reasonInput, { target: { value: "Nominal kurang" } });

    expect(rejectBtn.hasAttribute("disabled")).toBe(false);
    fireEvent.click(rejectBtn);

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    expect((onConfirm.mock.calls as any)[0][0]).toBe("Nominal kurang");
  });
});
