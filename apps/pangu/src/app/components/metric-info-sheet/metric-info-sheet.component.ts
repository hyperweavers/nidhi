import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

export type MetricInfoKind = 'xirr' | 'twrr';

@Component({
  selector: 'app-metric-info-sheet',
  imports: [CommonModule],
  templateUrl: './metric-info-sheet.component.html',
  styleUrl: './metric-info-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricInfoSheetComponent {
  public readonly metric = input<MetricInfoKind | undefined>(undefined);
  public readonly closed = output<void>();

  public close(): void {
    this.closed.emit();
  }

  public onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }
}
