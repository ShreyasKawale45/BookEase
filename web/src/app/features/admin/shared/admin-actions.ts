import { AdminUpdateBusinessRequest, SubscriptionPlan } from '../../../core/api/models';

/** One platform action on a business: a plan change or suspend / reactivate. */
export type BusinessChange = { kind: 'plan'; plan: SubscriptionPlan } | { kind: 'active'; isActive: boolean };

export interface ChangeCopy {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  icon: string;
}

/** Confirm-dialog wording for a change. */
export function changeCopy(change: BusinessChange, businessName: string): ChangeCopy {
  const name = businessName.trim() || 'this business';
  if (change.kind === 'active') {
    return change.isActive
      ? {
          title: `Reactivate ${name}?`,
          message: 'Their public booking page comes back online and the team can open their dashboard again.',
          confirmLabel: 'Reactivate',
          danger: false,
          icon: 'rotate-ccw',
        }
      : {
          title: `Suspend ${name}?`,
          message: 'Their public booking page goes offline and the team loses dashboard access until you reactivate it. Nothing is deleted.',
          confirmLabel: 'Suspend business',
          danger: true,
          icon: 'user-x',
        };
  }
  return change.plan === 'pro'
    ? {
        title: `Move ${name} to Pro?`,
        message: 'Pro features turn on right away. No subscription is created and nothing is charged.',
        confirmLabel: 'Move to Pro',
        danger: false,
        icon: 'crown',
      }
    : {
        title: `Move ${name} to Free?`,
        message: 'Pro features turn off right away. This does not cancel a Razorpay subscription — a later payment can switch the plan back to Pro.',
        confirmLabel: 'Move to Free',
        danger: true,
        icon: 'trending-down',
      };
}

/** PATCH body with only the field that changes, plus the reason when one was given. */
export function updateBody(change: BusinessChange, reason?: string | null): AdminUpdateBusinessRequest {
  const body: Partial<AdminUpdateBusinessRequest> = change.kind === 'plan' ? { plan: change.plan } : { isActive: change.isActive };
  const r = reason?.trim();
  if (r) body.reason = r;
  // The generated type lists every field; the API treats a missing one as "unchanged".
  return body as AdminUpdateBusinessRequest;
}

/** Success toast for a change. */
export function changeToast(change: BusinessChange, businessName: string): string {
  if (change.kind === 'active') return `${businessName} ${change.isActive ? 'reactivated' : 'suspended'}`;
  return `${businessName} is now on ${change.plan === 'pro' ? 'Pro' : 'Free'}`;
}
