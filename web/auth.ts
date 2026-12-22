import { googleProfilePicture } from './google-profile';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export interface Profile { id: string; name: string; email: string; picture?: string }
interface TokenResponse { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(options: { prompt: string; hint?: string }): void }
interface GoogleLibrary { accounts: { oauth2: {
  initTokenClient(options: { client_id: string; scope: string; callback: (response: TokenResponse) => void; error_callback: (error: { type: string }) => void }): TokenClient;
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
} } }
declare global { interface Window { google?: GoogleLibrary } }
export class GoogleWebAuth {
  clientId = '';
  private token = '';
  private expires = 0;
  private library?: Promise<void>;
  private cancelPending?: () => void;
  private persistent = false;
  private redirectSignIn = true;
  private restoring?: Promise<Profile|null>;
  private profileId = '';
  async setup(): Promise<void> {
    try {
      const response = await fetch('/api/auth/config', { cache: 'no-store' });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return;
      const config = await response.json();
      this.persistent = config.persistent === true;
      this.redirectSignIn = config.signInFlow !== 'token';
      if (typeof config.clientId === 'string' && config.clientId) this.clientId = config.clientId;
    } catch { /* Static/local preview retains the existing Google popup flow. */ }
  }
  restore(): Promise<Profile|null> {
    if (!this.persistent) return Promise.resolve(null);
    if (!this.restoring) this.restoring = (async () => {
      const response = await fetch('/api/auth/session', { method:'POST', headers:{'X-Relay-Request':'1'}, cache:'no-store', signal:AbortSignal.timeout(30000) });
      if (response.status === 401) { this.clear(); return null; }
      if (!response.ok) throw new Error('Could not restore Google sign-in. Your saved transfers are still here.');
      const value = await response.json();
      if (typeof value.access_token !== 'string' || typeof value.profile?.id !== 'string') throw new Error('Invalid Google session.');
      if (this.profileId && this.profileId !== value.profile.id) { this.clear(); throw new Error('Your Google account changed. Sign in again.'); }
      this.profileId = value.profile.id;
      this.token = value.access_token;
      this.expires = Date.now() + Math.max(0, Number(value.expires_in || 3600)-60)*1000;
      return value.profile as Profile;
    })().finally(() => { this.restoring = undefined; });
    return this.restoring;
  }
  async logout(): Promise<void> {
    if (this.persistent) {
      const result = await fetch('/api/auth/logout', { method:'POST', headers:{'X-Relay-Request':'1'}, cache:'no-store' });
      if (!result.ok) throw new Error('Connect to the internet to sign out of this device.');
    }
    this.clear();
    this.profileId = '';
  }
  async revoke(): Promise<void> {
    const response=this.persistent?await fetch('/api/auth/revoke',{method:'POST',headers:{'X-Relay-Request':'1','Content-Type':'application/json'},body:JSON.stringify({accessToken:this.token}),cache:'no-store',signal:AbortSignal.timeout(25000)}):this.token?await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:this.token}),redirect:'manual',signal:AbortSignal.timeout(20000)}):null;
    if(!response?.ok)throw new Error('Could not disconnect Google. Try again, or remove riilay access in your Google account settings.');
    this.clear();this.profileId='';
  }
  ready(): boolean { return !!this.token && Date.now() < this.expires; }
  clear(): void { this.token = ''; this.expires = 0; }
  async accessToken(): Promise<string> {
    if (!this.ready() && this.persistent) await this.restore();
    if (!this.ready()) throw new Error('Reconnect Google to continue. Your saved transfers are still here.');
    return this.token;
  }
  preload(): Promise<void> {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (this.library) return this.library;
    this.library = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
      const timeout = setTimeout(() => { script.remove(); reject(new Error('Google sign-in could not load. Check your connection and try again.')); }, 20000);
      script.onload = () => { clearTimeout(timeout); if (window.google?.accounts?.oauth2) resolve(); else reject(new Error('Google sign-in is unavailable.')); };
      script.onerror = () => { clearTimeout(timeout); script.remove(); reject(new Error('Google sign-in could not load. Check your connection or content blocker.')); };
      document.head.append(script);
    }).catch(error => { this.library = undefined; throw error; });
    return this.library;
  }
  // No await before requestAccessToken: Safari must see the original button gesture.
  connect(hint?: string): Promise<Profile> {
    if (!navigator.onLine) return Promise.reject(new Error('You’re offline. Connect to the internet and try again.'));
    const standalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
    if (this.persistent && (this.redirectSignIn || standalone && /iPhone|iPad|iPod/.test(navigator.userAgent))) {
      window.location.assign('/api/auth/start');
      return new Promise(() => {}); // The redirect returns to riilay with a private cookie.
    }
    if (!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(this.clientId)) return Promise.reject(new Error('Google sign-in is temporarily unavailable. Please try again later.'));
    if (!window.google?.accounts?.oauth2) {
      void this.preload().catch(() => {});
      return Promise.reject(new Error('Google sign-in is loading. Tap Continue with Google again in a moment.'));
    }
    if (this.cancelPending) return Promise.reject(new Error('A sign-in is already open.'));
    return new Promise<Profile>((resolve, reject) => {
      let finished = false;
      const finish = (error?: Error, profile?: Profile) => {
        if (finished) return; finished = true; clearTimeout(timeout); this.cancelPending = undefined;
        if (error) { this.clear(); reject(error); } else resolve(profile!);
      };
      const timeout = setTimeout(() => finish(new Error('Sign-in timed out. Please try again.')), 5 * 60000);
      this.cancelPending = () => finish(new Error('Sign-in cancelled.'));
      const google = window.google!.accounts.oauth2;
      try {
        const client = google.initTokenClient({ client_id: this.clientId, scope: `openid email profile ${DRIVE_SCOPE}`,
          callback: response => {
            if (finished) return;
            if(response.error==='org_internal'){finish(new Error('riilay is restricted to its Google Workspace organization. The owner needs to change Google Auth Platform Audience to External.'));return;}
            if (response.error || !response.access_token || !google.hasGrantedAllScopes(response, DRIVE_SCOPE)) { finish(new Error('Access was denied. Allow riilay to access the files it creates in Drive, then try again.')); return; }
            this.token = response.access_token;
            this.expires = Date.now() + Math.max(0, Math.min(Number(response.expires_in) || 0, 86400) - 60) * 1000;
            void fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(30000), redirect: 'error' })
              .then(async result => { if (!result.ok) throw new Error('Google could not load your account. Please reconnect.'); return result.json(); })
              .then(value => { if (typeof value.sub !== 'string' || typeof value.email !== 'string') throw new Error('Google returned an incomplete profile.'); this.profileId = value.sub; finish(undefined, { id: value.sub, name: String(value.name || value.email).slice(0,120), email: value.email, picture: googleProfilePicture(value.picture) }); })
              .catch(error => finish(error instanceof Error ? error : new Error('Google sign-in failed.')));
          },
          error_callback: error => finish(new Error(error.type === 'popup_closed' ? 'Sign-in cancelled. Try again when you’re ready.' : 'Allow popups for this site, then try again.'))
        });
        client.requestAccessToken({ prompt: hint ? '' : 'select_account', ...(hint ? { hint } : {}) });
      } catch (error) { finish(error instanceof Error ? error : new Error('Google sign-in failed.')); }
    });
  }
  cancel(): void { this.cancelPending?.(); }
}
