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

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static BookingSettingsModel Parse(string? json) =>
        string.IsNullOrWhiteSpace(json) ? new() : JsonSerializer.Deserialize<BookingSettingsModel>(json, Json) ?? new();

    public string ToJson() => JsonSerializer.Serialize(this, Json);
}
