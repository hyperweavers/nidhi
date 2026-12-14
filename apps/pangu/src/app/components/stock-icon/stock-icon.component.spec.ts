import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StockIconComponent, StockIconVariant } from './stock-icon.component';

@Component({
  selector: 'app-stock-icon-host-test',
  imports: [StockIconComponent],
  template: `<app-stock-icon class="mx-3" [stockId]="'12345'" />`,
})
class StockIconHostTestComponent {}

describe('StockIconComponent', () => {
  let component: StockIconComponent;
  let fixture: ComponentFixture<StockIconComponent>;

  const setup = async (
    stockId: string | number | null | undefined,
    variant?: StockIconVariant,
  ): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [StockIconComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(StockIconComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('stockId', stockId);
    if (variant) {
      fixture.componentRef.setInput('variant', variant);
    }
    fixture.detectChanges();
  };

  const img = (): HTMLImageElement | null =>
    fixture.nativeElement.querySelector('img');

  const placeholder = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('span');

  it('should create', async () => {
    await setup('12345');
    expect(component).toBeTruthy();
  });

  it('should render the ETM logo image for a stock id', async () => {
    await setup('12345');
    expect(img()?.getAttribute('src')).toBe(
      'https://etcompanylogos.indiatimes.com/logos/12345_logo.png',
    );
    expect(placeholder()).toBeNull();
  });

  it('should support numeric stock ids', async () => {
    await setup(42);
    expect(img()?.getAttribute('src')).toContain('/logos/42_logo.png');
  });

  it('should URL-encode the stock id', async () => {
    await setup('a/b c');
    expect(img()?.getAttribute('src')).toContain('/logos/a%2Fb%20c_logo.png');
  });

  it.each([undefined, null, '', '   '])(
    'should render the placeholder without an image for id %p',
    async (stockId) => {
      await setup(stockId);
      expect(img()).toBeNull();
      expect(placeholder()).not.toBeNull();
      expect(placeholder()?.querySelector('svg')).not.toBeNull();
    },
  );

  it('should fall back to the placeholder when the image fails to load', async () => {
    await setup('99999');
    expect(img()).not.toBeNull();

    img()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(img()).toBeNull();
    expect(placeholder()).not.toBeNull();
  });

  it('should retry the image when the stock id changes after a failure', async () => {
    await setup('99999');
    img()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(img()).toBeNull();

    fixture.componentRef.setInput('stockId', '12345');
    fixture.detectChanges();

    expect(img()?.getAttribute('src')).toBe(
      'https://etcompanylogos.indiatimes.com/logos/12345_logo.png',
    );
    expect(placeholder()).toBeNull();
  });

  it('should use the small size by default', async () => {
    await setup('12345');
    expect(img()?.className).toContain('size-6');
  });

  it('should use the medium size for the md variant image', async () => {
    await setup('12345', 'md');
    expect(img()?.className).toContain('size-8');
  });

  it('should use the medium size for the md variant placeholder', async () => {
    await setup(undefined, 'md');
    expect(placeholder()?.className).toContain('size-8');
  });

  it('should use the large size for the lg variant image', async () => {
    await setup('12345', 'lg');
    expect(img()?.className).toContain('size-10');
  });

  it('should use the large size for the lg variant placeholder', async () => {
    await setup(undefined, 'lg');
    expect(placeholder()?.className).toContain('size-10');
  });

  it('should use the responsive extra-large size for the xl variant', async () => {
    await setup('12345', 'xl');
    expect(img()?.className).toContain('size-12');
    expect(img()?.className).toContain('sm:size-14');
  });

  it('should keep the placeholder visible on light and dark surfaces', async () => {
    await setup(undefined);
    const classes = placeholder()?.className ?? '';
    expect(classes).toContain('bg-gray-200');
    expect(classes).toContain('dark:bg-gray-900');
    expect(classes).toContain('dark:border-gray-600');
  });

  it('should lazy-load the image', async () => {
    await setup('12345');
    expect(img()?.getAttribute('loading')).toBe('lazy');
  });

  it('should apply its Tailwind host classes', async () => {
    await setup('12345');
    expect(fixture.nativeElement.classList.contains('inline-flex')).toBe(true);
    expect(fixture.nativeElement.classList.contains('shrink-0')).toBe(true);
  });

  it('should merge host classes with classes from the usage site', async () => {
    await TestBed.configureTestingModule({
      imports: [StockIconHostTestComponent],
    }).compileComponents();

    const hostFixture = TestBed.createComponent(StockIconHostTestComponent);
    hostFixture.detectChanges();

    const iconEl = hostFixture.nativeElement.querySelector('app-stock-icon');
    expect(iconEl.classList.contains('inline-flex')).toBe(true);
    expect(iconEl.classList.contains('shrink-0')).toBe(true);
    expect(iconEl.classList.contains('mx-3')).toBe(true);
  });
});
