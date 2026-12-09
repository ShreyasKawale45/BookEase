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

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static BookingSettingsModel Parse(string? json) =>
        string.IsNullOrWhiteSpace(json) ? new() : JsonSerializer.Deserialize<BookingSettingsModel>(json, Json) ?? new();

    public string ToJson() => JsonSerializer.Serialize(this, Json);
}
