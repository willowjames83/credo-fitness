import { handleMcpPost, mcpMethodNotAllowed, mcpPreflight } from "@/server/mcp/handler";

/**
 * Remote MCP server (Streamable HTTP, stateless). Auth: `Authorization: Bearer` with a personal
 * access token or an OAuth access token. See docs/MCP.md.
 */
export async function POST(request: Request) {
  return handleMcpPost(request);
}

export async function GET(request: Request) {
  return mcpMethodNotAllowed(request);
}

export async function DELETE(request: Request) {
  return mcpMethodNotAllowed(request);
}

export async function OPTIONS(request: Request) {
  return mcpPreflight(request);
}
