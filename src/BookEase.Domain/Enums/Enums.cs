namespace BookEase.Domain.Enums;

// All enums are stored as tinyint via EF value conversion. Explicit values keep the DB stable.

public enum Trade : byte { Salon = 1, Physio = 2, Tutor = 3, Driving = 4, Detailing = 5, Pet = 6 }

public enum MemberRole : byte { Owner = 1, Staff = 2 }

public enum DepositType : byte { None = 0, Fixed = 1, Percent = 2 }

public enum BookingStatus : byte
{
    PendingPayment = 0, // slot held while an online payment is in progress (HoldExpiresAt)
    Pending = 1,
    Confirmed = 2,
    Completed = 3,
    Cancelled = 4,
    NoShow = 5
}

public enum BookingSource : byte { Online = 1, Manual = 2 }

public enum PaymentStatusSummary : byte { Unpaid = 0, Partial = 1, Paid = 2, Refunded = 3 }

public enum PaymentProviderType : byte { Cash = 1, UpiManual = 2, Razorpay = 3, Stripe = 4 }

public enum PaymentMethod : byte { Cash = 1, Upi = 2, Card = 3, Netbanking = 4, Wallet = 5, Other = 6 }

public enum PaymentStatus : byte { Created = 0, Pending = 1, Succeeded = 2, Failed = 3, Refunded = 4 }

public enum ReminderChannel : byte { Email = 1, WhatsApp = 2 }

public enum ReminderStatus : byte { Scheduled = 0, Sent = 1, Failed = 2, Cancelled = 3 }

public enum ReminderKind : byte { Confirmation = 1, Reminder = 2, Cancellation = 3, Receipt = 4, DailySummary = 5, ReviewRequest = 6 }

public enum SubscriptionPlan : byte { Free = 0, Pro = 1 }

public enum BillingInterval : byte { Monthly = 1, Yearly = 2 }

/// <summary>Mirrors Razorpay subscription states we care about.</summary>
public enum SubscriptionStatus : byte { Created = 0, Active = 1, Halted = 2, Cancelled = 3, Completed = 4, Expired = 5 }

public static class Roles
{
    public const string Owner = "Owner";
    public const string Staff = "Staff";
    public const string SuperAdmin = "SuperAdmin";
}
