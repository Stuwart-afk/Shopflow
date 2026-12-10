import AdvisorInspectionReview from "@/components/AdvisorInspectionReview";

export const instant = false;

export default async function AdminInspectionPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <AdvisorInspectionReview jobId={jobId} role="admin" />;
}
