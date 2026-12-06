import QualityInspectionEditor from './QualityInspectionEditor';

export const instant = false;

export default async function QualityInspectionPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <QualityInspectionEditor jobId={jobId} />;
}
