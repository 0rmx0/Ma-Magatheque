import { prisma } from "@/lib/db";
import Library from "@/components/Library";

export const dynamic = "force-dynamic";

export default async function Home() {
  const series = await prisma.series.findMany({
    include: { volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] } },
    orderBy: { title: "asc" },
  });
  return <Library series={series} />;
}
