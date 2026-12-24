import { handleLog } from "./handler.ts";

Deno.serve((req: Request) => handleLog(req, Deno.env.toObject()));
