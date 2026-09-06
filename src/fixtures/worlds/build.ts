/**
 * Shared scenario-builder helpers. READ-ONLY to every agent but Foundation.
 *
 * If a fixture is wrong, STOP AND REPORT — do not fix it and do not work around it.
 *
 * Ids follow CONTRACT §0: `${prefix}_${1 + existing count of that kind}`, carried EXPLICITLY
 * in the event payload, never derived from event index. Event ids are `ev_N` and are the one
 * exception — an event is not an entity in the world.
 */
import type { PanelistEvent } from '../../core/events';
import type { EnrollmentKey } from '../../core/grain';
import type {
  EventId, LocationId, PayerId, ProductId, ProviderId, Tin,
} from '../../core/ids';

export type ScenarioFixture = {
  readonly scenarioId: string;
  readonly seed: number;
  readonly title: string;
  readonly blurb: string;
  readonly events: readonly PanelistEvent[];
};

/** `Omit` that distributes across a discriminated union instead of collapsing it. */
export type DistributiveOmit<T, K extends PropertyKey> =
  T extends unknown ? Omit<T, K> : never;

/** An event payload with the envelope id not yet assigned. */
export type EventPayload = DistributiveOmit<PanelistEvent, 'id'>;

/** Assign sequential `ev_N` ids to a list of payloads. */
export function withEventIds(payloads: readonly EventPayload[]): readonly PanelistEvent[] {
  const out: PanelistEvent[] = [];
  let n = 0;
  for (const p of payloads) {
    n += 1;
    const id: EventId = `ev_${String(n)}`;
    out.push({ ...p, id } as unknown as PanelistEvent);
  }
  return out;
}

export function grain(
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
  tin: Tin,
  locationId: LocationId,
): EnrollmentKey {
  return { providerId, payerId, productId, tin, locationId };
}

export const PRV1: ProviderId = 'prv_1';
export const PRV2: ProviderId = 'prv_2';
export const PRV3: ProviderId = 'prv_3';
export const TIN1: Tin = 'tin_1';
export const TIN2: Tin = 'tin_2';
export const LOC1: LocationId = 'loc_1';
export const LOC2: LocationId = 'loc_2';

export const PRD_MCR: ProductId = 'prd_1';
export const PRD_NBH: ProductId = 'prd_2';
export const PRD_CBH: ProductId = 'prd_3';
export const PRD_MRD: ProductId = 'prd_4';
export const PRD_SMB: ProductId = 'prd_5';
export const PRD_EVC: ProductId = 'prd_6';
export const PRD_OKM: ProductId = 'prd_7';
