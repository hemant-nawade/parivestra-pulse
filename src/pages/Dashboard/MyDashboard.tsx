import { LIVE } from "../../lib/supabase";
import { todayIST } from "../../lib/live";
const weekStart = () => { const d = new Date(todayIST() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

import { useMemo, useState } from "react";
import { PageHeader, Kpi, Card } from "../../layouts/ui";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import {
  currentUser,
  tasks,
  revenueEntries,
  dailyReports,
  dependencies,
} from "../../data/dummy";

export default function MyDashboard() {
  const [startDate, setStartDate] = useState(LIVE ? weekStart() : "2026-11-23");
  const [endDate, setEndDate] = useState(LIVE ? todayIST() : "2026-11-29");

  const myReports = dailyReports.filter(
    (report) =>
      report.userId === currentUser.id &&
      report.date >= startDate &&
      report.date <= endDate
  );

  const myTasks = tasks.filter(
    (task) => task.ownerId === currentUser.id
  );

  const completedTasks = myTasks.filter(
    (task) => task.status === "done"
  );

  const impactPoints = completedTasks.reduce(
    (sum, task) => sum + (task.impactConfirmed ?? 0),
    0
  );

  const onTimeReports = myReports.filter(
    (report) => report.status === "on_time"
  ).length;

  const reportValue = `${onTimeReports} / ${myReports.length}`;

  const revenueCredit = revenueEntries.reduce((sum, entry) => {
    const mySplit = entry.split.find(
      (split) => split.userId === currentUser.id
    );

    return sum + (
      mySplit ? (entry.amount * mySplit.pct) / 100 : 0
    );
  }, 0);

  const myBlockers = dependencies.filter(
    (dependency) =>
      dependency.status !== "resolved" &&
      (dependency.raisedBy === currentUser.id ||
        dependency.ownerId === currentUser.id)
  );

  const formatINR = (amount: number) =>
    "₹ " + amount.toLocaleString("en-IN");

  // Project-wise hours
  const hoursByProject = useMemo(() => {
    const projects = new Map<string, number>();

    myTasks.forEach((task) => {
      projects.set(
        task.project,
        (projects.get(task.project) ?? 0) + task.hours
      );
    });

    return Array.from(projects, ([project, hours]) => ({
      project,
      hours,
    }));
  }, [myTasks]);

  // Daily hours and mood from available reports
  const dailyActivity = myReports.map((report) => ({
    day: report.date.slice(5),
    hours: report.hours,
    mood: report.mood,
  }));

  // Impact points by task
  const impactByTask = completedTasks.map((task) => ({
    task: task.title,
    points: task.impactConfirmed ?? 0,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="My analytics"
        subtitle={`Personal performance · ${currentUser.name}`}
        owner="Member 6"
      />

      {/* Date range filter */}
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              From date
            </label>
            <input
              type="date"
              value={startDate}
              max={endDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              To date
            </label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Card>

      {/* KPI cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi
          label="Reports on time"
          value={reportValue}
          note="On-time reports / total reports"
        />

        <Kpi
          label="Tasks done"
          value={String(completedTasks.length)}
          note={`Out of ${myTasks.length} tasks`}
        />

        <Kpi
          label="Impact points"
          value={impactPoints.toFixed(1)}
          note="Confirmed points"
        />

        <Kpi
          label="Revenue credit"
          value={formatINR(revenueCredit)}
          note="Across all revenue stages"
        />
      </div>

      {/* Impact chart */}
      <Card>
        <div className="text-sm font-medium mb-3">
          Impact points by completed task
        </div>

        <div className="h-64">
          {impactByTask.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={impactByTask}>
                <XAxis
                  dataKey="task"
                  tick={{ fontSize: 11 }}
                  interval={0}
                  angle={-10}
                  textAnchor="end"
                  height={65}
                />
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
              No completed task data available.
            </p>
          )}
        </div>
      </Card>

      {/* Hours and mood */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <div className="text-sm font-medium mb-3">
            Hours by project
          </div>

          <div className="h-64">
            {hoursByProject.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hoursByProject}>
                  <XAxis dataKey="project" />
                  <YAxis />
                  <Tooltip />
                  <Bar
                    dataKey="hours"
                    fill="#e9a227"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">
                No hours data available.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <div className="text-sm font-medium mb-3">
            Mood trend
          </div>

          <div className="h-64">
            {dailyActivity.some((item) => item.mood !== null) ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyActivity}>
                  <XAxis dataKey="day" />
                  <YAxis domain={[0, 5]} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="mood"
                    stroke="#f59e0b"
                    strokeWidth={3}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">
                No mood data available.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Open blockers */}
      <Card>
        <div className="text-sm font-medium mb-3">
          My open blockers
        </div>

        {myBlockers.length > 0 ? (
          <div className="space-y-3">
            {myBlockers.map((blocker) => (
              <div
                key={blocker.id}
                className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-3 last:border-0"
              >
                <div>
                  <p className="text-sm font-medium">
                    {blocker.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    Needed by: {blocker.neededBy}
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
