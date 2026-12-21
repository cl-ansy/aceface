import { vi } from "vitest";

vi.stubGlobal("location", { search: "?table=old" });
