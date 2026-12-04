import { expect, test, describe, afterEach, spyOn } from "bun:test";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { ApproveSavingsDepositDialogContent } from "./ApproveSavingsDepositDialog";
import { DemoModeContext } from "../contexts/DemoModeContextDef";
import { api } from "../services/api";
import type { SavingsDepositRow } from "@shared/types";

describe("ApproveSavingsDepositDialogContent (#391)", () => {
  afterEach(() => {
    cleanup();
  });

  const sampleDeposit: SavingsDepositRow = {
    id: "sd-test-1",
    memberId: "mem-1",
    memberName: "Budi Santoso",
    savingsType: "wajib",
    amount: 250000,
    transferDate: "2026-12-01",
    senderBank: "Bank Mandiri",
    senderAccount: "1234567890",
    senderName: "Budi Santoso",
    status: "Menunggu",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
  };

  test("unwraps payment sources from api.get and submits corrected savingsType", async () => {
    const getSpy = spyOn(api, "get").mockResolvedValue([
      { id: "acc-mandiri", code: "11102", name: "Bank Mandiri", type: "ASSET" },
      { id: "acc-kas", code: "11101", name: "Kas Kecil", type: "ASSET" },
    ]);

    let submittedPayload: { paymentTargetAccountId?: string; savingsType?: string } | null = null;
    const onConfirm = async (payload: { paymentTargetAccountId?: string; savingsType?: "pokok" | "wajib" | "sukarela" }) => {
      submittedPayload = payload;
    };

    try {
      render(
        <DemoModeContext.Provider
          value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <ApproveSavingsDepositDialogContent
            deposit={sampleDeposit}
            onClose={() => {}}
            onConfirm={onConfirm}
          />
        </DemoModeContext.Provider>
      );

      await waitFor(() => {
        expect(getSpy).toHaveBeenCalledWith("/api/savings/payment-sources");
      });

      // Change savingsType selector from 'wajib' to 'sukarela'
      const typeTrigger = screen.getByRole("combobox", { name: /Jenis Simpanan/i });
      fireEvent.click(typeTrigger);
      const sukarelaOption = await screen.findByRole("option", { name: "Simpanan Sukarela" });
      fireEvent.click(sukarelaOption);

      expect(screen.getByText(/Jenis simpanan akan dikoreksi dari Simpanan Wajib menjadi Simpanan Sukarela/i)).toBeDefined();

      const submitBtn = screen.getByRole("button", { name: "Verifikasi & Bukukan" });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(submittedPayload).toEqual({
          paymentTargetAccountId: "acc-mandiri",
          savingsType: "sukarela",
        });
      });
    } finally {
      getSpy.mockRestore();
    }
  });
});
