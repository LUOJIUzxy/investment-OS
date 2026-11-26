/** The meta-server as a stdio process:  tsx labs/meta-server/server.ts */
import { downstreamServers } from "./downstream";
import { serveStdio } from "./mcp";
import { createMetaServer } from "./metaServer";

serveStdio(createMetaServer(downstreamServers()));
