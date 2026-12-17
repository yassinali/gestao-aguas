import { getAuthForRequest } from "@/lib/auth";

const handler = (request: Request) => getAuthForRequest(request).handler(request);

export { handler as GET, handler as POST };
