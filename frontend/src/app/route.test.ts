import { describe, expect, it } from "vitest";

import { parseRoute } from "@/app/route";

describe("parseRoute", () => {
  it("maps the hash to a view", () => {
    expect(parseRoute("")).toEqual({ view: "list" });
    expect(parseRoute("#/")).toEqual({ view: "list" });
    expect(parseRoute("#/create")).toEqual({ view: "create" });
    expect(parseRoute("#/grant/AB12")).toEqual({ view: "grant", id: "ab12" });
    expect(parseRoute("#/grant/not-hex")).toEqual({ view: "list" });
    expect(parseRoute("#/elsewhere")).toEqual({ view: "list" });
  });
});
