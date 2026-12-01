import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const callbackPath = '/auth/google/callback';
const lifetime = 600;
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const random = () => randomBytes(32).toString('base64url');
const failure = code => Object.assign(new Error(code), {code});

export function createGoogleAuth({ clientId, clientSecret, keys = googleKeys, fetchImpl = fetch, now = Date.now } = {}) {
  const enabled = Boolean(clientId && clientSecret);
  const pending = new Map();
  function cookie(value, age, origin) {
    return 'dramasaku_google_flow=' + value + '; HttpOnly; SameSite=Lax; Path=' + callbackPath +
      '; Max-Age=' + age + (origin.startsWith('https:') ? '; Secure' : '');
  }

  return {
    enabled,
    start(intent, origin, legacyCode) {
      if (!enabled) throw failure('unconfigured');
      if (!['signup', 'signin'].includes(intent)) throw failure('invalid');
      for (const [id, flow] of pending) if (flow.expires <= now()) pending.delete(id);
      if (pending.size >= 2048) throw failure('busy');
      const state = random(), binding = random(), verifier = random(), nonce = random();
      const redirectUri = origin + callbackPath;
      pending.set(state, {intent, origin, binding, verifier, nonce, redirectUri, legacyCode, expires:now() + lifetime * 1000});
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({client_id:clientId, redirect_uri:redirectUri, response_type:'code',
        scope:'openid email', prompt:'select_account', state, nonce, code_challenge_method:'S256',
        code_challenge:createHash('sha256').update(verifier).digest('base64url')}).toString();
      return {location:url.href, cookie:cookie(binding,lifetime,origin)};
    },
    clearCookie(origin) { return cookie('',0,origin); },
    async finish(params, cookies, origin) {
      const state = params.get('state'), flow = pending.get(state);
      const binding = /(?:^|;\s*)dramasaku_google_flow=([\w-]{43})(?:;|$)/.exec(cookies)?.[1];
      if (!flow || flow.expires <= now() || flow.origin !== origin || flow.binding !== binding) throw failure('expired');
      pending.delete(state);
      if (params.get('error') === 'access_denied') throw failure('cancelled');
      const code = params.get('code');
      if (params.has('error') || !code || code.length > 4096) throw failure('invalid');
      const response = await fetchImpl('https://oauth2.googleapis.com/token', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
        body:new URLSearchParams({client_id:clientId, client_secret:clientSecret, grant_type:'authorization_code',
          redirect_uri:flow.redirectUri, code_verifier:flow.verifier, code})
      });
      if (!response.ok) throw failure('unverified');
      const {id_token} = await response.json();
      const {payload} = await jwtVerify(id_token, keys, {issuer:['accounts.google.com','https://accounts.google.com'],
        audience:clientId, algorithms:['RS256'], requiredClaims:['iat','exp','sub','nonce']});
      if (payload.nonce !== flow.nonce || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
          (payload.azp !== undefined && payload.azp !== clientId) || (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId) ||
          payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email.includes('@') || payload.email.length > 320) throw failure('unverified');
      return {subject:payload.sub, email:payload.email, intent:flow.intent, legacyCode:flow.legacyCode};
    }
  };
}
