using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BookEase.Infrastructure.Persistence.Configurations;

internal static class ConfigExtensions
{
    /// <summary>nvarchar(max) column constrained with CHECK (ISJSON(col) = 1).</summary>
    public static void JsonColumn<T>(this EntityTypeBuilder<T> b, string property, string table, bool required = false) where T : class
    {
        b.Property(property).HasColumnType("nvarchar(max)").IsRequired(required);
        var check = required ? $"ISJSON([{property}]) = 1" : $"[{property}] IS NULL OR ISJSON([{property}]) = 1";
        b.ToTable(t => t.HasCheckConstraint($"CK_{table}_{property}_Json", check));
    }
}
