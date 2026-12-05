import { describe, expect, it } from "vitest";
import {
  createDefaultBoardViewParams,
  parseAdminUsersParams,
  parseBoardListParams,
  parseBoardViewParams,
  parseInboxParams,
  pruneBoardViewParams,
  pruneBoardViews,
  resolveLastBoardId,
  serializeAdminUsersParams,
  serializeBoardListParams,
  serializeBoardViewParams,
  serializeInboxParams,
  DEFAULT_BOARD_LIST_PARAMS,
  DEFAULT_BOARD_VIEW_PARAMS,
  DEFAULT_ADMIN_USERS_PARAMS,
  DEFAULT_INBOX_PARAMS,
  type BoardViewParams,
} from "./board-view-params";

describe("board list params", () => {
  it("returns defaults for an empty URL", () => {
    expect(parseBoardListParams("")).toEqual(DEFAULT_BOARD_LIST_PARAMS);
  });

  it("parses known values and ignores invalid ones", () => {
    const params = parseBoardListParams(
      "?q=design&filter=pinned&sort=name&view=list&new=1&filter=bogus",
    );
    expect(params).toEqual({
      search: "design",
      filter: "pinned",
      sort: "name",
      layout: "list",
      newBoard: true,
    });
    expect(parseBoardListParams("?filter=bogus&sort=nope&view=table").filter).toBe("all");
    expect(parseBoardListParams("?sort=nope").sort).toBe("updated");
    expect(parseBoardListParams("?view=table").layout).toBe("grid");
  });

  it("serializes only non-default values", () => {
    expect(serializeBoardListParams({}).toString()).toBe("");
    expect(serializeBoardListParams({ search: "  " }).toString()).toBe("");
    expect(serializeBoardListParams({ filter: "archived" }).toString()).toBe("filter=archived");
    expect(serializeBoardListParams({ newBoard: true }).toString()).toBe("new=1");
  });

  it("round-trips", () => {
    const input = {
      search: "kanban board",
      filter: "personal" as const,
      sort: "tasks" as const,
      layout: "list" as const,
      newBoard: true,
    };
    expect(parseBoardListParams(serializeBoardListParams(input))).toEqual(input);
  });
});

