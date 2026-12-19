import { useSyncExternalStore } from 'react'

const REGION = import.meta.env.VITE_AWS_REGION ?? 'ap-south-1'
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID
const KEY = 'seatmap.session'

type Session = { username: string; access: string; refresh: string; expires: number }

export class SignInError extends Error {}

let session: Session | null = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
const listeners = new Set<() => void>()

function set(next: Session | null) {
  session = next
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next))
  else {
    sessionStorage.removeItem(KEY)
    sessionStorage.removeItem('seatmap.recent')
  }
  for (const notify of listeners) notify()
}

/** One call to Cognito's public API; no SDK needed for these three operations. */
async function cognito(operation: string, body: object) {
  const reply = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': `AWSCognitoIdentityProviderService.${operation}`,
    },
    body: JSON.stringify({ ClientId: CLIENT_ID, ...body }),
  })
  const json = await reply.json().catch(() => ({}))
  if (reply.ok) return json
  if (/NotAuthorized|UserNotFound/.test(json.__type)) throw new SignInError('That username or password is not right.')
  if (/TooManyRequests|LimitExceeded/.test(json.__type)) throw new SignInError('Too many attempts. Wait a minute, then try again.')
  throw new Error('Sign-in is not available right now. Try again in a moment.')
}

const expiry = (seconds: number) => Date.now() + (seconds - 60) * 1000

export async function signIn(username: string, password: string) {
  const { AuthenticationResult: tokens } = await cognito('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    AuthParameters: { USERNAME: username, PASSWORD: password },
  })
  if (!tokens) throw new SignInError('This account is not ready yet. Ask its owner to set a permanent password.')
  set({ username, access: tokens.AccessToken, refresh: tokens.RefreshToken, expires: expiry(tokens.ExpiresIn) })
}

export function signOut() {
  if (session) void cognito('RevokeToken', { Token: session.refresh }).catch(() => {}) // best effort
  set(null)
}

let refreshing: Promise<void> | null = null

async function refresh(old: Session) {
  try {
    const { AuthenticationResult: tokens } = await cognito('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: old.refresh },
    })
    if (session === old) set({ ...old, access: tokens.AccessToken, expires: expiry(tokens.ExpiresIn) })
  } catch (e) {
    if (e instanceof SignInError) set(null) // the session really ended; a network error keeps it
    throw e
  }
}

/** A valid access token, refreshed shortly before it expires. */
export async function accessToken(): Promise<string | null> {
  if (session && session.expires < Date.now()) {
    await (refreshing ??= refresh(session).finally(() => (refreshing = null)))
  }
  return session?.access ?? null
}

export const endSession = () => set(null)

export function useUsername(): string | null {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    () => session?.username ?? null,
  )
}
