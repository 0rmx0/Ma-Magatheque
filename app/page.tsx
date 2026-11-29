import { prisma } from "@/lib/db";
import Library from "@/components/Library";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [series, readers] = await Promise.all([
    prisma.series.findMany({
      include: {
        volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
        readers: { orderBy: { name: "asc" } },
      },
      orderBy: { title: "asc" },
    }),
    prisma.reader.findMany({ orderBy: { name: "asc" } }),
  ]);
  return <Library series={series} readers={readers} />;
}
