import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import Cashflow from "./Cashflow";
import * as apiQueryModule from "../hooks/useApiQuery";

const mockCashflowResponse = {
  summary: {
    totalInflow: 5000000,
    totalOutflow: 2000000,
    netCash: 3000000,
  },
  data: [
    {
      id: "cf-1",
      date: "2026-10-15T10:00:00.000Z",
      partyName: "Budi Santoso",
      description: "Setoran simpanan sukarela",
      flowType: "inflow",
      amount: 1000000,
      source: "savings",
    },
  ],
  total: 1,
  page: 1,
  limit: 20,
};

describe("Cashflow Page", () => {
  let apiQuerySpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    cleanup();
    apiQuerySpy = spyOn(apiQueryModule, "useApiQuery").mockReturnValue({
      data: mockCashflowResponse,
      isLoading: false,
      error: null,
      refetch: () => {},
    } as never);
  });

  afterEach(() => {
    cleanup();
    apiQuerySpy?.mockRestore?.();
  });

  it("renders summary cards and cashflow ledger row", () => {
    render(<Cashflow />);
    expect(screen.getByText("Arus Kas Koperasi")).toBeDefined();
    expect(screen.getByText("Total Arus Masuk")).toBeDefined();
    expect(screen.getByText("Total Arus Keluar")).toBeDefined();
    expect(screen.getByText("Budi Santoso")).toBeDefined();
  });

  it("renders error state when query fails", () => {
    apiQuerySpy.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: "Gagal memuat arus kas",
      refetch: () => {},
    } as never);

    render(<Cashflow />);
    expect(screen.getByText(/Gagal memuat arus kas/)).toBeDefined();
  });
});
