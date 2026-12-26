import { getJob, publicJob } from "@/server/ai/jobs";
import { found } from "@/server/errors";
import { json, route } from "@/server/http";
import { uuid } from "@/server/shapes";

/** Read a job. The UUID is the capability: anyone holding it may read the result. */
export const GET = route(
  "jobs.read",
  async (_request, { params }: RouteContext<"/api/ai/jobs/[id]">) =>
    json(publicJob(found(await getJob(uuid((await params).id))))),
);
