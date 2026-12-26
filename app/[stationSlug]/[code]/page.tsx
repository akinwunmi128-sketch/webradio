import BroadcastExperience from "@/components/listener/BroadcastExperience";

export default async function StationBroadcastPage({
  params,
}: {
  params: Promise<{ stationSlug: string; code: string }>;
}) {
  const { code } = await params;
  return <BroadcastExperience code={code.toLowerCase()} />;
}
