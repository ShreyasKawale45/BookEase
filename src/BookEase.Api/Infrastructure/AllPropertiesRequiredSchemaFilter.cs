using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace BookEase.Api.Infrastructure;

/// <summary>The API always serialises every property (nulls included), so every property is "required"
/// in the OpenAPI schema; nullability is expressed separately via <c>nullable</c>. This makes generated
/// TypeScript types read <c>bio: string | null</c> instead of <c>bio?: string | null</c>.</summary>
public sealed class AllPropertiesRequiredSchemaFilter : ISchemaFilter
{
    public void Apply(OpenApiSchema schema, SchemaFilterContext context)
    {
        if (schema.Properties is { Count: > 0 })
            schema.Required = new SortedSet<string>(schema.Properties.Keys);
    }
}
