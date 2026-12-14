import { describe, expect, it, vi } from "vitest";
import { cachedReads } from "./cached-repositories";

interface Item {
  slug: string;
  tags: string[];
}

/** A fictitious pair of ports that counts its reads; `failNext` makes the next read fail once. */
function fakePorts() {
  const state = { failNext: false };
  const items: Item[] = [
    { slug: "a", tags: ["one"] },
    { slug: "b", tags: ["two"] },
  ];
  const list = vi.fn(async (): Promise<Item[]> => {
    await Promise.resolve();
    if (state.failNext) {
      state.failNext = false;
      throw new Error("database unavailable");
    }
    return items;
  });
  const getBySlug = vi.fn((slug: string): Promise<Item | null> =>
    Promise.resolve(items.find((item) => item.slug === slug) ?? null),
  );
  const get = vi.fn(() => Promise.resolve({ name: "Profile" }));
  return { state, list, getBySlug, get, ports: { items: { list, getBySlug }, profile: { get } } };
}

describe("cachedReads", () => {
  it("reads once for the same call, and returns the same data", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    const first = await cached.items.list();
    const second = await cached.items.list();

    expect(fake.list).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first.map(({ slug }) => slug)).toEqual(["a", "b"]);
  });

  it("keeps each argument apart, and a miss (null) too", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    expect(await cached.items.getBySlug("a")).toMatchObject({ slug: "a" });
    expect(await cached.items.getBySlug("b")).toMatchObject({ slug: "b" });
    expect(await cached.items.getBySlug("missing")).toBeNull();
    expect(await cached.items.getBySlug("a")).toMatchObject({ slug: "a" });
    expect(await cached.items.getBySlug("missing")).toBeNull();

    expect(fake.getBySlug.mock.calls).toEqual([["a"], ["b"], ["missing"]]);
  });

  it("keeps each method and each port apart", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    await cached.items.list();
    await cached.items.getBySlug("a");
    await cached.profile.get();
    await cached.profile.get();

    expect(fake.list).toHaveBeenCalledTimes(1);
    expect(fake.getBySlug).toHaveBeenCalledTimes(1);
    expect(fake.get).toHaveBeenCalledTimes(1);
  });

  it("shares a read that is still in flight", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    const [first, second] = await Promise.all([cached.items.list(), cached.items.list()]);

    expect(fake.list).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("never keeps a failed read: the caller gets the error, and the next call reads again", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);
    fake.state.failNext = true;

    await expect(cached.items.list()).rejects.toThrow("database unavailable");
    expect(await cached.items.list()).toHaveLength(2);
    expect(await cached.items.list()).toHaveLength(2);

    expect(fake.list).toHaveBeenCalledTimes(2);
  });

  it("gives every caller its own copy, so changing a result never changes the next one", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    const first = await cached.items.list();
    first.reverse();
    first[1]?.tags.push("changed");

    const second = await cached.items.list();
    expect(second.map(({ slug }) => slug)).toEqual(["a", "b"]);
    expect(second[0]?.tags).toEqual(["one"]);
  });

  it("keeps at most the given number of results per method, dropping the oldest", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports, { maxEntriesPerMethod: 2 });

    await cached.items.getBySlug("a");
    await cached.items.getBySlug("b");
    await cached.items.getBySlug("c"); // drops "a"
    await cached.items.getBySlug("b"); // still kept
    await cached.items.getBySlug("a"); // read again

    expect(fake.getBySlug.mock.calls).toEqual([["a"], ["b"], ["c"], ["a"]]);
  });

  it("bounds a visitor's slugs by default", async () => {
    const fake = fakePorts();
    const cached = cachedReads(fake.ports);

    for (let n = 0; n < 150; n += 1) await cached.items.getBySlug(`slug-${String(n)}`);
    await cached.items.getBySlug("slug-0");

    expect(fake.getBySlug).toHaveBeenCalledTimes(151);
  });
});
