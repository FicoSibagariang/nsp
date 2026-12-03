import type { Db } from '../../db';
import { getEmployeeById, getEmployeeByEmail } from '../ewaService';

interface MemberPortalRow {
  id: string;
  name: string;
  role: string;
  status: string;
  joinDate: string;
  nik?: string | null;
  phone?: string | null;
  email?: string | null;
  simpananPokok: number | string;
  simpananWajib: number | string;
  simpananSukarela: number | string;
  totalSavings: number | string;
}

export async function findEmployeeIdByMemberId(
  database: Db,
  memberId: string
): Promise<string | null> {
  const emp = await database
    .query('SELECT id FROM employees WHERE member_id = ? LIMIT 1')
    .get<{ id: string }>(memberId);
  return emp?.id || null;
}

export async function getMemberPortalProfile(
  database: Db,
  memberId: string,
  email?: string
) {
  const member = await database
    .query(
      'SELECT id, name, role, status, joinDate, nik, phone, simpananPokok, simpananWajib, simpananSukarela, totalSavings FROM members WHERE id = ?'
    )
    .get<MemberPortalRow>(memberId);

  let employee = null;
  if (email) {
    employee = await getEmployeeByEmail(database, email);
  }
  if (!employee && memberId) {
    const empId = await findEmployeeIdByMemberId(database, memberId);
    if (empId) {
      employee = await getEmployeeById(database, empId);
    }
  }

  if (!member && !employee) return null;

  const isCoopMember = !!member;
  const settingsRows = await database
    .query(
      "SELECT key, value FROM settings WHERE key IN ('bungaPinjaman', 'coopBankName', 'coopBankAccountNumber', 'coopBankAccountName', 'koperasiName', 'viewReports', 'viewMemberShu')"
    )
    .all<{ key: string; value: string }>();

  const settingsMap: Record<string, string> = {};
  for (const s of settingsRows) {
    settingsMap[s.key] = s.value;
  }
  const loanInterestRate = parseFloat(settingsMap['bungaPinjaman'] || '0');
  const canViewReports = settingsMap['viewReports'] === 'true';
  const canViewShu = settingsMap['viewMemberShu'] !== 'false';

  return {
    id: member?.id || employee?.id,
    name: member?.name || employee?.name,
    email: member?.email || employee?.email,
    phone: member?.phone || employee?.phone,
    role: member?.role || 'Karyawan',
    status: member?.status || employee?.status || 'Aktif',
    joinDate: member?.joinDate
      ? String(member.joinDate).slice(0, 10)
      : employee?.createdAt
      ? new Date(employee.createdAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    nik: member?.nik || employee?.nik,
    simpananPokok: Number(member?.simpananPokok || 0),
    simpananWajib: Number(member?.simpananWajib || 0),
    simpananSukarela: Number(member?.simpananSukarela || 0),
    totalSavings: Number(member?.totalSavings || 0),
    isCoopMember,
    canViewReports,
    canViewShu,
    loanInterestRate,
    coopBank: {
      bankName: settingsMap['coopBankName'] || 'Bank Mandiri',
      accountNumber: settingsMap['coopBankAccountNumber'] || '1060022716008',
      accountName: settingsMap['coopBankAccountName'] || settingsMap['koperasiName'] || 'Koperasi Jasa Nusa Sejahtera Prima',
    },
    employee: employee
      ? {
          id: employee.id,
          nip: employee.nip,
          salary: employee.salary,
          jobTitle: employee.jobTitle,
          department: employee.department,
        }
      : null,
  };
}

export async function getMemberSavingsTransactions(
  database: Db,
  memberId: string
): Promise<Record<string, unknown>[]> {
  return database
    .query(
      'SELECT id, type, amount, balanceBefore, balanceAfter, createdAt, createdBy FROM transactions WHERE memberId = ? ORDER BY seq DESC'
    )
    .all<Record<string, unknown>>(memberId);
}

export async function getMemberNameAndNik(
  database: Db,
  memberId: string
): Promise<{ name: string; nik?: string } | null> {
  return database
    .query('SELECT name, nik FROM members WHERE id = ?')
    .get<{ name: string; nik?: string }>(memberId);
}
