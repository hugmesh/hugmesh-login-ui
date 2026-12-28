import { Component, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { LoginBackgroundComponent } from './login-background.component';
import { readBrandName } from './brand-name';
import { applyMemberTheme } from './member-theme';

/**
 * Shell for the Login remote — and, on this platform, the document real users get.
 *
 * The fe-gateway matches /login/** directly to THIS container and serves its own
 * index.html (StripPrefix=1), which mounts this component; see the note at the top of
 * src/index.html. The remote is ALSO federable (`./routes`), and in that case a host
 * renders the routes inside its own chrome and this shell is not loaded — which is
 * why the backdrop lives here rather than in the login view: it should paint the
 * whole page when this shell IS the page, and never paint over a host's own chrome.
 */
@Component({
  selector: 'hug-login-root',
  standalone: true,
  imports: [RouterOutlet, LoginBackgroundComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  constructor() {
    // The member's own theme, kept by the host shell on this device (#1583), goes on before the backdrop
    // and the brand name read the tokens, so the whole page comes up in it.
    applyMemberTheme(typeof document === 'undefined' ? null : document.documentElement);
    // The tab/history title names the brand the page signs you in to, like its heading does (the theme's
    // header text); a page with no theme keeps the title index.html ships, "HugMesh Login".
    inject(Title).setTitle(`${readBrandName('HugMesh')} Login`);
  }
}
