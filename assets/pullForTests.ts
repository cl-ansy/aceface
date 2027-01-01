import { pullAssets } from "./pull.ts";

export default async function setUp(): Promise<void> {
  await pullAssets();
}
