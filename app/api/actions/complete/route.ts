import { getProvider } from "@/lib/ai";

export async function POST(req: Request) {
  const body = await req.json();
  const result = await getProvider().completeRecord(body);
  return Response.json(result);
}
