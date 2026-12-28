import { expect, test } from "vitest";

import { ADMIN_URL, withClient } from "./server.ts";
import setUpTemplate from "./testDatabases.ts";

test("drops the template when the setup fails", async () => {
  let template = "";
  const settingUp = setUpTemplate({
    provide: (_key, name) => {
      template = name;
      throw new Error("The setup failed");
    },
  });

  await expect(settingUp).rejects.toThrow("The setup failed");

  const left = await withClient(ADMIN_URL, (admin) =>
    admin.query("SELECT FROM pg_database WHERE datname = $1", [template]),
  );
  expect(template).not.toBe("");
  expect(left.rowCount).toBe(0);
});
