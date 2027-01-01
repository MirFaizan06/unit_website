const known = {
  invalid_credentials: 'errors.invalidCredentials',
  email_not_confirmed: 'errors.emailNotConfirmed',
  weak_password: 'errors.weakPassword',
  same_password: 'errors.samePassword',
  mfa_verification_failed: 'errors.wrongCode',
  over_email_send_rate_limit: 'errors.tooMany',
  over_request_rate_limit: 'errors.tooMany',
} as const;

const knownMessages = {
  NOT_CONNECTED: 'errors.notConnected',
  NOT_ALLOWED: 'errors.notAllowed',
  ACCOUNT_TYPE_FIXED: 'errors.accountTypeFixed',
  SLOT_REQUIRED: 'errors.slotRequired',
  SUBJECT_INVALID: 'errors.subjectInvalid',
  COLLEGE_INVALID: 'errors.collegeInvalid',
  FILES_NOT_CONNECTED: 'errors.filesNotConnected',
  SIGN_IN_REQUIRED: 'errors.signInAgain',
  SIGN_IN_AGAIN: 'errors.signInAgain',
  TYPE_NOT_ALLOWED: 'errors.typeNotAllowed',
  DETAILS_INVALID: 'errors.detailsInvalid',
  FILE_TYPE: 'errors.fileType',
  FILE_SIZE: 'errors.fileSize',
  FILE_MISSING: 'errors.uploadFailed',
  UPLOAD_FAILED: 'errors.uploadFailed',
  UPLOAD_UNKNOWN: 'errors.uploadFailed',
  UPLOAD_EXPIRED: 'errors.uploadExpired',
  RATE_LIMITED: 'errors.limitReached',
  MATERIAL_UNAVAILABLE: 'errors.materialUnavailable',
  ALREADY_APPLIED: 'errors.alreadyApplied',
  NOT_YOURSELF: 'errors.notYourself',
  REASON_REQUIRED: 'errors.reasonRequired',
  SOURCE_REQUIRED: 'errors.sourceRequired',
  NAME_TAKEN: 'errors.nameTaken',
  NAME_RESERVED: 'errors.nameReserved',
  INSTITUTION_TAKEN: 'errors.institutionTaken',
  CHANGE_NOT_POSSIBLE: 'errors.changeNotPossible',
  ALREADY_REQUESTED: 'errors.alreadyRequested',
  ANSWER_INVALID: 'errors.answerInvalid',
  DATE_TAKEN: 'errors.dateTaken',
  PERSON_UNAVAILABLE: 'errors.personUnavailable',
  ALREADY_REVIEWED: 'errors.alreadyReviewed',
} as const;

const pick = <T extends object>(map: T, key: unknown) =>
  typeof key === 'string' && Object.hasOwn(map, key) ? map[key as keyof T] : undefined;

type ErrorKey =
  | (typeof known)[keyof typeof known]
  | (typeof knownMessages)[keyof typeof knownMessages]
  | 'errors.offline'
  | 'errors.generic';

/** What Chrome, Firefox and Safari say when a request got no answer at all. */
export const isOffline = (error: unknown) =>
  /failed to fetch|networkerror|load failed/i.test(
    String((error as { message?: unknown } | null)?.message ?? ''),
  );

/** Turns any failure into a translation key. Raw server text is never shown. */
export function errorKey(error: unknown): ErrorKey {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (
    pick(known, code) ??
    pick(knownMessages, message) ??
    (isOffline(error) ? 'errors.offline' : 'errors.generic')
  );
}
