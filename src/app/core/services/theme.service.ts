import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly isDark = signal(this.prefersDarkMode());

  constructor() {
    this.applyTheme(this.isDark());
  }

  toggle(): void {
    const isDark = !this.isDark();
    this.isDark.set(isDark);
    this.applyTheme(isDark);
  }

  private prefersDarkMode(): boolean {
    return this.document.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches ?? false;
  }

  private applyTheme(isDark: boolean): void {
    const root = this.document.documentElement;
    root.classList.add('theme-switching');
    root.classList.toggle('dark', isDark);

    this.document.defaultView?.requestAnimationFrame(() => {
      this.document.defaultView?.requestAnimationFrame(() => {
        root.classList.remove('theme-switching');
      });
    });
  }
}
