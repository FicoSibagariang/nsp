import { expect, test, describe, afterEach } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import { PortalHeader } from "./PortalHeader";
import { DemoModeContext } from "../../../contexts/DemoModeContextDef";
import { ThemeProvider } from "../../../contexts/ThemeContext";
import type { MemberProfile } from "../types";

describe("PortalHeader Component - Demo Mode Privacy (#341)", () => {
  afterEach(() => {
    cleanup();
  });

  const dummyProfile: MemberProfile = {
    id: "mem-001",
    name: "Budi Santoso",
    email: "budi@example.com",
    memberId: "AG-001",
  };

  test("renders real name in welcome message and preview banner when isDemoMode is false", () => {
    render(
      <ThemeProvider>
        <DemoModeContext.Provider
          value={{ isDemoMode: false, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <PortalHeader
            profile={dummyProfile}
            isPreview={true}
            previewName="Budi Santoso"
            onLogout={() => {}}
            onExitPreview={() => {}}
          />
        </DemoModeContext.Provider>
      </ThemeProvider>
    );

    expect(screen.getByText("Selamat Datang, Budi Santoso")).toBeDefined();
    expect(screen.getByText(/Anda melihat portal sebagai Budi Santoso/i)).toBeDefined();
  });

  test("masks member name in welcome message and preview banner when isDemoMode is true", () => {
    render(
      <ThemeProvider>
        <DemoModeContext.Provider
          value={{ isDemoMode: true, toggleDemoMode: () => {}, setDemoMode: () => {} }}
        >
          <PortalHeader
            profile={dummyProfile}
            isPreview={true}
            previewName="Budi Santoso"
            onLogout={() => {}}
            onExitPreview={() => {}}
          />
        </DemoModeContext.Provider>
      </ThemeProvider>
    );

    // Real name should NOT be present in welcome or preview text
    expect(screen.queryByText("Selamat Datang, Budi Santoso")).toBeNull();
    expect(screen.queryByText(/Anda melihat portal sebagai Budi Santoso/i)).toBeNull();

    // Should display welcome with masked name
    expect(screen.getByText(/Selamat Datang,/i)).toBeDefined();
    expect(screen.getByText(/Anda melihat portal sebagai/i)).toBeDefined();
  });
});
