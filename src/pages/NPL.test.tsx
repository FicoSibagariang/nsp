import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import NPL from "./NPL";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockNplResponse = {
  summary: {
    totalBadPrincipal: 2500000,
    totalActivePrincipal: 50000000,
    nplRatio: 5.0,
    badAccountsCount: 1,
  },
  data: [
    {
      id: "loan-npl-1",
      memberId: "mem-1",
      name: "Dedi Kurniawan",
      purpose: "Modal Usaha",
      amount: 5000000,
      remainingPrincipal: 2500000,
      dpd: 120,
      collectibility: "Macet",
      status: "Macet",
    },
    {
      id: "loan-ok-1",
      memberId: "mem-2",
      name: "Rina Wulandari",
      purpose: "Renovasi",
      amount: 3000000,
      remainingPrincipal: 1500000,
      dpd: 0,
      collectibility: "Lancar",
      status: "Disetujui",
    },
  ],
  total: 2,
  page: 1,
  limit: 20,
};

describe("NPL Page", () => {
  let apiQuerySpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    cleanup();
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockReturnValue({
      data: mockNplResponse,
      isLoading: false,
      error: null,
      refetch: () => {},
    } as never);
  });

  afterEach(() => {
    cleanup();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders NPL heading, summary metrics, and borrowers", () => {
    render(<NPL />);
    expect(screen.getByText("Analisis Kualitas Pinjaman & NPL")).toBeDefined();
    expect(screen.getByText("5.00%")).toBeDefined();
    expect(screen.getByText("Dedi Kurniawan")).toBeDefined();
    expect(screen.getByText("Rina Wulandari")).toBeDefined();
  });

  it("filters borrowers by collectibility tab", () => {
    render(<NPL />);
    const macetTab = screen.getByRole("button", { name: /Macet/i });
    fireEvent.click(macetTab);

    expect(screen.getByText("Dedi Kurniawan")).toBeDefined();
    expect(screen.queryByText("Rina Wulandari")).toBeNull();
  });

  it("renders error state when query fails", () => {
    apiQuerySpy.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: "Gagal memuat data NPL",
      refetch: () => {},
    } as never);

    render(<NPL />);
    expect(screen.getByText(/Gagal memuat data NPL/)).toBeDefined();
  });
});
