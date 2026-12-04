import { expect, test, describe, afterEach } from "bun:test";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SavingsTab } from "./SavingsTab";
import { DemoModeContext } from "../../../contexts/DemoModeContextDef";
import type { MemberProfile, SavingsWithdrawal, SavingsDeposit } from "../types";

describe("SavingsTab Component - Demo Mode Privacy (#341)", () => {
  afterEach(() => {
    cleanup();
  });

  const dummyProfile: MemberProfile = {
    id: "mem-001",
    name: "Budi Santoso",
    email: "budi@example.com",
    simpananSukarela: 1500000,
  };

  const dummyWithdrawals: SavingsWithdrawal[] = [
    {
      id: "w-1",
      createdAt: "2026-11-10T10:00:00Z",
      amount: 500000,
      destinationBank: "Bank Mandiri",
      destinationAccount: "9876543210",
      destinationName: "Budi Santoso",
      status: "Menunggu",
    },
  ];

  const dummyDeposits: SavingsDeposit[] = [
    {
      id: "d-1",
      transferDate: "2026-11-05",
      savingsType: "sukarela",
      amount: 250000,
      senderBank: "BCA",
      senderAccount: "1122334455",
      senderName: "Budi Santoso",
      status: "Diverifikasi",
    },
  ];

  test("masks bank account numbers and account holder names when isDemoMode is true", () => {
    render(
      <DemoModeContext.Provider
        value={{ isDemoMode: true, toggleDemoMode: () => {}, setDemoMode: () => {} }}
      >
        <SavingsTab
          profile={dummyProfile}
          transactions={[]}
          savingsWithdrawals={dummyWithdrawals}
          savingsDeposits={dummyDeposits}
          onOpenWithdrawForm={() => {}}
        />
      </DemoModeContext.Provider>
    );

    // Real account numbers and names should not be displayed
    expect(screen.queryByText(/9876543210/)).toBeNull();
    expect(screen.queryByText(/1122334455/)).toBeNull();

    // Verify masked elements exist
    expect(screen.getByText(/Bank Mandiri -/i)).toBeDefined();
    expect(screen.getByText(/BCA \(/i)).toBeDefined();
  });

  test("displays real bank account numbers and account holder names when isDemoMode is false", () => {
    render(
      <DemoModeContext.Provider
        value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
      >
        <SavingsTab
          profile={dummyProfile}
          transactions={[]}
          savingsWithdrawals={dummyWithdrawals}
          savingsDeposits={dummyDeposits}
          onOpenWithdrawForm={() => {}}
        />
      </DemoModeContext.Provider>
    );

    expect(screen.getByText("Bank Mandiri - 9876543210")).toBeDefined();
    expect(screen.getAllByText("a.n. Budi Santoso").length).toBe(2);
    expect(screen.getByText("BCA (1122334455)")).toBeDefined();
  });

  test("shows Ubah and Batalkan actions only for Menunggu deposits and opens cancel dialog (#391)", () => {
    const deposits: SavingsDeposit[] = [
      {
        id: "d-pending",
        transferDate: "2026-12-01",
        savingsType: "wajib",
        amount: 100000,
        status: "Menunggu",
      },
      {
        id: "d-canceled",
        transferDate: "2026-11-30",
        savingsType: "sukarela",
        amount: 50000,
        status: "Dibatalkan",
      },
    ];

    render(
      <DemoModeContext.Provider
        value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
      >
        <SavingsTab
          profile={dummyProfile}
          transactions={[]}
          savingsWithdrawals={[]}
          savingsDeposits={deposits}
          portalToken="test-token"
          onOpenWithdrawForm={() => {}}
        />
      </DemoModeContext.Provider>
    );

    expect(screen.getByText("Dibatalkan oleh anggota")).toBeDefined();

    const ubahBtns = screen.getAllByRole("button", { name: "Ubah" });
    const batalBtns = screen.getAllByRole("button", { name: "Batalkan" });
    expect(ubahBtns.length).toBe(1);
    expect(batalBtns.length).toBe(1);

    // Click Batalkan opens ConfirmDialog
    fireEvent.click(batalBtns[0]);
    expect(screen.getByText("Batalkan Konfirmasi Setoran?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));

    // Click Ubah opens DepositConfirmModal in edit mode with savings descriptions
    fireEvent.click(ubahBtns[0]);
    expect(screen.getByText("Ubah Konfirmasi Setoran Simpanan")).toBeDefined();
    expect(screen.getByText(/setoran awal wajib 1x/i)).toBeDefined();
  });
});
