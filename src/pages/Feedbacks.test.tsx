import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import Feedbacks from "./Feedbacks";
import { api } from "../services/api";

describe("Feedbacks Page", () => {
  let apiGetSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    cleanup();
    apiGetSpy = spyOn(api, "get").mockImplementation((async (url: string) => {
      if (url.includes("/api/feedbacks/stats")) {
        return {
          total: 2,
          statusCounts: { open: 1, in_review: 0, resolved: 1, closed: 0 },
          typeCounts: { bug: 1, feature: 1, general: 0 },
        };
      }
      return {
        feedbacks: [
          {
            id: "fb-1",
            type: "bug",
            title: "Tombol tidak merespons",
            description: "Saat klik simpan tidak terjadi apa-apa",
            screenshot_url: null,
            page_url: "/loans",
            user_agent: "Mozilla/5.0",
            screen_resolution: "1440x900",
            user_id: "u-1",
            user_name: "Siti Aminah",
            user_email: "siti@koperasi.id",
            user_role: "admin",
            status: "open",
            admin_notes: null,
            created_at: "2026-10-15T09:00:00.000Z",
            updated_at: "2026-10-15T09:00:00.000Z",
          },
        ],
        total: 1,
      };
    }) as unknown as typeof api.get);
  });

  afterEach(() => {
    cleanup();
    apiGetSpy?.mockRestore?.();
  });

  it("renders header and loaded feedback item", async () => {
    render(<Feedbacks />);
    expect(screen.getByText("Kotak Masukan & Bug")).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText("Tombol tidak merespons")).toBeDefined();
    });
    expect(screen.getByText("Siti Aminah")).toBeDefined();
  });

  it("shows empty state when no feedback items match", async () => {
    apiGetSpy.mockImplementation((async (url: string) => {
      if (url.includes("/api/feedbacks/stats")) {
        return {
          total: 0,
          statusCounts: { open: 0, in_review: 0, resolved: 0, closed: 0 },
          typeCounts: { bug: 0, feature: 0, general: 0 },
        };
      }
      return { feedbacks: [], total: 0 };
    }) as unknown as typeof api.get);

    render(<Feedbacks />);
    await waitFor(() => {
      expect(screen.getByText("Tidak ada laporan masukan yang sesuai dengan filter.")).toBeDefined();
    });
  });
});
