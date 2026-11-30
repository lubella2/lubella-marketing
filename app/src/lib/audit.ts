/**
 * Audit logging helper — every significant action is recorded.
 * Runs through RPCs on the server side; the browser never writes audit rows directly.
 */
import { rpc } from './supabase';

export interface AuditInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  note?: string | null;
}

export async function audit(input: AuditInput) {
  return rpc('rpc_audit', {
    p_action: input.action,
    p_entity_type: input.entityType,
    p_entity_id: input.entityId ?? null,
    p_old: input.oldValue ?? null,
    p_new: input.newValue ?? null,
    p_note: input.note ?? null,
  });
}
