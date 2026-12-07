import { describe, expect, expectTypeOf, it } from "vitest";
import { fail, ok, type Result } from "./result";

/** A step as the features write them: one value, or one of its named failures. */
function half(n: number): Result<number, "odd" | "negative"> {
  if (n < 0) return fail("negative");
  if (n % 2 !== 0) return fail("odd");
  return ok(n / 2);
}

describe("Result", () => {
  it("carries the value of a step that succeeded", () => {
    expect(half(8)).toEqual({ ok: true, value: 4 });
  });

  it("carries the name of why a step failed, and nothing else", () => {
    expect(half(3)).toEqual({ ok: false, failure: "odd" });
    expect(half(-2)).toStrictEqual({ ok: false, failure: "negative" });
  });

  it("narrows on ok: the value on one side, the failure's name on the other", () => {
    const result = half(5);
    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<number>();
    } else {
      expectTypeOf(result.failure).toEqualTypeOf<"odd" | "negative">();
    }
  });

  it("keeps a failure's literal name, so a step's failures are a closed union", () => {
    expectTypeOf(fail("too-large")).toEqualTypeOf<{ ok: false; failure: "too-large" }>();
    expectTypeOf(ok(undefined)).toEqualTypeOf<{ ok: true; value: undefined }>();
  });
});
