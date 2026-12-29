import { exports } from "cloudflare:workers";

/**
 * What this deployment's lobbies are under in Postgres, which previews share.
 * Each has a namespace of its own, and an object's id is only ever in one.
 */
export function deploymentId(): string {
  return exports.LobbyObject.idFromName("deployment").toString();
}
