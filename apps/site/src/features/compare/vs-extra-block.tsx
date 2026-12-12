import Link from "next/link";
import {
  STANDARD_PARAM_KEYS,
  type CatalogProduct,
  type CategoryDefinition,
  type SoftwareCompatibilityRule,
} from "@golfsim/catalog";
import {
  REFERENCE_MAT_THICKNESS_MM,
  REFERENCE_ROOMS,
  buildProjectorThrowProfile,
  checkProductRoomFit,
  formatDualLength,
  formatDualRoomSize,
  formatDualSmallLength,
  getNumberParam,
  maxGolferHeightForCeiling,
  safetyStatusToVerdict,
} from "@golfsim/sim-core";
import { getProductHref } from "@/components/catalog/catalog-links";
import { COMMON_CEILINGS_MM } from "@/components/insights/ceiling-tables";
import { ContentSection } from "@/components/insights/content-section";
import { ContentTable, ContentTd, ContentTh } from "@/components/insights/content-table";
import { ThrowDistanceTable, type ThrowTableEntry } from "@/components/insights/throw-distance-table";
import { VerdictBadge } from "@/components/insights/verdict-badge";
import { formatShortFullName } from "@/lib/content-links";

const SUPPORT_TEXT: Readonly<Record<SoftwareCompatibilityRule["supportLevel"], string>> = {
  native: "direct",
  official_bridge: "via bridge",
  unsupported: "not supported",
};

export interface VsExtraBlockProps {
  readonly products: readonly [CatalogProduct, CatalogProduct];
  readonly categories: readonly CategoryDefinition[];
  readonly allProducts: readonly CatalogProduct[];
  readonly compatibilityRules: readonly SoftwareCompatibilityRule[];
}

function SoftwareSupportBlock({ products, categories, allProducts, compatibilityRules }: VsExtraBlockProps) {
  const productBySlug = new Map(allProducts.map((item) => [item.slug, item]));
  return (
    <ContentSection id="supported-hardware" heading="Launch monitors each one connects to">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {products.map((software) => {
          const rules = compatibilityRules
            .filter((rule) => rule.softwareSlug === software.slug && rule.supportLevel !== "unsupported")
            .map((rule) => ({ rule, monitor: productBySlug.get(rule.launchMonitorSlug) }))
            .filter(
              (item): item is { rule: SoftwareCompatibilityRule; monitor: CatalogProduct } =>
                item.monitor !== undefined,
            )
            .sort((a, b) => formatShortFullName(a.monitor).localeCompare(formatShortFullName(b.monitor)));
          return (
            <div key={software.slug} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
              <h3 className="text-[15px] leading-[22px] font-semibold text-foreground">
                {formatShortFullName(software)} ({rules.length})
              </h3>
              {rules.length > 0 ? (
                <ul className="flex flex-col gap-1 text-sm leading-6">
                  {rules.map(({ rule, monitor }) => (
                    <li key={monitor.slug} className="break-words">
                      <Link href={getProductHref(monitor, categories)} className="text-foreground hover:underline">
                        {formatShortFullName(monitor)}
                      </Link>
                      <span className="text-muted-foreground">, {SUPPORT_TEXT[rule.supportLevel]}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No launch monitors in the catalog list support.</p>
              )}
            </div>
          );
        })}
      </div>
    </ContentSection>
  );
}

function ProjectorDistanceBlock({ products, categories }: VsExtraBlockProps) {
  const entries: ThrowTableEntry[] = [];
  for (const product of products) {
    const profile = buildProjectorThrowProfile(product);
    if (profile !== null) {
      entries.push({ name: formatShortFullName(product), href: getProductHref(product, categories), profile });
    }
  }
  if (entries.length === 0) {
    return null;
  }
  return (
    <ContentSection id="throw-distance" heading="Mounting distance by screen size">
      <ThrowDistanceTable entries={entries} />
    </ContentSection>
  );
}

function MatHeadroomBlock({ products }: VsExtraBlockProps) {
  const mats = products.map((product) => ({
    product,
    thicknessMm: getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm) ?? REFERENCE_MAT_THICKNESS_MM,
  }));
  return (
    <ContentSection id="headroom" heading="Tallest golfer who can swing a driver on each mat">
      <ContentTable caption="Tallest golfer for a driver swing by ceiling height and mat">
        <thead>
          <tr>
            <ContentTh>Room ceiling</ContentTh>
            {mats.map(({ product, thicknessMm }) => (
              <ContentTh key={product.slug}>
                <span className="block">{formatShortFullName(product)}</span>
                <span className="mt-0.5 block font-normal tracking-normal normal-case">
                  {formatDualSmallLength(thicknessMm)} thick
                </span>
              </ContentTh>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMMON_CEILINGS_MM.map((ceilingMm) => (
            <tr key={ceilingMm}>
              <ContentTh scope="row">{formatDualLength(ceilingMm)}</ContentTh>
              {mats.map(({ product, thicknessMm }) => (
                <ContentTd key={product.slug} className="whitespace-nowrap">
                  {formatDualLength(maxGolferHeightForCeiling(ceilingMm, thicknessMm, "driver"))}
                </ContentTd>
              ))}
            </tr>
          ))}
        </tbody>
      </ContentTable>
    </ContentSection>
  );
}

function EnclosureRoomBlock({ products }: VsExtraBlockProps) {
  return (
    <ContentSection id="rooms" heading="Common rooms each enclosure fits">
      <ContentTable caption="Enclosure fit in common rooms">
        <thead>
          <tr>
            <ContentTh>Room</ContentTh>
            {products.map((product) => (
              <ContentTh key={product.slug}>{formatShortFullName(product)}</ContentTh>
            ))}
          </tr>
        </thead>
        <tbody>
          {REFERENCE_ROOMS.map((reference) => (
            <tr key={reference.id}>
              <ContentTh scope="row">
                <span className="block">{reference.label}</span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  {formatDualRoomSize(reference.room.widthMm, reference.room.depthMm, reference.room.ceilingMm)}
                </span>
              </ContentTh>
              {products.map((product) => {
                const fit = checkProductRoomFit(product, reference.room);
                return (
                  <ContentTd key={product.slug}>
                    <VerdictBadge verdict={safetyStatusToVerdict(fit.status)} />
                    {fit.reasons[0] !== undefined && (
                      <span className="mt-1 block max-w-[280px] text-xs leading-4 break-words text-muted-foreground">
                        {fit.reasons[0]}
                      </span>
                    )}
                  </ContentTd>
                );
              })}
            </tr>
          ))}
        </tbody>
      </ContentTable>
    </ContentSection>
  );
}

/** Category-specific computed comparison shown on head-to-head pages below the model summaries. */
export function VsExtraBlock(props: VsExtraBlockProps) {
  switch (props.products[0].category) {
    case "software":
      return <SoftwareSupportBlock {...props} />;
    case "projector":
      return <ProjectorDistanceBlock {...props} />;
    case "mat":
      return <MatHeadroomBlock {...props} />;
    case "enclosure":
      return <EnclosureRoomBlock {...props} />;
    default:
      return null;
  }
}
