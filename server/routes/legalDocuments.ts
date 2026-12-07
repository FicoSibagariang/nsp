import { Hono } from 'hono';
import db from '../db';
import { requirePermission } from '../middleware';
import { legalDocumentCreateSchema, legalDocumentUpdateSchema } from '../schemas';
import {
  listLegalDocuments,
  getLegalDocumentById,
  createLegalDocument,
  updateLegalDocument,
  deleteLegalDocument,
} from '../services/legalDocumentService';
import { audit, getActor, getClientIp } from '../lib/audit';
import { requireRouteParam } from '../lib/serviceResponse';
import { getErrorMessage, getErrorStatus } from '../services/errors';

const legalDocuments = new Hono();

legalDocuments.get('/', requirePermission('read:documents'), async (c) => {
  const category = c.req.query('category')?.trim() || undefined;
  const status = c.req.query('status')?.trim() || undefined;
  const search = c.req.query('search')?.trim() || undefined;

  const data = await listLegalDocuments(db, { category, status, search });
  return c.json({ success: true, data });
});

legalDocuments.get('/:id', requirePermission('read:documents'), async (c) => {
  const id = requireRouteParam(c, 'id');
  const doc = await getLegalDocumentById(db, id);
  if (!doc) {
    return c.json({ success: false, message: 'Dokumen legalitas tidak ditemukan' }, 404);
  }
  return c.json({ success: true, data: doc });
});

legalDocuments.post('/', requirePermission('manage:documents'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = legalDocumentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400);
  }

  const actor = getActor(c) || 'admin';
  try {
    const created = await createLegalDocument(db, parsed.data, actor);

    await audit(db, {
      actor,
      action: 'create_legal_document',
      entity: 'legal_documents',
      entityId: created.id,
      after: {
        category: created.category,
        subType: created.subType,
        title: created.title,
        documentNumber: created.documentNumber,
        version: created.version,
        status: created.status,
      },
      ip: getClientIp(c),
    });

    return c.json(
      {
        success: true,
        message: 'Dokumen legalitas berhasil disimpan',
        data: created,
      },
      201
    );
  } catch (err: unknown) {
    return c.json(
      { success: false, message: getErrorMessage(err, 'Gagal menyimpan dokumen legalitas') },
      getErrorStatus(err, 400)
    );
  }
});

legalDocuments.put('/:id', requirePermission('manage:documents'), async (c) => {
  const id = requireRouteParam(c, 'id');
  const body = await c.req.json().catch(() => ({}));
  const parsed = legalDocumentUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400);
  }

  const actor = getActor(c) || 'admin';
  try {
    const { before, after } = await updateLegalDocument(db, id, parsed.data);

    await audit(db, {
      actor,
      action: 'update_legal_document',
      entity: 'legal_documents',
      entityId: id,
      before: {
        category: before.category,
        subType: before.subType,
        title: before.title,
        version: before.version,
        status: before.status,
      },
      after: {
        category: after.category,
        subType: after.subType,
        title: after.title,
        version: after.version,
        status: after.status,
      },
      ip: getClientIp(c),
    });

    return c.json({
      success: true,
      message: 'Dokumen legalitas berhasil diperbarui',
      data: after,
    });
  } catch (err: unknown) {
    return c.json(
      { success: false, message: getErrorMessage(err, 'Gagal memperbarui dokumen legalitas') },
      getErrorStatus(err, 400)
    );
  }
});

legalDocuments.delete('/:id', requirePermission('manage:documents'), async (c) => {
  const id = requireRouteParam(c, 'id');
  const actor = getActor(c) || 'admin';
  try {
    const before = await deleteLegalDocument(db, id);

    await audit(db, {
      actor,
      action: 'delete_legal_document',
      entity: 'legal_documents',
      entityId: id,
      before: {
        category: before.category,
        subType: before.subType,
        title: before.title,
        documentNumber: before.documentNumber,
      },
      ip: getClientIp(c),
    });

    return c.json({
      success: true,
      message: 'Dokumen legalitas berhasil dihapus',
    });
  } catch (err: unknown) {
    return c.json(
      { success: false, message: getErrorMessage(err, 'Gagal menghapus dokumen legalitas') },
      getErrorStatus(err, 400)
    );
  }
});

export default legalDocuments;
