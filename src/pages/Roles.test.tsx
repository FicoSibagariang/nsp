import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import Roles from "./Roles";
import * as authModule from "../hooks/useAuth";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockAdmins = [
  {
    id: "adm-1",
    email: "ketua@koperasi.id",
    name: "Ketua Koperasi",
    role: "superadmin",
    auth_provider: "local",
  },
];

describe("Roles Page", () => {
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
      data: mockAdmins,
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

  it("renders Roles management heading and admin row for superadmin", () => {
    render(<Roles />);
    expect(screen.getByText("Manajemen Peran & Akses")).toBeDefined();
    expect(screen.getByText("Ketua Koperasi")).toBeDefined();
    expect(screen.getByText("ketua@koperasi.id")).toBeDefined();
  });

  it("renders access denied when user lacks manage:users permission", () => {
    authSpy.mockReturnValue({
      isAuthenticated: true,
      role: "admin",
      isAdmin: true,
      isSuperAdmin: false,
      hasPermission: () => false,
    } as never);

    render(<Roles />);
    expect(screen.getByText("Akses Ditolak")).toBeDefined();
  });
});
