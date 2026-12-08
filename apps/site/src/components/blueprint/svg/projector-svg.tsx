import type { SceneProjectorSide, SceneProjectorTop } from "../scene";
import { statusBgVar, statusStrokeVar } from "./blueprint-defs";
import { SvgSceneLine } from "./blueprint-primitives";

export function TopViewProjectorSvg({ unit }: { readonly unit: SceneProjectorTop }) {
  const stroke = unit.status === "optics" ? "var(--optics-stroke)" : statusStrokeVar(unit.status);
  const tintFill = unit.status === "optics" ? "var(--optics-bg)" : statusBgVar(unit.status);

  return (
    <g aria-hidden="true">
      <rect
        x={unit.chassisRect.x}
        y={unit.chassisRect.y}
        width={unit.chassisRect.width}
        height={unit.chassisRect.height}
        rx={3}
        fill="var(--card)"
        stroke={stroke}
        strokeWidth={1.7}
        strokeDasharray={unit.status === "warn" ? "4 3" : undefined}
      />
      {unit.status !== "optics" && (
        <rect
          x={unit.chassisRect.x}
          y={unit.chassisRect.y}
          width={unit.chassisRect.width}
          height={unit.chassisRect.height}
          rx={3}
          fill={tintFill}
          fillOpacity={0.45}
        />
      )}
      <rect
        x={unit.lensRect.x}
        y={unit.lensRect.y}
        width={unit.lensRect.width}
        height={unit.lensRect.height}
        rx={1.5}
        fill={stroke}
      />
    </g>
  );
}

export function SideViewProjectorSvg({ unit }: { readonly unit: SceneProjectorSide }) {
  const bodyStroke = unit.status === "optics" ? "var(--foreground)" : statusStrokeVar(unit.status);
  const lensFill = unit.status === "optics" ? "var(--optics-stroke)" : statusStrokeVar(unit.status);
  const tintFill = unit.status === "optics" ? "var(--optics-bg)" : statusBgVar(unit.status);

  return (
    <g aria-hidden="true">
      <rect
        x={unit.mountPlateRect.x}
        y={unit.mountPlateRect.y}
        width={unit.mountPlateRect.width}
        height={unit.mountPlateRect.height}
        rx={1.5}
        fill={unit.status === "optics" ? "var(--foreground)" : bodyStroke}
        fillOpacity={0.78}
      />
      <rect
        x={unit.dropMastRect.x}
        y={unit.dropMastRect.y}
        width={unit.dropMastRect.width}
        height={unit.dropMastRect.height}
        fill="var(--muted-foreground)"
        stroke={bodyStroke}
        strokeWidth={1.2}
      />
      <g transform={`rotate(${String(unit.tiltDeg)} ${unit.lensPivot.x.toFixed(2)} ${unit.lensPivot.y.toFixed(2)})`}>
        <rect
          x={unit.lensRect.x}
          y={unit.lensRect.y}
          width={unit.lensRect.width}
          height={unit.lensRect.height}
          rx={2}
          fill={lensFill}
          stroke="var(--card)"
          strokeWidth={1.4}
        />
        <rect
          x={unit.bodyRect.x}
          y={unit.bodyRect.y}
          width={unit.bodyRect.width}
          height={unit.bodyRect.height}
          rx={3}
          fill="var(--card)"
          stroke={bodyStroke}
          strokeWidth={1.8}
          strokeDasharray={unit.status === "warn" ? "4 3" : undefined}
        />
        <rect
          x={unit.bodyRect.x}
          y={unit.bodyRect.y}
          width={unit.bodyRect.width}
          height={unit.bodyRect.height}
          rx={3}
          fill={tintFill}
          fillOpacity={0.55}
        />
        {unit.louverLines.map((line) => (
          <SvgSceneLine key={line.id} line={line} />
        ))}
      </g>
    </g>
  );
}
