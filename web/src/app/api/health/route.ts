import { connection } from "next/server";
import { forward } from "@/lib/api/upstream";

export async function GET(request: Request) {
  await connection();
  return forward(request, "/health/ready");
}
