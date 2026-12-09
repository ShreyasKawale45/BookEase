using BookEase.Application.Features.Auth;
using BookEase.Application.Features.Services;
using BookEase.Application.Features.Settings;
using BookEase.Application.Features.Staff;
using BookEase.Domain.Entities;
using Riok.Mapperly.Abstractions;

namespace BookEase.Application.Common.Mapping;

/// <summary>Compile-time generated mappings (Mapperly). Collections/joins are mapped by hand in handlers.</summary>
[Mapper(RequiredMappingStrategy = RequiredMappingStrategy.Target)]
public static partial class Mappers
{
    public static partial BusinessSummaryDto ToSummary(this Business source);

    public static partial BusinessProfileDto ToProfile(this Business source);

    [MapperRequiredMapping(RequiredMappingStrategy.Source)]
    public static partial void ApplyTo(this UpdateProfileCommand source, Business target);

    [MapperRequiredMapping(RequiredMappingStrategy.Source)]
    [MapperIgnoreSource(nameof(ServiceUpsertRequest.StaffIds))]
    public static partial void ApplyTo(this ServiceUpsertRequest source, Service target);

    [MapperRequiredMapping(RequiredMappingStrategy.Source)]
    [MapperIgnoreSource(nameof(StaffUpsertRequest.ServiceIds))]
    public static partial void ApplyTo(this StaffUpsertRequest source, Domain.Entities.Staff target);
}
