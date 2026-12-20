import RepairJobDetailHub from "@/components/RepairJobDetailHub";

export const instant = false;

export default async function AdvisorRepairJobDetailPage({
  params, searchParams,
}: {
  searchParams:Promise<{focus?:string}>;
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const {focus}=await searchParams;return <RepairJobDetailHub key={jobId+focus} focus={focus} jobId={jobId} />;
}
