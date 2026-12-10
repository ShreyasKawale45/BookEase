import { changeCopy, changeToast, updateBody } from './admin-actions';

describe('admin business changes', () => {
  it('sends only the field that changes', () => {
    expect(updateBody({ kind: 'plan', plan: 'pro' })).toEqual({ plan: 'pro' });
    expect(updateBody({ kind: 'active', isActive: false }, '  Spam  ')).toEqual({ isActive: false, reason: 'Spam' });
    expect(updateBody({ kind: 'active', isActive: true }, '   ')).toEqual({ isActive: true });
    expect(updateBody({ kind: 'plan', plan: 'free' }, null)).toEqual({ plan: 'free' });
  });

  it('words the confirm dialog', () => {
    const suspend = changeCopy({ kind: 'active', isActive: false }, 'Glow Studio');
    expect(suspend.title).toBe('Suspend Glow Studio?');
    expect(suspend.danger).toBe(true);
    expect(changeCopy({ kind: 'active', isActive: true }, 'Glow Studio').danger).toBe(false);
    expect(changeCopy({ kind: 'plan', plan: 'pro' }, 'Glow Studio').confirmLabel).toBe('Move to Pro');
    expect(changeCopy({ kind: 'plan', plan: 'free' }, ' ').title).toBe('Move this business to Free?');
  });

  it('confirms with a toast', () => {
    expect(changeToast({ kind: 'plan', plan: 'free' }, 'Pawfect')).toBe('Pawfect is now on Free');
    expect(changeToast({ kind: 'active', isActive: true }, 'Pawfect')).toBe('Pawfect reactivated');
  });
});
