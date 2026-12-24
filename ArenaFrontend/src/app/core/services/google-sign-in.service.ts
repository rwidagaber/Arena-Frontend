import { Injectable, NgZone } from '@angular/core';

export interface GoogleCredentialResponse {
  credential: string;
  select_by?: string;
}

interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
}

interface GoogleButtonConfiguration {
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  width?: number;
}

interface GoogleAccountsId {
  initialize(config: GoogleIdConfiguration): void;
  renderButton(parent: HTMLElement, config: GoogleButtonConfiguration): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

const GOOGLE_CLIENT_ID = '656089986689-anh4euktf142is1dmbeqq9ovank82cjc.apps.googleusercontent.com';

/** Wraps the Google Identity Services script (login.ts and register.ts both
 *  render an identical Sign-In button, only the button text/callback differ). */
@Injectable({ providedIn: 'root' })
export class GoogleSignInService {
  constructor(private ngZone: NgZone) {}

  renderButton(
    elementId: string,
    buttonText: 'signin_with' | 'continue_with',
    onCredential: (response: GoogleCredentialResponse) => void
  ): void {
    const tryInit = (): boolean => {
      if (typeof window.google === 'undefined') return false;

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => this.ngZone.run(() => onCredential(response)),
      });

      const el = document.getElementById(elementId);
      if (el) {
        window.google.accounts.id.renderButton(el, {
          theme: 'outline',
          size: 'large',
          text: buttonText,
          width: 376,
        });
      }
      return true;
    };

    if (tryInit()) return;

    const waitForGoogle = setInterval(() => {
      if (tryInit()) clearInterval(waitForGoogle);
    }, 100);
  }
}
