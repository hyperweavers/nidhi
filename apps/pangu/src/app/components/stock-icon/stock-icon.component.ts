import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';

import { Constants } from '../../constants';

export type StockIconVariant = 'sm' | 'md' | 'lg' | 'xl';

interface StockIconSize {
  box: string;
  glyph: string;
}

const STOCK_ICON_SIZES: Record<StockIconVariant, StockIconSize> = {
  sm: { box: 'size-6', glyph: 'size-4' },
  md: { box: 'size-8', glyph: 'size-5' },
  lg: { box: 'size-10', glyph: 'size-6' },
  xl: { box: 'size-12 sm:size-14', glyph: 'size-6 sm:size-8' },
};

@Component({
  selector: 'app-stock-icon',
  imports: [CommonModule],
  templateUrl: './stock-icon.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
})
export class StockIconComponent {
  public readonly stockId = input<string | number | null | undefined>(
    undefined,
  );
  public readonly variant = input<StockIconVariant>('sm');

  private readonly failedForId = signal<string | null>(null);

  protected readonly sizes = computed(() => STOCK_ICON_SIZES[this.variant()]);

  protected readonly normalizedId = computed(() =>
    String(this.stockId() ?? '').trim(),
  );

  protected readonly logoUrl = computed(() => {
    const id = this.normalizedId();
    return id
      ? `${Constants.api.STOCK_LOGO}${encodeURIComponent(id)}_logo.png`
      : null;
  });

  protected readonly showPlaceholder = computed(
    () => this.logoUrl() === null || this.failedForId() === this.normalizedId(),
  );

  protected onError(): void {
    const id = this.normalizedId();
    if (id) {
      this.failedForId.set(id);
    }
  }
}
