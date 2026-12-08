import { describe, expect, it } from "vitest";
import type { ParameterDefinition, SourceCitation } from "./types";
import {
  formatLength,
  formatParameterValue,
  formatUsd,
  formatWeight,
  parseLengthToMm,
  parseWeightToGrams,
} from "./units";

const SAMPLE_SOURCE: SourceCitation = {
  url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
  kind: "official",
  checkedAt: "2026-12-07",
};

describe("units.ts - length & weight parsing and formatting", () => {
  it("parses diverse imperial and metric length strings to integer millimeters", () => {
    expect(parseLengthToMm("9 ft 6 in")).toBe(2896);
    expect(parseLengthToMm("9' 6\"")).toBe(2896);
    expect(parseLengthToMm("9′ 6″")).toBe(2896);
    expect(parseLengthToMm("9′ 6′′")).toBe(2896);
    expect(parseLengthToMm("9' 6''")).toBe(2896);
    expect(parseLengthToMm("9.5 ft")).toBe(2896);
    expect(parseLengthToMm("114 in")).toBe(2896);
    expect(parseLengthToMm('114"')).toBe(2896);
    expect(parseLengthToMm("108 in")).toBe(2743);
    expect(parseLengthToMm("10'")).toBe(3048);
    expect(parseLengthToMm("2 1/2 in")).toBe(64);
    expect(parseLengthToMm("9 ft 6 1/2 in")).toBe(2908);
    expect(parseLengthToMm("2.9 m")).toBe(2900);
    expect(parseLengthToMm("290 cm")).toBe(2900);
    expect(parseLengthToMm("2,896 mm")).toBe(2896);
    expect(parseLengthToMm(2896)).toBe(2896);
    expect(parseLengthToMm(114, "in")).toBe(2896);
    expect(parseLengthToMm("10", "ft")).toBe(3048);
  });

  it("throws clear errors on invalid, zero, or negative length inputs", () => {
    expect(() => parseLengthToMm("")).toThrow();
    expect(() => parseLengthToMm(0)).toThrow();
    expect(() => parseLengthToMm(-100)).toThrow();
    expect(() => parseLengthToMm("-5 ft")).toThrow();
    expect(() => parseLengthToMm("0 in")).toThrow();
    expect(() => parseLengthToMm("12 kg")).toThrow();
    expect(() => parseLengthToMm("not a length")).toThrow();
    expect(() => parseLengthToMm(Number.NaN)).toThrow();
    expect(() => parseLengthToMm(1e308, "m")).toThrow(RangeError);
    expect(() => parseLengthToMm("99999999999999999999 m")).toThrow(RangeError);
    expect(() => parseLengthToMm(`1${"0".repeat(400)}/1 in`)).toThrow(RangeError);
    expect(() => parseLengthToMm("1/0 in")).toThrow(RangeError);
  });

  it("parses weights into positive integer grams", () => {
    expect(parseWeightToGrams("12.5 lb")).toBe(5670);
    expect(parseWeightToGrams("12.5 lbs")).toBe(5670);
    expect(parseWeightToGrams("5.67 kg")).toBe(5670);
    expect(parseWeightToGrams("4 lb 8 oz")).toBe(2041);
    expect(parseWeightToGrams("16 oz")).toBe(454);
    expect(parseWeightToGrams(5670)).toBe(5670);
    expect(parseWeightToGrams(2.5, "kg")).toBe(2500);
  });

  it("throws clear errors on invalid or non-positive weight inputs", () => {
    expect(() => parseWeightToGrams("")).toThrow();
    expect(() => parseWeightToGrams(0)).toThrow();
    expect(() => parseWeightToGrams(-5)).toThrow();
    expect(() => parseWeightToGrams("-2 lb")).toThrow();
    expect(() => parseWeightToGrams("10 ft")).toThrow();
    expect(() => parseWeightToGrams(1e308, "kg")).toThrow(RangeError);
    expect(() => parseWeightToGrams("99999999999999999999 kg")).toThrow(RangeError);
  });

  it("formats lengths cleanly across imperial and metric systems", () => {
    expect(formatLength(2896, "imperial")).toBe("9' 6\"");
    expect(formatLength(3048, "imperial")).toBe("10' 0\"");
    expect(formatLength(2743, "imperial")).toBe("9' 0\"");
    expect(formatLength(60, "imperial")).toBe('2.4"');
    expect(formatLength(303, "imperial")).toBe('11.9"');
    expect(formatLength(304, "imperial")).toBe("1' 0\"");
    expect(formatLength(2896, "imperial", { precision: "inches_only" })).toBe('114"');
    expect(formatLength(152, "imperial", { precision: "feet_inches" })).toBe("0' 6\"");
    expect(formatLength(0, "imperial")).toBe('0"');

    expect(formatLength(2896, "metric")).toBe("2.90 m");
    expect(formatLength(2743, "metric")).toBe("2.74 m");
    expect(formatLength(60, "metric")).toBe("6.0 cm");
    expect(formatLength(305, "metric")).toBe("30.5 cm");
    expect(formatLength(996, "metric")).toBe("99.6 cm");
    expect(formatLength(999.4, "metric")).toBe("99.9 cm");
    expect(formatLength(999.6, "metric")).toBe("1.00 m");
    expect(formatLength(1000, "metric")).toBe("1.00 m");
    expect(formatLength(994, "metric", { metricDecimals: 0 })).toBe("99 cm");
    expect(formatLength(995, "metric", { metricDecimals: 0 })).toBe("1.00 m");
    expect(formatLength(996, "metric", { metricDecimals: 0 })).toBe("1.00 m");
    expect(formatLength(0, "metric")).toBe("0 mm");
  });

  it("formats weights and USD amounts accurately", () => {
    expect(formatWeight(5670, "imperial")).toBe("12.5 lb");
    expect(formatWeight(148, "imperial")).toBe("0.33 lb");
    expect(formatWeight(5670, "metric")).toBe("5.67 kg");
    expect(formatWeight(148, "metric")).toBe("148 g");
    expect(formatWeight(999.4, "metric")).toBe("999 g");
    expect(formatWeight(999.6, "metric")).toBe("1.00 kg");
    expect(formatWeight(0, "imperial")).toBe("0 lb");
    expect(formatWeight(0, "metric")).toBe("0 g");

    expect(formatUsd(2999)).toBe("$2,999");
    expect(formatUsd(159.99)).toBe("$159.99");
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(-500)).toBe("-$500");
  });

  it("formats present and missing ParameterValueRecord entries", () => {
    const ceilingParam: ParameterDefinition = {
      key: "min_ceiling_height_mm",
      label: "Min Ceiling Height",
      description: "Minimum ceiling height",
      group: "space",
      type: "number",
      unit: "mm",
    };

    expect(
      formatParameterValue(ceilingParam, { status: "present", value: 2896, source: SAMPLE_SOURCE }, "imperial"),
    ).toBe("9' 6\"");
    expect(
      formatParameterValue(ceilingParam, { status: "present", value: 2896, source: SAMPLE_SOURCE }, "metric"),
    ).toBe("2.90 m");
    expect(formatParameterValue(ceilingParam, { status: "missing", reason: "not_disclosed" }, "imperial")).toBe(
      "Not disclosed by manufacturer",
    );

    const ratioParam: ParameterDefinition = {
      key: "throw_ratio_min",
      label: "Min Throw Ratio",
      description: "Throw ratio",
      group: "optics",
      type: "number",
      unit: "ratio",
    };
    expect(
      formatParameterValue(ratioParam, { status: "present", value: 0.69, source: SAMPLE_SOURCE }, "imperial"),
    ).toBe("0.69:1");

    const platformsParam: ParameterDefinition = {
      key: "supported_platforms",
      label: "Platforms",
      description: "Supported OS",
      group: "system",
      type: "multi_enum",
      unit: null,
      options: ["windows", "ios", "ipados"],
    };
    expect(
      formatParameterValue(
        platformsParam,
        { status: "present", value: ["windows", "ios", "ipados"], source: SAMPLE_SOURCE },
        "imperial",
      ),
    ).toBe("Windows, iOS, iPadOS");

    const spinParam: ParameterDefinition = {
      key: "spin_rate",
      label: "Spin Rate",
      description: "Spin measurement",
      group: "metrics",
      type: "boolean",
      unit: null,
      supportsMeasurementMethod: true,
    };
    expect(
      formatParameterValue(
        spinParam,
        { status: "present", value: true, method: "measured", source: SAMPLE_SOURCE },
        "imperial",
      ),
    ).toBe("Yes (Measured)");

    expect(() =>
      formatParameterValue(
        ratioParam,
        { status: "present", value: Number.POSITIVE_INFINITY, source: SAMPLE_SOURCE },
        "imperial",
      ),
    ).toThrow(RangeError);
  });
});
