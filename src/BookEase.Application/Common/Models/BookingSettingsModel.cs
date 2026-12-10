using System.Text.Json;
using System.Text.Json.Serialization;

namespace BookEase.Application.Common.Models;

/// <summary>Shape of Businesses.BookingSettings (JSON). Opening hours act as the default for new staff.</summary>
public sealed class BookingSettingsModel
{
    public List<HoursRangeDto> OpeningHours { get; set; } = [];
    public int LeadTimeMinutes { get; set; } = 60;
    public int MaxAdvanceDays { get; set; } = 60;
    public int SlotStepMinutes { get; set; } = 15;
    public bool AutoConfirm { get; set; } = true;
    public int FreeCancellationHours { get; set; } = 24;
    /// <summary>Refund online payments automatically when a customer cancels inside the free window.</summary>
    public bool AutoRefundOnCancel { get; set; } = true;
    /// <summary>When auto-refunding, keep the booking's deposit (non-refundable deposits).</summary>
    public bool KeepDepositOnCancel { get; set; }
    /// <summary>Minutes an unpaid online booking holds its slot.</summary>
    public int PaymentHoldMinutes { get; set; } = 10;
    /// <summary>Which messages go out automatically, and the reminder wording.</summary>
    public ReminderSettingsModel Reminders { get; set; } = new();

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static BookingSettingsModel Parse(string? json) =>
        string.IsNullOrWhiteSpace(json) ? new() : JsonSerializer.Deserialize<BookingSettingsModel>(json, Json) ?? new();

    public string ToJson() => JsonSerializer.Serialize(this, Json);
}

public sealed class ReminderSettingsModel
{
    public bool EmailConfirmations { get; set; } = true;
    public bool EmailReminders { get; set; } = true;
    /// <summary>Hours before the start to send a reminder (e.g. 24 and 2).</summary>
    public List<int> ReminderHours { get; set; } = [24, 2];
    public bool EmailCancellations { get; set; } = true;
    public bool EmailReceipts { get; set; } = true;
    /// <summary>Ask clients for a review a couple of hours after a completed booking.</summary>
    public bool EmailReviewRequests { get; set; } = true;
    public bool OwnerDailySummary { get; set; } = true;
    /// <summary>Business-local hour (0-23) the owner's daily summary goes out.</summary>
    public int DailySummaryHour { get; set; } = 8;
    /// <summary>Reminder wording with {client_name} {service} {date} {time} {business} {link}; null = the default.
    /// Set from the trade theme at onboarding.</summary>
    public string? Template { get; set; }
}
