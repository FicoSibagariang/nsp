import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { EmployeesTab } from "./EmployeesTab";
import type { CompanyEmployee } from "../types";

const nonMemberEmp: CompanyEmployee = {
  id: "emp-1",
  nip: "EMP001",
  nik: "",
  name: "Andi Wijaya",
  email: "andi@example.com",
  baseSalary: 5000000,
  isMember: false,
  status: "ACTIVE",
};

const memberEmp: CompanyEmployee = {
  id: "emp-2",
  nip: "EMP002",
  nik: "3171010101010002",
  name: "Siti Rahma",
  email: "siti@example.com",
  baseSalary: 6000000,
  isMember: true,
  memberId: "mem-2",
  status: "ACTIVE",
};

describe("EmployeesTab & PromoteEmployeeModal (#346)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mock(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        message: "Berhasil mempromosikan 1 karyawan menjadi Anggota Koperasi",
        data: { promotedCount: 1 },
      }),
    })) as any;
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
  });

  it("hides promote buttons and checkboxes when canPromote is false", () => {
    render(
      <EmployeesTab
        empTotal={2}
        empSearch=""
        setEmpSearch={() => {}}
        empLoading={false}
        employees={[nonMemberEmp, memberEmp]}
        empPage={1}
        empLimit={20}
        setEmpPage={() => {}}
        isDemoMode={false}
        canPromote={false}
      />
    );

    expect(screen.queryByRole("button", { name: "Jadikan Anggota" })).toBeNull();
    expect(screen.queryByLabelText("Pilih Andi Wijaya")).toBeNull();
  });

  it("renders Jadikan Anggota button for non-member and opens modal with NIK input", async () => {
    const onPromoteSuccess = mock(() => {});

    render(
      <EmployeesTab
        empTotal={2}
        empSearch=""
        setEmpSearch={() => {}}
        empLoading={false}
        employees={[nonMemberEmp, memberEmp]}
        empPage={1}
        empLimit={20}
        setEmpPage={() => {}}
        isDemoMode={false}
        canPromote={true}
        onPromoteSuccess={onPromoteSuccess}
      />
    );

    // Checkbox exists only for non-member active employee
    const checkbox = screen.getByLabelText("Pilih Andi Wijaya") as HTMLInputElement;
    expect(checkbox).toBeTruthy();
    expect(screen.queryByLabelText("Pilih Siti Rahma")).toBeNull();

    // Test bulk selection bar
    fireEvent.click(checkbox);
    expect(
      screen.getByRole("button", { name: "Promosikan Terpilih menjadi Anggota (1)" })
    ).toBeTruthy();

    // Open modal via single row action button
    const promoteBtn = screen.getByRole("button", { name: "Jadikan Anggota" });
    fireEvent.click(promoteBtn);

    expect(
      screen.getByText(/Promosikan menjadi Anggota Koperasi \(1 Karyawan\)/)
    ).toBeTruthy();

    // Inline NIK completion input is visible because Andi Wijaya has no NIK
    const nikInput = screen.getByPlaceholderText("Masukkan 16 digit NIK...") as HTMLInputElement;
    fireEvent.change(nikInput, { target: { value: "3171010101010001" } });

    const confirmBtn = screen.getByRole("button", { name: "Konfirmasi Promosi Anggota" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onPromoteSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
