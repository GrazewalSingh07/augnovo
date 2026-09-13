import { Injectable, OnDestroy } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AugnovoChatService implements OnDestroy {
  private loaded = false;

  load(loaderUrl: string, apiKey: string, position?: string, color?: string) {
    if (this.loaded || document.getElementById('augnovo-loader')) return;
    this.loaded = true;

    const s = document.createElement('script');
    s.id = 'augnovo-loader';
    s.src = loaderUrl;
    s.setAttribute('data-key', apiKey);
    if (position) s.setAttribute('data-position', position);
    if (color)    s.setAttribute('data-color', color);
    (document.body || document.head).appendChild(s);
  }

  ngOnDestroy() {
    document.getElementById('augnovo-loader')?.remove();
    document.getElementById('__augnovo_launcher')?.remove();
    document.getElementById('__augnovo_bubble')?.remove();
  }
}
