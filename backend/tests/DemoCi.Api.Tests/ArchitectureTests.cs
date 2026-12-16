using System.Reflection;
using System.Text.RegularExpressions;
using NetArchTest.Rules;
using Shouldly;
using ArchResult = NetArchTest.Rules.TestResult;

namespace DemoCi.Api.Tests;

/// <summary>
/// The guard of the architecture (ADR 0001 of services): the compiler does not stop a forbidden dependency
/// between features, these rules do. Never weaken them; a code shared by two features moves to Shared/.
/// A feature is one action, Features/&lt;Subject&gt;/&lt;Action&gt;/: two actions of the same subject are two features.
/// </summary>
public sealed class ArchitectureTests
{
    private const string Root = "DemoCi";
    private const string Features = Root + ".Api.Features";
    private static readonly Assembly Api = typeof(Program).Assembly;
    private static readonly Assembly Contracts = Assembly.Load(Root + ".Contracts");

    /// <summary>The features of the API, as "Subject.Action".</summary>
    public static TheoryData<string> FeatureNames()
    {
        var data = new TheoryData<string>();
        foreach (var feature in Api.GetTypes()
            .Select(type => type.Namespace)
            .OfType<string>()
            .Where(ns => ns.StartsWith(Features + ".", StringComparison.Ordinal))
            .Select(ns => ns[(Features.Length + 1)..].Split('.'))
            .Where(parts => parts.Length >= 2)
            .Select(parts => $"{parts[0]}.{parts[1]}")
            .Distinct(StringComparer.Ordinal))
        {
            data.Add(feature);
        }
        return data;
    }

    [Fact]
    public void Features_AreFound()
    {
        FeatureNames().ShouldNotBeEmpty();
    }

    [Fact]
    public void Features_EveryTypeSitsInASubjectAndActionFolder()
    {
        var misplaced = Api.GetTypes()
            .Where(type => type.Namespace is { } ns
                && (ns == Features || (ns.StartsWith(Features + ".", StringComparison.Ordinal) && !ns[(Features.Length + 1)..].Contains('.', StringComparison.Ordinal))))
            .Select(type => type.FullName)
            .ToArray();

        misplaced.ShouldBeEmpty("Une fonctionnalité vit dans Features/<Sujet>/<Action>/ ; le code partagé, dans Shared/.");
    }

    [Theory]
    [MemberData(nameof(FeatureNames))]
    public void Feature_WhenAnyOtherFeature_DoesNotDependOnIt(string feature)
    {
        // NetArchTest compares namespaces segment by segment: Contact.Send is not Contact.SendAll.
        var others = FeatureNames()
            .Select(row => row.Data)
            .Where(other => other != feature)
            .Select(other => $"{Features}.{other}")
            .ToArray();

        var result = Types.InAssembly(Api)
            .That().ResideInNamespaceMatching($"^{Regex.Escape($"{Features}.{feature}")}(\\.|$)")
            .ShouldNot().HaveDependencyOnAny(others)
            .GetResult();

        result.IsSuccessful.ShouldBeTrue(Failing(result));
    }

    [Fact]
    public void Data_WhenOutsideFeaturesAndShared_IsNotUsed()
    {
        var result = Types.InAssembly(Api)
            .That().DoNotResideInNamespaceMatching($"^{Regex.Escape(Root + ".Api.")}(Features|Shared)(\\.|$)")
            .ShouldNot().HaveDependencyOn(Root + ".Data")
            .GetResult();

        result.IsSuccessful.ShouldBeTrue(Failing(result));
    }

    [Fact]
    public void Contracts_DependsOnNothingOfTheApp()
    {
        var result = Types.InAssembly(Contracts)
            .ShouldNot().HaveDependencyOnAny(Root + ".Api", Root + ".Data")
            .GetResult();

        result.IsSuccessful.ShouldBeTrue(Failing(result));
    }

    private static string Failing(ArchResult result) =>
        "En cause : " + string.Join(", ", result.FailingTypeNames ?? []);
}
