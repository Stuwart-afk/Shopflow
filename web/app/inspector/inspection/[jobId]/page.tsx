import InspectionReportEditor from './InspectionReportEditor';

export const instant = false;

export default async function InspectionReportPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <InspectionReportEditor jobId={jobId} />;
}
