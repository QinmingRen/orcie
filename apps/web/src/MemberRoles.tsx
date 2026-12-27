// [Codex] Optional local account tools. API capabilities come from the authenticated session.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type Api } from "./api";
import { useT, type TKey } from "./i18n";
import "./MemberRoles.css";

const actions = ["room", "hire", "external", "own", "share", "assigned"] as const;
const work = ["needs", "reminders", "tasks", "cancelTasks"] as const;
const admin = ["membersAdmin", "rolesAdmin", "roomsAdmin", "agentsAdmin"] as const;
const permissions = [...actions, ...work, ...admin] as const;
const elevated = (r: Role) => r.id === "enterprise" || admin.some((k) => r.permissions.includes(k));
type Permission = (typeof permissions)[number];
type Role = { id: string; name: string; permissions: Permission[] };
type Person = { id: string; name: string; roleId: string; writable: boolean };
type Agent = { id: string; name: string; external: boolean; shared: string[]; granted: string[] };
type Policy = { delegated?: boolean; version: number; roles: Role[]; people: Person[]; defaultId: string };
type Workspace = { role: Role; writable: boolean; people: Person[]; agents: Agent[]; managed: { name: string; id: string }[] };
type Connection = { token: string; endpoint: string };
type Action = (body: Record<string, unknown>, path?: string, method?: "PATCH" | "POST") => Promise<boolean>;
const key = (k: Permission): TKey => ("memberRoles." + k) as TKey;
const roleName = (r: Role | undefined, t: ReturnType<typeof useT>) =>
  !r || r.id === "native"
    ? t("memberRoles.native")
    : r.id === "employee" && r.name === "Employee"
      ? t("memberRoles.employee")
      : r.id === "enterprise" && r.name === "Enterprise administrator"
        ? t("memberRoles.enterprise")
        : r.name;

