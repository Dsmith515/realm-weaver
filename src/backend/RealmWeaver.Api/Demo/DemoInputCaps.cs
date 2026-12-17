using Microsoft.Extensions.Options;

using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// The demo's size caps (ADR 0015), checked like any other request validation: a realm's width, height and event count
/// when a visitor asks for them, and the length of a note. The generator's own limits (<c>GeneratorLimits</c>) don't
/// change, so generated output doesn't either (ADR 0002). A size the visitor leaves out is chosen within the cap when the
/// realm is woven (<see cref="RealmSizeCap"/>).
/// </summary>
public static class DemoInputCaps
{
    /// <summary>For <c>AddEndpointFilterFactory</c>: an endpoint whose body has nothing capped gets no filter at all.</summary>
    public static EndpointFilterDelegate Filter(EndpointFilterFactoryContext factory, EndpointFilterDelegate next)
    {
        var bodyIndex = Array.FindIndex(factory.MethodInfo.GetParameters(), p => p.ParameterType == typeof(QuickWeaveRequest)
            || p.ParameterType == typeof(RitualSelection)
            || p.ParameterType == typeof(RitualPreviewRequest)
            || p.ParameterType == typeof(InventoryNotesInput));
        if (bodyIndex < 0)
        {
            return next;
        }

        var demo = factory.ApplicationServices.GetRequiredService<IOptions<DemoModeOptions>>().Value;
        return context =>
        {
            var errors = Check(context.Arguments[bodyIndex], demo);
            return errors.IsValid ? next(context) : ValueTask.FromResult<object?>(Problems.Validation(errors.ToDictionary()));
        };
    }

    /// <summary>The caps <paramref name="body"/> goes over, keyed like the module's own validation errors.</summary>
    public static ValidationErrors Check(object? body, DemoModeOptions demo)
    {
        var errors = new ValidationErrors();
        switch (body)
        {
            case QuickWeaveRequest weave:
                CheckRealm(errors, demo, weave.Width, weave.Height, weave.EventCount);
                break;
            case RitualSelection ritual:
                CheckRealm(errors, demo, ritual.Width, ritual.Height, ritual.EventCount);
                break;
            case RitualPreviewRequest preview:
                CheckRealm(errors, demo, preview.Width, preview.Height, preview.EventCount);
                break;
            case InventoryNotesInput notes:
                errors.Require((notes.Notes ?? string.Empty).Trim().Length <= demo.MaxNotesLength, "notes",
                    $"In the demo, notes are at most {demo.MaxNotesLength} characters.");
                break;
        }

        return errors;
    }

    private static void CheckRealm(ValidationErrors errors, DemoModeOptions demo, int? width, int? height, int? eventCount)
    {
        errors.Require(width is null || width <= demo.MaxRealmSize, "width", $"In the demo, realms are at most {demo.MaxRealmSize} tiles wide.");
        errors.Require(height is null || height <= demo.MaxRealmSize, "height", $"In the demo, realms are at most {demo.MaxRealmSize} tiles high.");
        errors.Require(eventCount is null || eventCount <= demo.MaxEventCount, "eventCount", $"In the demo, realms have at most {demo.MaxEventCount} events.");
    }
}
