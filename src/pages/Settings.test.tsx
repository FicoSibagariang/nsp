import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import Settings from "./Settings";
import * as authModule from "../hooks/useAuth";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockSettings = {
  koperasiName: "Koperasi Sejahtera Bersama",
  alamat: "Jl. Merdeka No. 1",
  telepon: "08123456789",
  email: "info@koperasi.id",
  bungaPinjaman: "12",
  bungaSimpanan: "4",
  denda: "1",
  earlySettlementPenaltyPct: "2",
  viewReports: true,
  viewMemberShu: true,
  selfRegister: false,
  ssoAutoRegister: false,
  waNotificationEnabled: false,
};

describe("Settings Page", () => {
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
      if (url.includes("/api/auth/totp/status")) {
        return { data: { twoFactorEnabled: false }, isLoading: false, error: null, refetch: () => {} } as never;
      }
      return { data: mockSettings, isLoading: false, error: null, refetch: () => {} } as never;
    });
  });

  afterEach(() => {
    cleanup();
    authSpy?.mockRestore?.();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders Settings heading and cooperative configuration sections", () => {
    render(<Settings />);
    expect(screen.getByText("Konfigurasi Koperasi")).toBeDefined();
    expect(screen.getAllByText("Profil Koperasi").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Simpan Hak Akses" })).toBeDefined();
  });

  it("renders error state when settings query fails", () => {
    apiQuerySpy.mockImplementation((url: string) => {
      if (url.includes("/api/auth/totp/status")) {
        return { data: { twoFactorEnabled: false }, isLoading: false, error: null, refetch: () => {} } as never;
      }
      return { data: undefined, isLoading: false, error: "Gagal memuat pengaturan", refetch: () => {} } as never;
    });

    render(<Settings />);
    expect(screen.getByText(/Gagal memuat pengaturan/)).toBeDefined();
  });
});