describe("board view params", () => {
  it("returns defaults for an empty URL", () => {
    expect(parseBoardViewParams("")).toEqual(DEFAULT_BOARD_VIEW_PARAMS);
  });

  it("parses filters, search, sort and group", () => {
    const params = parseBoardViewParams(
      "?view=list&q=login&sort=priority&group=priority&assignee=user-1&assignee=user-2&priority=urgent&priority=bogus&label=label-1&due=week",
    );
    expect(params.view).toBe("list");
    expect(params.search).toBe("login");
    expect(params.sort).toBe("priority");
    expect(params.group).toBe("priority");
    expect(params.filters).toEqual({
      assignees: ["user-1", "user-2"],
      priorities: ["urgent"],
      labels: ["label-1"],
      due: "week",
    });
  });

  it("rejects invalid enum values and duplicate ids", () => {
    const params = parseBoardViewParams(
      "?view=table&sort=nope&group=nope&assignee=a&assignee=a&priority=low&priority=low",
    );
    expect(params.view).toBe("board");
    expect(params.sort).toBe("default");
    expect(params.group).toBe("status");
    expect(params.filters.assignees).toEqual(["a"]);
    expect(params.filters.priorities).toEqual(["low"]);
  });

  it("serializes only non-default values and keeps repeated ids", () => {
    expect(serializeBoardViewParams({}).toString()).toBe("");
    const search = serializeBoardViewParams({
      view: "list",
      filters: {
        assignees: ["user-1", "user-2"],
        priorities: ["high"],
        labels: ["label-1"],
        due: "today",
      },
    });
    expect(search.getAll("assignee")).toEqual(["user-1", "user-2"]);
    expect(search.get("priority")).toBe("high");
    expect(search.get("label")).toBe("label-1");
    expect(search.get("due")).toBe("today");
    expect(search.get("view")).toBe("list");
  });

  it("round-trips", () => {
    const input: BoardViewParams = {
      view: "list",
      search: "hello",
      sort: "due",
      group: "status",
      filters: { assignees: ["u1"], priorities: ["low"], labels: ["l1"], due: "overdue" },
    };
    expect(parseBoardViewParams(serializeBoardViewParams(input))).toEqual(input);
  });

  it("prunes stale member and label ids", () => {
    const params: BoardViewParams = {
      ...createDefaultBoardViewParams(),
      filters: {
        assignees: ["member-live", "member-gone"],
        priorities: ["low"],
        labels: ["label-live", "label-gone"],
        due: "any",
      },
    };
    const pruned = pruneBoardViewParams(params, {
      memberIds: ["member-live"],
      labelIds: ["label-live"],
    });
    expect(pruned.filters.assignees).toEqual(["member-live"]);
    expect(pruned.filters.labels).toEqual(["label-live"]);
    expect(pruned.filters.priorities).toEqual(["low"]);
  });

  it("returns the same object when nothing was pruned", () => {
    const params = createDefaultBoardViewParams();
    expect(pruneBoardViewParams(params, { memberIds: [], labelIds: [] })).toBe(params);
  });

  it("prunes board view preferences for deleted boards", () => {
    const viewByBoard = { "board-1": "list" as const, "board-2": "board" as const };
    expect(pruneBoardViews(viewByBoard, ["board-1"])).toEqual({ "board-1": "list" });
    expect(pruneBoardViews(viewByBoard, ["board-1", "board-2"])).toBe(viewByBoard);
    expect(resolveLastBoardId("board-2", ["board-1"])).toBeNull();
    expect(resolveLastBoardId("board-1", ["board-1"])).toBe("board-1");
  });
});

describe("inbox params", () => {
  it("defaults to all notifications", () => {
    expect(parseInboxParams("")).toEqual(DEFAULT_INBOX_PARAMS);
    expect(serializeInboxParams({}).toString()).toBe("");
  });

  it("parses and serializes the active filter", () => {
    expect(parseInboxParams("?filter=mentions")).toEqual({ filter: "mentions" });
    expect(parseInboxParams("?filter=bogus")).toEqual({ filter: "all" });
    expect(serializeInboxParams({ filter: "unread" }).toString()).toBe("filter=unread");
  });
});

describe("admin user params", () => {
  it("defaults to page 1", () => {
    expect(parseAdminUsersParams("")).toEqual(DEFAULT_ADMIN_USERS_PARAMS);
  });

  it("validates role, status, and page", () => {
    const parsed = parseAdminUsersParams("?q=ada&role=ADMIN&status=active&page=3");
    expect(parsed).toEqual({
      search: "ada",
      role: "ADMIN",
      status: "active",
      page: 3,
      pageSize: 10,
    });
    expect(parseAdminUsersParams("?role=SUPERUSER&status=zombie&page=0").role).toBe("all");
    expect(parseAdminUsersParams("?role=SUPERUSER").role).toBe("all");
    expect(parseAdminUsersParams("?status=zombie").status).toBe("all");
    expect(parseAdminUsersParams("?page=0").page).toBe(1);
    expect(parseAdminUsersParams("?page=abc").page).toBe(1);
    expect(parseAdminUsersParams("?pageSize=999").pageSize).toBe(10);
  });

  it("serializes only non-default values", () => {
    expect(serializeAdminUsersParams({}).toString()).toBe("");
    expect(serializeAdminUsersParams({ page: 2 }).get("page")).toBe("2");
    expect(serializeAdminUsersParams({ search: " ada " }).get("q")).toBe("ada");
    expect(serializeAdminUsersParams({ search: "ada", page: 2 }).toString()).toBe("q=ada&page=2");
  });
});
