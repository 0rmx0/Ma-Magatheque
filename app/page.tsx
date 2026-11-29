import { prisma } from "@/lib/db";
import { getAppVersion } from "@/lib/version";
import Library from "@/components/Library";
import AppFooter from "@/components/AppFooter";

export const dynamic = "force-dynamic";

export default async function Home() {
  const series = await prisma.series.findMany({
    include: { volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] } },
    orderBy: { title: "asc" },
  });
  return (
    <>
      <Library series={series} version={getAppVersion()} />
      <AppFooter />
    </>
  );
}
