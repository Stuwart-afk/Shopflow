import CatalogEstimateBuilder from "@/components/CatalogEstimateBuilder";

export const instant = false;

export default async function AdminEstimateBuilderPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <CatalogEstimateBuilder jobId={jobId} role="admin" />;
}
