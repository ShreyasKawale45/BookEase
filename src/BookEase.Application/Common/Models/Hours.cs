using System.Globalization;
using BookEase.Domain.Entities;
using FluentValidation;

namespace BookEase.Application.Common.Models;

/// <summary>One open range on a weekday (0 = Sunday). A closed day has no ranges.</summary>
public sealed record HoursRangeDto(int Weekday, string Start, string End)
{
    public static HoursRangeDto From(StaffHours h) => new(h.Weekday, Format(h.StartTime), Format(h.EndTime));
    public static string Format(TimeOnly t) => t.ToString("HH:mm", CultureInfo.InvariantCulture);

    internal TimeOnly StartTime => Parse(Start);
    internal TimeOnly EndTime => Parse(End);

    public static bool TryParse(string? value, out TimeOnly time) =>
        TimeOnly.TryParseExact(value, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out time);
    private static TimeOnly Parse(string value) => TryParse(value, out var t) ? t : default;
}

public sealed class HoursRangeValidator : AbstractValidator<HoursRangeDto>
{
    public HoursRangeValidator()
    {
        RuleFor(x => x.Weekday).InclusiveBetween(0, 6);
        RuleFor(x => x.Start).Must(v => HoursRangeDto.TryParse(v, out _)).WithMessage("Use HH:mm (24h).");
        RuleFor(x => x.End).Must(v => HoursRangeDto.TryParse(v, out _)).WithMessage("Use HH:mm (24h).");
        RuleFor(x => x.End)
            .Must((x, _) => x.StartTime < x.EndTime)
            .When(x => HoursRangeDto.TryParse(x.Start, out _) && HoursRangeDto.TryParse(x.End, out _))
            .WithMessage("End time must be after start time.");
    }
}

/// <summary>Validates a weekly schedule: each range is well-formed and ranges on one day don't overlap.</summary>
public sealed class HoursListValidator : AbstractValidator<IReadOnlyList<HoursRangeDto>>
{
    public HoursListValidator()
    {
        RuleFor(x => x.Count).LessThanOrEqualTo(42).OverridePropertyName("").WithMessage("Too many time ranges.");
        RuleForEach(x => x).NotNull().SetValidator(new HoursRangeValidator());
        RuleFor(x => x)
            .Must(HoursRules.NoOverlaps)
            .When(list => list.All(r => r is not null && HoursRangeDto.TryParse(r.Start, out _) && HoursRangeDto.TryParse(r.End, out _)))
            .WithMessage("Time ranges on the same day must not overlap.");
    }
}

public static class HoursRules
{
    public static bool NoOverlaps(IReadOnlyList<HoursRangeDto> ranges) =>
        ranges.GroupBy(r => r.Weekday).All(day =>
        {
            var ordered = day.OrderBy(r => r.StartTime).ToList();
            for (var i = 1; i < ordered.Count; i++)
                if (ordered[i].StartTime < ordered[i - 1].EndTime) return false;
            return true;
        });

    public static List<StaffHours> ToEntities(IEnumerable<HoursRangeDto> ranges, Guid businessId, Guid staffId) =>
        ranges.Select(r => new StaffHours
        {
            BusinessId = businessId, StaffId = staffId, Weekday = (byte)r.Weekday,
            StartTime = r.StartTime, EndTime = r.EndTime
        }).ToList();

    public static List<HoursRangeDto> Sorted(IEnumerable<HoursRangeDto> ranges) =>
        ranges.OrderBy(r => r.Weekday).ThenBy(r => r.Start, StringComparer.Ordinal).ToList();
}
