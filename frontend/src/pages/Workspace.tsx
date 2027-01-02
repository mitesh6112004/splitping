import { useRoom } from "../hooks/live";
import { Account } from "./Account";
import { Conversation } from "../components/Conversation";
import { GroupActions, GroupSettings } from "../components/Groups";
import { useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useParams,
  useLocation,
  Navigate,
} from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  LogOut,
  Moon,
  Sun,
  Search,
  UsersRound,
} from "lucide-react";
import { logout, useSession } from "../services/api";
import { useData, useDashboard, useGroups } from "../hooks/data";
import type { Group, Messages } from "../services/types";
import { Avatar, Balance, Brand, Busy, Failure } from "../components/UI";

function GroupLink({ group }: { group: Group }) {
  const { data } = useData<Messages>(
    "/messages/" + group._id + "?limit=1",
    30000,
  );
  const last = data?.messages[0];
  return (
    <NavLink className="row group-link" to={"/groups/" + group._id}>
      <Avatar name={group.name} />
      <div className="min-w-0 flex-1">
        <strong className="block truncate">{group.name}</strong>
        <p className="muted truncate">
          {last
            ? last.sender.name + ": " + last.content
            : group.members.length +
              (group.members.length === 1 ? " member" : " members")}
        </p>
      </div>
    </NavLink>
  );
}
function Sidebar() {
  const user = useSession((s) => s.user)!;
  const [search, setSearch] = useState("");
  const groups = useGroups(),
    dashboard = useDashboard();
  const signOut = useMutation({ mutationFn: logout });
  const filtered = groups.data?.groups.filter((g) =>
    g.name.toLowerCase().includes(search.toLowerCase().trim()),
  );
  return (
    <aside className="sidebar">
      <div className="row justify-between">
        <Brand />
        <button className="icon theme-toggle" aria-label="Toggle dark mode"
          onClick={() => {
            const root = document.documentElement;
            const next = root.dataset.theme === "dark" ? "light" : "dark";
            root.dataset.theme = next;
            document.querySelector('meta[name="theme-color"]')?.setAttribute(
              "content", next === "dark" ? "#101a17" : "#f9faf6",
            );
            try { localStorage.setItem("splitping-theme", next); } catch { /* Private browsing */ }
          }}
        >
          <Sun size={20} />
          <Moon size={20} />
        </button>
      </div>
      <Link to="/account" className="summary">
        <div className="row justify-between text-sm">
          Personal net balance
          <ArrowUpRight size={19} />
        </div>
        {dashboard.data ? (
          <Balance amount={dashboard.data.net} />
        ) : dashboard.isError ? (
          "Unavailable"
        ) : (
          <Busy />
        )}
      </Link>
      <div className="row justify-between">
        <h3>Groups</h3>
        <GroupActions />
      </div>
      <div className="field">
        <Search />
        <input
          type="search"
          aria-label="Search groups"
          placeholder="Search groups"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <nav className="grow overflow-y-auto">
        {groups.isPending && <Busy />}
        <Failure error={groups.error} retry={groups.refetch} />
        {filtered?.map((g) => (
          <GroupLink group={g} key={g._id} />
        ))}
        {!filtered?.length && groups.isSuccess && (
          <p className="muted text-sm py-3">
            {search ? "No matching groups" : "No groups yet"}
          </p>
        )}
      </nav>
      <Failure error={signOut.error} />
      <div className="row border-t border-stone-200 pt-4">
        <Link className="row grow min-w-0" to="/account">
          <Avatar name={user.name} />
          <div className="min-w-0">
            <strong className="block truncate">{user.name}</strong>
            <span className="muted font-medium text-xs">Personal account</span>
          </div>
        </Link>
        <button
          className="icon"
          aria-label="Log out"
          onClick={() => signOut.mutate()}
          disabled={signOut.isPending}
        >
          <LogOut />
        </button>
      </div>
    </aside>
  );
}

function Welcome() {
  return (
    <div className="welcome">
      <div>
        <h1>Better together.</h1>
        <p className="muted mt-3">
          Choose a group to see your shared expenses and messages.
        </p>
      </div>
      <img src="/lake.svg" alt="" />
    </div>
  );
}
function Room({ live }: { live: ReturnType<typeof useRoom> }) {
  const id = useParams().id!;
  const group = useData<{ group: Group }>("/groups/" + id, 30000);
  const g = group.data?.group;
  return (
    <section className="room">
      <header className="room-head">
        <Link className="icon back" aria-label="Back" to="/">
          <ArrowLeft />
        </Link>
        {g && (
          <>
            <Avatar name={g.name} />
            <div className="min-w-0 grow">
              <h3 className="truncate">{g.name}</h3>
              <p className="row muted text-xs">
                <UsersRound size={14} />
                {g.members.length}{" "}
                {g.members.length === 1 ? "member" : "members"}
              </p>
            </div>
            <GroupSettings group={g} />
          </>
        )}
      </header>
      {group.isPending && <Busy />}
      <Failure error={group.error} retry={group.refetch} />
      {g && <Conversation live={live} group={g} />}
    </section>
  );
}
export default function Workspace() {
  const here = useLocation().pathname;
  const live = useRoom(here.startsWith("/groups/") ? here.split("/")[2] : "");
  return (
    <div className={"workspace " + (here === "/" ? "home" : "inside")}>
      <Sidebar />
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/groups/:id" element={<Room live={live} key={here} />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
