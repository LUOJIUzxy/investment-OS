import { getProvider } from "@/lib/ai";

export async function POST(req: Request) {
  const body = await req.json();
  const { action, review } = body;
  const result = await getProvider().reviewAction(action, review);
  return Response.json(result);
}
