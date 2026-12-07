import type { Migration } from "./types";

/**
 * Migration 0051: Add legal_documents table for cooperative governance & legality archive (#403).
 * Stores Akta Pendirian/Perubahan, SK Pengesahan, NPWP, NIB, Izin Simpan Pinjam, AD/ART, and SOP.
 */
export function createAddLegalDocumentsMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
}): Migration {
  return {
    name: "0051_add_legal_documents",
    async up() {
      await db.run(`
        CREATE TABLE IF NOT EXISTS legal_documents (
          id TEXT PRIMARY KEY,
          category VARCHAR(30) NOT NULL,
          sub_type VARCHAR(50) NOT NULL,
          title TEXT NOT NULL,
          document_number TEXT,
          version VARCHAR(50),
          issued_date DATE,
          expires_at DATE,
          status VARCHAR(20) NOT NULL DEFAULT 'Aktif',
          is_member_visible BOOLEAN NOT NULL DEFAULT FALSE,
          file_url TEXT NOT NULL,
          file_name TEXT NOT NULL,
          notes TEXT,
          uploaded_by TEXT,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMP WITH TIME ZONE
        )
      `);

      await db.run(`CREATE INDEX IF NOT EXISTS idx_legal_documents_category ON legal_documents(category)`);
      await db.run(`CREATE INDEX IF NOT EXISTS idx_legal_documents_status ON legal_documents(status)`);
      await db.run(`CREATE INDEX IF NOT EXISTS idx_legal_documents_expires_at ON legal_documents(expires_at)`);
    },
  };
}
