/**
 * `SimIntent` carries a subject as the flat string `core/events.subjectKey` produces, so the
 * public simulator surface never has to expose a structural subject. This is its inverse.
 * Anything unparseable returns `null` and the request is answered about the world instead —
 * the simulator never throws, and it never guesses.
 */
import type { SubjectRef } from '../../../core/events';
import type {
  ApplicationId, ClaimId, ClaimLineId, DocumentId, GroupId, InvestigationId, LocationId,
  PayerId, ProductId, ProviderId, RosterSubmissionId, Tin,
} from '../../../core/ids';
import { PAYER_IDS } from '../../../core/ids';

function asPayerId(s: string): PayerId | null {
  for (const p of PAYER_IDS) if (p === s) return p;
  return null;
}

export function parseSubjectKey(key: string): SubjectRef | null {
  if (key === 'world') return { s: 'world' };
  const at = key.indexOf(':');
  if (at < 0) return null;
  const kind = key.slice(0, at);
  const rest = key.slice(at + 1);
  switch (kind) {
    case 'provider': {
      const id: ProviderId = `prv_${rest.slice(4)}`;
      return rest.startsWith('prv_') ? { s: 'provider', providerId: id } : null;
    }
    case 'group': {
      const id: GroupId = `grp_${rest.slice(4)}`;
      return rest.startsWith('grp_') ? { s: 'group', groupId: id } : null;
    }
    case 'location': {
      const id: LocationId = `loc_${rest.slice(4)}`;
      return rest.startsWith('loc_') ? { s: 'location', locationId: id } : null;
    }
    case 'payer': {
      const p = asPayerId(rest);
      return p === null ? null : { s: 'payer', payerId: p };
    }
    case 'application': {
      const id: ApplicationId = `app_${rest.slice(4)}`;
      return rest.startsWith('app_') ? { s: 'application', applicationId: id } : null;
    }
    case 'claim': {
      const id: ClaimId = `clm_${rest.slice(4)}`;
      return rest.startsWith('clm_') ? { s: 'claim', claimId: id } : null;
    }
    case 'claimLine': {
      const sep = rest.indexOf(':');
      if (sep < 0) return null;
      const c = rest.slice(0, sep);
      const l = rest.slice(sep + 1);
      if (!c.startsWith('clm_') || !l.startsWith('cln_')) return null;
      const claimId: ClaimId = `clm_${c.slice(4)}`;
      const claimLineId: ClaimLineId = `cln_${l.slice(4)}`;
      return { s: 'claimLine', claimId, claimLineId };
    }
    case 'document': {
      const id: DocumentId = `doc_${rest.slice(4)}`;
      return rest.startsWith('doc_') ? { s: 'document', documentId: id } : null;
    }
    case 'rosterSubmission': {
      const id: RosterSubmissionId = `ros_${rest.slice(4)}`;
      return rest.startsWith('ros_') ? { s: 'rosterSubmission', rosterSubmissionId: id } : null;
    }
    case 'investigation': {
      const id: InvestigationId = `inv_${rest.slice(4)}`;
      return rest.startsWith('inv_') ? { s: 'investigation', investigationId: id } : null;
    }
    case 'enrollment': {
      const parts = rest.split('|');
      if (parts.length !== 5) return null;
      const [pv, py, pr, tn, lc] = parts;
      if (pv === undefined || py === undefined || pr === undefined) return null;
      if (tn === undefined || lc === undefined) return null;
      const payerId = asPayerId(py);
      if (payerId === null) return null;
      if (!pv.startsWith('prv_') || !pr.startsWith('prd_')) return null;
      if (!tn.startsWith('tin_') || !lc.startsWith('loc_')) return null;
      const providerId: ProviderId = `prv_${pv.slice(4)}`;
      const productId: ProductId = `prd_${pr.slice(4)}`;
      const tin: Tin = `tin_${tn.slice(4)}`;
      const locationId: LocationId = `loc_${lc.slice(4)}`;
      return { s: 'enrollment', key: { providerId, payerId, productId, tin, locationId } };
    }
    default:
      return null;
  }
}
