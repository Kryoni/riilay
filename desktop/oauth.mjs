import { createServer } from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
export const SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.file'];
export function parseCredentials(json) {
  const config = json?.installed;
  if (!config || typeof config.client_id !== 'string' || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(config.client_id) || typeof config.client_secret !== 'string' || !config.client_secret.length) throw new Error('Import the JSON for a Google OAuth client with application type “Desktop app”.');
  return { clientId: config.client_id, clientSecret: config.client_secret };
}
export function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}
const html = '<!doctype html><meta charset="utf-8"><title>riilay</title><body style="font:17px system-ui;background:#17181c;color:#eee;padding:60px"><h1>You can return to riilay.</h1><p>Finish connecting in the desktop app.</p></body>';
export async function loginSession(clientId, timeoutMs = 300000) {
  const { verifier, challenge } = pkce();
  const state = randomBytes(32).toString('base64url');
  let resolve, reject, timer, settled = false;
  const result = new Promise((yes,no) => { resolve = yes; reject = no; });
  // A rejection handler is installed before opening the browser to avoid an unhandled timeout.
  result.catch(() => {});
  const finish = (error, code) => {
    if (settled) return; settled = true; clearTimeout(timer); server.close();
    if (error) reject(error); else resolve({ code, verifier, redirectUri });
  };
  const server = createServer((req,res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method !== 'GET' || url.pathname !== '/oauth/callback') { res.writeHead(404).end(); return; }
    const incoming = Buffer.from(url.searchParams.get('state') || '');
    const expected = Buffer.from(state);
    if (incoming.length !== expected.length || !timingSafeEqual(incoming, expected)) { res.writeHead(400).end('Invalid sign-in state.'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }).end(html);
    if (url.searchParams.has('error')) finish(new Error('Google sign-in was cancelled or denied.'));
    else if (!url.searchParams.get('code')) finish(new Error('Google did not return an authorization code.'));
    else finish(null, url.searchParams.get('code'));
  });
  await new Promise((yes,no) => { server.once('error', no); server.listen(0,'127.0.0.1',yes); });
  const redirectUri = `http://127.0.0.1:${server.address().port}/oauth/callback`;
  timer = setTimeout(() => finish(new Error('Sign-in timed out. Please try again.')), timeoutMs);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(' '), state, code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account' }).toString();
  return { url: url.href, result, cancel: () => finish(new Error('Sign-in cancelled.')) };
}
export class GoogleAuth {
  constructor({ credentials, tokens, save, fetchImpl = fetch }) { this.credentials = credentials; this.tokens = tokens; this.save = save; this.fetch = fetchImpl; }
  async tokenRequest(parameters) {
    const response = await this.fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: this.credentials.clientId, client_secret: this.credentials.clientSecret, ...parameters }), signal: AbortSignal.timeout(30000) });
    const body = await response.json();
    if (!response.ok) { if (body.error === 'invalid_grant') throw new Error('Your Google session expired. Sign out and reconnect Google.'); throw new Error('Google authorization failed. Check the OAuth configuration and try again.'); }
    if (typeof body.access_token !== 'string') throw new Error('Google did not provide an access token.');
    if (body.scope && !body.scope.split(' ').includes(SCOPES[3])) throw new Error('Drive access was not granted. Reconnect and allow riilay to manage its files.');
    this.tokens = { ...this.tokens, accessToken: body.access_token, refreshToken: body.refresh_token || this.tokens?.refreshToken, expiresAt: Date.now() + Number(body.expires_in || 3600) * 1000 };
    await this.save(this.tokens);
    return this.tokens.accessToken;
  }
  exchange({ code, verifier, redirectUri }) { return this.tokenRequest({ code, code_verifier: verifier, redirect_uri: redirectUri, grant_type: 'authorization_code' }); }
  async accessToken(force = false) {
    if (!force && this.tokens?.accessToken && this.tokens.expiresAt > Date.now() + 60000) return this.tokens.accessToken;
    if (!this.tokens?.refreshToken) throw new Error('Connect your Google account to continue.');
    if (!this.refreshing) this.refreshing = this.tokenRequest({ refresh_token: this.tokens.refreshToken, grant_type: 'refresh_token' }).finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
  async profile() {
    const token = await this.accessToken();
    const response = await this.fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Could not read your Google profile.');
    const value = await response.json();
    if (!value.sub || !value.email) throw new Error('Google profile is incomplete.');
    return { id: String(value.sub), email: String(value.email), name: String(value.name || value.email).slice(0,120) };
  }
}
