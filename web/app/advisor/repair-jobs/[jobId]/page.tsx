import RepairJobDetailHub from "@/components/RepairJobDetailHub";

export const instant = false;

export default async function AdvisorRepairJobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <RepairJobDetailHub jobId={jobId} />;
}
