import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  OnDestroy,
  viewChild,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Popover } from 'flowbite';
import { Direction } from '../../models/market';
import { Holding } from '../../models/portfolio';

interface PopoverStat {
  label: string;
  value: string;
  direction?: Direction;
}

@Component({
  selector: 'app-portfolio-popover',
  imports: [CommonModule],
  templateUrl: './portfolio-popover.component.html',
  styleUrl: './portfolio-popover.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioPopoverComponent implements AfterViewInit, OnDestroy {
  public readonly holding = input.required<Holding>();
  /** Trailing TWRR fraction for the holding (computed by parent pages); falls back to holding.twrr. */
  public readonly twrr = input<number | undefined>(undefined);

  private readonly triggerRef = viewChild<ElementRef<HTMLElement>>('trigger');
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');

  private popover?: Popover;

  public readonly Direction = Direction;

  protected readonly stats = computed((): PopoverStat[] => {
    const holding = this.holding();
    return [
      {
        label: 'Avg Price',
        value: this.formatMoney(holding.averagePrice),
      },
      {
        label: 'Quantity',
        value: holding.quantity == null ? '--' : `${holding.quantity}`,
      },
      {
        label: 'Investment',
        value: this.formatMoney(holding.investment),
      },
      {
        label: 'Current Value',
        value: this.formatMoney(holding.marketValue),
      },
      {
        label: 'Total P/L',
        value: this.formatMoney(holding.totalProfitLoss?.value),
        direction: holding.totalProfitLoss?.direction,
      },
      {
        label: 'Total P/L %',
        value:
          holding.totalProfitLoss?.percentage == null
            ? '--'
            : `${holding.totalProfitLoss.percentage.toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}%`,
        direction: holding.totalProfitLoss?.direction,
      },
      {
        label: 'XIRR',
        value: this.formatPercent(this.visibleFraction(holding.xirr, holding)),
        direction: this.directionFor(
          this.visibleFraction(holding.xirr, holding),
        ),
      },
      {
        label: 'TWRR (5Y)',
        value: this.formatPercent(
          this.visibleFraction(this.twrr() ?? holding.twrr, holding),
        ),
        direction: this.directionFor(
          this.visibleFraction(this.twrr() ?? holding.twrr, holding),
        ),
      },
    ];
  });

  private visibleFraction(
    fraction: number | undefined,
    holding: Holding,
  ): number | undefined {
    if (fraction === undefined) return undefined;
    const firstDate = Math.min(
      ...(holding.transactions ?? []).map((t) => t.date),
    );
    if (
      !Number.isFinite(firstDate) ||
      Date.now() - firstDate < 30 * 24 * 60 * 60 * 1000
    ) {
      return undefined;
    }

    return fraction;
  }

  private directionFor(fraction: number | undefined): Direction | undefined {
    if (fraction === undefined) return undefined;

    return fraction >= 0 ? Direction.UP : Direction.DOWN;
  }

  private formatPercent(fraction: number | undefined): string {
    if (fraction === undefined) return '--';

    return `${(fraction * 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}%`;
  }

  ngAfterViewInit(): void {
    const trigger = this.triggerRef()?.nativeElement;
    const panel = this.panelRef()?.nativeElement;
    if (!trigger || !panel) return;
    // Real Flowbite popover: auto placement flips to stay inside the
    // viewport, hover/tap toggles, outside click and Escape dismiss.
    this.popover = new Popover(panel, trigger, {
      placement: 'auto',
      triggerType: 'hover',
      offset: 10,
    });
  }

  ngOnDestroy(): void {
    this.popover?.destroy();
  }

  private formatMoney(value: number | null | undefined): string {
    if (value === null || value === undefined) return '--';
    return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
