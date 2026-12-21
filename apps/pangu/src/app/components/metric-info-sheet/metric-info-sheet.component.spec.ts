import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MetricInfoSheetComponent } from './metric-info-sheet.component';

describe('MetricInfoSheetComponent', () => {
  let component: MetricInfoSheetComponent;
  let fixture: ComponentFixture<MetricInfoSheetComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MetricInfoSheetComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MetricInfoSheetComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('close emits closed', () => {
    const closed = jest.fn();
    component.closed.subscribe(closed);
    component.close();
    expect(closed).toHaveBeenCalled();
  });

  it('backdrop click closes only when clicking the backdrop itself', () => {
    const closed = jest.fn();
    component.closed.subscribe(closed);
    const backdrop = {};
    component.onBackdropClick({
      target: {},
      currentTarget: backdrop,
    } as never);
    expect(closed).not.toHaveBeenCalled();
    component.onBackdropClick({
      target: backdrop,
      currentTarget: backdrop,
    } as never);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('renders the XIRR explanation when metric is xirr', () => {
    fixture.componentRef.setInput('metric', 'xirr');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('What is XIRR?');
    expect(fixture.nativeElement.textContent).toContain('32.9%');
  });

  it('renders the TWRR explanation when metric is twrr', () => {
    fixture.componentRef.setInput('metric', 'twrr');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('What is TWRR (5Y)?');
  });
});