function Admin({ policy, act }: { policy: Policy; act: Action }) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [index, setIndex] = useState(0);
  const pageSize = 20;
  const query = search.normalize("NFKC").trim().toLowerCase();
  const matches = policy.people.filter(
    (p) => (!filter || p.roleId === filter) && [p.name, p.id].some((x) => x.normalize("NFKC").toLowerCase().includes(query)),
  );
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(index, pages - 1);
  const visible = matches.slice(page * pageSize, (page + 1) * pageSize);
  const [tab, setTab] = useState<"people" | "roles">("people");
  const [selected, pick] = useState("employee");
  const [signup, choose] = useState(policy.defaultId);
  const savedName = useRef<string | null>(null);
  useEffect(() => {
    choose(policy.defaultId);
    if (filter && filter !== "native" && !policy.roles.some((r) => r.id === filter)) setFilter("");
    if (savedName.current) {
      const saved = policy.roles.find((r) => r.name === savedName.current);
      if (saved) pick(saved.id);
      savedName.current = null;
    }
  }, [policy]);
  const slots = [{ id: "native", name: "", permissions: [] }, ...policy.roles.filter((r) => !policy.delegated || !elevated(r))];
  const item = slots.find((r) => r.id === selected);
  function options(signupOnly = false) {
    return slots
      .filter((r) => !signupOnly || !elevated(r))
      .map((r) => (
        <option key={r.id} value={r.id}>
          {roleName(r, t)}
        </option>
      ));
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (item && !window.confirm(t("memberRoles.review"))) return;
    const name = String(form.get("name")).trim();
    savedName.current = selected ? null : name;
    if (!(await act({ op: "save", id: selected, name, permissions: form.getAll("perm") }))) savedName.current = null;
  }
  return (
    <>
      <div className="mr-tabs">
        <button type="button" aria-pressed={tab === "people"} onClick={() => setTab("people")}>
          {t("memberRoles.people")}
        </button>
        <button type="button" aria-pressed={tab === "roles"} onClick={() => setTab("roles")}>
          {t("memberRoles.roles")}
        </button>
      </div>
      {tab === "people" ? (
        <>
          <section>
            <div className="mr-flex">
              <strong>{t("memberRoles.signup")}</strong>
              <select aria-label={t("memberRoles.signup")} value={signup} onChange={(e) => choose(e.target.value)}>
                {options(true)}
              </select>
              <button disabled={signup === policy.defaultId} onClick={() => void act({ op: "default", id: signup })}>
                {t("memberRoles.apply")}
              </button>
            </div>
            <p>{t("memberRoles.defaultNote")}</p>
          </section>
          <h3>
            {t("memberRoles.people")} · {policy.people.length}
          </h3>
          <p>{t(policy.delegated ? "memberRoles.grantNote" : "memberRoles.adminNote")}</p>
          <div className="mr-search">
            <input
              type="search"
              placeholder={t("memberRoles.search")}
              aria-label={t("memberRoles.search")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setIndex(0);
              }}
            />
            <select
              value={filter}
              aria-label={t("memberRoles.roleFilter")}
              onChange={(e) => {
                setFilter(e.target.value);
                setIndex(0);
              }}
            >
              <option value="">{t("memberRoles.allRoles")}</option>
              {options()}
            </select>
            {(search || filter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilter("");
                  setIndex(0);
                }}
              >
                {t("memberRoles.clear")}
              </button>
            )}
          </div>
          <div className="mr-flex mr-paging">
            <span aria-live="polite">{t("memberRoles.results", { matches: matches.length, total: policy.people.length })}</span>
            {pages > 1 && (
              <>
                <button type="button" disabled={page === 0} onClick={() => setIndex(page - 1)}>
                  {t("memberRoles.prev")}
                </button>
                <span>{t("memberRoles.page", { current: page + 1, pages })}</span>
                <button type="button" disabled={page === pages - 1} onClick={() => setIndex(page + 1)}>
                  {t("memberRoles.next")}
                </button>
              </>
            )}
          </div>
          {visible.map((p) => (
            <form
              key={p.id + ":" + p.roleId}
              className="mr-flex mr-row"
              onSubmit={(e) => {
                e.preventDefault();
                const id = new FormData(e.currentTarget).get("id");
                if (id !== p.roleId && window.confirm(t("memberRoles.confirmAssignment", { name: p.name })))
                  void act({ op: "assign", id, personId: p.id });
              }}
            >
              <div>
                <strong>{p.name}</strong>
                <small>
                  {p.id}
                  {!p.writable ? " · " + t("memberRoles.readonly") : ""}
                </small>
              </div>
              <select name="id" defaultValue={p.roleId} aria-label={p.name}>
                {options()}
              </select>
              <button>{t("memberRoles.change")}</button>
            </form>
          ))}
          {!matches.length && <p>{t(policy.people.length ? "memberRoles.emptySearch" : "memberRoles.empty")}</p>}
        </>
      ) : (
        <>
          <div className="mr-flex">
            <select aria-label={t("memberRoles.roleName")} value={selected} onChange={(e) => pick(e.target.value)}>
              {options()}
              <option value="">{t("memberRoles.add")}</option>
            </select>
            <button onClick={() => pick("")}>＋ {t("memberRoles.add")}</button>
          </div>
          {selected === "native" ? (
            <p>{t("memberRoles.locked")}</p>
          ) : (
            <form key={selected + ":" + policy.version} onSubmit={(e) => void save(e)}>
              <label>
                {t("memberRoles.name")}
                <input name="name" required maxLength={50} defaultValue={item ? roleName(item, t) : ""} />
              </label>
              {(
                [
                  ["tools", actions],
                  ["work", work],
                  ["staff", admin],
                ] as const
              ).map(([group, list]) =>
                group === "staff" && policy.delegated ? null : (
                  <div key={group} className="mr-group">
                    <h3>{t(("memberRoles." + group) as TKey)}</h3>
                    {group === "work" && <p>{t("memberRoles.scope")}</p>}
                    {group === "staff" && <p>{t("memberRoles.conditions")}</p>}
                    <div className="mr-grid">
                      {list.map((k) => (
                        <label key={k} className="mr-check">
                          <input
                            type="checkbox"
                            disabled={
                              group === "staff" &&
                              (selected === "employee" ||
                                selected === policy.defaultId ||
                                (!!item && !elevated(item) && policy.people.some((p) => p.roleId === selected)))
                            }
                            value={k}
                            name="perm"
                            defaultChecked={item?.permissions.includes(k) ?? false}
                            onChange={(e) => {
                              const { form, checked } = e.currentTarget;
                              if ((k === "tasks" && !checked) || (k === "cancelTasks" && checked)) {
                                const other = form?.querySelector<HTMLInputElement>(
                                  k === "tasks" ? 'input[value="cancelTasks"]' : 'input[value="tasks"]',
                                );
                                if (other) other.checked = checked;
                              }
                            }}
                          />
                          {t(key(k))}
                        </label>
                      ))}
                    </div>
                  </div>
                ),
              )}
              <p>{t("memberRoles.hint")}</p>
              <div className="mr-flex">
                <button className="mr-main primary">{t("memberRoles.save")}</button>
                {item && selected !== "employee" && selected !== "enterprise" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (window.confirm(t("memberRoles.review")) && (await act({ op: "delete", id: selected }))) pick("employee");
                    }}
                  >
                    {t("memberRoles.remove")}
                  </button>
                )}
              </div>
            </form>
          )}
        </>
      )}
      <footer>
        <p>{t("memberRoles.private")}</p>
        <strong>{t("memberRoles.owner")}</strong>
        <p>{t("memberRoles.reserved")}</p>
      </footer>
    </>
  );
}

