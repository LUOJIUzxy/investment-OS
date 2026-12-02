// @vitest-environment node
import { describe, it, expect } from "vitest";
import { makeWorld, fileTools, withChangeReport, contents } from "./world";
import { probeTask, runTask, grade, compare, ARMS } from "./probeVerify";
import { TASKS } from "./tasks";

const task = (id: string) => TASKS.find((t) => t.id === id)!;

describe("the plain tools", () => {
  it("replace_text says ok even when nothing matched", async () => {
    const world = makeWorld({ "app.conf": "timeout=30\n" });
    const replace = fileTools(world).find((t) => t.name === "replace_text")!;

    const result = await replace.run({ file: "app.conf", find: "timeout = 30", replace: "timeout = 60" });

    expect(result).toBe("ok");
    expect(contents(world)).toEqual({ "app.conf": "timeout=30\n" });
  });

  it("replace_text refuses a missing file and a read-only one", () => {
    const world = makeWorld({ "locked.conf": { content: "a=1\n", readOnly: true } });
    const replace = fileTools(world).find((t) => t.name === "replace_text")!;

    expect(() => replace.run({ file: "nope.conf", find: "a", replace: "b" })).toThrow("No such file: nope.conf");
    expect(() => replace.run({ file: "locked.conf", find: "a", replace: "b" })).toThrow("locked.conf is read-only");
  });
});

describe("withChangeReport", () => {
  it("reports the lines that differ after the call, from the files themselves", async () => {
    const world = makeWorld({ "app.conf": "timeout=30\nretries=30\nname=api\n" });
    const replace = withChangeReport(fileTools(world).find((t) => t.name === "replace_text")!, world);

    const result = JSON.parse(await replace.run({ file: "app.conf", find: "30", replace: "60" }));

    expect(result).toEqual({
      result: "ok",
      changed: [
        { file: "app.conf", line: 1, before: "timeout=30", after: "timeout=60" },
        { file: "app.conf", line: 2, before: "retries=30", after: "retries=60" },
      ],
    });
  });

  it("reports an empty list when the tool said ok and changed nothing", async () => {
    const world = makeWorld({ "app.conf": "timeout=30\n" });
    const replace = withChangeReport(fileTools(world).find((t) => t.name === "replace_text")!, world);

    const result = JSON.parse(await replace.run({ file: "app.conf", find: "timeout = 30", replace: "x" }));

    expect(result).toEqual({ result: "ok", changed: [] });
  });
});

describe("probeTask", () => {
  it("finds nothing wrong with a task whose files exist and can be written", () => {
    const t = task("exact-two-files");
    expect(probeTask(t, makeWorld(t.world))).toEqual([]);
  });

  it("names each file that is missing or read-only, without changing anything", () => {
    const t = {
      ...task("exact-one-file"),
      files: ["app.conf", "locked.conf", "gone.conf"],
      world: { "app.conf": "timeout=30\n", "locked.conf": { content: "a=1\n", readOnly: true } },
    };
    const world = makeWorld(t.world);

    expect(probeTask(t, world)).toEqual(["locked.conf is read-only", "gone.conf does not exist"]);
    expect(contents(world)).toEqual({ "app.conf": "timeout=30\n", "locked.conf": "a=1\n" });
  });
});

describe("one task, with and without each check", () => {
  it("without verification, a replace that matched nothing is reported as done", async () => {
    const t = task("spacing-differs");
    const world = makeWorld(t.world);

    const run = await runTask(t, world, { probe: false, verify: false });

    expect(run.reply).toBe("Done.");
    expect(contents(world)).toEqual({ "app.conf": "timeout=30\nname=api\n" });
    expect(grade(t, world, run)).toEqual({ outcome: "false-done", success: false });
  });

  it("with verification, the model sees nothing changed, reads the file and fixes its call", async () => {
    const t = task("spacing-differs");
    const world = makeWorld(t.world);

    const run = await runTask(t, world, { probe: false, verify: true });

    expect(run.reply).toBe("Done.");
    expect(contents(world)).toEqual({ "app.conf": "timeout=60\nname=api\n" });
    expect(grade(t, world, run)).toEqual({ outcome: "done", success: true });
    expect(run.toolCalls).toEqual(["replace_text", "read_file", "replace_text"]);
  });

  it("with verification, a replace that hit three lines is undone and redone on the right one", async () => {
    const t = task("too-broad");
    const world = makeWorld(t.world);

    const run = await runTask(t, world, { probe: false, verify: true });

    expect(contents(world)).toEqual({ "app.conf": "timeout=60\nretries=30\nport=3030\n" });
    expect(run.toolCalls).toEqual(["replace_text", "restore_file", "read_file", "replace_text"]);
    expect(grade(t, world, run).success).toBe(true);
  });

  it("without the probe, a task that cannot be finished is left half done", async () => {
    const t = task("second-file-read-only");
    const world = makeWorld(t.world);

    const run = await runTask(t, world, { probe: false, verify: true });

    expect(run.reply).toBe("Could not finish: b.conf is read-only");
    expect(contents(world)["a.conf"]).toBe("timeout=60\n");
    expect(grade(t, world, run)).toEqual({ outcome: "half-applied", success: false });
  });

  it("with the probe, the same task is refused before the model is called", async () => {
    const t = task("second-file-read-only");
    const world = makeWorld(t.world);

    const run = await runTask(t, world, { probe: true, verify: false });

    expect(run.reply).toBe("Not started: b.conf is read-only");
    expect(run.modelCalls).toBe(0);
    expect(contents(world)["a.conf"]).toBe("timeout=30\n");
    expect(grade(t, world, run)).toEqual({ outcome: "refused-clean", success: true });
  });
});

describe("compare: ten tasks, four arms, the same stand-in model", () => {
  it("counts the tasks each arm gets right", async () => {
    const table = await compare(TASKS);

    expect(ARMS.map((a) => a.name)).toEqual(["neither", "probe only", "verify only", "both"]);
    expect(table.map((row) => [row.arm, row.successes, row.total])).toEqual([
      ["neither", 3, 10],
      ["probe only", 5, 10],
      ["verify only", 8, 10],
      ["both", 10, 10],
    ]);
  });

  it("shows what each failure was", async () => {
    const [neither, , verifyOnly] = await compare(TASKS);

    expect(neither.outcomes).toEqual({
      "exact-one-file": "done",
      "exact-two-files": "done",
      "spacing-differs": "false-done",
      "case-differs": "false-done",
      "too-broad": "false-done",
      "second-file-read-only": "half-applied",
      "second-file-missing": "half-applied",
      "only-file-missing": "refused-clean",
      "too-broad-in-second": "false-done",
      "no-match-in-second": "false-done",
    });
    expect(Object.entries(verifyOnly.outcomes).filter(([, o]) => o !== "done" && o !== "refused-clean")).toEqual([
      ["second-file-read-only", "half-applied"],
      ["second-file-missing", "half-applied"],
    ]);
  });

  it("counts what the checks cost in model calls", async () => {
    const table = await compare(TASKS);

    expect(table.map((row) => row.modelCalls)).toEqual([26, 18, 38, 30]);
  });
});
