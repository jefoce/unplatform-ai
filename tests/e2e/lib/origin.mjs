/**
 * Network.setCookie params for the app origin.
 * A fresh target starts on about:blank, where the cookie cannot be set reliably.
 */
export function sessionCookieParams(token, origin) {
  return {
    name: 'upai_session',
    value: token,
    url: origin,
    path: '/',
    httpOnly: true,
    sameSite: 'Strict',
  }
}

/**
 * True when a document at this origin can read the app storage.
 * about:blank reports "null" and has no readable localStorage.
 */
export function isAppOrigin(currentOrigin, appOrigin) {
  return (
    typeof currentOrigin === 'string' &&
    typeof appOrigin === 'string' &&
    currentOrigin !== 'null' &&
    currentOrigin !== '' &&
    currentOrigin === appOrigin
  )
}