function Sharing({ data, agent, act }: { data: Workspace; agent: Agent; act: Action }) {
  const t = useT();
  const [recipient, set] = useState("");
  const shared = agent.shared.includes(recipient);
  const locked = !shared && agent.granted.includes(recipient);
  return (
    <div className="mr-flex">
      <select aria-label={t("memberRoles.choose")} value={recipient} onChange={(e) => set(e.target.value)}>
        <option value="">{t("memberRoles.choose")}</option>
        {data.people.map((x) => (
          <option value={x.id} key={x.id}>
            {x.name} · {x.id.slice(-6)}
            {agent.shared.includes(x.id) ? " ✓" : ""}
          </option>
        ))}
      </select>
      <button
        disabled={!recipient || locked}
        onClick={() => void act({ op: shared ? "unshare" : "share", personId: recipient, agentId: agent.id })}
      >
        {t(locked ? "memberRoles.granted" : shared ? "memberRoles.unlink" : "memberRoles.link")}
      </button>
    </div>
  );
}
export type MemberStart = "room" | "hire" | "external";
function AgentTools({ data, act, start }: { data: Workspace; act: Action; start?: MemberStart | undefined }) {
  const t = useT();
  const can = (k: Permission) => data.role.permissions.includes(k);
  const roster = new Map([...data.managed, ...data.agents].map((x) => [x.id, x.name]));
  const [open, setOpen] = useState<string>(start ?? "");
  const actions = (
    [
      ["room", "memberRoles.newRoom"],
      ["hire", "memberRoles.internal"],
      ["external", "memberRoles.connect"],
    ] as const
  ).filter(([k]) => can(k));
  return (
    <>
      <div className="mr-flex">
        <strong>{roleName(data.role, t)}</strong>
      </div>
      <p>{t(data.writable ? "memberRoles.personal" : "memberRoles.readonly")}</p>
      {data.writable && (
        <>
          <div className="mr-flex">
            {!start &&
              actions.map(([k, title]) => (
                <button className={open === k ? "mr-main primary" : ""} key={k} onClick={() => setOpen(k === open ? "" : k)}>
                  {t(title)}
                </button>
              ))}
          </div>
          {open && actions.some(([k]) => k === open) && (
            <form
              key={open}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const name = String(f.get("name") || "").trim();
                const ok =
                  open === "hire"
                    ? await act({ name, reportsTo: "me" }, "/api/org/agents")
                    : await act(open === "room" ? { op: open, title: name, agentIds: f.getAll("agent") } : { op: open, name });
                if (ok) setOpen("");
              }}
            >
              <section>
                <label>
                  {t(open === "room" ? "memberRoles.roomName" : "memberRoles.agent")}
                  <input name="name" required maxLength={40} />
                </label>
                {open === "room" && (
                  <>
                    <p>{t("memberRoles.split")}</p>
                    <div className="mr-grid">
                      {Array.from(roster, ([id, name]) => (
                        <label key={id} className="mr-check">
                          <input type="checkbox" name="agent" value={id} />
                          {name}
                        </label>
                      ))}
                    </div>
                  </>
                )}
                {open === "hire" && <p>{t("memberRoles.creationNote")}</p>}
                <button className="mr-main primary">{t("memberRoles.create")}</button>
              </section>
            </form>
          )}
          {!start && data.managed.length > 0 && (
            <details>
              <summary>{t("memberRoles.manage")}</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = new FormData(form);
                  if (
                    await act(
                      { description: f.get("description") },
                      "/api/org/agents/" + encodeURIComponent(String(f.get("id"))),
                      "PATCH",
                    )
                  )
                    form.reset();
                }}
              >
                <select name="id" required aria-label={t("memberRoles.prompt")}>
                  <option value="">{t("memberRoles.prompt")}</option>
                  {data.managed.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <label>
                  {t("memberRoles.description")}
                  <textarea required name="description" />
                </label>
                <button>{t("memberRoles.apply")}</button>
              </form>
            </details>
          )}
          {!data.role.permissions.length && <p>{t("memberRoles.noActions")}</p>}
          {!start && (can("own") || can("share")) && (
            <>
              <h3>
                {t("memberRoles.agents")} · {data.agents.length}
              </h3>
              {!data.agents.length && <p>{t("memberRoles.noAgents")}</p>}
              {can("share") && data.agents.length > 0 && <p>{t("memberRoles.directNote")}</p>}
              {data.agents.map((a) => (
                <section key={a.id}>
                  <div className="mr-flex">
                    <strong>{a.name}</strong>
                    {a.external && can("own") && (
                      <>
                        {can("external") && (
                          <button
                            onClick={() => {
                              if (window.confirm(t("memberRoles.warn"))) void act({ op: "rotate", agentId: a.id });
                            }}
                          >
                            {t("memberRoles.issue")}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            if (window.confirm(t("memberRoles.warn"))) void act({ op: "revoke", agentId: a.id });
                          }}
                        >
                          {t("memberRoles.revoke")}
                        </button>
                      </>
                    )}
                  </div>
                  {can("share") && <Sharing data={data} agent={a} act={act} />}
                </section>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
export function MemberRoles({
  api,
  mode,
  onClose,
  start,
  onChanged,
  fleet,
}: {
  api: Api;
  mode: "admin" | "member";
  onClose: () => void;
  onChanged?: () => void;
  start?: MemberStart | undefined;
  fleet?: boolean;
}) {
  const path = mode === "admin" ? "/api/member-roles?view=roles" : "/api/member-roles";
  const [all, showAll] = useState(false);
  const t = useT(),
    ref = useRef<HTMLDialogElement>(null);
  const [data, set] = useState<Policy | Workspace>();
  const [connection, show] = useState<Connection>();
  const [busy, wait] = useState(false);
  const [message, note] = useState<TKey>();
  const [failed, fail] = useState(false);
  function error(e: unknown) {
    const code = e instanceof ApiError ? e.code : "";
    fail(true);
    note(
      code === "in_use"
        ? "memberRoles.inUse"
        : code === "stale"
          ? "memberRoles.stale"
          : code === "invalid"
            ? "memberRoles.invalid"
            : code === "name_taken"
              ? "memberRoles.busyName"
              : code?.includes("provider")
                ? "memberRoles.provider"
                : "memberRoles.err",
    );
  }
  async function load() {
    wait(true);
    fail(false);
    note(undefined);
    try {
      set(await api.roleTools<Policy | Workspace>(undefined, path));
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    void load();
    return () => node?.close();
  }, [api, path]);
  const act: Action = async (body, endpoint, method) => {
    if (busy) return false;
    wait(true);
    fail(false);
    note(undefined);
    try {
      if (data && "version" in data) body["version"] = data.version;
      const result = await api.roleTools<Policy | Connection | { ok: boolean }>(body, endpoint ?? path, method);
      if ("token" in result) show(result);
      if ("version" in result) set(result);
      else {
        onChanged?.();
        set(await api.roleTools<Workspace>());
      }
      if (start && !("token" in result)) onClose();
      note(mode === "admin" ? "memberRoles.saved" : "memberRoles.done");
      return true;
    } catch (e) {
      error(e);
      return false;
    } finally {
      wait(false);
    }
  };
  function close() {
    if (connection) {
      note("memberRoles.tokenHidden");
      return;
    }
    if (!busy) onClose();
  }
  const content = (
    <>
      {" "}
      {message && (
        <div role="status" className={failed ? "mr-error" : "mr-note"}>
          {t(message)}
        </div>
      )}
      {connection ? (
        <section>
          <p>{t("memberRoles.token")}</p>
          <textarea readOnly aria-label={t("memberRoles.token")} value={JSON.stringify(connection, null, 2)} rows={6} />
          <div className="mr-flex">
            <button
              onClick={() =>
                void navigator.clipboard
                  .writeText(JSON.stringify(connection, null, 2))
                  .then(() => note("memberRoles.copied"))
                  .catch(error)
              }
            >
              {t("memberRoles.copy")}
            </button>
            <button
              className="mr-main primary"
              onClick={() => {
                show(undefined);
                if (start) onClose();
                note(undefined);
              }}
            >
              {t("memberRoles.ack")}
            </button>
          </div>
        </section>
      ) : (
        <fieldset disabled={busy} aria-busy={busy}>
          {data ? (
            "version" in data ? (
              <Admin policy={data} act={act} />
            ) : (
              <AgentTools data={data} act={act} start={start} />
            )
          ) : busy ? (
            <p>{t("memberRoles.working")}</p>
          ) : null}
        </fieldset>
      )}
    </>
  );
  if (mode === "member" && !start)
    return (
      <section className="admin member-roles mr-inline" data-testid="member-agents">
        <div className="mr-flex">
          <h1>{t("side.agents")}</h1>
          <button type="button" onClick={onClose}>
            {t("memberRoles.close")}
          </button>
        </div>
        {fleet && !connection && (
          <div className="mr-tabs">
            <button aria-pressed={!all} onClick={() => showAll(false)}>
              {t("memberRoles.yourAgents")}
            </button>
            <button aria-pressed={all} onClick={() => showAll(true)}>
              {t("memberRoles.adminAgents")}
            </button>
          </div>
        )}
        {fleet && all && !connection ? <Enterprise api={api} view="agentsAdmin" /> : content}
      </section>
    );
  return (
    <dialog
      className="member-roles"
      ref={ref}
      aria-labelledby="mr-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="mr-title">
          {t(
            start === "room"
              ? "memberRoles.newRoom"
              : start === "hire"
                ? "memberRoles.internal"
                : start === "external"
                  ? "memberRoles.connect"
                  : "memberRoles.admin",
          )}
        </h2>
        {!connection && (
          <>
            <button disabled={busy} onClick={() => void load()}>
              {t("memberRoles.refresh")}
            </button>
            <button disabled={busy} onClick={close} aria-label={t("memberRoles.close")}>
              ×
            </button>
          </>
        )}
      </header>
      {content}
    </dialog>
  );
}

type AdminView = "membersAdmin" | "roomsAdmin" | "agentsAdmin";
type Directory = {
  people: { name: string; id: string; writable: boolean; rooms?: string[] }[];
  rooms: { name: string; id: string; archived: boolean }[];
  agents: { name: string; id: string; paused: boolean }[];
};

function Enterprise({ api, view }: { api: Api; view: AdminView }) {
  const t = useT();
  const path = "/api/member-roles?view=" + view;
  const [data, set] = useState<Directory>();
  const [busy, wait] = useState(true);
  const [message, note] = useState<TKey>();
  const [query, search] = useState("");
  const [index, go] = useState(0);
  const [roomId, choose] = useState("");
  useEffect(() => {
    let active = true;
    void api
      .roleTools<Directory>(undefined, path)
      .then(
        (d) => {
          if (active) set(d);
        },
        () => {
          if (active) note("memberRoles.err");
        },
      )
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [api, path]);
  const selected = data?.rooms.find((r) => r.id === roomId);
  function pick(id: string) {
    choose(id);
    search("");
    go(0);
    note(undefined);
  }
  async function act(name: string, body: Record<string, unknown>) {
    const op = body["op"];
    if (
      busy ||
      !window.confirm(
        op === "disable"
          ? t("memberRoles.disableNote")
          : op === "remove"
            ? t("memberRoles.removeWarn")
            : t("memberRoles.confirm", { name }),
      )
    )
      return;
    wait(true);
    note(undefined);
    try {
      await api.roleTools(body, path);
      set(await api.roleTools<Directory>(undefined, path));
      note("memberRoles.saved");
    } catch (e) {
      note(e instanceof ApiError && e.code === "paused_by_owner" ? "memberRoles.pausedOwner" : "memberRoles.err");
    } finally {
      wait(false);
    }
  }
  const list = view === "agentsAdmin" ? data?.agents : view === "roomsAdmin" && !selected ? data?.rooms : data?.people;
  const q = query.normalize("NFKC").trim().toLowerCase();
  const items = (list ?? []).filter((x) => [x.name, x.id].some((v) => v.normalize("NFKC").toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(items.length / 20));
  const page = Math.min(index, pages - 1);
  return (
    <>
      <p>
        {t(
          view === "membersAdmin"
            ? "memberRoles.membersNote"
            : view === "agentsAdmin"
              ? "memberRoles.agentsNote"
              : "memberRoles.roomNote",
        )}
      </p>
      {message && (
        <p role="status" className={message === "memberRoles.saved" ? "mr-note" : "mr-error"}>
          {t(message)}
        </p>
      )}
      <fieldset disabled={busy} aria-busy={busy}>
        {selected && (
          <div className="mr-flex">
            <button onClick={() => pick("")}>← {t("memberRoles.roomsAdmin")}</button>
            <strong>{selected.name}</strong>
          </div>
        )}
        <div className="mr-search">
          <input
            type="search"
            aria-label={t("memberRoles.searchObject")}
            placeholder={t("memberRoles.searchObject")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              go(0);
            }}
          />
        </div>
        <div className="mr-flex mr-paging">
          <span aria-live="polite">{t("memberRoles.count", { count: items.length })}</span>
          {pages > 1 && (
            <>
              <button disabled={!page} onClick={() => go(page - 1)}>
                {t("memberRoles.prev")}
              </button>
              <span>{t("memberRoles.page", { current: page + 1, pages })}</span>
              <button disabled={page + 1 === pages} onClick={() => go(page + 1)}>
                {t("memberRoles.next")}
              </button>
            </>
          )}
        </div>
        {items.slice(20 * page, 20 * page + 20).map((x) => (
          <div key={x.id} className="mr-flex mr-row">
            <div>
              <strong>{x.name}</strong>
              <small>{x.id}</small>
            </div>
            {"archived" in x ? (
              <>
                {!x.archived && (
                  <>
                    <button onClick={() => pick(x.id)}>{t("memberRoles.manageAccess")}</button>
                    <button
                      onClick={() => {
                        const title = window.prompt(t("memberRoles.roomName"), x.name)?.trim();
                        if (title && title !== x.name) void act(x.name, { op: "rename", roomId: x.id, title });
                      }}
                    >
                      {t("memberRoles.rename")}
                    </button>
                  </>
                )}
                <button onClick={() => void act(x.name, { op: x.archived ? "restore" : "archive", roomId: x.id })}>
                  {t(x.archived ? "memberRoles.restore" : "memberRoles.archive")}
                </button>
              </>
            ) : "paused" in x ? (
              <button onClick={() => void act(x.name, { op: x.paused ? "resume" : "pause", agentId: x.id })}>
                {t(x.paused ? "memberRoles.resume" : "memberRoles.pause")}
              </button>
            ) : selected ? (
              <button
                onClick={() =>
                  void act(x.name, { op: x.rooms?.includes(selected.id) ? "remove" : "admit", personId: x.id, roomId: selected.id })
                }
              >
                {t(x.rooms?.includes(selected.id) ? "memberRoles.removeAccess" : "memberRoles.admit")}
              </button>
            ) : (
              <>
                <button onClick={() => void act(x.name, { op: "send", personId: x.id, allow: !x.writable })}>
                  {t(x.writable ? "memberRoles.mute" : "memberRoles.canWrite")}
                </button>
                <button onClick={() => void act(x.name, { op: "disable", personId: x.id })}>{t("memberRoles.disable")}</button>
              </>
            )}
          </div>
        ))}
        {!items.length && <p>{t(busy ? "memberRoles.working" : "memberRoles.noResult")}</p>}
      </fieldset>
    </>
  );
}

export function DirectoryDialog({ api, view, onClose }: { api: Api; view: "roomsAdmin" | "membersAdmin"; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null),
    t = useT();
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog className="member-roles" ref={ref} aria-labelledby="directory-title" onCancel={onClose}>
      <header>
        <h2 id="directory-title">{t(view === "membersAdmin" ? "side.people" : "memberRoles.roomsAdmin")}</h2>
        <button onClick={onClose} aria-label={t("memberRoles.close")}>
          ×
        </button>
      </header>
      <Enterprise api={api} view={view} />
    </dialog>
  );
}
