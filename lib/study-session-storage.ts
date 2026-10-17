export const ACTIVE_SESSION_KEY_PREFIX = "manabi-active-session-v1:";

export function getActiveSessionStorageKey(userId: string) {
  return `${ACTIVE_SESSION_KEY_PREFIX}${userId}`;
}
