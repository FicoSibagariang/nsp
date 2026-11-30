import { expect, test, describe, afterEach, spyOn } from "bun:test";
import { render, cleanup, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Members from "./Members";
import { AuthContext } from "../contexts/AuthContextDef";
import { DemoModeContext } from "../contexts/DemoModeContextDef";
import * as apiModule from "../services/api";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockAuth = {
  isAuthenticated: true,
  isChecking: false,
  role: "admin",
  isAdmin: true,
  isSuperAdmin: false,
  hasPermission: () => true,
  login: async () => {},
  loginWithGoogle: async () => {},
  confirmLogin: () => {},
  logout: async () => {},
};

function renderMembersWithDemo(isDemoMode: boolean) {
  return render(
    <AuthContext.Provider value={mockAuth}>
      <DemoModeContext.Provider
        value={{ isDemoMode, toggleDemoMode: () => {}, setDemoMode: () => {} }}
      >
        <MemoryRouter>
          <Members />
        </MemoryRouter>
      </DemoModeContext.Provider>
    </AuthContext.Provider>
  );
}

describe("Members Component - Demo Mode Impersonate (#341)", () => {
  let postSpy: any;
  let apiQuerySpy: any;

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    postSpy?.mockRestore?.();
    apiQuerySpy?.mockRestore?.();
  });

  const dummyMembersResponse = {
    data: [
      {
        id: "mem-1",
        name: "Budi Santoso",
        email: "budi@example.com",
        role: "Anggota",
        status: "Aktif",
        memberId: "AG-001",
        simpananPokok: 100000,
        simpananWajib: 200000,
        simpananSukarela: 300000,
      },
    ],
    page: 1,
    limit: 10,
    total: 1,
  };

  test("masks member name in sessionStorage when impersonate is clicked in demo mode", async () => {
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockReturnValue({
      data: dummyMembersResponse,
      isLoading: false,
      error: null,
      refetch: () => {},
    } as any);

    postSpy = spyOn(apiModule.api, "post").mockResolvedValue({
      token: "preview-token-123",
      memberId: "mem-1",
      memberName: "Budi Santoso",
      expiresIn: 900,
    } as any);

    await act(async () => {
      renderMembersWithDemo(true);
    });

    const previewBtn = screen.getByRole("button", { name: "Lihat portal anggota" });
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(postSpy).toHaveBeenCalled();
    const storedName = sessionStorage.getItem("memberPreviewName");
    expect(storedName).toBeDefined();
    expect(storedName).not.toBe("Budi Santoso");
  });

  test("stores real member name in sessionStorage when impersonate is clicked without demo mode", async () => {
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockReturnValue({
      data: dummyMembersResponse,
      isLoading: false,
      error: null,
      refetch: () => {},
    } as any);

    postSpy = spyOn(apiModule.api, "post").mockResolvedValue({
      token: "preview-token-123",
      memberId: "mem-1",
      memberName: "Budi Santoso",
      expiresIn: 900,
    } as any);

    await act(async () => {
      renderMembersWithDemo(false);
    });

    const previewBtn = screen.getByRole("button", { name: "Lihat portal anggota" });
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(postSpy).toHaveBeenCalled();
    expect(sessionStorage.getItem("memberPreviewName")).toBe("Budi Santoso");
  });
});
