import { LIVE } from "../../lib/supabase";
import { todayIST } from "../../lib/live";

import { useMemo, useState } from "react";
import {
  PageHeader,
  Kpi,
  Card,
  Button,
} from "../../layouts/ui";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  users,
  teams,
  tasks,
  revenueEntries,
  dependencies,
  dailyReports,
} from "../../data/dummy";

const COLORS = ["#16a34a", "#27c1c4", "#f59e0b"];

export default function AdminOverview() {
  const [selectedTeam, setSelectedTeam] = useState("All");
  const [selectedUser, setSelectedUser] = useState("All");
  const [selectedDate, setSelectedDate] = useState(LIVE ? todayIST() : "2026-11-28");

  const filteredUsers = users.filter(
    (user) =>
      (selectedTeam === "All" || user.team === selectedTeam) &&
      (selectedUser === "All" || user.id === selectedUser)
  );

  const filteredUserIds = filteredUsers.map((user) => user.id);

  const filteredReports = dailyReports.filter(
    (report) =>
      report.date === selectedDate &&
      filteredUserIds.includes(report.userId)
  );

  const filteredTasks = tasks.filter((task) =>
    filteredUserIds.includes(task.ownerId)
  );

  const totalUsers = filteredUsers.filter(
    (user) => user.status === "active"
  ).length;

  const submittedReports = filteredReports.filter(
    (report) =>
      report.status === "on_time" || report.status === "late"
  ).length;

  const reportPercentage =
    totalUsers > 0
      ? Math.round((submittedReports / totalUsers) * 100)
      : 0;

  const completedTasks = filteredTasks.filter(
    (task) => task.status === "done"
  ).length;

  const filteredRevenue = revenueEntries.filter((entry) =>
    filteredUserIds.includes(entry.createdBy)
  );

  const earnedRevenue = filteredRevenue
    .filter((entry) => entry.type === "earned")
    .reduce((sum, entry) => sum + entry.amount, 0);

  const pipelineRevenue = filteredRevenue
    .filter((entry) => entry.type === "pipeline")
    .reduce((sum, entry) => sum + entry.amount, 0);

  const atRiskRevenue = filteredRevenue
    .filter((entry) => entry.type === "at_risk")
    .reduce((sum, entry) => sum + entry.amount, 0);

  const openDependencies = dependencies.filter(
    (dependency) =>
      dependency.status !== "resolved" &&
      filteredUserIds.includes(dependency.raisedBy)
  );

  const byTeam = teams
    .map((team) => {
      const teamUsers = filteredUsers.filter(
        (user) => user.team === team
      );

      const teamUserIds = teamUsers.map((user) => user.id);

      const points = filteredTasks
        .filter((task) => teamUserIds.includes(task.ownerId))
        .reduce(
          (sum, task) => sum + (task.impactConfirmed ?? 0),
          0
        );

      return { team, points };
    })
    .filter((item) => item.points > 0);

  const revenueData = [
    { name: "Earned", value: earnedRevenue },
    { name: "Pipeline", value: pipelineRevenue },
    { name: "At Risk", value: atRiskRevenue },
  ].filter((item) => item.value > 0);

  const formatINR = (amount: number) =>
    "₹" + amount.toLocaleString("en-IN");

  const exportCSV = () => {
    const rows = [
      ["Metric", "Value"],
      ["Reports submitted", `${reportPercentage}%`],
      ["Tasks completed", completedTasks],
      ["Earned revenue", earnedRevenue],
      ["Pipeline revenue", pipelineRevenue],
      ["Revenue at risk", atRiskRevenue],
      ["Open blockers", openDependencies.length],
    ];

    const csv = rows.map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "company-dashboard.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const teamOptions = useMemo(
    () => teams,
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company dashboard"
        subtitle="Company performance and analytics"
        owner="Member 6"
      />

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Team
            </label>
            <select
              value={selectedTeam}
              onChange={(e) => {
                setSelectedTeam(e.target.value);
                setSelectedUser("All");
              }}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="All">All teams</option>
              {teamOptions.map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              User
            </label>
            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="All">All users</option>
              {filteredUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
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

          <Button variant="ghost" onClick={exportCSV}>
            Export CSV
          </Button>

          <Button variant="ghost" onClick={() => window.print()}>
            Export PDF / Print
          </Button>
        </div>
      </Card>

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi
          label="Reports submitted"
          value={`${reportPercentage}%`}
          note={`${submittedReports} reports submitted`}
        />

        <Kpi
          label="Tasks completed"
          value={String(completedTasks)}
          note={`Out of ${filteredTasks.length} tasks`}
        />

        <Kpi
          label="Earned revenue"
          value={formatINR(earnedRevenue)}
        />

        <Kpi
          label="Open blockers"
          value={String(openDependencies.length)}
        />
      </div>

      {/* Team Impact Chart */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <div className="text-sm font-medium mb-3">
            Impact points by team
          </div>

          <div className="h-64">
            {byTeam.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byTeam}>
                  <XAxis dataKey="team" />
                  <YAxis />
                  <Tooltip />
                  <Bar
                    dataKey="points"
                    fill="#0b8489"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">
                No impact data available.
              </p>
            )}
          </div>
        </Card>

        {/* Revenue Breakdown */}
        <Card>
          <div className="text-sm font-medium mb-3">
            Revenue breakdown
          </div>

          <div className="h-64">
            {revenueData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={revenueData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {revenueData.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) =>
                      formatINR(Number(value))
                    }
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">
                No revenue data available.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Dependencies */}
      <Card>
        <div className="text-sm font-medium mb-3">
          Open dependencies and blockers
        </div>

        {openDependencies.length > 0 ? (
          <div className="space-y-3">
            {openDependencies.map((dependency) => {
              const owner = users.find(
                (user) => user.id === dependency.ownerId
              );

              return (
                <div
                  key={dependency.id}
                  className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-3 last:border-0"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {dependency.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      Owner: {owner?.name ?? "Unknown"} · Due:{" "}
                      {dependency.neededBy}
                    </p>
                  </div>

                  <span className="text-xs text-amber-600 capitalize">
                    {dependency.status.replace("_", " ")} ·{" "}
                    {dependency.priority}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No open dependencies.
          </p>
        )}
      </Card>
    </div>
  );
}
