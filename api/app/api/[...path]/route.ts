import { dispatch } from "@/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export {
  dispatch as GET,
  dispatch as POST,
  dispatch as PUT,
  dispatch as PATCH,
  dispatch as DELETE,
};
