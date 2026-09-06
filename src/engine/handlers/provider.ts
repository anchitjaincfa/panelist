/**
 * Handler slice — A5 — provider / CAQH / documents.
 *
 * FOUNDATION STUB. The OWNER of this domain replaces each body. The keys, the module name and
 * the exported symbol are FROZEN: `engine/step.ts` builds its dispatch table from them, and a
 * missing key is a compile error there.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Return
 * `reject(code, detail)` for anything illegal; the reducer records it in `state.rejected`.
 * Use `chargeActions(state, channel)` for COSTLY events — do not invent a second budget rule.
 */
import type { HandlerSlice } from '../step';
import { NOT_IMPLEMENTED } from '../step';

export const providerHandlers = {
  SetProviderField: () => NOT_IMPLEMENTED,
  SetProviderLicenseType: () => NOT_IMPLEMENTED,
  SetProviderTaxonomy: () => NOT_IMPLEMENTED,
  AddLicense: () => NOT_IMPLEMENTED,
  AddDocument: () => NOT_IMPLEMENTED,
  ReplaceDocument: () => NOT_IMPLEMENTED,
  RemoveDocument: () => NOT_IMPLEMENTED,
  AddWorkHistorySegment: () => NOT_IMPLEMENTED,
  RemoveWorkHistorySegment: () => NOT_IMPLEMENTED,
  ExplainWorkHistoryGap: () => NOT_IMPLEMENTED,
  AttestCaqh: () => NOT_IMPLEMENTED,
  AuthorizePayerInCaqh: () => NOT_IMPLEMENTED,
  RevokePayerAuthorizationInCaqh: () => NOT_IMPLEMENTED,
  CompleteCaqhSection: () => NOT_IMPLEMENTED,
} satisfies HandlerSlice<
  | 'SetProviderField'
  | 'SetProviderLicenseType'
  | 'SetProviderTaxonomy'
  | 'AddLicense'
  | 'AddDocument'
  | 'ReplaceDocument'
  | 'RemoveDocument'
  | 'AddWorkHistorySegment'
  | 'RemoveWorkHistorySegment'
  | 'ExplainWorkHistoryGap'
  | 'AttestCaqh'
  | 'AuthorizePayerInCaqh'
  | 'RevokePayerAuthorizationInCaqh'
  | 'CompleteCaqhSection'
>;
