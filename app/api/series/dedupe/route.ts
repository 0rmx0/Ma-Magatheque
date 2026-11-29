import { NextResponse } from "next/server";
import { mergeDuplicateSeries } from "@/lib/series";

// Merge series that share the same title (case-insensitive), e.g. duplicates
// created when a metadata refresh rewrote series titles.
export async function POST() {
  const result = await mergeDuplicateSeries();
  console.log(`[dedupe] done: groups=${result.groups} merged=${result.merged}`);
  return NextResponse.json(result);
}
