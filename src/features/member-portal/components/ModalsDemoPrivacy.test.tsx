import { expect, test, describe, afterEach } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import { WithdrawSavingsModal } from "./WithdrawSavingsModal";
import { DepositConfirmModal } from "./DepositConfirmModal";
import { DemoModeContext } from "../../../contexts/DemoModeContextDef";

describe("Member Portal Modals - Demo Mode Privacy (#341)", () => {
  afterEach(() => {
    cleanup();
  });

  describe("WithdrawSavingsModal", () => {
    test("masks prefilled initial bank account and name when isDemoMode is true", () => {
      render(
        <DemoModeContext.Provider
          value={{ isDemoMode: true, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <WithdrawSavingsModal
            isOpen={true}
            onClose={() => {}}
            profile={null}
            portalToken="token-123"
            initialBank="Bank Mandiri"
            initialAccount="1234567890"
            initialName="Budi Santoso"
            onSuccess={() => {}}
          />
        </DemoModeContext.Provider>
      );

      const accountInput = screen.getByPlaceholderText("Contoh: 1234567890") as HTMLInputElement;
      const nameInput = screen.getByPlaceholderText("Nama lengkap sesuai buku tabungan") as HTMLInputElement;

      expect(accountInput.value).not.toBe("1234567890");
      expect(nameInput.value).not.toBe("Budi Santoso");
    });

    test("keeps real initial bank account and name when isDemoMode is false", () => {
      render(
        <DemoModeContext.Provider
          value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <WithdrawSavingsModal
            isOpen={true}
            onClose={() => {}}
            profile={null}
            portalToken="token-123"
            initialBank="Bank Mandiri"
            initialAccount="1234567890"
            initialName="Budi Santoso"
            onSuccess={() => {}}
          />
        </DemoModeContext.Provider>
      );

      const accountInput = screen.getByPlaceholderText("Contoh: 1234567890") as HTMLInputElement;
      const nameInput = screen.getByPlaceholderText("Nama lengkap sesuai buku tabungan") as HTMLInputElement;

      expect(accountInput.value).toBe("1234567890");
      expect(nameInput.value).toBe("Budi Santoso");
    });
  });

  describe("DepositConfirmModal", () => {
    test("masks prefilled initial sender name when isDemoMode is true", () => {
      render(
        <DemoModeContext.Provider
          value={{ isDemoMode: true, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <DepositConfirmModal
            isOpen={true}
            onClose={() => {}}
            profile={null}
            portalToken="token-123"
            initialSenderName="Budi Santoso"
            onSuccess={() => {}}
          />
        </DemoModeContext.Provider>
      );

      const senderNameInput = screen.getByPlaceholderText("Nama pengirim sesuai rekening") as HTMLInputElement;
      expect(senderNameInput.value).not.toBe("Budi Santoso");
    });

    test("keeps real initial sender name when isDemoMode is false", () => {
      render(
        <DemoModeContext.Provider
          value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <DepositConfirmModal
            isOpen={true}
            onClose={() => {}}
            profile={null}
            portalToken="token-123"
            initialSenderName="Budi Santoso"
            onSuccess={() => {}}
          />
        </DemoModeContext.Provider>
      );

      const senderNameInput = screen.getByPlaceholderText("Nama pengirim sesuai rekening") as HTMLInputElement;
      expect(senderNameInput.value).toBe("Budi Santoso");
    });
  });
});
