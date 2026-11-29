import { LIVE } from "../../lib/supabase";
import { todayIST } from "../../lib/live";

import { useState } from "react";
import { PageHeader, Card, Badge } from "../../layouts/ui";
import {
  dailyReports,
  findUser,
  users,
  teams,
  dependencies,
} from "../../data/dummy";

const tone: Record<string, "green" | "amber" | "red" | "slate"> = {
  on_time: "green",
  late: "amber",
  missed: "red",
  leave: "slate",
};

export default function TeamDashboard() {
  const [selectedTeam, setSelectedTeam] = useState("All");
  const [selectedDate, setSelectedDate] = useState(LIVE ? todayIST() : "2026-11-28");

  const teamMembers = users.filter(
    (user) =>
      selectedTeam === "All" || user.team === selectedTeam
  );

  const teamUserIds = teamMembers.map((user) => user.id);

  const filteredReports = dailyReports.filter(
    (report) =>
      report.date === selectedDate &&
      teamUserIds.includes(report.userId)
  );

  const reportedCount = filteredReports.filter(
    (report) =>
      report.status === "on_time" || report.status === "late"
  ).length;

  const pendingCount = teamMembers.filter(
    (user) =>
      !filteredReports.some(
        (report) => report.userId === user.id
      )
  ).length;

  const leaveMembers = filteredReports
    .filter((report) => report.status === "leave")
    .map((report) => findUser(report.userId))
    .filter((user) => user !== undefined);

  const openBlockers = dependencies.filter(
    (dependency) =>
      dependency.status !== "resolved" &&
      (teamUserIds.includes(dependency.raisedBy) ||
        teamUserIds.includes(dependency.ownerId))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team dashboard"
        subtitle="Who reported today, who is blocked"
        owner="Member 6"
      />

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Select team
            </label>

            <select
              value={selectedTeam}
              onChange={(e) => setSelectedTeam(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="All">All teams</option>
              {teams.map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Report date
            </label>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Card>

      {/* Summary */}
      <div className="grid sm:grid-cols-3 gap-4">
        <Card>
          <p className="text-xs text-slate-500">Total team members</p>
          <p className="text-2xl font-semibold mt-1">
            {teamMembers.length}
          </p>
        </Card>

        <Card>
          <p className="text-xs text-slate-500">Reported today</p>
          <p className="text-2xl font-semibold text-emerald-600 mt-1">
            {reportedCount}
          </p>
        </Card>

        <Card>
          <p className="text-xs text-slate-500">Pending reports</p>
          <p className="text-2xl font-semibold text-amber-600 mt-1">
            {pendingCount}
          </p>
        </Card>
      </div>

      {/* Team report table */}
      <Card className="p-0 overflow-x-auto">
        <div className="p-4 font-medium text-sm">
          Team daily reports
        </div>

        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr>
              <th className="p-3">Member</th>
              <th className="p-3">Team</th>
              <th className="p-3">Report</th>
              <th className="p-3">Hours</th>
              <th className="p-3">Mood</th>
            </tr>
          </thead>

          <tbody>
            {teamMembers.map((member) => {
              const report = filteredReports.find(
                (item) => item.userId === member.id
              );

              const status = report?.status ?? "pending";

              return (
                <tr
                  key={member.id}
                  className="border-t border-slate-100"
                >
                  <td className="p-3 font-medium">
                    {member.name}
                  </td>

                  <td className="p-3">{member.team}</td>

                  <td className="p-3">
                    <Badge
                      tone={tone[status] ?? "amber"}
                    >
                      {status.replace("_", " ")}
                    </Badge>
                  </td>

                  <td className="p-3">
                    {report ? report.hours : "—"}
                  </td>

                  <td className="p-3">
                    {report?.mood ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {/* Leave information */}
      <Card>
        <div className="font-medium text-sm mb-3">
          Members on leave
        </div>

        {leaveMembers.length > 0 ? (
          <div className="space-y-2">
            {leaveMembers.map((member) => (
              <div
                key={member.id}
                className="flex justify-between items-center text-sm"
              >
                <span>{member.name}</span>
                <Badge tone="slate">On Leave</Badge>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No members on leave for this date.
          </p>
        )}
      </Card>

      {/* Open blockers */}
      <Card>
        <div className="font-medium text-sm mb-3">
          Team open blockers
        </div>

        {openBlockers.length > 0 ? (
          <div className="space-y-3">
            {openBlockers.map((blocker) => (
              <div
                key={blocker.id}
                className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-3 last:border-0"
              >
                <div>
                  <p className="text-sm font-medium">
                    {blocker.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    Raised by: {findUser(blocker.raisedBy)?.name}
                    {" · "}
                    Owner: {findUser(blocker.ownerId)?.name}
                  </p>
                </div>

                <span className="text-xs text-amber-600 capitalize">
                  {blocker.status.replace("_", " ")} · {blocker.priority}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No open blockers.
          </p>
        )}
      </Card>
    </div>
  );
}
