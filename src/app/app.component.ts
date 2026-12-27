import { Component, inject, signal, viewChild } from '@angular/core';
import { LucideBarcode, LucideLock, LucideMoon, LucideSun } from '@lucide/angular';
import { ThemeService } from './core/services/theme.service';
import { Base64DecoderComponent } from './features/base64-decoder/base64-decoder.component';
import { Base64LabelViewerComponent } from './features/base64-label-viewer/base64-label-viewer.component';

type Tool = 'viewer' | 'decoder';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [Base64DecoderComponent, Base64LabelViewerComponent, LucideBarcode, LucideLock, LucideMoon, LucideSun],
  template: `
    <div class="flex min-h-dvh flex-col bg-white text-neutral-900 lg:h-dvh dark:bg-neutral-900 dark:text-neutral-100">
      <header class="flex h-14 shrink-0 items-center gap-3 border-b border-neutral-200 px-5 dark:border-neutral-800">
        <svg lucideBarcode class="size-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true"></svg>
        <h1 class="sr-only">Base64 label viewer and decoder</h1>
        <nav class="flex gap-1 text-sm" aria-label="Tools">
          @for (item of tools; track item.id) {
            <button type="button" (click)="tool.set(item.id)" [attr.aria-current]="tool() === item.id ? 'page' : null"
              class="rounded-md px-3 py-1.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
              [class]="tool() === item.id ? 'bg-neutral-100 font-medium dark:bg-neutral-800' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'">{{ item.label }}</button>
          }
        </nav>
        <p class="ml-auto hidden items-center gap-1.5 text-xs text-neutral-500 sm:flex dark:text-neutral-400">
          <svg lucideLock class="size-3.5" aria-hidden="true"></svg>Data stays in this browser
        </p>
        <button type="button" (click)="theme.toggle()" [attr.aria-label]="themeLabel()" [title]="themeLabel()"
          class="ml-auto rounded-md p-2 text-neutral-500 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-blue-500 sm:ml-1 dark:text-neutral-400 dark:hover:bg-neutral-800">
          @if (theme.isDark()) { <svg lucideSun class="size-4.5" aria-hidden="true"></svg> } @else { <svg lucideMoon class="size-4.5" aria-hidden="true"></svg> }
        </button>
      </header>
      <!-- Both tools stay mounted so switching tabs keeps their content. -->
      <app-base64-label-viewer class="min-h-0 flex-1 flex-col" [class]="tool() === 'viewer' ? 'flex' : 'hidden'" [active]="tool() === 'viewer'" />
      <app-base64-decoder class="min-h-0 flex-1 flex-col" [class]="tool() === 'decoder' ? 'flex' : 'hidden'" [active]="tool() === 'decoder'" (openLabel)="openLabel($event)" />
    </div>
  `
})
export class AppComponent {
  readonly theme = inject(ThemeService);
  readonly tool = signal<Tool>('viewer');
  readonly tools: ReadonlyArray<{ id: Tool; label: string }> = [
    { id: 'viewer', label: 'Label viewer' },
    { id: 'decoder', label: 'Base64 decoder' }
  ];
  private readonly viewer = viewChild.required(Base64LabelViewerComponent);

  openLabel(base64: string): void {
    this.tool.set('viewer');
    void this.viewer().openBase64(base64);
  }

  themeLabel(): string {
    return this.theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  }
}
